import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';
import { addMonthsToYearMonth } from '@/lib/billing';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const txnId = Number(id);
    if (Number.isNaN(txnId)) {
      return NextResponse.json({ error: 'Invalid transaction ID' }, { status: 400 });
    }

    const body = await request.json();
    const existing = await prisma.paymentTransaction.findUnique({
      where: { id: txnId },
      include: { slot: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
    }

    const verificationStatus = body.verificationStatus ?? existing.verificationStatus;
    const updated = await prisma.paymentTransaction.update({
      where: { id: txnId },
      data: {
        verificationStatus,
        referenceNo: body.referenceNo !== undefined ? body.referenceNo : existing.referenceNo,
        amount: body.amount !== undefined ? Number(body.amount) : existing.amount,
      },
    });

    if (verificationStatus === 'VERIFIED' && existing.slot) {
      const settings = await prisma.appSettings.findUnique({ where: { id: 1 } });
      const dueDay = String(settings?.collectionDueDay ?? 15).padStart(2, '0');
      const nextMonth = addMonthsToYearMonth(existing.periodEnd, 1);

      await prisma.memberSlot.update({
        where: { id: existing.slotId },
        data: {
          amountPaid: updated.amount,
          paymentStatus: existing.slot.role === 'ORGANISER' ? 'ORGANISER' : 'PAID',
          paymentMethod: existing.paymentMethod,
          periodStart: existing.periodStart,
          periodEnd: existing.periodEnd,
          nextDueDate: `${nextMonth}-${dueDay}`,
        },
      });
    }

    return NextResponse.json({ transaction: updated });
  } catch (error) {
    console.error('PATCH /api/transactions/[id] error:', error);
    return NextResponse.json({ error: 'Failed to update transaction' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const txnId = Number(id);
    if (Number.isNaN(txnId)) {
      return NextResponse.json({ error: 'Invalid transaction ID' }, { status: 400 });
    }

    await prisma.paymentTransaction.delete({ where: { id: txnId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/transactions/[id] error:', error);
    return NextResponse.json({ error: 'Failed to delete transaction' }, { status: 500 });
  }
}
