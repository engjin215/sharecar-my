import { NextRequest, NextResponse } from 'next/server';
import { execSync } from 'node:child_process';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';
import { IcloudMatchResult, parseIcloudStorageText } from '@/lib/billing';
import { buildFamilySite } from '../../../../../scripts/build-family-site';

export async function POST(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;

  try {
    const body = await request.json();
    const shouldPublish = body.publish !== false;

    const [slots, latestSnap] = await Promise.all([
      prisma.memberSlot.findMany({ orderBy: { slotNumber: 'asc' } }),
      prisma.monthlyCycleSnapshot.findFirst({
        orderBy: { cycleMonth: 'desc' },
        select: { cycleMonth: true },
      }),
    ]);

    const targetCycle =
      typeof body.cycleMonth === 'string' && /^\d{4}-\d{2}$/.test(body.cycleMonth)
        ? body.cycleMonth
        : latestSnap?.cycleMonth || slots[0]?.periodStart || new Date().toISOString().slice(0, 7);

    let matches: IcloudMatchResult[] = [];

    if (typeof body.text === 'string' && body.text.trim()) {
      matches = parseIcloudStorageText(body.text, slots);
    } else if (Array.isArray(body.updates)) {
      for (const item of body.updates) {
        const gb = Number(item.icloudUsedGb);
        if (Number.isNaN(gb)) continue;
        const slot = slots.find(
          (s) =>
            (item.slotNumber && s.slotNumber === Number(item.slotNumber)) ||
            (item.nickname &&
              s.nickname.toLowerCase() === String(item.nickname).toLowerCase())
        );
        if (slot) {
          matches.push({
            slotId: slot.id,
            slotNumber: slot.slotNumber,
            nickname: slot.nickname,
            icloudUsedGb: Math.round(gb * 10) / 10,
          });
        }
      }
    }

    if (matches.length === 0) {
      return NextResponse.json(
        { error: 'No matching member iCloud storage entries found in text.' },
        { status: 400 }
      );
    }

    const isLatestCycle = !latestSnap || targetCycle >= latestSnap.cycleMonth;

    for (const m of matches) {
      await prisma.monthlyCycleSnapshot.updateMany({
        where: { cycleMonth: targetCycle, slotId: m.slotId },
        data: { icloudUsedGb: m.icloudUsedGb },
      });
      if (isLatestCycle) {
        await prisma.memberSlot.update({
          where: { id: m.slotId },
          data: { icloudUsedGb: m.icloudUsedGb },
        });
      }
    }

    let published = false;
    let publishMessage = 'Updated local dashboard.';

    if (shouldPublish) {
      await buildFamilySite(process.cwd());
      const remoteOut = execSync('git remote -v', { encoding: 'utf8' }).trim();
      if (remoteOut) {
        execSync('git add docs/', { stdio: 'pipe' });
        const status = execSync('git status --porcelain docs/', { encoding: 'utf8' }).trim();
        if (status) {
          execSync('git commit -m "Sync iCloud storage usage"', { stdio: 'pipe' });
        }
        execSync('git pull --rebase --autostash origin main', { stdio: 'pipe' });
        execSync('git push origin main', { stdio: 'pipe' });
        published = true;
        publishMessage = 'Updated local dashboard & pushed to GitHub Pages!';
      }
    }

    return NextResponse.json({
      ok: true,
      cycleMonth: targetCycle,
      updatedCount: matches.length,
      matches,
      published,
      message: publishMessage,
    });
  } catch (error) {
    console.error('POST /api/slots/icloud error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to sync iCloud usage' },
      { status: 500 }
    );
  }
}
