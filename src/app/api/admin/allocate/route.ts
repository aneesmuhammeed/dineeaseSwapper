import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/admin-auth';
import {
  adminAllocateNextFifo,
  adminAllocatePair,
  adminUnallocateMatch,
} from '@/lib/db';
import type { MealCategory } from '@/lib/types';

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    if (body.mode === 'fifo') {
      const mealType = body.mealType
        ? (String(body.mealType).toUpperCase() as MealCategory)
        : undefined;
      if (
        mealType &&
        mealType !== 'BREAKFAST' &&
        mealType !== 'LUNCH' &&
        mealType !== 'DINNER'
      ) {
        return NextResponse.json(
          { error: 'FIFO mealType must be BREAKFAST, LUNCH, or DINNER.' },
          { status: 400 }
        );
      }
      const result = await adminAllocateNextFifo(mealType);
      return NextResponse.json(result, { status: 201 });
    }

    const cancelledMealId = Number(body.cancelledMealId);
    const foodRequestId = Number(body.foodRequestId);
    if (!cancelledMealId || !foodRequestId) {
      return NextResponse.json(
        { error: 'Both cancelledMealId and foodRequestId are required.' },
        { status: 400 }
      );
    }

    const result = await adminAllocatePair({ cancelledMealId, foodRequestId });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Allocation failed';
    if (msg === 'NO_FIFO_PAIR_AVAILABLE') {
      return NextResponse.json(
        {
          error:
            'Need at least 1 pending cancelled order and 1 waiting request for this meal type.',
        },
        { status: 404 }
      );
    }
    if (msg === 'MEAL_NOT_AVAILABLE' || msg === 'REQUEST_NOT_WAITING') {
      return NextResponse.json(
        { error: 'Selected meal or request is no longer pending.' },
        { status: 409 }
      );
    }
    if (msg === 'MEAL_TYPE_MISMATCH') {
      return NextResponse.json(
        { error: 'Cancelled order and request must be the same meal type.' },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const matchId = Number(req.nextUrl.searchParams.get('id'));
  if (!matchId) {
    return NextResponse.json({ error: 'Valid match id is required.' }, { status: 400 });
  }

  const ok = await adminUnallocateMatch(matchId);
  if (!ok) {
    return NextResponse.json({ error: 'Match not found.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
