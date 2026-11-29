import cron from 'node-cron';
import { prisma } from './prisma';
import { formatRM } from './billing';

export interface ReminderCandidate {
  slotId: number;
  slotNumber: number;
  nickname: string;
  whatsapp: string | null;
  xiaohongshuId: string | null;
  slotToken: string;
  type: 'DUE_SOON_12TH' | 'DUE_TODAY_15TH' | 'OVERDUE_18TH' | 'ICLOUD_WARNING' | 'ICLOUD_OVERLIMIT';
  amountDue: number;
  nextDueDate: string | null;
  icloudUsedGb: number;
  severity: 'info' | 'warning' | 'danger';
  messageZh: string;
  messageEn: string;
}

export async function evaluateReminders(
  originUrl: string = 'http://localhost:3000',
  now: Date = new Date()
): Promise<ReminderCandidate[]> {
  const [settings, slots] = await Promise.all([
    prisma.appSettings.findUnique({ where: { id: 1 } }),
    prisma.memberSlot.findMany({
      where: { role: { not: 'OPEN' } },
      orderBy: { slotNumber: 'asc' },
    }),
  ]);

  const warnGb = settings?.icloudWarnGb ?? 300;
  const softCapGb = settings?.icloudSoftCapGb ?? 333;
  const todayStr = now.toISOString().slice(0, 10);
  const candidates: ReminderCandidate[] = [];

  for (const slot of slots) {
    const payUrl = `${originUrl}/pay/${slot.slotToken}`;

    // Payment reminders for MEMBERs who are PENDING or OVERDUE
    if (
      slot.role === 'MEMBER' &&
      (slot.paymentStatus === 'PENDING' || slot.paymentStatus === 'OVERDUE')
    ) {
      let type: ReminderCandidate['type'] = 'DUE_SOON_12TH';
      let severity: ReminderCandidate['severity'] = 'info';

      if (slot.nextDueDate) {
        const diffDays = Math.ceil(
          (new Date(slot.nextDueDate).getTime() - new Date(todayStr).getTime()) /
            (1000 * 60 * 60 * 24)
        );

        if (diffDays < 0 || slot.paymentStatus === 'OVERDUE') {
          type = 'OVERDUE_18TH';
          severity = 'danger';
        } else if (diffDays === 0) {
          type = 'DUE_TODAY_15TH';
          severity = 'warning';
        } else if (diffDays <= 3) {
          type = 'DUE_SOON_12TH';
          severity = 'info';
        } else {
          // Even if >3 days out, still surface as upcoming for manual reminder preview
          type = 'DUE_SOON_12TH';
          severity = 'info';
        }
      }

      const dueText = slot.nextDueDate || '15th';
      const amtText = formatRM(slot.amountDue);

      candidates.push({
        slotId: slot.id,
        slotNumber: slot.slotNumber,
        nickname: slot.nickname,
        whatsapp: slot.whatsapp,
        xiaohongshuId: slot.xiaohongshuId,
        slotToken: slot.slotToken,
        type,
        amountDue: slot.amountDue,
        nextDueDate: slot.nextDueDate,
        icloudUsedGb: slot.icloudUsedGb,
        severity,
        messageZh:
          type === 'OVERDUE_18TH'
            ? `Hi ${slot.nickname}，Apple One 家庭组本期车费 ${amtText} 已逾期（截止日 ${dueText}），24日官方将自动扣款。请尽快通过专属链接付款并上传回执：${payUrl}`
            : type === 'DUE_TODAY_15TH'
              ? `Hi ${slot.nickname}，今天是本月15日收款截止日，本期 Apple One 车费为 ${amtText}。请通过专属链接使用 DuitNow / TNG 付款并上传截图：${payUrl}`
              : `Hi ${slot.nickname}，温馨提醒：本期 Apple One 家庭组车费 ${amtText} 将于 ${dueText} 到期（24日官方扣款）。可随时通过专属链接付款：${payUrl}`,
        messageEn:
          type === 'OVERDUE_18TH'
            ? `Hi ${slot.nickname}, your Apple One family share (${amtText}) is overdue (due ${dueText}). Apple bills on the 24th—please pay & upload your receipt here: ${payUrl}`
            : type === 'DUE_TODAY_15TH'
              ? `Hi ${slot.nickname}, friendly reminder that your Apple One share (${amtText}) is due today (${dueText}). Pay via DuitNow/TNG & upload receipt here: ${payUrl}`
              : `Hi ${slot.nickname}, heads-up: your Apple One share (${amtText}) is due on ${dueText}. You can pay & upload your receipt anytime here: ${payUrl}`,
      });
    }

    // iCloud+ storage alerts (> 300 GB or > 333 GB)
    if (slot.icloudUsedGb > warnGb) {
      const overLimit = slot.icloudUsedGb > softCapGb;
      candidates.push({
        slotId: slot.id,
        slotNumber: slot.slotNumber,
        nickname: slot.nickname,
        whatsapp: slot.whatsapp,
        xiaohongshuId: slot.xiaohongshuId,
        slotToken: slot.slotToken,
        type: overLimit ? 'ICLOUD_OVERLIMIT' : 'ICLOUD_WARNING',
        amountDue: slot.amountDue,
        nextDueDate: slot.nextDueDate,
        icloudUsedGb: slot.icloudUsedGb,
        severity: overLimit ? 'danger' : 'warning',
        messageZh: overLimit
          ? `Hi ${slot.nickname}，您的 iCloud+ 空间已使用 ${slot.icloudUsedGb} GB，超过了每人 ${softCapGb} GB 建议上限，请抽空清理备份或照片以免影响家庭组共享容量。`
          : `Hi ${slot.nickname}，温馨提醒：您的 iCloud+ 空间已使用 ${slot.icloudUsedGb} GB，接近每人 ${softCapGb} GB 建议上限，请注意备份容量。`,
        messageEn: overLimit
          ? `Hi ${slot.nickname}, your iCloud+ usage is ${slot.icloudUsedGb} GB, exceeding the ${softCapGb} GB per-member soft cap. Please free up some space when convenient.`
          : `Hi ${slot.nickname}, heads-up: your iCloud+ usage is ${slot.icloudUsedGb} GB, approaching the ${softCapGb} GB soft cap.`,
      });
    }
  }

  return candidates;
}

export async function runDailyAutomationJob(): Promise<{
  checkedAt: string;
  overdueMarked: number;
  candidatesCount: number;
}> {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  // Auto-mark PENDING slots whose nextDueDate < today as OVERDUE
  const pendingSlots = await prisma.memberSlot.findMany({
    where: { role: 'MEMBER', paymentStatus: 'PENDING' },
  });

  let overdueMarked = 0;
  for (const s of pendingSlots) {
    if (s.nextDueDate && s.nextDueDate < todayStr) {
      await prisma.memberSlot.update({
        where: { id: s.id },
        data: { paymentStatus: 'OVERDUE' },
      });
      overdueMarked++;
    }
  }

  const candidates = await evaluateReminders('http://localhost:3000', now);

  await prisma.appSettings.upsert({
    where: { id: 1 },
    update: { lastCronRunAt: now },
    create: { id: 1, lastCronRunAt: now },
  });

  return {
    checkedAt: now.toISOString(),
    overdueMarked,
    candidatesCount: candidates.length,
  };
}

const globalForCron = globalThis as unknown as {
  sharecarCronStarted?: boolean;
};

export function ensureCronStarted() {
  if (globalForCron.sharecarCronStarted) return;
  globalForCron.sharecarCronStarted = true;

  // Run daily at 09:00 Asia/Kuala_Lumpur
  cron.schedule(
    '0 9 * * *',
    () => {
      runDailyAutomationJob().catch((err) => {
        console.error('[ShareCar MY Cron] Error:', err);
      });
    },
    { timezone: 'Asia/Kuala_Lumpur' }
  );
}
