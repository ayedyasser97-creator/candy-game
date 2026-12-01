import { useState } from 'react';
import { ShoppingBag, CheckCircle2, X, Clock, Ban } from 'lucide-react';
import { STORE_PACKAGES, StorePackage } from '../../shared/catalog';
import { ASSETS } from '../constants';
import { PlayerProfile, TopUpOrder } from '../types';
import { redeemStorePackage } from '../lib/api';
import { soundFX } from '../lib/sound';

interface StoreViewProps {
  player: PlayerProfile;
  orders: TopUpOrder[];
  onRedeemed: (player: PlayerProfile, orders: TopUpOrder[]) => void;
}

export function StoreView({ player, orders, onRedeemed }: StoreViewProps) {
  const [filter, setFilter] = useState<'all' | 'pubg' | 'freefire'>('all');
  const [selectedPkg, setSelectedPkg] = useState<StorePackage | null>(null);
  const [gamePlayerId, setGamePlayerId] = useState('');
  const [phone, setPhone] = useState(player.phone ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const filtered = STORE_PACKAGES.filter((p) => filter === 'all' || p.gameType === filter);

  const handleConfirmRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await redeemStorePackage(selectedPkg.id, gamePlayerId, phone);
      onRedeemed(res.player, res.orders);
      soundFX.playReward();
      setSelectedPkg(null);
      setGamePlayerId('');
      setSuccessMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إتمام الطلب');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Filter */}
      <div className="rounded-2xl bg-[#141A26] border border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-amber-400 text-sm font-bold">
            <ShoppingBag className="w-4 h-4" />
            <span>متجر الشحن الرسمي</span>
          </div>
          <h2 className="text-xl font-extrabold text-white mt-1">استبدل نقاطك بشدات وجواهر</h2>
          <p className="text-xs text-slate-400 mt-1">
            اختر الباقة المناسبة، أدخل ID حسابك في اللعبة، وسيتم تنفيذ طلبك من الإدارة.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0D111A] rounded-xl border border-white/10 self-start sm:self-auto">
          {[
            { id: 'all', label: 'الكل' },
            { id: 'pubg', label: 'شدات ببجي' },
            { id: 'freefire', label: 'جواهر فري فاير' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as 'all' | 'pubg' | 'freefire')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                filter === tab.id
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {successMsg && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-emerald-200 font-bold text-sm">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-300 hover:text-white p-1"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Store Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {filtered.map((pkg) => {
          const isPubg = pkg.gameType === 'pubg';
          const canAfford = player.points >= pkg.pointsCost;

          return (
            <div
              key={pkg.id}
              className="rounded-2xl bg-[#141A26] border border-white/10 p-4 flex items-center gap-3.5 hover:border-amber-500/40 transition-colors"
            >
              <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#0D111A] border border-white/10 shrink-0">
                <img
                  src={isPubg ? ASSETS.pubgUc : ASSETS.freeFireGems}
                  alt={pkg.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 min-w-0">
                <div className="text-[11px] text-slate-400">
                  {isPubg ? 'PUBG Mobile · شدات' : 'Free Fire · جواهر'}
                </div>
                <h3 className="text-base font-extrabold text-white truncate">{pkg.label}</h3>
                <div className="font-mono-num text-sm font-bold text-amber-400 mt-0.5">
                  {pkg.pointsCost.toLocaleString('en-US')} نقطة
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setGamePlayerId('');
                  setSelectedPkg(pkg);
                }}
                className={`min-h-[44px] px-4 py-2 rounded-xl font-extrabold text-xs whitespace-nowrap shrink-0 transition-all ${
                  canAfford
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 hover:brightness-110 active:scale-95'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                استبدال
              </button>
            </div>
          );
        })}
      </div>

      {/* Player Orders History */}
      {orders.length > 0 && (
        <div className="rounded-2xl bg-[#141A26] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 bg-[#0D111A] border-b border-white/10">
            <h3 className="text-sm font-extrabold text-white">طلبات الشحن الخاصة بك</h3>
          </div>
          <div className="divide-y divide-white/5">
            {orders.map((ord) => (
              <div key={ord.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">{ord.packageLabel}</div>
                  <div className="text-xs text-slate-400 font-mono-num">
                    ID: {ord.gamePlayerId} · {new Date(ord.createdAt).toLocaleString('ar-EG')}
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-1.5 text-xs font-bold">
                  {ord.status === 'completed' ? (
                    <span className="text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> تم الشحن
                    </span>
                  ) : ord.status === 'rejected' ? (
                    <span className="text-red-400 flex items-center gap-1">
                      <Ban className="w-4 h-4" /> مرفوض
                    </span>
                  ) : (
                    <span className="text-amber-400 flex items-center gap-1">
                      <Clock className="w-4 h-4" /> قيد الانتظار
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Redeem Modal */}
      {selectedPkg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#141A26] border border-amber-500/30 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">تأكيد الاستبدال</h3>
              <button
                type="button"
                onClick={() => setSelectedPkg(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-white/5 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#0D111A] border border-white/10 p-3.5 flex items-center justify-between">
              <div>
                <div className="text-sm font-extrabold text-white">{selectedPkg.label}</div>
                <div className="text-xs text-slate-400">رصيدك الحالي: {player.points} نقطة</div>
              </div>
              <div className="font-mono-num text-base font-extrabold text-amber-400">
                {selectedPkg.pointsCost} نقطة
              </div>
            </div>

            <form onSubmit={handleConfirmRedeem} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  أدخل ID اللاعب في اللعبة
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={gamePlayerId}
                  onChange={(e) => setGamePlayerId(e.target.value)}
                  placeholder="مثال: 5123456789"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0D111A] border border-white/15 text-white font-mono-num focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  رقم الهاتف / المحفظة
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="مثال: 01012345678"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0D111A] border border-white/15 text-white font-mono-num focus:outline-none focus:border-amber-400"
                />
              </div>

              {error && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                  {error}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedPkg(null)}
                  className="flex-1 min-h-[46px] rounded-xl bg-slate-800 text-slate-200 font-bold text-sm hover:bg-slate-700"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting || player.points < selectedPkg.pointsCost}
                  className="flex-1 min-h-[46px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-extrabold text-sm hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting
                    ? 'جاري الإرسال...'
                    : player.points < selectedPkg.pointsCost
                      ? 'نقاطك غير كافية'
                      : 'تأكيد واستبدال'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
