import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';
import {
  buildWhatsAppUrl,
  calculatePerSeatMonthlyRate,
  generateXiaohongshuRecruitmentPost,
} from '@/lib/billing';
import { ensureCronStarted, evaluateReminders, runDailyAutomationJob } from '@/lib/cron';

export async function GET(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    ensureCronStarted();

    const origin =
      request.nextUrl.origin ||
      `${request.nextUrl.protocol}//${request.nextUrl.host}` ||
      'http://localhost:3000';

    const [settings, slots, candidates, logs] = await Promise.all([
      prisma.appSettings.findUnique({ where: { id: 1 } }),
      prisma.memberSlot.findMany({ orderBy: { slotNumber: 'asc' } }),
      evaluateReminders(origin),
      prisma.reminderLog.findMany({
        orderBy: { sentAt: 'desc' },
        take: 20,
        include: { slot: { select: { nickname: true, slotNumber: true } } },
      }),
    ]);

    const totalSlots = settings?.totalSlots ?? 6;
    const officialFee = settings?.officialMonthlyFee ?? 84.9;
    const perSeat = calculatePerSeatMonthlyRate(officialFee, totalSlots);
    const occupiedCount = slots.filter((s) => s.role !== 'OPEN').length;

    const enrichedCandidates = candidates.map((c) => ({
      ...c,
      whatsappUrlZh: c.whatsapp ? buildWhatsAppUrl(c.whatsapp, c.messageZh) : null,
      whatsappUrlEn: c.whatsapp ? buildWhatsAppUrl(c.whatsapp, c.messageEn) : null,
    }));

    return NextResponse.json({
      candidates: enrichedCandidates,
      logs,
      lastCronRunAt: settings?.lastCronRunAt ?? null,
      recruitmentPost: {
        occupiedCount,
        openCount: Math.max(0, totalSlots - occupiedCount),
        zh: generateXiaohongshuRecruitmentPost(occupiedCount, totalSlots, perSeat, 'zh'),
        en: generateXiaohongshuRecruitmentPost(occupiedCount, totalSlots, perSeat, 'en'),
      },
    });
  } catch (error) {
    console.error('GET /api/reminders error:', error);
    return NextResponse.json({ error: 'Failed to load reminders' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const body = await request.json();

    if (body.action === 'run_cron') {
      const result = await runDailyAutomationJob();
      return NextResponse.json({ ok: true, result });
    }

    if (body.action === 'log') {
      const log = await prisma.reminderLog.create({
        data: {
          slotId: Number(body.slotId),
          type: String(body.type || 'DUE_SOON_12TH'),
          channel: String(body.channel || 'WHATSAPP'),
          message: String(body.message || ''),
        },
      });
      return NextResponse.json({ ok: true, log }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/reminders error:', error);
    return NextResponse.json({ error: 'Failed to process reminder action' }, { status: 500 });
  }
}
