import { Clock, PlayCircle } from 'lucide-react';
import { PLAY_TIMER_TARGET_SECONDS } from '../../shared/catalog';

interface PlayTimerBarProps {
  playTimerSeconds: number;
  isActive: boolean;
  disabled?: boolean;
  onReduceTimeClick: () => void;
}

export function PlayTimerBar({
  playTimerSeconds,
  isActive,
  disabled = false,
  onReduceTimeClick,
}: PlayTimerBarProps) {
  const remaining = Math.max(0, PLAY_TIMER_TARGET_SECONDS - playTimerSeconds);
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const pct = Math.min(100, Math.round((playTimerSeconds / PLAY_TIMER_TARGET_SECONDS) * 100));

  return (
    <div className="rounded-xl bg-[#161C29] border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
          <Clock className="w-5 h-5 text-amber-400" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span className="font-bold text-white">مكافأة 10 دقائق لعب (100 نقطة)</span>
            <span aria-hidden="true">·</span>
            <span className={isActive ? 'text-amber-400 font-semibold' : 'text-slate-400'}>
              {isActive ? 'العداد شغال' : 'متوقف (يشتغل أثناء اللعب فقط)'}
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="font-mono-num text-xs font-bold text-amber-300 shrink-0">
              متبقي {formatted}
            </span>
          </div>
        </div>
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={onReduceTimeClick}
        className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <PlayCircle className="w-4 h-4" />
        <span>شاهد إعلان ونقص 2 دقيقة</span>
      </button>
    </div>
  );
}
