import { NextRequest, NextResponse } from 'next/server';
import { cancelFoodRequest, createFoodRequest } from '@/lib/db';
import { getSessionUser } from '@/lib/session';
import type { RequestMealCategory } from '@/lib/types';

export async function POST(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const mealType = String(body.mealType || '').toUpperCase() as RequestMealCategory;
    const deliveryDate =
      String(body.deliveryDate || '').trim() || new Date().toISOString().slice(0, 10);

    if (
      mealType !== 'BREAKFAST' &&
      mealType !== 'LUNCH' &&
      mealType !== 'DINNER'
    ) {
      return NextResponse.json(
        { error: 'Meal type must be BREAKFAST, LUNCH, or DINNER.' },
        { status: 400 }
      );
    }

    const result = await createFoodRequest({
      mealType,
      deliveryDate,
      userId: session.userId,
      username: session.username,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create request';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const reqId = Number(req.nextUrl.searchParams.get('id'));
  if (!reqId) {
    return NextResponse.json({ error: 'Valid request id is required.' }, { status: 400 });
  }

  const ok = await cancelFoodRequest(reqId, session.userId);
  if (!ok) {
    return NextResponse.json(
      { error: 'Could not cancel request (already matched or not found).' },
      { status: 404 }
    );
  }
  return NextResponse.json({ ok: true });
}
