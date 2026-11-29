import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';
import { BillingPlan, calculatePlanAmount } from '@/lib/billing';

export async function GET(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const settings = await prisma.appSettings.findUnique({ where: { id: 1 } });
    return NextResponse.json({ settings });
  } catch (error) {
    console.error('GET /api/settings error:', error);
    return NextResponse.json({ error: 'Failed to load settings' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const recalculateFuture = Boolean(body.recalculateFuture);

    const allowed = [
      'officialMonthlyFee',
      'totalSlots',
      'appleBillingDay',
      'collectionDueDay',
      'reminderDay1',
      'reminderDay2',
      'reminderDay3',
      'icloudTotalGb',
      'icloudSoftCapGb',
      'icloudWarnGb',
      'duitNowQrUrl',
      'tngQrUrl',
      'organizerName',
      'organizerWhatsapp',
      'houseRulesZh',
      'houseRulesEn',
      'googleSheetId',
      'googleSyncEnabled',
    ];

    const data: Record<string, unknown> = {};
    for (const key of allowed) {
      if (body[key] !== undefined) {
        data[key] = body[key];
      }
    }

    const updated = await prisma.appSettings.upsert({
      where: { id: 1 },
      update: data,
      create: { id: 1, ...data },
    });

    // Dynamic Price Hike Simulator: recalculate unpaid / future / organiser slot rates
    // without altering historical paid ledger entries.
    if (recalculateFuture || body.officialMonthlyFee !== undefined) {
      const slots = await prisma.memberSlot.findMany();
      for (const slot of slots) {
        if (
          slot.role !== 'OPEN' &&
          (slot.paymentStatus === 'PENDING' ||
            slot.paymentStatus === 'OVERDUE' ||
            slot.paymentStatus === 'ORGANISER')
        ) {
          const newDue = calculatePlanAmount(
            updated.officialMonthlyFee,
            (slot.billingPlan || 'MONTHLY') as BillingPlan,
            updated.totalSlots
          );
          await prisma.memberSlot.update({
            where: { id: slot.id },
            data: {
              amountDue: newDue,
              ...(slot.paymentStatus === 'ORGANISER' ? { amountPaid: newDue } : {}),
            },
          });
        }
      }
    }

    return NextResponse.json({ settings: updated });
  } catch (error) {
    console.error('PATCH /api/settings error:', error);
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
  }
}
