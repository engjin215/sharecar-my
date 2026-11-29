import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';
import {
  BillingPlan,
  PLAN_MONTHS,
  calculatePlanAmount,
  calculateProratedAmount,
  computePeriodEnd,
} from '@/lib/billing';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const slotId = Number(id);
    if (Number.isNaN(slotId)) {
      return NextResponse.json({ error: 'Invalid slot ID' }, { status: 400 });
    }

    const body = await request.json();
    const cycleMonth = typeof body.cycleMonth === 'string' ? body.cycleMonth : null;

    const [existing, existingSnap, latestSnap] = await Promise.all([
      prisma.memberSlot.findUnique({ where: { id: slotId } }),
      cycleMonth
        ? prisma.monthlyCycleSnapshot.findUnique({
            where: { cycleMonth_slotId: { cycleMonth, slotId } },
          })
        : Promise.resolve(null),
      prisma.monthlyCycleSnapshot.findFirst({
        orderBy: { cycleMonth: 'desc' },
        select: { cycleMonth: true },
      }),
    ]);
    if (!existing) {
      return NextResponse.json({ error: 'Slot not found' }, { status: 404 });
    }

    const source = existingSnap ?? existing;
    const settings = await prisma.appSettings.findUnique({ where: { id: 1 } });
    const officialFee = settings?.officialMonthlyFee ?? 84.9;
    const totalSlots = settings?.totalSlots ?? 6;

    const updateData: Record<string, unknown> = {};
    const allowedFields = [
      'role',
      'nickname',
      'appleIdEmail',
      'whatsapp',
      'xiaohongshuId',
      'joinDate',
      'billingPlan',
      'periodStart',
      'periodEnd',
      'nextDueDate',
      'amountDue',
      'amountPaid',
      'paymentStatus',
      'paymentMethod',
      'icloudUsedGb',
      'notes',
    ];

    for (const key of allowedFields) {
      if (body[key] !== undefined) {
        updateData[key] = body[key];
      }
    }

    // If billingPlan or periodStart changed, recalculate amountDue & periodEnd
    if ((body.billingPlan || body.periodStart) && source.role !== 'OPEN') {
      const plan = (body.billingPlan || source.billingPlan) as BillingPlan;
      const start = (body.periodStart ?? source.periodStart) as string | null;
      if (start && /^\d{4}-\d{2}$/.test(start)) {
        updateData.periodEnd = computePeriodEnd(start, PLAN_MONTHS[plan] ?? 1);
      }
      if (body.billingPlan && body.amountDue === undefined) {
        const newAmountDue = calculatePlanAmount(officialFee, plan, totalSlots);
        updateData.amountDue = newAmountDue;
        if (
          source.role === 'ORGANISER' ||
          source.paymentStatus === 'ORGANISER' ||
          source.paymentStatus === 'PAID'
        ) {
          updateData.amountPaid = newAmountDue;
        }
      }
    }

    // If paymentStatus is changed inline, keep amountPaid consistent
    if (body.paymentStatus && body.amountPaid === undefined && source.role === 'MEMBER') {
      const targetDue = Number(updateData.amountDue ?? source.amountDue ?? 0);
      if (body.paymentStatus === 'PAID') {
        updateData.amountPaid = targetDue;
      } else if (body.paymentStatus === 'PENDING' || body.paymentStatus === 'OVERDUE') {
        updateData.amountPaid = 0;
      }
    }

    // Update snapshot if cycleMonth is provided
    if (cycleMonth) {
      const snapUpdate = { ...updateData };
      delete snapUpdate.notes;
      if (existingSnap) {
        await prisma.monthlyCycleSnapshot.update({
          where: { cycleMonth_slotId: { cycleMonth, slotId } },
          data: snapUpdate,
        });
      }
    }

    // Also update MemberSlot if no cycleMonth specified OR if editing the latest cycle
    const isLatestCycle = !cycleMonth || !latestSnap || cycleMonth >= latestSnap.cycleMonth;
    const updated = isLatestCycle
      ? await prisma.memberSlot.update({
          where: { id: slotId },
          data: updateData,
        })
      : existing;

    return NextResponse.json({ slot: updated });
  } catch (error) {
    console.error('PATCH /api/slots/[id] error:', error);
    return NextResponse.json({ error: 'Failed to update slot' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const slotId = Number(id);
    if (Number.isNaN(slotId)) {
      return NextResponse.json({ error: 'Invalid slot ID' }, { status: 400 });
    }

    const body = await request.json();
    const { action } = body;
    const existing = await prisma.memberSlot.findUnique({ where: { id: slotId } });
    if (!existing) {
      return NextResponse.json({ error: 'Slot not found' }, { status: 404 });
    }

    const settings = await prisma.appSettings.findUnique({ where: { id: 1 } });
    const officialFee = settings?.officialMonthlyFee ?? 84.9;
    const totalSlots = settings?.totalSlots ?? 6;

    if (action === 'onboard') {
      const plan = (body.billingPlan || 'MONTHLY') as BillingPlan;
      const joinDate = body.joinDate || new Date().toISOString().slice(0, 10);
      const periodStart = body.periodStart || joinDate.slice(0, 7);
      const periodEnd = computePeriodEnd(periodStart, PLAN_MONTHS[plan] ?? 1);
      const useProrated = Boolean(body.prorated);
      const amountDue = useProrated
        ? calculateProratedAmount(officialFee, joinDate, totalSlots)
        : calculatePlanAmount(officialFee, plan, totalSlots);

      const dueDay = String(settings?.collectionDueDay ?? 15).padStart(2, '0');
      const nextDueDate = `${periodStart}-${dueDay}`;

      const updated = await prisma.memberSlot.update({
        where: { id: slotId },
        data: {
          role: 'MEMBER',
          nickname: body.nickname || 'New Member',
          appleIdEmail: body.appleIdEmail || null,
          whatsapp: body.whatsapp || null,
          xiaohongshuId: body.xiaohongshuId || null,
          joinDate,
          billingPlan: plan,
          periodStart,
          periodEnd,
          nextDueDate,
          amountDue,
          amountPaid: 0,
          paymentStatus: 'PENDING',
          paymentMethod: body.paymentMethod || 'DuitNow QR',
          icloudUsedGb: Number(body.icloudUsedGb ?? 0),
          notes: body.notes || null,
        },
      });
      return NextResponse.json({ slot: updated });
    }

    if (action === 'transfer') {
      // Replace / Transfer slot: keep billing cycle, periodStart, periodEnd, nextDueDate, amountDue, amountPaid, paymentStatus
      const transferNote = `Transferred from ${existing.nickname} (${existing.appleIdEmail || 'N/A'}) on ${new Date().toISOString().slice(0, 10)}`;
      const updated = await prisma.memberSlot.update({
        where: { id: slotId },
        data: {
          nickname: body.nickname || existing.nickname,
          appleIdEmail: body.appleIdEmail || null,
          whatsapp: body.whatsapp || null,
          xiaohongshuId: body.xiaohongshuId || null,
          icloudUsedGb: 0,
          notes: body.notes ? `${body.notes} | ${transferNote}` : transferNote,
        },
      });
      return NextResponse.json({ slot: updated });
    }

    if (action === 'vacate') {
      const updated = await prisma.memberSlot.update({
        where: { id: slotId },
        data: {
          role: 'OPEN',
          nickname: 'Empty Slot',
          appleIdEmail: null,
          whatsapp: null,
          xiaohongshuId: null,
          joinDate: null,
          billingPlan: 'MONTHLY',
          periodStart: null,
          periodEnd: null,
          nextDueDate: null,
          amountDue: 0,
          amountPaid: 0,
          paymentStatus: 'OPEN',
          paymentMethod: null,
          icloudUsedGb: 0,
          notes: null,
        },
      });
      return NextResponse.json({ slot: updated });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/slots/[id] error:', error);
    return NextResponse.json({ error: 'Failed to perform slot action' }, { status: 500 });
  }
}
