export type BillingPlan = 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL';
export type SlotRole = 'ORGANISER' | 'MEMBER' | 'OPEN';
export type PaymentStatus = 'ORGANISER' | 'PAID' | 'PENDING' | 'OVERDUE' | 'OPEN';
export type VerificationStatus = 'VERIFIED' | 'PENDING_REVIEW' | 'ANOMALY';

export const PLAN_MONTHS: Record<BillingPlan, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  HALF_YEARLY: 6,
  ANNUAL: 12,
};

export const DEFAULT_OFFICIAL_MONTHLY_FEE = 84.9;
export const DEFAULT_TOTAL_SLOTS = 6;
export const DEFAULT_ICLOUD_TOTAL_GB = 2048;
export const DEFAULT_ICLOUD_SOFT_CAP_GB = 333;
export const DEFAULT_ICLOUD_WARN_GB = 300;
export const DEFAULT_APPLE_BILLING_DAY = 24;
export const DEFAULT_COLLECTION_DUE_DAY = 15;

export function roundRM(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatRM(value: number): string {
  return `RM ${roundRM(value).toFixed(2)}`;
}

export function calculatePerSeatMonthlyRate(
  officialMonthlyFee: number = DEFAULT_OFFICIAL_MONTHLY_FEE,
  totalSlots: number = DEFAULT_TOTAL_SLOTS
): number {
  if (totalSlots <= 0) return 0;
  return roundRM(officialMonthlyFee / totalSlots);
}

export function calculatePlanAmount(
  officialMonthlyFee: number,
  plan: BillingPlan,
  totalSlots: number = DEFAULT_TOTAL_SLOTS
): number {
  const perSeat = calculatePerSeatMonthlyRate(officialMonthlyFee, totalSlots);
  const months = PLAN_MONTHS[plan] ?? 1;
  return roundRM(perSeat * months);
}

export function calculateRemainingIcloudGb(
  usedGb: number,
  softCapGb: number = DEFAULT_ICLOUD_SOFT_CAP_GB
): number {
  return Math.round((softCapGb - usedGb) * 10) / 10;
}

export function getIcloudStatus(
  usedGb: number,
  warnGb: number = DEFAULT_ICLOUD_WARN_GB,
  softCapGb: number = DEFAULT_ICLOUD_SOFT_CAP_GB
): 'OK' | 'WARNING' | 'OVERLIMIT' {
  if (usedGb > softCapGb) return 'OVERLIMIT';
  if (usedGb > warnGb) return 'WARNING';
  return 'OK';
}

export function expandYearMonths(periodStart: string, months: number): string[] {
  const match = /^(\d{4})-(\d{2})$/.exec(periodStart.trim());
  if (!match) {
    throw new Error(`Invalid periodStart format: ${periodStart}. Expected YYYY-MM.`);
  }
  const startYear = Number(match[1]);
  const startMonth = Number(match[2]); // 1..12
  if (startMonth < 1 || startMonth > 12) {
    throw new Error(`Invalid month in periodStart: ${periodStart}`);
  }

  const result: string[] = [];
  for (let i = 0; i < months; i++) {
    const zeroBased = startYear * 12 + (startMonth - 1) + i;
    const y = Math.floor(zeroBased / 12);
    const m = (zeroBased % 12) + 1;
    result.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return result;
}

export function computePeriodEnd(periodStart: string, months: number): string {
  const list = expandYearMonths(periodStart, Math.max(1, months));
  return list[list.length - 1];
}

export function addMonthsToYearMonth(yearMonth: string, offset: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim());
  if (!match) return yearMonth;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const zeroBased = y * 12 + (m - 1) + offset;
  const ny = Math.floor(zeroBased / 12);
  const nm = (zeroBased % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

export function formatBillingCycleRange(
  periodStart: string,
  periodEnd: string,
  appleBillingDay: number = DEFAULT_APPLE_BILLING_DAY
): string {
  const startMatch = /^(\d{4})-(\d{2})$/.exec(periodStart.trim());
  const endYm = addMonthsToYearMonth(periodEnd.trim(), 1);
  const endMatch = /^(\d{4})-(\d{2})$/.exec(endYm);
  if (!startMatch || !endMatch) {
    return `${periodStart} - ${periodEnd}`;
  }

  const startDay = String(Math.min(28, appleBillingDay + 1)).padStart(2, '0');
  const endDay = String(appleBillingDay).padStart(2, '0');
  const startStr = `${startDay}/${startMatch[2]}/${startMatch[1].slice(2)}`;
  const endStr = `${endDay}/${endMatch[2]}/${endMatch[1].slice(2)}`;
  return `${startStr} - ${endStr}`;
}

export interface AmortizationEntry {
  yearMonth: string;
  amount: number;
}

export function buildAmortizationSchedule(
  periodStart: string,
  totalAmount: number,
  months: number
): AmortizationEntry[] {
  const count = Math.max(1, months);
  const yearMonths = expandYearMonths(periodStart, count);
  const base = roundRM(totalAmount / count);
  const entries: AmortizationEntry[] = [];
  let allocated = 0;

  for (let i = 0; i < count; i++) {
    if (i === count - 1) {
      entries.push({
        yearMonth: yearMonths[i],
        amount: roundRM(totalAmount - allocated),
      });
    } else {
      entries.push({
        yearMonth: yearMonths[i],
        amount: base,
      });
      allocated = roundRM(allocated + base);
    }
  }
  return entries;
}

export function calculateProratedAmount(
  officialMonthlyFee: number,
  joinDateStr: string,
  totalSlots: number = DEFAULT_TOTAL_SLOTS
): number {
  const perSeat = calculatePerSeatMonthlyRate(officialMonthlyFee, totalSlots);
  const date = new Date(joinDateStr);
  if (Number.isNaN(date.getTime())) return perSeat;
  const year = date.getFullYear();
  const month = date.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const day = date.getDate();
  const remainingDays = Math.max(1, daysInMonth - day + 1);
  return roundRM((perSeat * remainingDays) / daysInMonth);
}

export interface ParsedReceiptData {
  amount: number | null;
  date: string | null;
  time: string | null;
  referenceNo: string | null;
  method: 'TNG eWallet' | 'DuitNow QR' | 'Bank Transfer';
  rawText: string;
}

export function parseReceiptText(rawText: string): ParsedReceiptData {
  const text = rawText || '';

  // Match RM 14.15, RM14.15, MYR 42.45, -RM 14.15
  const amountRegex = /(?:RM|MYR)\s*([0-9]+(?:\.[0-9]{1,2})?)/i;
  const amountMatch = amountRegex.exec(text);
  const amount = amountMatch ? roundRM(parseFloat(amountMatch[1])) : null;

  // Match dates: 2026-11-15, 15/11/2026, 15 Nov 2026
  let date: string | null = null;
  const isoDate = /(\d{4}-\d{2}-\d{2})/.exec(text);
  const dmySlash = /(\d{2})\/(\d{2})\/(\d{4})/.exec(text);
  const dmyText = /(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})/i.exec(text);
  if (isoDate) {
    date = isoDate[1];
  } else if (dmySlash) {
    date = `${dmySlash[3]}-${dmySlash[2]}-${dmySlash[1]}`;
  } else if (dmyText) {
    const monthsMap: Record<string, string> = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    };
    const m = monthsMap[dmyText[2].toLowerCase().slice(0, 3)] || '01';
    date = `${dmyText[3]}-${m}-${String(Number(dmyText[1])).padStart(2, '0')}`;
  }

  const timeMatch = /(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)/i.exec(text);
  const time = timeMatch ? timeMatch[1].trim() : null;

  // Reference number: Ref / Reference / Transaction ID / DuitNow Ref
  const refMatch = /(?:Ref(?:erence)?(?:\s*No\.?|\s*ID)?|Transaction\s*ID|Txn\s*ID|DuitNow\s*Ref)\s*[:#]?\s*([A-Z0-9-]{6,30})/i.exec(text);
  const referenceNo = refMatch ? refMatch[1].trim() : null;

  let method: 'TNG eWallet' | 'DuitNow QR' | 'Bank Transfer' = 'DuitNow QR';
  if (/touch\s*'?n\s*go|tng\s*ewallet|tng/i.test(text)) {
    method = 'TNG eWallet';
  } else if (/maybank|cimb|public\s*bank|hong\s*leong|rhb|ambank|bank\s*transfer|ibg/i.test(text)) {
    method = 'Bank Transfer';
  }

  return {
    amount,
    date,
    time,
    referenceNo,
    method,
    rawText: text,
  };
}

export function sanitizePhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.startsWith('0')) {
    return `6${digits}`;
  }
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const clean = sanitizePhoneForWhatsApp(phone);
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}

export function generateXiaohongshuRecruitmentPost(
  occupiedCount: number,
  totalSlots: number,
  perSeatMonthly: number,
  lang: 'zh' | 'en' = 'zh'
): string {
  const openCount = Math.max(0, totalSlots - occupiedCount);
  const quarterly = roundRM(perSeatMonthly * 3);
  const annual = roundRM(perSeatMonthly * 12);

  if (lang === 'en') {
    return [
      `🍎 Apple One Premier (Malaysia Region) Family Sharing | ${occupiedCount}=${openCount} (${openCount} slots left!)`,
      ``,
      `✅ Official Price: ${formatRM(perSeatMonthly)}/month | ${formatRM(quarterly)}/quarter | ${formatRM(annual)}/year`,
      `✅ Includes: Apple Music, Apple TV+, Apple Arcade, iCloud+ 2TB (333GB soft cap per person)`,
      `✅ Payment due on the 15th (Apple auto-debits on 24th), DuitNow QR / TNG eWallet accepted`,
      `✅ Long-term stable Malaysian organiser, self-service payment portal & transparent ledger`,
      ``,
      `DM or comment if interested! Malaysia Apple ID only 🇲🇾`,
    ].join('\n');
  }

  return [
    `🍎 马来西亚区 Apple One Premier 家庭组拼车 | ${occupiedCount}=${openCount}（缺${openCount}人）`,
    ``,
    `✅ 车费：${formatRM(perSeatMonthly)}/月 | ${formatRM(quarterly)}/季 | ${formatRM(annual)}/年（按官方原价平摊，绝无加价）`,
    `✅ 包含：Apple Music + Apple TV+ + Apple Arcade + iCloud+ 2TB（每人可用约 333GB）`,
    `✅ 每月15日前收款（24日官方扣款），支持 DuitNow QR / TNG eWallet`,
    `✅ 稳定老车主自用，提供专属自助付款与流水账单页面，透明不跑路`,
    ``,
    `⚠️ 仅限马来西亚区 Apple ID，跳车可协助转让剩余月份。有意请私信/留言！🇲🇾`,
  ].join('\n');
}

export interface IcloudMatchResult {
  slotId: number;
  slotNumber: number;
  nickname: string;
  icloudUsedGb: number;
}

export function parseIcloudStorageText(
  rawText: string,
  slots: {
    id: number;
    slotNumber: number;
    nickname: string;
    role: string;
    appleIdEmail?: string | null;
  }[]
): IcloudMatchResult[] {
  const lines = (rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const activeSlots = slots.filter((s) => s.role !== 'OPEN' && s.nickname.trim().length > 0);
  const results = new Map<number, IcloudMatchResult>();

  const parseSizeGb = (str: string): number | null => {
    const m = /([0-9]+(?:\.[0-9]+)?)\s*(TB|GB|MB|KB)/i.exec(str);
    if (!m) return null;
    const val = parseFloat(m[1]);
    const unit = m[2].toUpperCase();
    if (unit === 'TB') return Math.round(val * 1024 * 10) / 10;
    if (unit === 'GB') return Math.round(val * 10) / 10;
    if (unit === 'MB') return Math.round((val / 1024) * 10) / 10;
    if (unit === 'KB') return 0;
    return null;
  };

  const normalizeOcr = (str: string) =>
    str
      .toLowerCase()
      .replace(/[i1|l]/g, 'l')
      .replace(/0/g, 'o');

  const matchSlotForLine = (line: string) => {
    const lowerLine = line.toLowerCase();
    const normLine = normalizeOcr(line);
    // 1. Direct nickname match (plus OCR l/I/1-tolerant match)
    for (const slot of activeSlots) {
      if (
        lowerLine.includes(slot.nickname.toLowerCase()) ||
        normLine.includes(normalizeOcr(slot.nickname))
      ) {
        return slot;
      }
    }
    // 2. Fallback: match against Apple ID email local-part (e.g. "YONG SEN PANG" <-> "pangyong1206@gmail.com")
    const words = lowerLine
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    if (words.length > 0) {
      for (const slot of activeSlots) {
        const emailLocal = (slot.appleIdEmail || '').split('@')[0].toLowerCase();
        if (!emailLocal) continue;
        const hits = words.filter((w) => emailLocal.includes(w));
        if (hits.length >= 2 || (hits.length === 1 && hits[0].length >= 5)) {
          return slot;
        }
      }
    }
    return null;
  };

  // Pass 1: Same-line or next-line pairing (works with row-grouped OCR)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const slot = matchSlotForLine(line);
    if (!slot) continue;

    let gb = parseSizeGb(line);
    if (gb === null && i + 1 < lines.length && !matchSlotForLine(lines[i + 1])) {
      gb = parseSizeGb(lines[i + 1]);
    }

    if (gb !== null) {
      results.set(slot.id, {
        slotId: slot.id,
        slotNumber: slot.slotNumber,
        nickname: slot.nickname,
        icloudUsedGb: gb,
      });
    }
  }

  // Pass 2: Two-column fallback (N member lines followed by N pure size lines)
  if (results.size === 0) {
    const matchedSlotsInOrder: typeof activeSlots = [];
    const pureSizes: number[] = [];

    for (const line of lines) {
      const slot = matchSlotForLine(line);
      if (slot && !matchedSlotsInOrder.some((s) => s.id === slot.id)) {
        matchedSlotsInOrder.push(slot);
        continue;
      }
      if (/^[0-9]+(?:\.[0-9]+)?\s*(TB|GB|MB|KB)$/i.test(line)) {
        const gb = parseSizeGb(line);
        if (gb !== null) pureSizes.push(gb);
      }
    }

    if (
      matchedSlotsInOrder.length > 0 &&
      pureSizes.length >= matchedSlotsInOrder.length
    ) {
      const offset = pureSizes.length - matchedSlotsInOrder.length;
      for (let i = 0; i < matchedSlotsInOrder.length; i++) {
        const slot = matchedSlotsInOrder[i];
        results.set(slot.id, {
          slotId: slot.id,
          slotNumber: slot.slotNumber,
          nickname: slot.nickname,
          icloudUsedGb: pureSizes[offset + i],
        });
      }
    }
  }

  return Array.from(results.values()).sort((a, b) => a.slotNumber - b.slotNumber);
}
