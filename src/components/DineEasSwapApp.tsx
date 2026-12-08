'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LogOut,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import type {
  CancelledMealRecord,
  DineEasOrder,
  FoodRequestRecord,
  MealCategory,
  MealMatchRecord,
  RequestMealCategory,
} from '@/lib/types';

interface UserDashboardData {
  user: { userId: number; username: string };
  myOffers: CancelledMealRecord[];
  myRequests: FoodRequestRecord[];
  myMatches: MealMatchRecord[];
  pendingCancelledCount: number;
  pendingRequestCount: number;
}

type TabKey = 'cancel' | 'request' | 'matches';

const CATEGORY_STYLES: Record<MealCategory, string> = {
  BREAKFAST: 'bg-amber-100 text-amber-800 border-amber-200',
  LUNCH: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  DINNER: 'bg-indigo-100 text-indigo-800 border-indigo-200',
};

export default function DineEasSwapApp() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [dashboard, setDashboard] = useState<UserDashboardData | null>(null);
  const [latestDate, setLatestDate] = useState<string | null>(null);
  const [latestOrders, setLatestOrders] = useState<DineEasOrder[]>([]);
  const [allOrders, setAllOrders] = useState<DineEasOrder[]>([]);
  const [showAllDates, setShowAllDates] = useState(false);

  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  // UI state
  const [activeTab, setActiveTab] = useState<TabKey>('cancel');
  const [requestMealType, setRequestMealType] = useState<RequestMealCategory>('LUNCH');
  const [requestDate, setRequestDate] = useState<string>('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [refreshingOrders, setRefreshingOrders] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 4000);
  }, []);

  const loadOrders = useCallback(async () => {
    setRefreshingOrders(true);
    try {
      const res = await fetch('/api/orders', { cache: 'no-store' });
      if (res.status === 401) {
        setDashboard(null);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setLatestDate(data.latestDate ?? null);
      setLatestOrders(data.latestOrders ?? []);
      setAllOrders(data.allOrders ?? []);
      if (data.latestDate) {
        setRequestDate(data.latestDate);
      }
    } finally {
      setRefreshingOrders(false);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    const res = await fetch('/api/dashboard', { cache: 'no-store' });
    if (res.status === 401) {
      setDashboard(null);
      return false;
    }
    if (!res.ok) return false;
    const data = (await res.json()) as UserDashboardData;
    setDashboard(data);
    return true;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const ok = await loadDashboard();
        if (ok) {
          await loadOrders();
        }
        setRequestDate((prev) => prev || new Date().toISOString().slice(0, 10));
      } finally {
        setCheckingAuth(false);
      }
    })();
  }, [loadDashboard, loadOrders]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setLoginLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Login failed');
        return;
      }
      setPassword('');
      setLatestDate(data.latestDate ?? null);
      setLatestOrders(data.latestOrders ?? []);
      setAllOrders(data.allOrders ?? []);
      if (data.latestDate) {
        setRequestDate(data.latestDate);
      }
      await loadDashboard();
      showToast(`Signed in as ${data.user.username}`);
    } catch {
      setErrorMsg('Network error while connecting to DineEas.');
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setDashboard(null);
    setLatestOrders([]);
    setAllOrders([]);
    setLatestDate(null);
  }

  async function handleOfferCancel(order: DineEasOrder) {
    setErrorMsg(null);
    setBusyKey(`offer-${order.orderId}`);
    try {
      const res = await fetch('/api/cancel-meal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.orderId,
          productName: order.productName,
          category: order.category,
          deliveryDate: order.orderDelivery || order.orderPlaced,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not submit cancellation');
        return;
      }
      await loadDashboard();
      showToast(
        `Added ${order.productName} (#${order.orderId}) to Cancelled Orders list for admin allocation.`
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleWithdrawOffer(mealId: number) {
    setErrorMsg(null);
    setBusyKey(`withdraw-${mealId}`);
    try {
      const res = await fetch(`/api/cancel-meal?id=${mealId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not withdraw offer');
        return;
      }
      await loadDashboard();
      showToast('Removed from Cancelled Orders list.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusyKey('create-request');
    try {
      const res = await fetch('/api/request-meal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mealType: requestMealType,
          deliveryDate: requestDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not submit request');
        return;
      }
      await loadDashboard();
      showToast(`Your ${requestMealType} request has been added to the queue for admin allocation.`);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCancelRequest(reqId: number) {
    setErrorMsg(null);
    setBusyKey(`cancel-req-${reqId}`);
    try {
      const res = await fetch(`/api/request-meal?id=${reqId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not cancel request');
        return;
      }
      await loadDashboard();
      showToast('Request cancelled.');
    } finally {
      setBusyKey(null);
    }
  }

  function copyOrderId(orderId: string) {
    navigator.clipboard?.writeText(orderId);
    setCopiedId(orderId);
    setTimeout(() => setCopiedId((prev) => (prev === orderId ? null : prev)), 2000);
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600">
        <RefreshCw className="w-5 h-5 animate-spin mr-2" />
        <span>Loading DineEas Swap...</span>
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/40 to-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 p-6 sm:p-8">
          <div className="flex items-center justify-between gap-3 mb-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                <UtensilsCrossed className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900">DineEas Swap</h1>
                <p className="text-xs text-slate-500">User Portal — Cancel &amp; Request Food</p>
              </div>
            </div>
            <Link
              href="/admin"
              className="text-xs font-medium text-slate-500 hover:text-slate-900 flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
            >
              <Shield className="w-3.5 h-3.5" />
              Admin
            </Link>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                DineEas Username
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your dineeas.com username"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                DineEas Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your dineeas.com password"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {loginLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Signing in to DineEas...
                </>
              ) : (
                'Sign in with DineEas'
              )}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Your DineEas password is only used to verify your account and fetch your
              orders from <strong>dineeas.com</strong>. It is never stored.
            </span>
          </div>
        </div>
      </div>
    );
  }

  const displayedOrders = showAllDates ? allOrders : latestOrders;
  const offerByOrderId = new Map(dashboard.myOffers.map((o) => [o.order_id, o]));
  const matchByOrderId = new Map(dashboard.myMatches.map((m) => [m.order_id, m]));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-slate-900 block leading-tight">
                DineEas Swap
              </span>
              <span className="text-xs text-slate-500">@{dashboard.user.username}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/admin"
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs sm:text-sm font-medium flex items-center gap-1.5"
            >
              <Shield className="w-3.5 h-3.5 text-slate-600" />
              <span className="hidden sm:inline">Admin Portal</span>
            </Link>
            <button
              onClick={loadOrders}
              disabled={refreshingOrders}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs sm:text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingOrders ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Refresh Orders</span>
            </button>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-xs sm:text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-6 space-y-5">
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

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-2 bg-white p-1.5 rounded-xl border border-slate-200 shadow-xs">
          <button
            onClick={() => setActiveTab('cancel')}
            className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
              activeTab === 'cancel'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Cancel Food ({displayedOrders.length})
          </button>
          <button
            onClick={() => setActiveTab('request')}
            className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
              activeTab === 'request'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Request Food ({dashboard.myRequests.length})
          </button>
          <button
            onClick={() => setActiveTab('matches')}
            className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
              activeTab === 'matches'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Allocated ({dashboard.myMatches.length})
          </button>
        </div>

        {/* TAB 1: CANCEL FOOD */}
        {activeTab === 'cancel' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white p-4 rounded-xl border border-slate-200">
              <div>
                <h2 className="font-semibold text-slate-900">
                  Your DineEas Orders {latestDate ? `— ${latestDate}` : ''}
                </h2>
                <p className="text-xs text-slate-500">
                  Showing Breakfast, Lunch &amp; Dinner from your last ordered day.
                  Cancelled items go to the Admin queue for allocation.
                </p>
              </div>
              {allOrders.length > latestOrders.length && (
                <button
                  onClick={() => setShowAllDates((v) => !v)}
                  className="text-xs font-medium text-emerald-700 hover:underline self-start sm:self-center cursor-pointer"
                >
                  {showAllDates
                    ? 'Show last ordered day only'
                    : `Show all (${allOrders.length})`}
                </button>
              )}
            </div>

            {displayedOrders.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
                No DineEas orders found on your account. Click{' '}
                <strong>Refresh Orders</strong> if you just placed one.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {displayedOrders.map((order) => {
                  const existingOffer = offerByOrderId.get(order.orderId);
                  const existingMatch = matchByOrderId.get(order.orderId);
                  return (
                    <div
                      key={`${order.orderId}-${order.productName}`}
                      className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3 shadow-xs"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                              CATEGORY_STYLES[order.category]
                            }`}
                          >
                            {order.category}
                          </span>
                          <span className="text-xs font-mono text-slate-500">
                            Order #{order.orderId}
                          </span>
                        </div>

                        <h3 className="font-semibold text-slate-900">
                          {order.productName}
                        </h3>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            Delivery: {order.orderDelivery}
                          </span>
                          <span>Status: {order.orderStatus}</span>
                          <span>Qty: {order.qty}</span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        {existingMatch ? (
                          <div className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" />
                            Allocated to @{existingMatch.requestor_username}
                          </div>
                        ) : existingOffer ? (
                          <div className="w-full flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-amber-700 flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              In Cancelled Queue (Pending Admin)
                            </span>
                            {existingOffer.status === 'AVAILABLE' && (
                              <button
                                onClick={() => handleWithdrawOffer(existingOffer.id)}
                                disabled={busyKey === `withdraw-${existingOffer.id}`}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-red-50 hover:text-red-700 text-xs font-medium flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Withdraw
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            onClick={() => handleOfferCancel(order)}
                            disabled={busyKey === `offer-${order.orderId}`}
                            className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-medium transition cursor-pointer"
                          >
                            {busyKey === `offer-${order.orderId}`
                              ? 'Submitting...'
                              : 'Submit to Cancel List'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: REQUEST FOOD (LUNCH / DINNER ONLY) */}
        {activeTab === 'request' && (
          <section className="space-y-5">
            <form
              onSubmit={handleCreateRequest}
              className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-xs"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">
                    Request Food (Breakfast, Lunch, or Dinner)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Your request joins the timestamped queue. Admin allocates available
                    cancelled orders.
                  </p>
                </div>
                <div className="text-xs text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg">
                  Pool: <strong>{dashboard.pendingCancelledCount}</strong> cancelled •{' '}
                  <strong>{dashboard.pendingRequestCount}</strong> waiting
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Meal Type
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['BREAKFAST', 'LUNCH', 'DINNER'] as RequestMealCategory[]).map((type) => (
                      <button
                        type="button"
                        key={type}
                        onClick={() => setRequestMealType(type)}
                        className={`py-2 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                          requestMealType === type
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Delivery Date
                  </label>
                  <input
                    type="date"
                    value={requestDate}
                    onChange={(e) => setRequestDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={busyKey === 'create-request'}
                    className="w-full py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition cursor-pointer"
                  >
                    {busyKey === 'create-request' ? 'Submitting...' : 'Submit Request'}
                  </button>
                </div>
              </div>
            </form>

            {/* My Requests */}
            <div className="space-y-2.5">
              <h3 className="font-semibold text-slate-900 text-sm">
                My Submitted Requests ({dashboard.myRequests.length})
              </h3>
              {dashboard.myRequests.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-500">
                  You haven&apos;t submitted any food requests yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {dashboard.myRequests.map((req) => (
                    <div
                      key={req.id}
                      className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                            CATEGORY_STYLES[req.meal_type]
                          }`}
                        >
                          {req.meal_type}
                        </span>
                        <span className="text-sm text-slate-700">{req.delivery_date}</span>
                        <span className="text-xs font-medium text-slate-500">
                          {req.status === 'WAITING'
                            ? 'Waiting for Admin Allocation'
                            : 'Allocated'}
                        </span>
                      </div>
                      {req.status === 'WAITING' && (
                        <button
                          onClick={() => handleCancelRequest(req.id)}
                          disabled={busyKey === `cancel-req-${req.id}`}
                          className="text-xs text-red-600 hover:underline cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 3: ALLOCATED MATCHES */}
        {activeTab === 'matches' && (
          <section className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <h2 className="font-semibold text-slate-900">
                Your Allocated Orders (Cancel &rarr; Requestor)
              </h2>
              <p className="text-xs text-slate-500">
                Meals allocated by the Admin appear here with the mapped DineEas Order ID.
              </p>
            </div>

            {dashboard.myMatches.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                No orders have been allocated to you yet.
              </div>
            ) : (
              <div className="space-y-3">
                {dashboard.myMatches.map((m) => (
                  <div
                    key={m.id}
                    className="bg-white rounded-xl border border-emerald-200 p-4 shadow-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100">
                          @{m.canceller_username}
                        </span>
                        <ArrowRight className="w-4 h-4 text-emerald-600" />
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800">
                          @{m.requestor_username}
                        </span>
                      </div>

                      <button
                        onClick={() => copyOrderId(m.order_id)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-mono flex items-center gap-1.5 hover:bg-slate-800 cursor-pointer"
                      >
                        <span>Order #{m.order_id}</span>
                        {copiedId === m.order_id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                      <span
                        className={`font-bold px-2 py-0.5 rounded-full border ${
                          CATEGORY_STYLES[m.category]
                        }`}
                      >
                        {m.category}
                      </span>
                      <span className="font-medium text-slate-800">
                        {m.product_name}
                      </span>
                      <span>Delivery: {m.delivery_date}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
