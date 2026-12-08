import crypto from 'crypto';
import { cookies } from 'next/headers';

const ADMIN_COOKIE = 'dineeas_admin_session';
const SECRET = process.env.SESSION_SECRET || 'dineeas-swap-dev-secret-change-in-prod';
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || 'admin123';

function sign(val: string): string {
  return crypto.createHmac('sha256', SECRET).update(val).digest('base64url');
}

export function verifyAdminPasscode(passcode: string): boolean {
  return passcode === ADMIN_PASSCODE;
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE)?.value;
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expected = sign(payload);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  return payload === 'admin';
}

export async function setAdminCookie(): Promise<void> {
  const store = await cookies();
  const token = `admin.${sign('admin')}`;
  store.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
}

export async function clearAdminCookie(): Promise<void> {
  const store = await cookies();
  store.delete(ADMIN_COOKIE);
}
