import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';

function escapeCsv(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const tab = request.nextUrl.searchParams.get('tab') || 'all';
    const format = request.nextUrl.searchParams.get('format') || 'json';
    const year = request.nextUrl.searchParams.get('year') || '2026';

    const [slots, transactions, amortizations] = await Promise.all([
      prisma.memberSlot.findMany({ orderBy: { slotNumber: 'asc' } }),
      prisma.paymentTransaction.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.monthlyAmortization.findMany({
        where: { yearMonth: { startsWith: `${year}-` } },
      }),
    ]);

    if (format === 'csv') {
      let csv = '';
      if (tab === '当期拼车管理' || tab === 'current') {
        const headers = [
          'Slot #', 'Role', 'Nickname', 'Apple ID', 'WhatsApp', 'Xiaohongshu',
          'Join Date', 'Plan', 'Period Start', 'Period End', 'Amount Due (RM)',
          'Amount Paid (RM)', 'Status', 'Method', 'iCloud Used (GB)',
        ];
        csv += headers.join(',') + '\n';
        for (const s of slots) {
          csv +=
            [
              s.slotNumber, s.role, s.nickname, s.appleIdEmail, s.whatsapp,
              s.xiaohongshuId, s.joinDate, s.billingPlan, s.periodStart,
              s.periodEnd, s.amountDue, s.amountPaid, s.paymentStatus,
              s.paymentMethod, s.icloudUsedGb,
            ]
              .map(escapeCsv)
              .join(',') + '\n';
        }
      } else if (tab === '历史季度收款流水' || tab === 'ledger') {
        const headers = [
          'TXN ID', 'Member', 'Billing Cycle', 'Plan', 'Amount (RM)',
          'Method', 'Payment Date', 'Reference No', 'Verification Status',
        ];
        csv += headers.join(',') + '\n';
        for (const t of transactions) {
          csv +=
            [
              t.txnCode, t.memberName, t.billingCycle, t.billingPlan,
              t.amount, t.paymentMethod, t.paymentDate, t.referenceNo,
              t.verificationStatus,
            ]
              .map(escapeCsv)
              .join(',') + '\n';
        }
      } else {
        const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
        csv += ['Slot #', 'Nickname', ...months].join(',') + '\n';
        for (const s of slots) {
          const vals = months.map((ym) =>
            amortizations
              .filter((a) => a.slotId === s.id && a.yearMonth === ym)
              .reduce((sum, a) => sum + a.amount, 0)
              .toFixed(2)
          );
          csv += [s.slotNumber, escapeCsv(s.nickname), ...vals].join(',') + '\n';
        }
      }

      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="sharecar-my-${tab}-${year}.csv"`,
        },
      });
    }

    return NextResponse.json({
      sheets: {
        '当期拼车管理': slots,
        '历史季度收款流水': transactions,
        '月度收款统计': amortizations,
      },
    });
  } catch (error) {
    console.error('GET /api/export/sheets error:', error);
    return NextResponse.json({ error: 'Export failed' }, { status: 500 });
  }
}
