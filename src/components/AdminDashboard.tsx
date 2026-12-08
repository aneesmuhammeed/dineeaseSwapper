'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Link2,
  LogOut,
  RefreshCw,
  Shield,
  Undo2,
  UserCheck,
  Zap,
} from 'lucide-react';
import type {
  CancelledMealRecord,
  FoodRequestRecord,
  MealCategory,
  MealMatchRecord,
} from '@/lib/types';

interface AdminListsData {
  cancelledList: CancelledMealRecord[];
  requestList: FoodRequestRecord[];
  matches: MealMatchRecord[];
}

const CATEGORY_STYLES: Record<MealCategory, string> = {
  BREAKFAST: 'bg-amber-100 text-amber-800 border-amber-200',
  LUNCH: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  DINNER: 'bg-indigo-100 text-indigo-800 border-indigo-200',
};

interface AdminDashboardProps {
  mealFilter?: MealCategory;
}

export default function AdminDashboard({ mealFilter }: AdminDashboardProps) {
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [data, setData] = useState<AdminListsData>({
    cancelledList: [],
    requestList: [],
    matches: [],
  });
  const [selectedCancelledId, setSelectedCancelledId] = useState<number | null>(null);
  const [selectedRequestId, setSelectedRequestId] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 4000);
  }, []);

  const fetchLists = useCallback(async () => {
    const res = await fetch('/api/admin/lists', { cache: 'no-store' });
    if (res.status === 401) {
      setAuthed(false);
      return false;
    }
    if (!res.ok) return false;
    const json = (await res.json()) as AdminListsData;
    setData(json);
    setAuthed(true);
    return true;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await fetchLists();
      } finally {
        setChecking(false);
      }
    })();
  }, [fetchLists]);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setLoginBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'Invalid passcode');
        return;
      }
      setPasscode('');
      await fetchLists();
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/admin/login', { method: 'DELETE' });
    setAuthed(false);
  }

  async function handleAllocateManual() {
    if (!selectedCancelledId || !selectedRequestId) return;
    setErrorMsg(null);
    setBusyAction('manual');
    try {
      const res = await fetch('/api/admin/allocate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual',
          cancelledMealId: selectedCancelledId,
          foodRequestId: selectedRequestId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'Allocation failed');
        return;
      }
      setSelectedCancelledId(null);
      setSelectedRequestId(null);
      await fetchLists();
      showToast(
        `Allocated Order #${json.match.order_id} (@${json.match.canceller_username} → @${json.match.requestor_username})`
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAllocateFifo(mealType?: MealCategory) {
    setErrorMsg(null);
    setBusyAction(mealType ? `fifo-${mealType}` : 'fifo-any');
    try {
      const res = await fetch('/api/admin/allocate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'fifo', mealType }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'No FIFO pair available');
        return;
      }
      setSelectedCancelledId(null);
      setSelectedRequestId(null);
      await fetchLists();
      showToast(
        `FIFO Allocated Order #${json.match.order_id} (@${json.match.canceller_username} → @${json.match.requestor_username})`
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUnallocate(matchId: number) {
    setErrorMsg(null);
    setBusyAction(`unalloc-${matchId}`);
    try {
      const res = await fetch(`/api/admin/allocate?id=${matchId}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to unallocate');
        return;
      }
      await fetchLists();
      showToast('Allocation reverted back to pending lists.');
    } finally {
      setBusyAction(null);
    }
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600">
        <RefreshCw className="w-5 h-5 animate-spin mr-2" />
        <span>Loading Admin Portal...</span>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl p-6 sm:p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Admin Portal</h1>
              <p className="text-xs text-slate-500">DineEas Swap Allocation Control</p>
            </div>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Admin Passcode
              </label>
              <input
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter admin passcode (default: admin123)"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm cursor-pointer"
            >
              {loginBusy ? 'Verifying...' : 'Enter Admin Portal'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 text-center">
            <Link href="/" className="text-xs text-slate-500 hover:text-slate-800">
              &larr; Back to User Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const filteredCancelled = mealFilter
    ? data.cancelledList.filter((m) => m.category === mealFilter)
    : data.cancelledList;

  const filteredRequests =
    mealFilter && mealFilter !== 'BREAKFAST'
      ? data.requestList.filter((r) => r.meal_type === mealFilter)
      : data.requestList;

  const filteredMatches = mealFilter
    ? data.matches.filter((m) => m.category === mealFilter)
    : data.matches;

  const selectedMeal = filteredCancelled.find((m) => m.id === selectedCancelledId);
  const selectedReq = filteredRequests.find((r) => r.id === selectedRequestId);
  const isLunchDinnerMismatch = Boolean(
    selectedMeal &&
      selectedReq &&
      ((selectedMeal.category === 'LUNCH' && selectedReq.meal_type === 'DINNER') ||
        (selectedMeal.category === 'DINNER' && selectedReq.meal_type === 'LUNCH'))
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-16">
      <header className="sticky top-0 z-20 bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-emerald-400" />
            <div>
              <span className="font-bold block leading-tight">
                DineEas Swap — Admin Control
              </span>
              <span className="text-xs text-slate-400">
                Timestamp-ordered lists &amp; manual allocation
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs sm:text-sm font-medium"
            >
              User Portal
            </Link>
            <button
              onClick={fetchLists}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs sm:text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-red-900/60 text-xs sm:text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-6 space-y-6">
        {toastMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {errorMsg}
          </div>
        )}

        {/* Meal Page Navigation */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: 'All Meals', href: '/admin', active: !mealFilter },
            {
              label: 'Breakfast',
              href: '/admin/breakfast',
              active: mealFilter === 'BREAKFAST',
            },
            { label: 'Lunch', href: '/admin/lunch', active: mealFilter === 'LUNCH' },
            { label: 'Dinner', href: '/admin/dinner', active: mealFilter === 'DINNER' },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition ${
                item.active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </div>

        {/* Allocation Toolbar */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
          <div className="text-sm text-slate-600">
            Select <strong>1 Cancelled Order</strong> + <strong>1 Food Request</strong>{' '}
            below to allocate manually, or allocate the earliest pair by timestamp:
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleAllocateFifo(mealFilter)}
              disabled={busyAction !== null}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              {mealFilter ? `Allocate First ${mealFilter} (FIFO)` : 'Allocate First (FIFO)'}
            </button>
            {!mealFilter && (
              <>
                <button
                  onClick={() => handleAllocateFifo('BREAKFAST')}
                  disabled={busyAction !== null}
                  className="px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold cursor-pointer"
                >
                  First Breakfast
                </button>
                <button
                  onClick={() => handleAllocateFifo('LUNCH')}
                  disabled={busyAction !== null}
                  className="px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
                >
                  First Lunch
                </button>
                <button
                  onClick={() => handleAllocateFifo('DINNER')}
                  disabled={busyAction !== null}
                  className="px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold cursor-pointer"
                >
                  First Dinner
                </button>
              </>
            )}
            <button
              onClick={handleAllocateManual}
              disabled={
                !selectedCancelledId ||
                !selectedRequestId ||
                isLunchDinnerMismatch ||
                busyAction !== null
              }
              title={
                isLunchDinnerMismatch
                  ? 'Lunch and Dinner cannot be paired together'
                  : undefined
              }
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              {isLunchDinnerMismatch
                ? 'Lunch & Dinner Cannot Pair'
                : 'Allocate Selected Pair'}
            </button>
          </div>
        </div>

        {/* TWO SEPARATE LISTS (Sorted by Timestamp Received ASC) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* LIST 1: CANCELLED ORDERS */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-bold text-slate-900">
                  1. Cancelled Orders List ({filteredCancelled.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Sorted by timestamp received (earliest first)
                </p>
              </div>
            </div>

            {filteredCancelled.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">
                No pending cancelled orders{mealFilter ? ` for ${mealFilter}` : ''}.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {filteredCancelled.map((meal, idx) => {
                  const selected = selectedCancelledId === meal.id;
                  return (
                    <button
                      type="button"
                      key={meal.id}
                      onClick={() =>
                        setSelectedCancelledId(selected ? null : meal.id)
                      }
                      className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer ${
                        selected
                          ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/30'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                            #{idx + 1}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                              CATEGORY_STYLES[meal.category]
                            }`}
                          >
                            {meal.category}
                          </span>
                        </div>
                        <span className="text-xs font-mono text-slate-600">
                          Order #{meal.order_id}
                        </span>
                      </div>

                      <div className="font-semibold text-sm text-slate-900">
                        {meal.product_name}
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span>By @{meal.offered_by_username}</span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {meal.created_at}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* LIST 2: FOOD REQUESTS */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-bold text-slate-900">
                  2. Food Requests List ({filteredRequests.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Sorted by timestamp received (earliest first)
                </p>
              </div>
            </div>

            {filteredRequests.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">
                No waiting food requests{mealFilter && mealFilter !== 'BREAKFAST' ? ` for ${mealFilter}` : ''}.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {filteredRequests.map((req, idx) => {
                  const selected = selectedRequestId === req.id;
                  return (
                    <button
                      type="button"
                      key={req.id}
                      onClick={() =>
                        setSelectedRequestId(selected ? null : req.id)
                      }
                      className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer ${
                        selected
                          ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/30'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                            #{idx + 1}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                              CATEGORY_STYLES[req.meal_type]
                            }`}
                          >
                            {req.meal_type}
                          </span>
                        </div>
                        <span className="text-xs text-slate-500">
                          For {req.delivery_date}
                        </span>
                      </div>

                      <div className="font-semibold text-sm text-slate-900 flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-slate-400" />@{req.requested_by_username}
                      </div>

                      <div className="mt-1.5 flex items-center justify-end text-xs text-slate-500">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {req.created_at}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ALLOCATED HISTORY */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-xs">
          <h2 className="font-bold text-slate-900">
            Allocated Mappings ({filteredMatches.length})
          </h2>

          {filteredMatches.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">
              No allocations made yet{mealFilter ? ` for ${mealFilter}` : ''}.
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredMatches.map((m) => (
                <div
                  key={m.id}
                  className="p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      <span className="px-2 py-0.5 rounded bg-slate-100">
                        @{m.canceller_username}
                      </span>
                      <ArrowRight className="w-4 h-4 text-emerald-600" />
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">
                        @{m.requestor_username}
                      </span>
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-900 text-white">
                        Order #{m.order_id}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap gap-3">
                      <span>{m.product_name}</span>
                      <span>({m.category})</span>
                      <span>Delivery: {m.delivery_date}</span>
                      <span>Allocated: {m.matched_at}</span>
                    </div>
                  </div>

                  <button
                    onClick={() => handleUnallocate(m.id)}
                    disabled={busyAction === `unalloc-${m.id}`}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:text-red-700 text-xs font-medium flex items-center gap-1 self-start sm:self-center cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Unallocate
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
