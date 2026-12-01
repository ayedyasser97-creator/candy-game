import { useEffect, useState } from 'react';
import { Disc3, Sparkles, Clock } from 'lucide-react';
import {
  WHEEL_SEGMENTS,
  WHEEL_SPIN_COST,
  WHEEL_FREE_COOLDOWN_MS,
} from '../../../shared/catalog';
import { PlayerProfile } from '../../types';
import { spinWheelServer } from '../../lib/api';
import { soundFX } from '../../lib/sound';

interface SpinWheelGameProps {
  player: PlayerProfile;
  onPlayerUpdated: (player: PlayerProfile) => void;
  onActiveChange: (active: boolean) => void;
  onBack: () => void;
}

const SLICE_COLORS = [
  '#1E293B',
  '#B45309',
  '#1F2937',
  '#C2410C',
  '#334155',
  '#D97706',
  '#1E293B',
  '#EA580C',
  '#334155',
  '#F59E0B',
  '#DC2626',
];

export function SpinWheelGame({
  player,
  onPlayerUpdated,
  onActiveChange,
  onBack,
}: SpinWheelGameProps) {
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [resultPoints, setResultPoints] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    onActiveChange(true);
    return () => onActiveChange(false);
  }, [onActiveChange]);

  const elapsedSinceFree =
    player.lastFreeSpinAt === null ? WHEEL_FREE_COOLDOWN_MS : nowMs - player.lastFreeSpinAt;
  const freeAvailable = elapsedSinceFree >= WHEEL_FREE_COOLDOWN_MS;
  const msLeft = Math.max(0, WHEEL_FREE_COOLDOWN_MS - elapsedSinceFree);
  const minsLeft = Math.floor(msLeft / 60000);
  const secsLeft = Math.floor((msLeft % 60000) / 1000);
  const freeCountdown = `${String(minsLeft).padStart(2, '0')}:${String(secsLeft).padStart(2, '0')}`;

  const segmentAngle = 360 / WHEEL_SEGMENTS.length;

  const handleSpin = async () => {
    if (spinning) return;
    setError(null);
    setResultPoints(null);

    if (!freeAvailable && player.points < WHEEL_SPIN_COST) {
      setError(`تحتاج إلى ${WHEEL_SPIN_COST} نقطة للفة الإضافية`);
      return;
    }

    setSpinning(true);
    try {
      const res = await spinWheelServer();
      // Segment i starts at i*segmentAngle clockwise from top (12 o'clock)
      // Center of segment i is at i*segmentAngle + segmentAngle/2.
      // To bring that center to 0deg (top pointer), rotate by -(center) mod 360 + full turns.
      const centerAngle = res.prizeIndex * segmentAngle + segmentAngle / 2;
      const targetMod = (360 - centerAngle) % 360;
      const currentMod = ((rotation % 360) + 360) % 360;
      const delta = (targetMod - currentMod + 360) % 360;
      const nextRotation = rotation + 360 * 6 + delta;

      setRotation(nextRotation);
      soundFX.playTick();

      window.setTimeout(() => {
        setSpinning(false);
        setResultPoints(res.prizePoints);
        onPlayerUpdated(res.player);
        if (res.prizePoints > 0) {
          soundFX.playReward();
        }
      }, 4100);
    } catch (err) {
      setSpinning(false);
      setError(err instanceof Error ? err.message : 'تعذر تدوير العجلة');
    }
  };

  return (
    <div className="h-full w-full flex flex-col justify-between overflow-y-auto bg-[#0C111C] p-3 sm:p-5 gap-3">
      <div className="flex items-center justify-center gap-2 text-xs text-slate-300 shrink-0">
        <Clock className="w-4 h-4 text-amber-400" />
        {freeAvailable ? (
          <span className="text-amber-300 font-bold">اللفة المجانية جاهزة الآن!</span>
        ) : (
          <span className="font-mono-num">المجانية بعد {freeCountdown}</span>
        )}
      </div>

      <div className="flex-1 flex flex-col items-center justify-center gap-3 min-h-0">
        <div className="text-center">
          <h3 className="text-lg sm:text-xl font-extrabold text-white">عجلة الحظ</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            أول لفة كل ساعة ببلاش، وبعدها أي لفة بـ {WHEEL_SPIN_COST} نقطة
          </p>
        </div>

        {/* Wheel + Top Pointer */}
        <div className="relative w-64 h-64 sm:w-80 sm:h-80 flex items-center justify-center shrink-0">
          <div
            className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 w-0 h-0"
            style={{
              borderLeft: '12px solid transparent',
              borderRight: '12px solid transparent',
              borderTop: '22px solid #FBBF24',
              filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.6))',
            }}
          />

          <svg
            viewBox="0 0 320 320"
            className="w-full h-full drop-shadow-2xl"
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: spinning ? 'transform 4s cubic-bezier(0.12, 0.85, 0.18, 1)' : 'none',
            }}
          >
            <circle cx="160" cy="160" r="156" fill="#0F172A" stroke="#F59E0B" strokeWidth="5" />
            {WHEEL_SEGMENTS.map((value, idx) => {
              const startDeg = idx * segmentAngle - 90;
              const endDeg = startDeg + segmentAngle;
              const startRad = (startDeg * Math.PI) / 180;
              const endRad = (endDeg * Math.PI) / 180;
              const r = 148;
              const x1 = 160 + r * Math.cos(startRad);
              const y1 = 160 + r * Math.sin(startRad);
              const x2 = 160 + r * Math.cos(endRad);
              const y2 = 160 + r * Math.sin(endRad);
              const midRad = ((startDeg + segmentAngle / 2) * Math.PI) / 180;
              const tx = 160 + 104 * Math.cos(midRad);
              const ty = 160 + 104 * Math.sin(midRad);
              const textRot = startDeg + segmentAngle / 2 + 90;

              return (
                <g key={`${value}-${idx}`}>
                  <path
                    d={`M160,160 L${x1},${y1} A${r},${r} 0 0,1 ${x2},${y2} Z`}
                    fill={SLICE_COLORS[idx % SLICE_COLORS.length]}
                    stroke="#0B0E14"
                    strokeWidth="2"
                  />
                  <text
                    x={tx}
                    y={ty}
                    fill="#FFFFFF"
                    fontSize="16"
                    fontWeight="800"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${textRot} ${tx} ${ty})`}
                  >
                    {value}
                  </text>
                </g>
              );
            })}
            <circle cx="160" cy="160" r="24" fill="#F59E0B" stroke="#0B0E14" strokeWidth="4" />
          </svg>
        </div>

        {resultPoints !== null && (
          <div className="w-full max-w-sm rounded-xl bg-amber-500/15 border border-amber-500/40 px-4 py-2.5 text-center flex items-center justify-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <span className="font-bold text-amber-200 text-sm">
              {resultPoints > 0
                ? `مبروك! كسبت ${resultPoints} نقطة`
                : 'حظ أوفر المرة القادمة (0 نقطة)'}
            </span>
          </div>
        )}

        {error && (
          <div className="w-full max-w-sm rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-2 text-center text-xs text-red-300">
            {error}
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={spinning}
        onClick={handleSpin}
        className={`w-full max-w-sm mx-auto min-h-[48px] shrink-0 rounded-xl font-extrabold text-base flex items-center justify-center gap-2 transition-all ${
          spinning
            ? 'bg-slate-800 text-slate-400 cursor-not-allowed'
            : 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 hover:brightness-110 active:scale-[0.98] shadow-lg shadow-amber-500/20'
        }`}
      >
        <Disc3 className={`w-5 h-5 ${spinning ? 'animate-spin' : ''}`} />
        <span>
          {spinning
            ? 'العجلة تدور...'
            : freeAvailable
              ? 'لف العجلة مجاناً الآن'
              : `لف العجلة (${WHEEL_SPIN_COST} نقطة)`}
        </span>
      </button>
    </div>
  );
}
