import { getSupabase } from './supabase';
import type {
  CancelledMealRecord,
  FoodRequestRecord,
  MealCategory,
  MealMatchRecord,
  RequestMealCategory,
} from './types';

function throwIfError(error: { message: string } | null) {
  if (error) {
    throw new Error(error.message);
  }
}

export async function upsertUser(
  username: string
): Promise<{ id: number; username: string }> {
  const sb = getSupabase();
  const normalized = username.trim().toLowerCase();

  const { data: existing, error: selErr } = await sb
    .from('users')
    .select('id, username')
    .eq('username', normalized)
    .maybeSingle();
  throwIfError(selErr);
  if (existing) return existing as { id: number; username: string };

  const { data: inserted, error: insErr } = await sb
    .from('users')
    .insert({ username: normalized })
    .select('id, username')
    .single();
  throwIfError(insErr);
  return inserted as { id: number; username: string };
}

/**
 * Adds a cancelled meal to the Cancelled Orders list (pending admin allocation).
 */
export async function offerCancelledMeal(input: {
  orderId: string;
  productName: string;
  category: MealCategory;
  deliveryDate: string;
  userId: number;
  username: string;
}): Promise<{ cancelledMeal: CancelledMealRecord }> {
  const sb = getSupabase();

  const { data: existing, error: selErr } = await sb
    .from('cancelled_meals')
    .select('*')
    .eq('order_id', input.orderId)
    .maybeSingle();
  throwIfError(selErr);

  if (existing && existing.status !== 'WITHDRAWN') {
    throw new Error('ORDER_ALREADY_OFFERED');
  }

  if (existing && existing.status === 'WITHDRAWN') {
    const { data: updated, error: updErr } = await sb
      .from('cancelled_meals')
      .update({
        status: 'AVAILABLE',
        product_name: input.productName,
        category: input.category,
        delivery_date: input.deliveryDate,
        offered_by_user_id: input.userId,
        offered_by_username: input.username,
        created_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select('*')
      .single();
    throwIfError(updErr);
    return { cancelledMeal: updated as CancelledMealRecord };
  }

  const { data: inserted, error: insErr } = await sb
    .from('cancelled_meals')
    .insert({
      order_id: input.orderId,
      product_name: input.productName,
      category: input.category,
      delivery_date: input.deliveryDate,
      offered_by_user_id: input.userId,
      offered_by_username: input.username,
      status: 'AVAILABLE',
    })
    .select('*')
    .single();
  throwIfError(insErr);

  return { cancelledMeal: inserted as CancelledMealRecord };
}

/**
 * Adds a Lunch/Dinner request to the Food Requests list (pending admin allocation).
 */
export async function createFoodRequest(input: {
  mealType: RequestMealCategory;
  deliveryDate: string;
  userId: number;
  username: string;
}): Promise<{ request: FoodRequestRecord }> {
  if (input.mealType !== 'LUNCH' && input.mealType !== 'DINNER') {
    throw new Error('ONLY_LUNCH_OR_DINNER_ALLOWED');
  }

  const sb = getSupabase();
  const { data: inserted, error } = await sb
    .from('food_requests')
    .insert({
      meal_type: input.mealType,
      delivery_date: input.deliveryDate,
      requested_by_user_id: input.userId,
      requested_by_username: input.username,
      status: 'WAITING',
    })
    .select('*')
    .single();
  throwIfError(error);

  return { request: inserted as FoodRequestRecord };
}

export async function withdrawCancelledMeal(
  mealId: number,
  userId: number
): Promise<boolean> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('cancelled_meals')
    .update({ status: 'WITHDRAWN' })
    .eq('id', mealId)
    .eq('offered_by_user_id', userId)
    .eq('status', 'AVAILABLE')
    .select('id');
  throwIfError(error);
  return (data?.length ?? 0) > 0;
}

export async function cancelFoodRequest(
  requestId: number,
  userId: number
): Promise<boolean> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('food_requests')
    .update({ status: 'CANCELLED' })
    .eq('id', requestId)
    .eq('requested_by_user_id', userId)
    .eq('status', 'WAITING')
    .select('id');
  throwIfError(error);
  return (data?.length ?? 0) > 0;
}

export async function getUserDashboardSnapshot(userId: number) {
  const sb = getSupabase();

  const [offersRes, reqsRes, matchesRes, cancelledCntRes, reqCntRes] =
    await Promise.all([
      sb
        .from('cancelled_meals')
        .select('*')
        .eq('offered_by_user_id', userId)
        .neq('status', 'WITHDRAWN')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false }),
      sb
        .from('food_requests')
        .select('*')
        .eq('requested_by_user_id', userId)
        .neq('status', 'CANCELLED')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false }),
      sb
        .from('meal_matches')
        .select('*')
        .or(`canceller_user_id.eq.${userId},requestor_user_id.eq.${userId}`)
        .order('matched_at', { ascending: false })
        .order('id', { ascending: false }),
      sb
        .from('cancelled_meals')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'AVAILABLE'),
      sb
        .from('food_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'WAITING'),
    ]);

  throwIfError(offersRes.error);
  throwIfError(reqsRes.error);
  throwIfError(matchesRes.error);
  throwIfError(cancelledCntRes.error);
  throwIfError(reqCntRes.error);

  return {
    myOffers: (offersRes.data ?? []) as CancelledMealRecord[],
    myRequests: (reqsRes.data ?? []) as FoodRequestRecord[],
    myMatches: (matchesRes.data ?? []) as MealMatchRecord[],
    pendingCancelledCount: cancelledCntRes.count ?? 0,
    pendingRequestCount: reqCntRes.count ?? 0,
  };
}

/**
 * Admin: fetches separate Cancelled Orders list & Food Requests list sorted by timestamp received (FIFO).
 */
export async function adminGetLists() {
  const sb = getSupabase();

  const [cancelledRes, reqRes, matchesRes] = await Promise.all([
    sb
      .from('cancelled_meals')
      .select('*')
      .eq('status', 'AVAILABLE')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
    sb
      .from('food_requests')
      .select('*')
      .eq('status', 'WAITING')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
    sb
      .from('meal_matches')
      .select('*')
      .order('matched_at', { ascending: false })
      .order('id', { ascending: false }),
  ]);

  throwIfError(cancelledRes.error);
  throwIfError(reqRes.error);
  throwIfError(matchesRes.error);

  return {
    cancelledList: (cancelledRes.data ?? []) as CancelledMealRecord[],
    requestList: (reqRes.data ?? []) as FoodRequestRecord[],
    matches: (matchesRes.data ?? []) as MealMatchRecord[],
  };
}

async function createMatchRecord(
  meal: CancelledMealRecord,
  req: FoodRequestRecord
): Promise<MealMatchRecord> {
  const sb = getSupabase();

  const { data: lockedMeal, error: mealErr } = await sb
    .from('cancelled_meals')
    .update({ status: 'MATCHED' })
    .eq('id', meal.id)
    .eq('status', 'AVAILABLE')
    .select('*')
    .maybeSingle();
  throwIfError(mealErr);
  if (!lockedMeal) {
    throw new Error('MEAL_NOT_AVAILABLE');
  }

  const { data: lockedReq, error: reqErr } = await sb
    .from('food_requests')
    .update({ status: 'MATCHED' })
    .eq('id', req.id)
    .eq('status', 'WAITING')
    .select('*')
    .maybeSingle();
  if (reqErr || !lockedReq) {
    // Rollback meal lock if request lock failed
    await sb.from('cancelled_meals').update({ status: 'AVAILABLE' }).eq('id', meal.id);
    if (reqErr) throw new Error(reqErr.message);
    throw new Error('REQUEST_NOT_WAITING');
  }

  const { data: match, error: matchErr } = await sb
    .from('meal_matches')
    .insert({
      order_id: meal.order_id,
      cancelled_meal_id: meal.id,
      food_request_id: req.id,
      product_name: meal.product_name,
      category: meal.category,
      delivery_date: meal.delivery_date,
      canceller_user_id: meal.offered_by_user_id,
      canceller_username: meal.offered_by_username,
      requestor_user_id: req.requested_by_user_id,
      requestor_username: req.requested_by_username,
    })
    .select('*')
    .single();

  if (matchErr) {
    await sb.from('cancelled_meals').update({ status: 'AVAILABLE' }).eq('id', meal.id);
    await sb.from('food_requests').update({ status: 'WAITING' }).eq('id', req.id);
    throw new Error(matchErr.message);
  }

  return match as MealMatchRecord;
}

/**
 * Admin: manually allocate any cancelled meal to any waiting food request.
 */
export async function adminAllocatePair(input: {
  cancelledMealId: number;
  foodRequestId: number;
}): Promise<{ match: MealMatchRecord }> {
  const sb = getSupabase();

  const [{ data: meal, error: mealErr }, { data: req, error: reqErr }] =
    await Promise.all([
      sb
        .from('cancelled_meals')
        .select('*')
        .eq('id', input.cancelledMealId)
        .eq('status', 'AVAILABLE')
        .maybeSingle(),
      sb
        .from('food_requests')
        .select('*')
        .eq('id', input.foodRequestId)
        .eq('status', 'WAITING')
        .maybeSingle(),
    ]);

  throwIfError(mealErr);
  throwIfError(reqErr);
  if (!meal) throw new Error('MEAL_NOT_AVAILABLE');
  if (!req) throw new Error('REQUEST_NOT_WAITING');

  if (
    (meal.category === 'LUNCH' && req.meal_type === 'DINNER') ||
    (meal.category === 'DINNER' && req.meal_type === 'LUNCH')
  ) {
    throw new Error('MEAL_TYPE_MISMATCH');
  }

  const match = await createMatchRecord(
    meal as CancelledMealRecord,
    req as FoodRequestRecord
  );
  return { match };
}

/**
 * Admin: allocate the earliest (FIFO by timestamp received) matching cancelled meal & request.
 */
export async function adminAllocateNextFifo(mealType?: MealCategory): Promise<{
  match: MealMatchRecord;
}> {
  const sb = getSupabase();

  const allocateBreakfast = async (): Promise<MealMatchRecord | null> => {
    const { data: breakfastMeal, error: mErr } = await sb
      .from('cancelled_meals')
      .select('*')
      .eq('status', 'AVAILABLE')
      .eq('category', 'BREAKFAST')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();
    throwIfError(mErr);
    if (!breakfastMeal) return null;

    const { data: diffReq } = await sb
      .from('food_requests')
      .select('*')
      .eq('status', 'WAITING')
      .neq('requested_by_user_id', breakfastMeal.offered_by_user_id)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    let targetReq = diffReq as FoodRequestRecord | null;
    if (!targetReq) {
      const { data: anyReq } = await sb
        .from('food_requests')
        .select('*')
        .eq('status', 'WAITING')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle();
      targetReq = (anyReq as FoodRequestRecord | null) ?? null;
    }

    if (!targetReq) return null;
    return createMatchRecord(breakfastMeal as CancelledMealRecord, targetReq);
  };

  if (mealType === 'BREAKFAST') {
    const match = await allocateBreakfast();
    if (match) return { match };
    throw new Error('NO_FIFO_PAIR_AVAILABLE');
  }

  const types: RequestMealCategory[] = mealType ? [mealType] : ['LUNCH', 'DINNER'];
  const { data: waitingRequests, error: reqErr } = await sb
    .from('food_requests')
    .select('*')
    .eq('status', 'WAITING')
    .in('meal_type', types)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  throwIfError(reqErr);

  for (const req of (waitingRequests ?? []) as FoodRequestRecord[]) {
    const { data: diffMeal } = await sb
      .from('cancelled_meals')
      .select('*')
      .eq('status', 'AVAILABLE')
      .eq('category', req.meal_type)
      .neq('offered_by_user_id', req.requested_by_user_id)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    let meal = (diffMeal as CancelledMealRecord | null) ?? null;
    if (!meal) {
      const { data: anyMeal } = await sb
        .from('cancelled_meals')
        .select('*')
        .eq('status', 'AVAILABLE')
        .eq('category', req.meal_type)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle();
      meal = (anyMeal as CancelledMealRecord | null) ?? null;
    }

    if (meal) {
      const match = await createMatchRecord(meal, req);
      return { match };
    }
  }

  if (!mealType) {
    const breakfastMatch = await allocateBreakfast();
    if (breakfastMatch) return { match: breakfastMatch };
  }

  throw new Error('NO_FIFO_PAIR_AVAILABLE');
}

/**
 * Admin: unallocate a match and return both items to AVAILABLE / WAITING.
 */
export async function adminUnallocateMatch(matchId: number): Promise<boolean> {
  const sb = getSupabase();

  const { data: match, error: selErr } = await sb
    .from('meal_matches')
    .select('*')
    .eq('id', matchId)
    .maybeSingle();
  throwIfError(selErr);
  if (!match) return false;

  const { error: delErr } = await sb.from('meal_matches').delete().eq('id', matchId);
  throwIfError(delErr);

  await Promise.all([
    sb
      .from('cancelled_meals')
      .update({ status: 'AVAILABLE' })
      .eq('id', match.cancelled_meal_id),
    sb
      .from('food_requests')
      .update({ status: 'WAITING' })
      .eq('id', match.food_request_id),
  ]);

  return true;
}
