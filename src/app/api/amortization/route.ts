import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';
import { roundRM } from '@/lib/billing';

export async function GET(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const yearParam = request.nextUrl.searchParams.get('year') || '2026';
    const year = /^\d{4}$/.test(yearParam) ? yearParam : '2026';

    const months = Array.from({ length: 12 }, (_, idx) => {
      return `${year}-${String(idx + 1).padStart(2, '0')}`;
    });

    const [settings, slots, amortizations] = await Promise.all([
      prisma.appSettings.findUnique({ where: { id: 1 } }),
      prisma.memberSlot.findMany({ orderBy: { slotNumber: 'asc' } }),
      prisma.monthlyAmortization.findMany({
        where: {
          yearMonth: { startsWith: `${year}-` },
          transaction: {
            verificationStatus: { not: 'ANOMALY' },
          },
        },
      }),
    ]);

    const officialMonthlyFee = settings?.officialMonthlyFee ?? 84.9;

    // Matrix: slotNumber -> { yearMonth -> amount }
    const rows = slots.map((slot) => {
      const monthly: Record<string, number> = {};
      for (const ym of months) {
        monthly[ym] = 0;
      }
      for (const a of amortizations) {
        if (a.slotId === slot.id && monthly[a.yearMonth] !== undefined) {
          monthly[a.yearMonth] = roundRM(monthly[a.yearMonth] + a.amount);
        }
      }
      const rowTotal = roundRM(Object.values(monthly).reduce((s, v) => s + v, 0));
      return {
        slotId: slot.id,
        slotNumber: slot.slotNumber,
        nickname: slot.nickname,
        role: slot.role,
        monthly,
        rowTotal,
      };
    });

    const monthlyCollected: Record<string, number> = {};
    const monthlySubsidy: Record<string, number> = {};
    for (const ym of months) {
      const sum = roundRM(rows.reduce((acc, r) => acc + (r.monthly[ym] || 0), 0));
      monthlyCollected[ym] = sum;
      monthlySubsidy[ym] = roundRM(Math.max(0, officialMonthlyFee - sum));
    }

    const annualOfficialTotal = roundRM(officialMonthlyFee * 12);
    const annualCollectedTotal = roundRM(
      Object.values(monthlyCollected).reduce((s, v) => s + v, 0)
    );
    const annualSubsidyTotal = roundRM(
      Object.values(monthlySubsidy).reduce((s, v) => s + v, 0)
    );

    return NextResponse.json({
      year,
      months,
      officialMonthlyFee,
      rows,
      monthlyCollected,
      monthlySubsidy,
      totals: {
        annualOfficialTotal,
        annualCollectedTotal,
        annualSubsidyTotal,
      },
    });
  } catch (error) {
    console.error('GET /api/amortization error:', error);
    return NextResponse.json({ error: 'Failed to load amortization matrix' }, { status: 500 });
  }
}
