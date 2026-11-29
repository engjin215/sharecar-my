import { NextRequest, NextResponse } from 'next/server';
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';
import { IcloudMatchResult, parseIcloudStorageText } from '@/lib/billing';
import { buildFamilySite } from '../../../../../scripts/build-family-site';

function runMacOcr(imagePath: string): string {
  const binPath = path.join(process.cwd(), 'scripts', 'mac-ocr');
  if (fs.existsSync(binPath)) {
    return execFileSync(binPath, [imagePath], { encoding: 'utf8' });
  }
  const swiftPath = path.join(process.cwd(), 'scripts', 'mac-ocr.swift');
  return execFileSync('swift', [swiftPath, imagePath], { encoding: 'utf8' });
}

export async function POST(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;

  let tempImagePath: string | null = null;
  try {
    const contentType = request.headers.get('content-type') || '';
    let rawText = '';
    let cycleMonthParam: string | null = null;
    let shouldPublish = true;
    let updatesParam: unknown = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      cycleMonthParam = formData.get('cycleMonth') ? String(formData.get('cycleMonth')) : null;
      shouldPublish = formData.get('publish') !== 'false';
      const formText = formData.get('text') ? String(formData.get('text')) : '';

      if (file && file instanceof File) {
        const ext = file.type.includes('png') ? 'png' : file.type.includes('webp') ? 'webp' : 'jpg';
        tempImagePath = path.join(os.tmpdir(), `sharecar-icloud-ocr-${Date.now()}.${ext}`);
        fs.writeFileSync(tempImagePath, Buffer.from(await file.arrayBuffer()));
        rawText = runMacOcr(tempImagePath);
      } else {
        rawText = formText;
      }
    } else {
      const body = await request.json();
      rawText = typeof body.text === 'string' ? body.text : '';
      cycleMonthParam = typeof body.cycleMonth === 'string' ? body.cycleMonth : null;
      shouldPublish = body.publish !== false;
      updatesParam = body.updates;
    }

    const [slots, latestSnap] = await Promise.all([
      prisma.memberSlot.findMany({ orderBy: { slotNumber: 'asc' } }),
      prisma.monthlyCycleSnapshot.findFirst({
        orderBy: { cycleMonth: 'desc' },
        select: { cycleMonth: true },
      }),
    ]);

    const targetCycle =
      cycleMonthParam && /^\d{4}-\d{2}$/.test(cycleMonthParam)
        ? cycleMonthParam
        : latestSnap?.cycleMonth || slots[0]?.periodStart || new Date().toISOString().slice(0, 7);

    let matches: IcloudMatchResult[] = [];

    if (rawText.trim()) {
      matches = parseIcloudStorageText(rawText, slots);
    } else if (Array.isArray(updatesParam)) {
      for (const item of updatesParam) {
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
        {
          error: 'No matching member iCloud storage entries found.',
          extractedText: rawText || undefined,
        },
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
      extractedText: rawText,
      published,
      message: publishMessage,
    });
  } catch (error) {
    console.error('POST /api/slots/icloud error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to sync iCloud usage' },
      { status: 500 }
    );
  } finally {
    if (tempImagePath && fs.existsSync(tempImagePath)) {
      fs.unlinkSync(tempImagePath);
    }
  }
}
