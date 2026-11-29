import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isLocalAdminRequest } from '@/lib/adminGuard';
import {
  calculatePerSeatMonthlyRate,
  calculateRemainingIcloudGb,
  getIcloudStatus,
} from '@/lib/billing';

export async function GET(request: NextRequest) {
  try {
    const requestedCycle = request.nextUrl.searchParams.get('cycle');

    const [settings, baseSlots, cycleRows] = await Promise.all([
      prisma.appSettings.findUnique({ where: { id: 1 } }),
      prisma.memberSlot.findMany({ orderBy: { slotNumber: 'asc' } }),
      prisma.monthlyCycleSnapshot.findMany({
        select: { cycleMonth: true },
        distinct: ['cycleMonth'],
        orderBy: { cycleMonth: 'asc' },
      }),
    ]);

    const appSettings = settings ?? {
      id: 1,
      officialMonthlyFee: 84.9,
      totalSlots: 6,
      appleBillingDay: 24,
      collectionDueDay: 15,
      reminderDay1: 12,
      reminderDay2: 15,
      reminderDay3: 18,
      icloudTotalGb: 2048,
      icloudSoftCapGb: 333,
      icloudWarnGb: 300,
    };

    const availableCycles = cycleRows.map((c) => c.cycleMonth);
    const defaultCycle =
      availableCycles[availableCycles.length - 1] ||
      baseSlots[0]?.periodStart ||
      new Date().toISOString().slice(0, 7);

    const activeCycle =
      requestedCycle && availableCycles.includes(requestedCycle)
        ? requestedCycle
        : defaultCycle;

    if (availableCycles.length === 0) {
      availableCycles.push(activeCycle);
    }

    const snapshots = await prisma.monthlyCycleSnapshot.findMany({
      where: { cycleMonth: activeCycle },
      orderBy: { slotNumber: 'asc' },
    });

    const snapshotBySlotId = new Map(snapshots.map((sn) => [sn.slotId, sn]));

    const perSeatRate = calculatePerSeatMonthlyRate(
      appSettings.officialMonthlyFee,
      appSettings.totalSlots
    );

    const enrichedSlots = baseSlots.map((slot) => {
      const snap = snapshotBySlotId.get(slot.id);
      const merged = snap
        ? {
            ...slot,
            role: snap.role,
            nickname: snap.nickname,
            appleIdEmail: snap.appleIdEmail,
            whatsapp: snap.whatsapp,
            xiaohongshuId: snap.xiaohongshuId,
            joinDate: snap.joinDate,
            billingPlan: snap.billingPlan,
            periodStart: snap.periodStart,
            periodEnd: snap.periodEnd,
            nextDueDate: snap.nextDueDate,
            amountDue: snap.amountDue,
            amountPaid: snap.amountPaid,
            paymentStatus: snap.paymentStatus,
            paymentMethod: snap.paymentMethod,
            icloudUsedGb: snap.icloudUsedGb,
          }
        : slot;

      return {
        ...merged,
        remainingIcloudGb: calculateRemainingIcloudGb(
          merged.icloudUsedGb,
          appSettings.icloudSoftCapGb
        ),
        icloudStatus: getIcloudStatus(
          merged.icloudUsedGb,
          appSettings.icloudWarnGb,
          appSettings.icloudSoftCapGb
        ),
      };
    });

    const occupiedSlots = enrichedSlots.filter((s) => s.role !== 'OPEN').length;
    const availableSlots = Math.max(0, appSettings.totalSlots - occupiedSlots);
    const totalReceivable = enrichedSlots
      .filter((s) => s.role === 'MEMBER')
      .reduce((sum, s) => sum + s.amountDue, 0);
    const totalCollected = enrichedSlots
      .filter((s) => s.role === 'MEMBER')
      .reduce((sum, s) => sum + s.amountPaid, 0);
    const totalPending = Math.max(
      0,
      Math.round((totalReceivable - totalCollected) * 100) / 100
    );
    const totalIcloudUsedGb =
      Math.round(enrichedSlots.reduce((sum, s) => sum + s.icloudUsedGb, 0) * 10) / 10;

    return NextResponse.json({
      isAdmin: isLocalAdminRequest(request),
      settings: appSettings,
      perSeatRate,
      activeCycle,
      availableCycles,
      slots: enrichedSlots,
      kpis: {
        occupiedSlots,
        availableSlots,
        totalReceivable: Math.round(totalReceivable * 100) / 100,
        totalCollected: Math.round(totalCollected * 100) / 100,
        totalPending,
        totalIcloudUsedGb,
      },
    });
  } catch (error) {
    console.error('GET /api/slots error:', error);
    return NextResponse.json({ error: 'Failed to load slots' }, { status: 500 });
  }
}
