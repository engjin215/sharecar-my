import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePerSeatMonthlyRate,
  calculatePlanAmount,
  calculateRemainingIcloudGb,
  getIcloudStatus,
  buildAmortizationSchedule,
  parseReceiptText,
  generateXiaohongshuRecruitmentPost,
  buildWhatsAppUrl,
  formatBillingCycleRange,
  parseIcloudStorageText,
} from '../src/lib/billing';

test('Apple One Premier MY per-seat and plan rates', () => {
  assert.equal(calculatePerSeatMonthlyRate(84.9, 6), 14.15);
  assert.equal(calculatePlanAmount(84.9, 'MONTHLY', 6), 14.15);
  assert.equal(calculatePlanAmount(84.9, 'QUARTERLY', 6), 42.45);
  assert.equal(calculatePlanAmount(84.9, 'HALF_YEARLY', 6), 84.9);
  assert.equal(calculatePlanAmount(84.9, 'ANNUAL', 6), 169.8);
});

test('Dynamic price hike recalculates per-seat and multi-month rates', () => {
  // e.g. RM 95.90 / 6 = 15.9833 -> RM 15.98
  assert.equal(calculatePerSeatMonthlyRate(95.9, 6), 15.98);
  assert.equal(calculatePlanAmount(95.9, 'QUARTERLY', 6), 47.94);
});

test('iCloud+ 333 GB soft cap and status thresholds', () => {
  assert.equal(calculateRemainingIcloudGb(182.4, 333), 150.6);
  assert.equal(calculateRemainingIcloudGb(350, 333), -17);
  assert.equal(getIcloudStatus(250, 300, 333), 'OK');
  assert.equal(getIcloudStatus(305, 300, 333), 'WARNING');
  assert.equal(getIcloudStatus(334, 300, 333), 'OVERLIMIT');
});

test('12-month amortization splits quarterly and annual payments accurately', () => {
  const q1 = buildAmortizationSchedule('2026-12', 42.45, 3);
  assert.deepEqual(q1, [
    { yearMonth: '2026-12', amount: 14.15 },
    { yearMonth: '2027-01', amount: 14.15 },
    { yearMonth: '2027-02', amount: 14.15 },
  ]);

  const sum = q1.reduce((acc, item) => acc + item.amount, 0);
  assert.equal(Math.round(sum * 100) / 100, 42.45);
});

test('Receipt OCR parser extracts RM amount, date, reference, and method', () => {
  const sample = `Touch n Go eWallet
Payment Successful
Amount: RM 42.45
Date: 29/11/2026 11:20 AM
Reference No: TNG202611298841`;

  const parsed = parseReceiptText(sample);
  assert.equal(parsed.amount, 42.45);
  assert.equal(parsed.date, '2026-11-29');
  assert.equal(parsed.referenceNo, 'TNG202611298841');
  assert.equal(parsed.method, 'TNG eWallet');
});

test('Xiaohongshu recruitment post and WhatsApp URL generator', () => {
  const post = generateXiaohongshuRecruitmentPost(2, 6, 14.15, 'zh');
  assert.ok(post.includes('2=4'));
  assert.ok(post.includes('RM 14.15/月'));

  const wa = buildWhatsAppUrl('+60129876543', 'Hi Fish');
  assert.equal(wa, 'https://wa.me/60129876543?text=Hi%20Fish');
});

test('Billing cycle range formats as DD/MM/YY - DD/MM/YY', () => {
  assert.equal(formatBillingCycleRange('2026-11', '2026-11', 24), '25/11/26 - 24/12/26');
  assert.equal(formatBillingCycleRange('2026-11', '2027-01', 24), '25/11/26 - 24/02/27');
});

test('parseIcloudStorageText extracts GB/MB/TB per family member', () => {
  const slots = [
    { id: 1, slotNumber: 1, nickname: 'Eng Jin', role: 'ORGANISER' },
    { id: 2, slotNumber: 2, nickname: 'Zi Yee', role: 'MEMBER' },
    { id: 3, slotNumber: 3, nickname: 'Vincent', role: 'MEMBER' },
    { id: 4, slotNumber: 4, nickname: 'Gwooi Hanml', role: 'MEMBER' },
    { id: 5, slotNumber: 5, nickname: 'Winson', role: 'MEMBER' },
    { id: 6, slotNumber: 6, nickname: 'Nicole', role: 'MEMBER' },
  ];

  const ocrText = `
    Eng Jin
    99 GB
    Zi Yee 27.6 GB
    Vincent
    72.6 GB
    Gwooi Hanml 213.4 GB
    Winson 512 MB
    Nicole 91.9 GB
  `;

  const parsed = parseIcloudStorageText(ocrText, slots);
  assert.equal(parsed.length, 6);
  assert.equal(parsed[0].icloudUsedGb, 99);
  assert.equal(parsed[1].icloudUsedGb, 27.6);
  assert.equal(parsed[4].icloudUsedGb, 0.5);
  assert.equal(parsed[5].icloudUsedGb, 91.9);

  // OCR l -> I confusion ("Gwooi HanmI Tan")
  const ocrConfusion = `Gwooi HanmI Tan 255.9 GB`;
  const parsedConfusion = parseIcloudStorageText(ocrConfusion, slots);
  assert.equal(parsedConfusion.length, 1);
  assert.equal(parsedConfusion[0].nickname, 'Gwooi Hanml');
  assert.equal(parsedConfusion[0].icloudUsedGb, 255.9);
});
