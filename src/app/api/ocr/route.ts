import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';
import { parseReceiptText } from '@/lib/billing';

export async function POST(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const text = String(body.text || '');
    const fileName = String(body.fileName || '');

    // Combine text & filename hints for deterministic parsing
    const combinedText = [text, fileName].filter(Boolean).join('\n');
    const parsed = parseReceiptText(combinedText);

    // Auto-match against member slots (prefer PENDING / OVERDUE slots with matching amountDue)
    const slots = await prisma.memberSlot.findMany({
      where: { role: { not: 'OPEN' } },
      orderBy: { slotNumber: 'asc' },
    });

    let matchedSlot = null;
    if (parsed.amount !== null) {
      // Exact amount match on PENDING/OVERDUE first
      matchedSlot =
        slots.find(
          (s) =>
            (s.paymentStatus === 'PENDING' || s.paymentStatus === 'OVERDUE') &&
            Math.abs(s.amountDue - parsed.amount!) < 0.05
        ) ||
        slots.find((s) => Math.abs(s.amountDue - parsed.amount!) < 0.05) ||
        null;
    }

    // Fallback: match by member nickname in OCR text
    if (!matchedSlot && combinedText) {
      const lower = combinedText.toLowerCase();
      matchedSlot =
        slots.find(
          (s) => s.nickname && lower.includes(s.nickname.toLowerCase())
        ) || null;
    }

    return NextResponse.json({
      parsed,
      matchedSlot: matchedSlot
        ? {
            id: matchedSlot.id,
            slotNumber: matchedSlot.slotNumber,
            nickname: matchedSlot.nickname,
            amountDue: matchedSlot.amountDue,
            billingPlan: matchedSlot.billingPlan,
          }
        : null,
    });
  } catch (error) {
    console.error('POST /api/ocr error:', error);
    return NextResponse.json({ error: 'Failed to parse receipt' }, { status: 500 });
  }
}
