import { NextRequest, NextResponse } from 'next/server';
import { offerCancelledMeal, withdrawCancelledMeal } from '@/lib/db';
import { getSessionUser } from '@/lib/session';
import type { MealCategory } from '@/lib/types';

export async function POST(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const orderId = String(body.orderId || '').trim();
    const productName = String(body.productName || '').trim();
    const category = String(body.category || '').toUpperCase() as MealCategory;
    const deliveryDate = String(body.deliveryDate || '').trim();

    if (!orderId || !productName || !deliveryDate) {
      return NextResponse.json(
        { error: 'orderId, productName, and deliveryDate are required.' },
        { status: 400 }
      );
    }

    if (!['BREAKFAST', 'LUNCH', 'DINNER'].includes(category)) {
      return NextResponse.json(
        { error: 'category must be BREAKFAST, LUNCH, or DINNER.' },
        { status: 400 }
      );
    }

    const result = await offerCancelledMeal({
      orderId,
      productName,
      category,
      deliveryDate,
      userId: session.userId,
      username: session.username,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to offer meal';
    if (message === 'ORDER_ALREADY_OFFERED') {
      return NextResponse.json(
        { error: 'This Order ID is already listed for cancellation.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const mealId = Number(req.nextUrl.searchParams.get('id'));
  if (!mealId) {
    return NextResponse.json({ error: 'Valid meal id is required.' }, { status: 400 });
  }

  const ok = await withdrawCancelledMeal(mealId, session.userId);
  if (!ok) {
    return NextResponse.json(
      { error: 'Could not withdraw meal (already matched or not found).' },
      { status: 404 }
    );
  }
  return NextResponse.json({ ok: true });
}
