import { PrismaClient } from '@prisma/client';
import { buildAmortizationSchedule, calculatePerSeatMonthlyRate } from '../src/lib/billing';

const prisma = new PrismaClient();

async function main() {
  const existingSettings = await prisma.appSettings.findUnique({ where: { id: 1 } });
  if (!existingSettings) {
    await prisma.appSettings.create({
      data: {
        id: 1,
        officialMonthlyFee: 84.90,
        totalSlots: 6,
        appleBillingDay: 24,
        collectionDueDay: 15,
        reminderDay1: 12,
        reminderDay2: 15,
        reminderDay3: 18,
        icloudTotalGb: 2048,
        icloudSoftCapGb: 333,
        icloudWarnGb: 300,
        organizerName: 'Eng Jin',
        organizerWhatsapp: '+60123456789',
      },
    });
  }

  const perSeat = calculatePerSeatMonthlyRate(84.90, 6); // 14.15
  const currentYearMonth = '2026-11';
  const nextDueDate = '2026-12-15';

  const slotsSeed = [
    {
      slotNumber: 1,
      slotToken: 'slot-1-engjin-owner',
      role: 'ORGANISER',
      nickname: 'Eng Jin',
      appleIdEmail: 'engjin@icloud.com',
      whatsapp: '+60123456789',
      xiaohongshuId: 'engjin_my',
      joinDate: '2026-01-01',
      billingPlan: 'MONTHLY',
      periodStart: currentYearMonth,
      periodEnd: currentYearMonth,
      nextDueDate: null,
      amountDue: perSeat,
      amountPaid: perSeat,
      paymentStatus: 'ORGANISER',
      paymentMethod: 'Bank Transfer',
      icloudUsedGb: 182.4,
      notes: 'Group Organiser / 车主自用',
    },
    {
      slotNumber: 2,
      slotToken: 'slot-2-fish-member',
      role: 'MEMBER',
      nickname: 'Fish',
      appleIdEmail: 'fish.my@icloud.com',
      whatsapp: '+60129876543',
      xiaohongshuId: 'fish_xhs',
      joinDate: '2026-10-01',
      billingPlan: 'MONTHLY',
      periodStart: currentYearMonth,
      periodEnd: currentYearMonth,
      nextDueDate,
      amountDue: perSeat,
      amountPaid: perSeat,
      paymentStatus: 'PAID',
      paymentMethod: 'DuitNow QR',
      icloudUsedGb: 124.8,
      notes: 'Paid via DuitNow QR',
    },
    {
      slotNumber: 3,
      slotToken: 'slot-3-open-invite',
      role: 'OPEN',
      nickname: 'Empty Slot',
      billingPlan: 'MONTHLY',
      amountDue: 0,
      amountPaid: 0,
      paymentStatus: 'OPEN',
      icloudUsedGb: 0,
    },
    {
      slotNumber: 4,
      slotToken: 'slot-4-open-invite',
      role: 'OPEN',
      nickname: 'Empty Slot',
      billingPlan: 'MONTHLY',
      amountDue: 0,
      amountPaid: 0,
      paymentStatus: 'OPEN',
      icloudUsedGb: 0,
    },
    {
      slotNumber: 5,
      slotToken: 'slot-5-open-invite',
      role: 'OPEN',
      nickname: 'Empty Slot',
      billingPlan: 'MONTHLY',
      amountDue: 0,
      amountPaid: 0,
      paymentStatus: 'OPEN',
      icloudUsedGb: 0,
    },
    {
      slotNumber: 6,
      slotToken: 'slot-6-open-invite',
      role: 'OPEN',
      nickname: 'Empty Slot',
      billingPlan: 'MONTHLY',
      amountDue: 0,
      amountPaid: 0,
      paymentStatus: 'OPEN',
      icloudUsedGb: 0,
    },
  ];

  for (const s of slotsSeed) {
    await prisma.memberSlot.upsert({
      where: { slotNumber: s.slotNumber },
      update: {},
      create: s,
    });
  }

  // Seed initial payment transaction for Fish if none exists
  const txnCount = await prisma.paymentTransaction.count();
  if (txnCount === 0) {
    const fishSlot = await prisma.memberSlot.findUnique({ where: { slotNumber: 2 } });
    if (fishSlot) {
      const txn = await prisma.paymentTransaction.create({
        data: {
          txnCode: 'TXN-202611-001',
          slotId: fishSlot.id,
          memberName: 'Fish',
          billingCycle: '2026-11',
          billingPlan: 'MONTHLY',
          periodStart: '2026-11',
          periodEnd: '2026-11',
          amount: perSeat,
          paymentMethod: 'DuitNow QR',
          paymentDate: '2026-11-14',
          referenceNo: 'DN202611149812',
          verificationStatus: 'VERIFIED',
        },
      });

      const schedule = buildAmortizationSchedule('2026-11', perSeat, 1);
      for (const item of schedule) {
        await prisma.monthlyAmortization.create({
          data: {
            transactionId: txn.id,
            slotId: fishSlot.id,
            yearMonth: item.yearMonth,
            amount: item.amount,
          },
        });
      }
    }
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
