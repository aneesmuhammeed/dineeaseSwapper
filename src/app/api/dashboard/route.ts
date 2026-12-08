import { NextResponse } from 'next/server';
import { getUserDashboardSnapshot } from '@/lib/db';
import { getSessionUser } from '@/lib/session';

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const snapshot = await getUserDashboardSnapshot(session.userId);
  return NextResponse.json({
    user: { userId: session.userId, username: session.username },
    ...snapshot,
  });
}
