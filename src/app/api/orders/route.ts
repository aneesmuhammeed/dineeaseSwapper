import { NextResponse } from 'next/server';
import { fetchOrdersWithCookie, filterLatestDayOrders } from '@/lib/dineeas';
import { getSessionUser } from '@/lib/session';

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const orders = await fetchOrdersWithCookie(session.dineeasCookie);
    return NextResponse.json(filterLatestDayOrders(orders));
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'INVALID_CREDENTIALS') {
      return NextResponse.json(
        { error: 'DineEas session expired. Please sign in again.' },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { error: 'Failed to fetch orders from DineEas.' },
      { status: 502 }
    );
  }
}
