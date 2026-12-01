import { useEffect, useState } from 'react';
import { Trophy, Clock, Medal, Play } from 'lucide-react';
import { LeaderboardData } from '../types';
import { fetchLeaderboard } from '../lib/api';
import { SUBWAY_DAILY_PRIZES } from '../../shared/catalog';

interface LeaderboardViewProps {
  currentPlayerId: string;
  onPlaySubway: () => void;
}

export function LeaderboardView({ currentPlayerId, onPlaySubway }: LeaderboardViewProps) {
  const [data, setData] = useState<LeaderboardData | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetchLeaderboard()
      .then((res) => {
        if (!mounted) return;
        setData(res);
        setSecondsLeft(res.secondsToMidnight);
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [secondsLeft]);

  const hrs = Math.floor(secondsLeft / 3600);
  const mins = Math.floor((secondsLeft % 3600) / 60);
  const secs = secondsLeft % 60;
  const countdown = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div className="space-y-5">
      {/* Banner Header */}
      <div className="rounded-2xl bg-[#141A26] border border-amber-500/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-amber-400 text-sm font-bold">
            <Trophy className="w-4 h-4" />
            <span>تحدي صب واي اليومي</span>
          </div>
          <h2 className="text-xl font-extrabold text-white">مسابقة صب واي اليومية</h2>
          <p className="text-xs text-slate-400">
            تبدأ كل يوم بعد الساعة 12 بالليل وتخلص تاني يوم الساعة 12 بالليل. أعلى 3 لاعبين يربحون الجوائز تلقائياً!
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="rounded-xl bg-[#0D111A] border border-white/10 px-4 py-2.5 text-center">
            <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5 text-orange-400" />
              <span>ينتهي اليوم بعد</span>
            </div>
            <div className="font-mono-num text-lg font-extrabold text-amber-300 mt-0.5">
              {countdown}
            </div>
          </div>

          <button
            type="button"
            onClick={onPlaySubway}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-extrabold text-sm flex items-center gap-1.5 hover:brightness-110"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>العب صب واي</span>
          </button>
        </div>
      </div>

      {/* Top 3 Prizes */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { rank: 1, title: 'المركز الأول', prize: SUBWAY_DAILY_PRIZES[0], accent: 'border-amber-400 text-amber-300' },
          { rank: 2, title: 'المركز الثاني', prize: SUBWAY_DAILY_PRIZES[1], accent: 'border-slate-400 text-slate-200' },
          { rank: 3, title: 'المركز الثالث', prize: SUBWAY_DAILY_PRIZES[2], accent: 'border-orange-500 text-orange-300' },
        ].map((p) => (
          <div
            key={p.rank}
            className={`rounded-2xl bg-[#141A26] border ${p.accent} p-4 text-center space-y-1`}
          >
            <Medal className="w-5 h-5 mx-auto" />
            <div className="text-xs text-slate-300 font-bold">{p.title}</div>
            <div className="font-mono-num text-xl font-extrabold">{p.prize} نقطة</div>
          </div>
        ))}
      </div>

      {/* My Daily Stat */}
      {data && (
        <div className="rounded-xl bg-[#121824] border border-white/10 px-4 py-3 flex items-center justify-between text-sm">
          <span className="text-slate-300">
            أعلى نتيجة لك اليوم:{' '}
            <strong className="font-mono-num text-amber-400">{data.myBestToday}</strong>
          </span>
          <span className="text-slate-300">
            ترتيبك الحالي:{' '}
            <strong className="font-mono-num text-orange-400">
              {data.myRankToday ? `#${data.myRankToday}` : 'لم تلعب اليوم'}
            </strong>
          </span>
        </div>
      )}

      {/* Ranked Table */}
      <div className="rounded-2xl bg-[#141A26] border border-white/10 overflow-hidden">
        <div className="px-4 py-3 bg-[#0D111A] border-b border-white/10 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-white">ترتيب اللاعبين اليوم (من الأعلى للأقل)</h3>
          <span className="font-mono-num text-xs text-slate-400">
            {data ? `${data.entries.length} لاعب` : ''}
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">جاري تحميل الترتيب...</div>
        ) : !data || data.entries.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-400">لا توجد نتائج مسجلة اليوم حتى الآن. كن أول المتصدرين!</p>
            <button
              type="button"
              onClick={onPlaySubway}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm"
            >
              ابدأ اللعب الآن
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {data.entries.map((entry) => {
              const isMe = entry.playerId === currentPlayerId;
              return (
                <div
                  key={entry.playerId}
                  className={`px-4 py-3 flex items-center justify-between ${
                    isMe ? 'bg-amber-500/10' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg font-mono-num text-xs font-extrabold flex items-center justify-center shrink-0 ${
                        entry.rank === 1
                          ? 'bg-amber-500 text-slate-950'
                          : entry.rank === 2
                            ? 'bg-slate-300 text-slate-950'
                            : entry.rank === 3
                              ? 'bg-orange-500 text-slate-950'
                              : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {entry.rank}
                    </div>
                    <span className="font-bold text-sm text-white truncate">
                      {entry.playerName} {isMe ? '(أنت)' : ''}
                    </span>
                  </div>

                  <div className="font-mono-num text-base font-extrabold text-amber-400 shrink-0">
                    {entry.score}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Yesterday Winners */}
      {data && data.yesterdayWinners.length > 0 && (
        <div className="rounded-2xl bg-[#121722] border border-white/10 p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-300">فائزو الأمس</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {data.yesterdayWinners.map((w) => (
              <div
                key={w.playerId}
                className="rounded-xl bg-[#0D111A] border border-white/10 px-3 py-2 flex items-center justify-between text-xs"
              >
                <span className="text-white font-bold">
                  #{w.rank} {w.playerName}
                </span>
                <span className="font-mono-num text-amber-400 font-bold">{w.score}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
