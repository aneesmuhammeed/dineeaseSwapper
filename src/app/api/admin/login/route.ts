import { NextRequest, NextResponse } from 'next/server';
import {
  clearAdminCookie,
  setAdminCookie,
  verifyAdminPasscode,
} from '@/lib/admin-auth';

export async function POST(req: NextRequest) {
  const body = await req.json();
  const passcode = typeof body.passcode === 'string' ? body.passcode : '';
  if (!verifyAdminPasscode(passcode)) {
    return NextResponse.json({ error: 'Invalid admin passcode.' }, { status: 401 });
  }
  await setAdminCookie();
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  await clearAdminCookie();
  return NextResponse.json({ ok: true });
}
