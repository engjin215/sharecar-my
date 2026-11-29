import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';
import {
  BillingPlan,
  PLAN_MONTHS,
  addMonthsToYearMonth,
  calculatePlanAmount,
  computePeriodEnd,
} from '@/lib/billing';

export async function POST(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const body = await request.json().catch(() => ({}));
    const settings = await prisma.appSettings.findUnique({ where: { id: 1 } });
    const officialFee = settings?.officialMonthlyFee ?? 84.9;
    const totalSlots = settings?.totalSlots ?? 6;
    const dueDay = String(settings?.collectionDueDay ?? 15).padStart(2, '0');

    const [slots, latestCycleRow] = await Promise.all([
      prisma.memberSlot.findMany({ orderBy: { slotNumber: 'asc' } }),
      prisma.monthlyCycleSnapshot.findFirst({
        orderBy: { cycleMonth: 'desc' },
        select: { cycleMonth: true },
      }),
    ]);

    const baseMonth =
      latestCycleRow?.cycleMonth ||
      slots[0]?.periodStart ||
      new Date().toISOString().slice(0, 7);

    // Ensure baseMonth snapshot exists before rolling forward
    for (const s of slots) {
      await prisma.monthlyCycleSnapshot.upsert({
        where: { cycleMonth_slotId: { cycleMonth: baseMonth, slotId: s.id } },
        update: {},
        create: {
          cycleMonth: baseMonth,
          slotId: s.id,
          slotNumber: s.slotNumber,
          role: s.role,
          nickname: s.nickname,
          appleIdEmail: s.appleIdEmail,
          whatsapp: s.whatsapp,
          xiaohongshuId: s.xiaohongshuId,
          joinDate: s.joinDate,
          billingPlan: s.billingPlan,
          periodStart: s.periodStart || baseMonth,
          periodEnd: s.periodEnd || baseMonth,
          nextDueDate: s.nextDueDate,
          amountDue: s.amountDue,
          amountPaid: s.amountPaid,
          paymentStatus: s.paymentStatus,
          paymentMethod: s.paymentMethod,
          icloudUsedGb: s.icloudUsedGb,
        },
      });
    }

    const targetMonth =
      typeof body.targetMonth === 'string' && /^\d{4}-\d{2}$/.test(body.targetMonth)
        ? body.targetMonth
        : addMonthsToYearMonth(baseMonth, 1);

    let rolledCount = 0;
    let skippedMultiMonth = 0;

    for (const slot of slots) {
      const plan = (slot.billingPlan || 'MONTHLY') as BillingPlan;
      const months = PLAN_MONTHS[plan] ?? 1;
      const planAmount = calculatePlanAmount(officialFee, plan, totalSlots);

      let nextData = {
        role: slot.role,
        nickname: slot.nickname,
        appleIdEmail: slot.appleIdEmail,
        whatsapp: slot.whatsapp,
        xiaohongshuId: slot.xiaohongshuId,
        joinDate: slot.joinDate,
        billingPlan: slot.billingPlan,
        periodStart: slot.periodStart || targetMonth,
        periodEnd: slot.periodEnd || targetMonth,
        nextDueDate: slot.nextDueDate,
        amountDue: slot.amountDue,
        amountPaid: slot.amountPaid,
        paymentStatus: slot.paymentStatus,
        paymentMethod: slot.paymentMethod,
        icloudUsedGb: slot.icloudUsedGb,
      };

      if (slot.role === 'OPEN') {
        // Keep open slot as-is in the new cycle
      } else if (slot.role === 'ORGANISER') {
        const newEnd = computePeriodEnd(targetMonth, months);
        nextData = {
          ...nextData,
          periodStart: targetMonth,
          periodEnd: newEnd,
          amountDue: planAmount,
          amountPaid: planAmount,
          paymentStatus: 'ORGANISER',
        };
        rolledCount++;
      } else if (
        slot.paymentStatus === 'PAID' &&
        slot.periodEnd &&
        slot.periodEnd >= targetMonth
      ) {
        // Multi-month paid member still covered in targetMonth
        skippedMultiMonth++;
      } else {
        const newEnd = computePeriodEnd(targetMonth, months);
        nextData = {
          ...nextData,
          periodStart: targetMonth,
          periodEnd: newEnd,
          nextDueDate: `${targetMonth}-${dueDay}`,
          amountDue: planAmount,
          amountPaid: 0,
          paymentStatus: 'PENDING',
        };
        rolledCount++;
      }

      await prisma.memberSlot.update({
        where: { id: slot.id },
        data: nextData,
      });

      await prisma.monthlyCycleSnapshot.upsert({
        where: { cycleMonth_slotId: { cycleMonth: targetMonth, slotId: slot.id } },
        update: nextData,
        create: {
          cycleMonth: targetMonth,
          slotId: slot.id,
          slotNumber: slot.slotNumber,
          ...nextData,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      targetMonth,
      rolledCount,
      skippedMultiMonth,
    });
  } catch (error) {
    console.error('POST /api/slots/rollover error:', error);
    return NextResponse.json({ error: 'Failed to rollover cycle' }, { status: 500 });
  }
}
