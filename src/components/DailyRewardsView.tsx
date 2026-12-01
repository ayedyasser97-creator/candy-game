import { useState } from 'react';
import { CalendarDays, CheckCircle2, Gift, Lock } from 'lucide-react';
import { DAILY_REWARDS } from '../../shared/catalog';
import { PlayerProfile } from '../types';
import { claimDailyReward } from '../lib/api';
import { soundFX } from '../lib/sound';

interface DailyRewardsViewProps {
  player: PlayerProfile;
  onPlayerUpdated: (player: PlayerProfile) => void;
}

export function DailyRewardsView({ player, onPlayerUpdated }: DailyRewardsViewProps) {
  const [claiming, setClaiming] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleClaim = async () => {
    if (claiming || !player.canClaimDailyToday) return;
    setClaiming(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await claimDailyReward();
      onPlayerUpdated(res.player);
      soundFX.playReward();
      setFeedback(`مبروك! حصلت على ${res.reward} نقطة لمكافأة اليوم ${res.day}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر استلام الجائزة');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-[#141A26] border border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
            <CalendarDays className="w-4 h-4" />
            <span>سلسلة الـ 10 أيام</span>
          </div>
          <h2 className="text-xl font-extrabold text-white">الجوائز اليومية</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            ادخل كل يوم واجمع مكافأتك التصاعدية. بعد اليوم العاشر ترجع السلسلة من اليوم الأول، ولو غبت يوم واحد ترجع من الأول.
          </p>
        </div>

        <button
          type="button"
          disabled={!player.canClaimDailyToday || claiming}
          onClick={handleClaim}
          className={`min-h-[48px] px-6 py-3 rounded-xl font-extrabold text-sm whitespace-nowrap shrink-0 flex items-center justify-center gap-2 transition-all ${
            player.canClaimDailyToday && !claiming
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 hover:brightness-110 active:scale-[0.98] shadow-lg shadow-amber-500/20'
              : 'bg-slate-800 text-slate-400 cursor-not-allowed'
          }`}
        >
          <Gift className="w-4 h-4" />
          <span>
            {claiming
              ? 'جاري الاستلام...'
              : player.canClaimDailyToday
                ? `استلم جائزة اليوم ${player.nextDailyDay} (+${DAILY_REWARDS[player.nextDailyDay - 1]})`
                : 'تم استلام جائزة اليوم'}
          </span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-4 py-3 text-sm font-bold text-amber-200">
          {feedback}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {DAILY_REWARDS.map((pts, idx) => {
          const dayNum = idx + 1;
          const isClaimed =
            player.canClaimDailyToday
              ? dayNum <= player.dailyStreak && player.dailyStreak > 0 && player.nextDailyDay > 1
              : dayNum <= player.dailyStreak;
          const isToday = player.canClaimDailyToday && dayNum === player.nextDailyDay;

          return (
            <div
              key={dayNum}
              className={`rounded-2xl p-4 border flex flex-col items-center text-center gap-2 transition-colors ${
                isToday
                  ? 'bg-gradient-to-b from-amber-500/20 to-[#161C29] border-amber-400'
                  : isClaimed
                    ? 'bg-[#121824] border-emerald-500/30'
                    : 'bg-[#121722] border-white/10'
              }`}
            >
              <div className="text-xs font-bold text-slate-400">اليوم {dayNum}</div>

              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center ${
                  isToday
                    ? 'bg-amber-500 text-slate-950'
                    : isClaimed
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-slate-800 text-slate-400'
                }`}
              >
                {isClaimed ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : isToday ? (
                  <Gift className="w-6 h-6" />
                ) : (
                  <Lock className="w-5 h-5" />
                )}
              </div>

              <div className="font-mono-num text-lg font-extrabold text-white">+{pts}</div>
              <div className="text-[11px] font-medium text-slate-400">
                {isClaimed ? 'تم الاستلام' : isToday ? 'جاهز الآن' : 'قريباً'}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
