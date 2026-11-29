import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  BillingPlan,
  PLAN_MONTHS,
  buildAmortizationSchedule,
  computePeriodEnd,
  parseReceiptText,
} from '@/lib/billing';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const [slot, settings] = await Promise.all([
      prisma.memberSlot.findUnique({ where: { slotToken: token } }),
      prisma.appSettings.findUnique({ where: { id: 1 } }),
    ]);

    if (!slot) {
      return NextResponse.json({ error: 'Invalid payment link' }, { status: 404 });
    }

    const recentTransactions = await prisma.paymentTransaction.findMany({
      where: { slotId: slot.id },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    return NextResponse.json({
      slot,
      settings: settings
        ? {
            organizerName: settings.organizerName,
            organizerWhatsapp: settings.organizerWhatsapp,
            duitNowQrUrl: settings.duitNowQrUrl,
            tngQrUrl: settings.tngQrUrl,
            collectionDueDay: settings.collectionDueDay,
            appleBillingDay: settings.appleBillingDay,
            houseRulesZh: settings.houseRulesZh,
            houseRulesEn: settings.houseRulesEn,
          }
        : null,
      recentTransactions,
    });
  } catch (error) {
    console.error('GET /api/pay/[token] error:', error);
    return NextResponse.json({ error: 'Failed to load payment portal' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const slot = await prisma.memberSlot.findUnique({ where: { slotToken: token } });
    if (!slot) {
      return NextResponse.json({ error: 'Invalid payment link' }, { status: 404 });
    }

    const body = await request.json();
    const billingPlan = (body.billingPlan || slot.billingPlan || 'MONTHLY') as BillingPlan;
    const months = PLAN_MONTHS[billingPlan] ?? 1;
    const periodStart = body.periodStart || slot.periodStart || new Date().toISOString().slice(0, 7);
    const periodEnd = computePeriodEnd(periodStart, months);
    const parsed = body.ocrText ? parseReceiptText(String(body.ocrText)) : null;

    const amount = Number(body.amount || parsed?.amount || slot.amountDue || 14.15);
    const paymentDate = body.paymentDate || parsed?.date || new Date().toISOString().slice(0, 10);
    const paymentMethod = body.paymentMethod || parsed?.method || 'DuitNow QR';
    const referenceNo = body.referenceNo || parsed?.referenceNo || null;

    const count = await prisma.paymentTransaction.count();
    const txnCode = `TXN-${periodStart.replace('-', '')}-${String(count + 1).padStart(3, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    const txn = await prisma.paymentTransaction.create({
      data: {
        txnCode,
        slotId: slot.id,
        memberName: slot.nickname,
        billingCycle: months > 1 ? `${periodStart}..${periodEnd}` : periodStart,
        billingPlan,
        periodStart,
        periodEnd,
        amount,
        paymentMethod,
        paymentDate,
        referenceNo,
        receiptUrl: body.receiptUrl || null,
        ocrExtractedJson: parsed ? JSON.stringify(parsed) : null,
        verificationStatus: 'PENDING_REVIEW',
      },
    });

    const schedule = buildAmortizationSchedule(periodStart, amount, months);
    for (const item of schedule) {
      await prisma.monthlyAmortization.create({
        data: {
          transactionId: txn.id,
          slotId: slot.id,
          yearMonth: item.yearMonth,
          amount: item.amount,
        },
      });
    }

    return NextResponse.json({ transaction: txn }, { status: 201 });
  } catch (error) {
    console.error('POST /api/pay/[token] error:', error);
    return NextResponse.json({ error: 'Failed to submit payment' }, { status: 500 });
  }
}
