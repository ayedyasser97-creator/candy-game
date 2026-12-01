import { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  X,
  CheckCircle2,
  Ban,
  RefreshCw,
  KeyRound,
  Search,
  Zap,
  ArrowRight,
  Clock,
  Tv,
  Coins,
  Phone,
  User,
  Eye,
  EyeOff,
  Copy,
  Check,
} from 'lucide-react';
import {
  AdminChargeRecord,
  AdminPlayerDetails,
  AdminStats,
  TopUpOrder,
} from '../types';
import {
  chargeAdminPlayer,
  fetchAdminOrders,
  getAdminStatus,
  loginAdmin,
  searchAdminPlayer,
  setupAdminPasscode,
  updateAdminOrderStatus,
} from '../lib/api';

interface AdminModalProps {
  open: boolean;
  fullPage?: boolean;
  onClose: () => void;
  onOrderUpdated?: () => void;
}

export function AdminModal({
  open,
  fullPage = false,
  onClose,
  onOrderUpdated,
}: AdminModalProps) {
  // Admin token is strictly kept in React state memory (never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);

  const [orders, setOrders] = useState<TopUpOrder[]>([]);
  const [charges, setCharges] = useState<AdminChargeRecord[]>([]);
  const [stats, setStats] = useState<AdminStats>({
    todayRequestsCount: 0,
    completedChargesCount: 0,
    pendingOrdersCount: 0,
    totalPlayers: 0,
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<AdminPlayerDetails | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [chargeAmount, setChargeAmount] = useState<string>('10');
  const [pointsToDeduct, setPointsToDeduct] = useState<string>('0');
  const [charging, setCharging] = useState(false);
  const [chargeFeedback, setChargeFeedback] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedIdKey, setCopiedIdKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    getAdminStatus()
      .then((s) => setNeedsSetup(s.needsSetup))
      .catch(() => {});
  }, [open]);

  const loadDashboard = useCallback(async (authToken: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOrders(authToken);
      setOrders(data.orders);
      setCharges(data.charges ?? []);
      setStats(
        data.stats ?? {
          todayRequestsCount: 0,
          completedChargesCount: 0,
          pendingOrdersCount: 0,
          totalPlayers: data.totalPlayers ?? 0,
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر جلب البيانات');
      setToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = needsSetup
        ? await setupAdminPasscode(passcode)
        : await loginAdmin(passcode);
      setToken(res.token);
      setNeedsSetup(false);
      setPasscode('');
      setShowPasscode(false);
      await loadDashboard(res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل التحقق');
      setLoading(false);
    }
  };

  const openPlayerByQuery = async (query: string, linkedOrder?: TopUpOrder) => {
    if (!token || !query.trim()) return;
    setError(null);
    setChargeFeedback(null);
    setSearching(true);
    try {
      const res = await searchAdminPlayer(token, query.trim());
      setSelectedPlayer(res.player);
      setSearchQuery(res.player.shortId);

      const pendingOrder =
        linkedOrder && linkedOrder.status === 'pending'
          ? linkedOrder
          : res.player.orders.find((o) => o.status === 'pending');

      if (pendingOrder) {
        setSelectedOrderId(pendingOrder.id);
        setChargeAmount(String(pendingOrder.requestedAmount || 10));
        setPointsToDeduct('0');
      } else {
        setSelectedOrderId(null);
        setChargeAmount('10');
        setPointsToDeduct(String(Math.min(res.player.points, 100)));
      }
    } catch (err) {
      setSelectedPlayer(null);
      setSelectedOrderId(null);
      setError(err instanceof Error ? err.message : 'لم يتم العثور على اللاعب');
    } finally {
      setSearching(false);
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await openPlayerByQuery(searchQuery);
  };

  const handleSelectPresetAmount = (amt: number) => {
    setChargeAmount(String(amt));
    if (selectedPlayer && !selectedOrderId) {
      setPointsToDeduct(String(Math.min(selectedPlayer.points, amt * 10)));
    }
  };

  const handleChargeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedPlayer || charging) return;

    const amt = Number(chargeAmount);
    const deduct = Number(pointsToDeduct || 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('من فضلك أدخل مبلغ شحن صحيح (مثل 10 أو 20 أو 50)');
      return;
    }

    setError(null);
    setChargeFeedback(null);
    setCharging(true);
    try {
      const res = await chargeAdminPlayer(token, selectedPlayer.id, {
        amount: Math.floor(amt),
        pointsToDeduct: Math.max(0, Math.floor(deduct)),
        orderId: selectedOrderId,
      });
      setSelectedPlayer(res.playerDetails);
      setSelectedOrderId(
        res.playerDetails.orders.find((o) => o.status === 'pending')?.id ?? null
      );
      setOrders(res.orders);
      setCharges(res.charges);
      setStats(res.stats);
      setChargeFeedback(
        `تم الشحن بنجاح: شحنت لـ ID ${res.charge.playerShortId} مبلغ ${res.charge.amount} (خُصم ${res.charge.pointsDeducted} نقطة)`
      );
      onOrderUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تنفيذ الشحن');
    } finally {
      setCharging(false);
    }
  };

  const handleStatusChange = async (orderId: string, status: 'completed' | 'rejected') => {
    if (!token) return;
    try {
      const res = await updateAdminOrderStatus(token, orderId, status);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      if (res.stats) setStats(res.stats);
      if (selectedPlayer) {
        const refreshed = await searchAdminPlayer(token, selectedPlayer.id);
        setSelectedPlayer(refreshed.player);
      }
      onOrderUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث الحالة');
    }
  };

  if (!open) return null;

  const containerClass = fullPage
    ? 'min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col'
    : 'fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4';

  const cardClass = fullPage
    ? 'w-full max-w-5xl mx-auto flex-1 flex flex-col'
    : 'w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-[#121722] border border-amber-500/30 overflow-hidden shadow-2xl';

  return (
    <div className={containerClass} role={fullPage ? undefined : 'dialog'} aria-modal={fullPage ? undefined : true}>
      <div className={cardClass}>
        {/* Top Admin Header */}
        <header className="px-4 sm:px-6 py-3.5 bg-[#0D111A] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-amber-400 font-extrabold text-base sm:text-lg">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <span>لوحة الأدمن (/admin)</span>
          </div>

          <div className="flex items-center gap-2">
            {token && (
              <button
                type="button"
                onClick={() => loadDashboard(token)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-bold flex items-center gap-1.5"
              aria-label="العودة للتطبيق"
            >
              {fullPage ? (
                <>
                  <ArrowRight className="w-4 h-4" />
                  <span>رجوع للتطبيق</span>
                </>
              ) : (
                <X className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {!token ? (
            <form onSubmit={handleAuth} className="max-w-sm mx-auto space-y-4 py-10">
              <div className="text-center space-y-1.5">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
                  <KeyRound className="w-6 h-6" />
                </div>
                <h1 className="text-lg font-extrabold text-white">
                  {needsSetup ? 'إعداد كلمة سر الأدمن لأول مرة' : 'تسجيل دخول الأدمن'}
                </h1>
                <p className="text-xs text-slate-400">
                  {needsSetup
                    ? 'اختر كلمة سر خاصة بك (4 أحرف على الأقل) لحماية لوحة الإدارة.'
                    : 'أدخل كلمة السر السرية للدخول إلى لوحة الإدارة.'}
                </p>
              </div>

              <div className="relative">
                <input
                  type={showPasscode ? 'text' : 'password'}
                  dir="ltr"
                  required
                  minLength={4}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="كلمة السر"
                  className="w-full min-h-[48px] pl-11 pr-11 rounded-xl bg-[#0D111A] border border-white/15 text-white text-center focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((prev) => !prev)}
                  aria-label={showPasscode ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-amber-400 transition-colors"
                >
                  {showPasscode ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>

              {error && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2 text-center">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-extrabold text-sm hover:brightness-110 disabled:opacity-50"
              >
                {loading ? 'جاري التحقق...' : needsSetup ? 'حفظ والدخول' : 'دخول'}
              </button>
            </form>
          ) : (
            <>
              {/* 1. Top Stats: طلبوا النهاردة، شحنتلهم، لسه مستني */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-[#141A26] border border-amber-500/30 p-3.5 text-center">
                  <div className="text-[11px] text-slate-400 font-bold">طلبوا النهاردة</div>
                  <div className="font-mono-num text-2xl font-black text-amber-400 mt-1">
                    {stats.todayRequestsCount}
                  </div>
                </div>
                <div className="rounded-xl bg-[#141A26] border border-emerald-500/30 p-3.5 text-center">
                  <div className="text-[11px] text-slate-400 font-bold">تم الشحن لهم</div>
                  <div className="font-mono-num text-2xl font-black text-emerald-400 mt-1">
                    {stats.completedChargesCount}
                  </div>
                </div>
                <div className="rounded-xl bg-[#141A26] border border-orange-500/30 p-3.5 text-center">
                  <div className="text-[11px] text-slate-400 font-bold">لسه مستني</div>
                  <div className="font-mono-num text-2xl font-black text-orange-400 mt-1">
                    {stats.pendingOrdersCount}
                  </div>
                </div>
              </div>

              {/* 2. Search Box by Player ID */}
              <form
                onSubmit={handleSearchSubmit}
                className="rounded-2xl bg-[#141A26] border border-white/10 p-4 flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="أكتب ID اللاعب (أو ID اللعبة / الرقم)..."
                    className="w-full min-h-[46px] pr-10 pl-3 rounded-xl bg-[#0B0E14] border border-white/15 text-white text-sm font-mono-num focus:outline-none focus:border-amber-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || !searchQuery.trim()}
                  className="min-h-[46px] px-6 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-extrabold text-sm hover:brightness-110 disabled:opacity-50 shrink-0"
                >
                  {searching ? 'جاري البحث...' : 'بحث عن اللاعب'}
                </button>
              </form>

              {error && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3">
                  {error}
                </div>
              )}

              {chargeFeedback && (
                <div className="text-xs sm:text-sm text-emerald-200 bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-4 py-3 font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{chargeFeedback}</span>
                </div>
              )}

              {/* 3. Selected Player Profile + "اشحنله" Box */}
              {selectedPlayer && (
                <section className="rounded-2xl bg-[#141A26] border border-amber-500/40 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                        <User className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-extrabold text-white">
                          {selectedPlayer.name}
                        </h2>
                        <div className="text-xs text-amber-300 font-mono-num">
                          ID الحساب: {selectedPlayer.shortId}
                          {selectedPlayer.gamePlayerIds.length > 0 && (
                            <span className="text-slate-400 mr-2">
                              · ID اللعبة: {selectedPlayer.gamePlayerIds[0]}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`px-3 py-1 rounded-lg text-xs font-extrabold ${
                          selectedPlayer.hasPendingTopUp
                            ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                            : selectedPlayer.hasRequestedTopUp
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-slate-800 text-slate-300 border border-white/10'
                        }`}
                      >
                        {selectedPlayer.hasPendingTopUp
                          ? 'طالب شحن (قيد الانتظار)'
                          : selectedPlayer.hasRequestedTopUp
                            ? 'طلب شحن سابقاً'
                            : 'لم يطلب شحن بعد'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedPlayer(null)}
                        className="p-1.5 rounded-lg bg-white/5 text-slate-400 hover:text-white"
                        aria-label="إغلاق بيانات اللاعب"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Player KPIs */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-xl bg-[#0B0E14] border border-white/10 p-3">
                      <div className="flex items-center gap-1 text-[11px] text-slate-400">
                        <Coins className="w-3.5 h-3.5 text-amber-400" />
                        <span>النقاط الحالية</span>
                      </div>
                      <div className="font-mono-num text-lg font-extrabold text-amber-300 mt-0.5">
                        {selectedPlayer.points.toLocaleString('en-US')}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono-num">
                        إجمالي ما جمع: {selectedPlayer.totalPointsEarned.toLocaleString('en-US')}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#0B0E14] border border-white/10 p-3">
                      <div className="flex items-center gap-1 text-[11px] text-slate-400">
                        <Tv className="w-3.5 h-3.5 text-orange-400" />
                        <span>الإعلانات المشاهدة</span>
                      </div>
                      <div className="font-mono-num text-lg font-extrabold text-white mt-0.5">
                        {selectedPlayer.adsWatched}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#0B0E14] border border-white/10 p-3">
                      <div className="flex items-center gap-1 text-[11px] text-slate-400">
                        <Phone className="w-3.5 h-3.5 text-emerald-400" />
                        <span>رقمه</span>
                      </div>
                      <div className="font-mono-num text-sm font-bold text-white mt-1 truncate" dir="ltr">
                        {selectedPlayer.phone || 'غير مسجل'}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#0B0E14] border border-white/10 p-3">
                      <div className="flex items-center gap-1 text-[11px] text-slate-400">
                        <Clock className="w-3.5 h-3.5 text-sky-400" />
                        <span>طلبات الشحن</span>
                      </div>
                      <div className="font-mono-num text-lg font-extrabold text-white mt-0.5">
                        {selectedPlayer.orders.length}
                      </div>
                    </div>
                  </div>

                  {/* "اشحنله" Form */}
                  <form
                    onSubmit={handleChargeSubmit}
                    className="rounded-xl bg-[#0B0E14] border border-emerald-500/30 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-extrabold text-emerald-300 flex items-center gap-1.5">
                        <Zap className="w-4 h-4" />
                        <span>اشحنله الآن</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {[10, 20, 50].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => handleSelectPresetAmount(amt)}
                            className={`min-h-[34px] px-3 rounded-lg font-mono-num text-xs font-extrabold border transition-colors ${
                              chargeAmount === String(amt)
                                ? 'bg-amber-500 text-slate-950 border-amber-300'
                                : 'bg-[#141A26] text-slate-200 border-white/15 hover:border-amber-400'
                            }`}
                          >
                            {amt}
                          </button>
                        ))}
                      </div>
                    </div>

                    {selectedOrderId && (() => {
                      const activeOrder = selectedPlayer.orders.find((o) => o.id === selectedOrderId);
                      return (
                        <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            سيتم تعليم الطلب رقم <span className="font-mono-num font-bold">{selectedOrderId}</span> كـ «تم الشحن» تلقائياً.
                          </div>
                          {activeOrder && (
                            <div className="flex flex-wrap items-center gap-2 text-white font-bold">
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200">
                                {activeOrder.packageLabel}
                              </span>
                              <span className="font-mono-num text-cyan-300" dir="ltr">
                                ID: {activeOrder.gamePlayerId}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          المبلغ (10 - 20 - 50)
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={chargeAmount}
                          onChange={(e) => setChargeAmount(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-[#141A26] border border-white/15 text-white font-mono-num text-sm focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          النقاط المخصومة من اللاعب
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={pointsToDeduct}
                          onChange={(e) => setPointsToDeduct(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-[#141A26] border border-white/15 text-white font-mono-num text-sm focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={charging}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-extrabold text-sm hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
                      >
                        {charging ? 'جاري الشحن...' : 'اشحنله'}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {/* 4. Orders Table: الـ ID، الاسم، الأيدي، هو شحن اي، الرقم، الوقت */}
              <section className="rounded-2xl bg-[#141A26] border border-white/10 overflow-hidden">
                <div className="px-4 py-3 bg-[#0D111A] border-b border-white/10 flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-white">جدول طلبات الشحن</h2>
                  <span className="text-xs text-slate-400 font-mono-num">
                    الكل: {orders.length}
                  </span>
                </div>

                {orders.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    لا توجد طلبات شحن حتى الآن.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-[#0B0E14] text-slate-400 border-b border-white/10">
                        <tr>
                          <th className="py-3 px-3 font-bold whitespace-nowrap">الـ ID</th>
                          <th className="py-3 px-3 font-bold whitespace-nowrap">الاسم</th>
                          <th className="py-3 px-3 font-bold whitespace-nowrap">الأيدي</th>
                          <th className="py-3 px-3 font-bold whitespace-nowrap">هو شحن اي</th>
                          <th className="py-3 px-3 font-bold whitespace-nowrap">الرقم</th>
                          <th className="py-3 px-3 font-bold whitespace-nowrap">الوقت</th>
                          <th className="py-3 px-3 font-bold whitespace-nowrap">الحالة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {orders.map((ord) => {
                          const isPubg = ord.gameType === 'pubg';
                          const isCopied = copiedIdKey === ord.id;
                          return (
                            <tr key={ord.id} className="hover:bg-white/[0.03]">
                              <td className="py-3 px-3 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPlayerByQuery(ord.playerShortId || ord.playerId, ord)
                                  }
                                  className="font-mono-num font-extrabold text-amber-400 hover:text-amber-300 underline underline-offset-2"
                                  title="افتح صفحة اللاعب للشحن"
                                >
                                  {ord.playerShortId || ord.playerId.slice(0, 8)}
                                </button>
                              </td>
                              <td className="py-3 px-3 font-bold text-white whitespace-nowrap">
                                {ord.playerName}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5 bg-[#0B0E14] border border-white/10 rounded-lg px-2 py-1">
                                  <span className="font-mono-num font-extrabold text-cyan-300" dir="ltr">
                                    {ord.gamePlayerId || '—'}
                                  </span>
                                  {ord.gamePlayerId && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(ord.gamePlayerId).catch(() => {});
                                        setCopiedIdKey(ord.id);
                                        setTimeout(() => {
                                          setCopiedIdKey((curr) => (curr === ord.id ? null : curr));
                                        }, 1500);
                                      }}
                                      className="text-slate-400 hover:text-white p-0.5"
                                      title="نسخ الأيدي"
                                      aria-label="نسخ الأيدي"
                                    >
                                      {isCopied ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                                      isPubg
                                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                        : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                                    }`}
                                  >
                                    {isPubg ? 'ببجي' : 'فري فاير'}
                                  </span>
                                  <span className="font-bold text-white">
                                    {ord.packageLabel}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-3 font-mono-num text-slate-300 whitespace-nowrap" dir="ltr">
                                {ord.phone || '—'}
                              </td>
                              <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                                {new Date(ord.createdAt).toLocaleString('ar-EG')}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  {ord.status === 'completed' ? (
                                    <span className="px-2 py-1 rounded-md bg-emerald-500/20 text-emerald-300 font-bold">
                                      تم الشحن
                                    </span>
                                  ) : ord.status === 'rejected' ? (
                                    <span className="px-2 py-1 rounded-md bg-red-500/20 text-red-300 font-bold">
                                      مرفوض
                                    </span>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openPlayerByQuery(ord.playerShortId || ord.playerId, ord)
                                        }
                                        className="px-2.5 py-1 rounded-md bg-emerald-500 text-slate-950 font-extrabold hover:brightness-110"
                                      >
                                        اشحنله
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleStatusChange(ord.id, 'rejected')}
                                        className="p-1 rounded-md bg-red-500/15 text-red-300 hover:bg-red-500 hover:text-white"
                                        aria-label="رفض الطلب"
                                        title="رفض وإرجاع النقاط"
                                      >
                                        <Ban className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* 5. Top-up Charge History Log */}
              <section className="rounded-2xl bg-[#141A26] border border-white/10 overflow-hidden">
                <div className="px-4 py-3 bg-[#0D111A] border-b border-white/10 flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-white">سجل عمليات الشحن</h2>
                  <span className="text-xs text-slate-400 font-mono-num">
                    العمليات: {charges.length}
                  </span>
                </div>

                {charges.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    لم تقم بتنفيذ أي شحنة بعد.
                  </div>
                ) : (
                  <div className="divide-y divide-white/5">
                    {charges.map((ch) => (
                      <div
                        key={ch.id}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="text-slate-200 font-bold">
                          شحنت لـ ID{' '}
                          <button
                            type="button"
                            onClick={() => openPlayerByQuery(ch.playerShortId || ch.playerId)}
                            className="font-mono-num text-amber-400 underline mx-1"
                          >
                            {ch.playerShortId}
                          </button>
                          ({ch.playerName}) — مبلغ{' '}
                          <span className="font-mono-num text-emerald-400">{ch.amount}</span>
                          {ch.pointsDeducted > 0 && (
                            <span className="text-orange-300 mr-1.5">
                              · تم خصم {ch.pointsDeducted} نقطة
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num shrink-0">
                          {new Date(ch.createdAt).toLocaleString('ar-EG')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
