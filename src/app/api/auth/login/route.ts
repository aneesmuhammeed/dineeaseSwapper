import { NextRequest, NextResponse } from 'next/server';
import { loginAndFetchOrders, filterLatestDayOrders } from '@/lib/dineeas';
import { upsertUser } from '@/lib/db';
import { setSessionCookie } from '@/lib/session';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password) {
      return NextResponse.json(
        { error: 'DineEas username and password are required.' },
        { status: 400 }
      );
    }

    const { cookie, orders } = await loginAndFetchOrders(username, password);
    const user = await upsertUser(username);

    await setSessionCookie({
      userId: user.id,
      username: user.username,
      dineeasCookie: cookie,
    });

    const filtered = filterLatestDayOrders(orders);
    return NextResponse.json({
      user: { userId: user.id, username: user.username },
      ...filtered,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed';
    if (message === 'INVALID_CREDENTIALS') {
      return NextResponse.json(
        { error: 'Invalid DineEas username or password.' },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { error: 'Could not connect to DineEas. Please try again.' },
      { status: 502 }
    );
  }
}
