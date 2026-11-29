import { NextRequest, NextResponse } from 'next/server';
import { execSync } from 'node:child_process';
import { requireLocalAdmin } from '@/lib/adminGuard';
import { buildFamilySite } from '../../../../scripts/build-family-site';

export async function POST(request: NextRequest) {
  const denied = requireLocalAdmin(request);
  if (denied) return denied;

  try {
    const built = await buildFamilySite(process.cwd());

    const remoteOut = execSync('git remote -v', { encoding: 'utf8' }).trim();
    if (!remoteOut) {
      return NextResponse.json({
        ok: true,
        pushed: false,
        built,
        message: 'Generated docs/ successfully. Add a GitHub remote first to auto-push.',
      });
    }

    execSync('git add docs/', { stdio: 'pipe' });
    const status = execSync('git status --porcelain docs/', { encoding: 'utf8' }).trim();
    if (status) {
      execSync('git commit -m "Update ShareCar MY family view"', { stdio: 'pipe' });
    }
    execSync('git pull --rebase --autostash origin main', { stdio: 'pipe' });
    execSync('git push origin main', { stdio: 'pipe' });

    return NextResponse.json({
      ok: true,
      pushed: true,
      built,
      message: 'Published & pushed docs/ to GitHub!',
    });
  } catch (error) {
    console.error('POST /api/publish error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to publish' },
      { status: 500 }
    );
  }
}
