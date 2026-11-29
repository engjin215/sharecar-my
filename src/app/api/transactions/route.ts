import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';
import {
  BillingPlan,
  PLAN_MONTHS,
  addMonthsToYearMonth,
  buildAmortizationSchedule,
  computePeriodEnd,
} from '@/lib/billing';

export async function GET(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const transactions = await prisma.paymentTransaction.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        slot: {
          select: { slotNumber: true, nickname: true, role: true },
        },
      },
    });
    return NextResponse.json({ transactions });
  } catch (error) {
    console.error('GET /api/transactions error:', error);
    return NextResponse.json({ error: 'Failed to load transactions' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const slotId = Number(body.slotId);
    if (Number.isNaN(slotId)) {
      return NextResponse.json({ error: 'Valid slotId is required' }, { status: 400 });
    }

    const slot = await prisma.memberSlot.findUnique({ where: { id: slotId } });
    if (!slot) {
      return NextResponse.json({ error: 'Slot not found' }, { status: 404 });
    }

    const settings = await prisma.appSettings.findUnique({ where: { id: 1 } });
    const dueDay = String(settings?.collectionDueDay ?? 15).padStart(2, '0');

    const billingPlan = (body.billingPlan || slot.billingPlan || 'MONTHLY') as BillingPlan;
    const months = PLAN_MONTHS[billingPlan] ?? 1;
    const periodStart = body.periodStart || slot.periodStart || new Date().toISOString().slice(0, 7);
    const periodEnd = body.periodEnd || computePeriodEnd(periodStart, months);
    const amount = Number(body.amount ?? slot.amountDue ?? 0);
    const paymentDate = body.paymentDate || new Date().toISOString().slice(0, 10);
    const paymentMethod = body.paymentMethod || slot.paymentMethod || 'DuitNow QR';
    const verificationStatus = body.verificationStatus || 'VERIFIED';

    const count = await prisma.paymentTransaction.count();
    const ymCompact = periodStart.replace('-', '');
    const txnCode = `TXN-${ymCompact}-${String(count + 1).padStart(3, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    const txn = await prisma.paymentTransaction.create({
      data: {
        txnCode,
        slotId,
        memberName: body.memberName || slot.nickname,
        billingCycle: body.billingCycle || (months > 1 ? `${periodStart}..${periodEnd}` : periodStart),
        billingPlan,
        periodStart,
        periodEnd,
        amount,
        paymentMethod,
        paymentDate,
        referenceNo: body.referenceNo || null,
        receiptUrl: body.receiptUrl || null,
        ocrExtractedJson: body.ocrExtractedJson ? JSON.stringify(body.ocrExtractedJson) : null,
        verificationStatus,
      },
    });

    // Generate 12-month amortization entries
    const schedule = buildAmortizationSchedule(periodStart, amount, months);
    for (const item of schedule) {
      await prisma.monthlyAmortization.create({
        data: {
          transactionId: txn.id,
          slotId,
          yearMonth: item.yearMonth,
          amount: item.amount,
        },
      });
    }

    // If verified, mark slot as PAID and advance nextDueDate
    if (verificationStatus === 'VERIFIED') {
      const nextMonth = addMonthsToYearMonth(periodEnd, 1);
      await prisma.memberSlot.update({
        where: { id: slotId },
        data: {
          billingPlan,
          periodStart,
          periodEnd,
          amountDue: amount,
          amountPaid: amount,
          paymentStatus: slot.role === 'ORGANISER' ? 'ORGANISER' : 'PAID',
          paymentMethod,
          nextDueDate: `${nextMonth}-${dueDay}`,
        },
      });
    }

    return NextResponse.json({ transaction: txn, amortization: schedule }, { status: 201 });
  } catch (error) {
    console.error('POST /api/transactions error:', error);
    return NextResponse.json({ error: 'Failed to create transaction' }, { status: 500 });
  }
}
