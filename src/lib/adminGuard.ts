import { NextRequest, NextResponse } from 'next/server';

export function isLocalAdminRequest(request: Request | NextRequest): boolean {
  const cfRay = request.headers.get('cf-ray');
  const cfIp = request.headers.get('cf-connecting-ip');
  const forwardedHost = request.headers.get('x-forwarded-host');

  // Any request proxied through Cloudflare Tunnel or an external host is NOT local admin
  if (cfRay || cfIp) {
    return false;
  }

  const host = (forwardedHost || request.headers.get('host') || '').toLowerCase();
  return (
    host === 'localhost' ||
    host.startsWith('localhost:') ||
    host === '127.0.0.1' ||
    host.startsWith('127.0.0.1:')
  );
}

export function requireLocalAdmin(request: Request | NextRequest): NextResponse | null {
  if (!isLocalAdminRequest(request)) {
    return NextResponse.json(
      { error: 'Read-only mode: edits are only allowed on the organiser Mac (localhost).' },
      { status: 403 }
    );
  }
  return null;
}
