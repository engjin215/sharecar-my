import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '@/lib/prisma';
import { requireLocalAdmin } from '@/lib/adminGuard';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

function getUploadsDir() {
  const dir = path.join(process.cwd(), 'public', 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function removeExistingQrFiles(uploadsDir: string, prefix: string) {
  for (const ext of ['png', 'jpg', 'jpeg', 'webp']) {
    const candidate = path.join(uploadsDir, `${prefix}.${ext}`);
    if (fs.existsSync(candidate)) {
      fs.unlinkSync(candidate);
    }
  }
}

export async function POST(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const contentType = request.headers.get('content-type') || '';
    let qrType: 'duitnow' | 'tng' = 'duitnow';
    let buffer: Buffer;
    let ext = 'png';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const rawType = String(formData.get('type') || 'duitnow').toLowerCase();
      qrType = rawType === 'tng' ? 'tng' : 'duitnow';

      const file = formData.get('file');
      if (!file || !(file instanceof File)) {
        return NextResponse.json({ error: 'No image file provided' }, { status: 400 });
      }

      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: 'File size exceeds 5MB limit' },
          { status: 413 }
        );
      }

      const mappedExt = MIME_TO_EXT[file.type.toLowerCase()];
      if (!mappedExt) {
        return NextResponse.json(
          { error: 'Unsupported image format. Please upload PNG, JPG, or WEBP.' },
          { status: 400 }
        );
      }
      ext = mappedExt;
      buffer = Buffer.from(await file.arrayBuffer());
    } else {
      const body = await request.json();
      const rawType = String(body.type || 'duitnow').toLowerCase();
      qrType = rawType === 'tng' ? 'tng' : 'duitnow';
      const dataUrl = String(body.dataUrl || '');

      const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
        dataUrl.trim()
      );
      if (!match) {
        return NextResponse.json(
          { error: 'Invalid Base64 image data URL. Expected PNG, JPG, or WEBP.' },
          { status: 400 }
        );
      }

      ext = MIME_TO_EXT[match[1].toLowerCase()] || 'png';
      buffer = Buffer.from(match[2], 'base64');
      if (buffer.byteLength > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: 'Image size exceeds 5MB limit' },
          { status: 413 }
        );
      }
    }

    const uploadsDir = getUploadsDir();
    const prefix = qrType === 'tng' ? 'tng-qr' : 'duitnow-qr';
    removeExistingQrFiles(uploadsDir, prefix);

    const filename = `${prefix}.${ext}`;
    const filePath = path.join(uploadsDir, filename);
    fs.writeFileSync(filePath, buffer);

    const publicUrl = `/uploads/${filename}?v=${Date.now()}`;
    const updateField = qrType === 'tng' ? { tngQrUrl: publicUrl } : { duitNowQrUrl: publicUrl };

    const settings = await prisma.appSettings.upsert({
      where: { id: 1 },
      update: updateField,
      create: { id: 1, ...updateField },
    });

    return NextResponse.json({ ok: true, url: publicUrl, settings });
  } catch (error) {
    console.error('POST /api/settings/qr error:', error);
    return NextResponse.json({ error: 'Failed to upload QR image' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;
  try {
    const typeParam = request.nextUrl.searchParams.get('type') || 'duitnow';
    const qrType = typeParam.toLowerCase() === 'tng' ? 'tng' : 'duitnow';
    const prefix = qrType === 'tng' ? 'tng-qr' : 'duitnow-qr';

    const uploadsDir = getUploadsDir();
    removeExistingQrFiles(uploadsDir, prefix);

    const updateField = qrType === 'tng' ? { tngQrUrl: null } : { duitNowQrUrl: null };
    const settings = await prisma.appSettings.upsert({
      where: { id: 1 },
      update: updateField,
      create: { id: 1, ...updateField },
    });

    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    console.error('DELETE /api/settings/qr error:', error);
    return NextResponse.json({ error: 'Failed to remove QR image' }, { status: 500 });
  }
}
