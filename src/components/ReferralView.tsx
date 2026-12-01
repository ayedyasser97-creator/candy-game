import { useState } from 'react';
import { Copy, Share2, Users, CheckCircle2 } from 'lucide-react';
import { REFERRAL_POINTS } from '../../shared/catalog';
import { AdRequest, PlayerProfile } from '../types';
import { completeReferralAd, validateReferralCode } from '../lib/api';
import { ADMOB_CONFIG } from '../lib/admob';

interface ReferralViewProps {
  player: PlayerProfile;
  adBusy?: boolean;
  onPlayerUpdated: (player: PlayerProfile) => void;
  onTriggerAd: (ad: AdRequest) => void;
}

export function ReferralView({ player, adBusy = false, onPlayerUpdated, onTriggerAd }: ReferralViewProps) {
  const [friendCode, setFriendCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(player.referralCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShare = async () => {
    const shareText = `انضم لتطبيق اكسب نقاط واربح شدات ببجي وجواهر فري فاير! استخدم كود الدعوة الخاص بي: ${player.referralCode} لتأخذ 25 نقطة فوراً.`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'اكسب نقاط — دعوة صديق',
          text: shareText,
        });
        return;
      } catch {
        // user cancelled or unsupported, fallback to copy
      }
    }
    await handleCopy();
  };

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = friendCode.trim().toUpperCase();
    if (!cleaned) {
      setError('من فضلك أدخل كود الدعوة');
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const check = await validateReferralCode(cleaned);
      setLoading(false);
      onTriggerAd({
        purpose: 'referral_25',
        adUnitId: ADMOB_CONFIG.rewardedId,
        durationSeconds: 10,
        onComplete: async () => {
          const res = await completeReferralAd(cleaned);
          onPlayerUpdated(res.player);
          setSuccess(`تم استخدام الكود بنجاح! حصلت على ${res.awarded} نقطة وحصل ${check.ownerName} على ${res.awarded} نقطة.`);
          setFriendCode('');
        },
      });
    } catch (err) {
      setLoading(false);
      setError(err instanceof Error ? err.message : 'تعذر التحقق من الكود');
    }
  };

  return (
    <div className="space-y-5">
      {/* My Code Card */}
      <div className="rounded-2xl bg-[#141A26] border border-amber-500/30 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-amber-400 text-sm font-bold">
              <Users className="w-4 h-4" />
              <span>دعوة الأصدقاء</span>
            </div>
            <h2 className="text-xl font-extrabold text-white mt-1">شارك كودك واكسب نقاط</h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              لما صديقك يسجل بكودك، أنت تأخذ {REFERRAL_POINTS} نقطة وصديقك يأخذ {REFERRAL_POINTS} نقطة!
            </p>
          </div>
          <div className="text-left shrink-0">
            <div className="text-[11px] text-slate-400">أصدقاء منضمون</div>
            <div className="font-mono-num text-2xl font-extrabold text-amber-400">
              {player.referralCount}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-[#0D111A] border border-white/10 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <div className="text-[11px] text-slate-400">كود الدعوة الخاص بك</div>
            <div className="font-mono-num text-2xl font-extrabold tracking-widest text-amber-300 mt-0.5">
              {player.referralCode}
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center gap-1.5"
            >
              {copied ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="flex-1 sm:flex-initial min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 hover:brightness-110"
            >
              <Share2 className="w-4 h-4" />
              <span>مشاركة الكود</span>
            </button>
          </div>
        </div>
      </div>

      {/* Enter Friend's Code */}
      <div className="rounded-2xl bg-[#141A26] border border-white/10 p-5 space-y-4">
        <div>
          <h3 className="text-lg font-extrabold text-white">هل لديك كود دعوة من صديق؟</h3>
          <p className="text-xs text-slate-400 mt-1">
            أدخل كود صديقك لاستلام 25 نقطة لك و 25 نقطة لصديقك
          </p>
        </div>

        {player.referredBy ? (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-4 flex items-center gap-3 text-emerald-300 text-sm font-bold">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>تم استخدام كود الدعوة ({player.referredBy}) واستلام المكافأة بنجاح.</span>
          </div>
        ) : (
          <form onSubmit={handleApplyReferral} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                dir="ltr"
                value={friendCode}
                onChange={(e) => setFriendCode(e.target.value.toUpperCase())}
                placeholder="مثال: EKS12345"
                maxLength={16}
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#0D111A] border border-white/15 text-white font-mono-num text-center sm:text-left uppercase focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={loading || adBusy}
                className="min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 font-extrabold text-sm flex items-center justify-center hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <span>{loading ? 'جاري التحقق...' : 'استلم 25 نقطة'}</span>
              </button>
            </div>
            {error && (
              <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                {error}
              </div>
            )}
            {success && (
              <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                {success}
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
