import { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Play, RotateCcw, Heart } from 'lucide-react';
import { soundFX } from '../../lib/sound';

interface FruitSlicerGameProps {
  onActiveChange: (active: boolean) => void;
  onBack: () => void;
}

type FruitKind = 'watermelon' | 'orange' | 'apple' | 'mango' | 'banana' | 'bomb';

interface FlyingItem {
  id: number;
  kind: FruitKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  vRot: number;
  sliced: boolean;
}

interface SlicedHalf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  rotation: number;
  vRot: number;
  alpha: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  alpha: number;
}

interface BladePoint {
  x: number;
  y: number;
  time: number;
}

const CANVAS_W = 380;
const CANVAS_H = 580;
const GRAVITY = 520;

const FRUIT_COLORS: Record<FruitKind, { outer: string; inner: string }> = {
  watermelon: { outer: '#16A34A', inner: '#EF4444' },
  orange: { outer: '#EA580C', inner: '#FB923C' },
  apple: { outer: '#DC2626', inner: '#FEF3C7' },
  mango: { outer: '#F59E0B', inner: '#FDE047' },
  banana: { outer: '#EAB308', inner: '#FEF9C3' },
  bomb: { outer: '#1E293B', inner: '#EF4444' },
};

export function FruitSlicerGame({ onActiveChange, onBack }: FruitSlicerGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [gameState, setGameState] = useState<'TITLE' | 'PLAYING' | 'GAME_OVER'>('TITLE');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [loseReason, setLoseReason] = useState('');

  const stateRef = useRef({
    items: [] as FlyingItem[],
    halves: [] as SlicedHalf[],
    particles: [] as Particle[],
    blade: [] as BladePoint[],
    isPointerDown: false,
    nextId: 1,
    spawnTimer: 0.4,
    lastTime: 0,
    score: 0,
    lives: 3,
    alive: false,
  });

  useEffect(() => {
    onActiveChange(gameState === 'PLAYING');
    return () => onActiveChange(false);
  }, [gameState, onActiveChange]);

  const startGame = useCallback(() => {
    const s = stateRef.current;
    s.items = [];
    s.halves = [];
    s.particles = [];
    s.blade = [];
    s.isPointerDown = false;
    s.spawnTimer = 0.35;
    s.lastTime = performance.now();
    s.score = 0;
    s.lives = 3;
    s.alive = true;
    setScore(0);
    setLives(3);
    setLoseReason('');
    setGameState('PLAYING');
  }, []);

  const getCanvasPos = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const addBladePoint = (clientX: number, clientY: number) => {
    const s = stateRef.current;
    if (!s.alive || !s.isPointerDown) return;
    const pt = getCanvasPos(clientX, clientY);
    const prev = s.blade[s.blade.length - 1];
    s.blade.push({ x: pt.x, y: pt.y, time: performance.now() });

    // Check segment intersection with flying items
    const p1 = prev ?? pt;
    for (const item of s.items) {
      if (item.sliced) continue;
      const dist = distPointToSegment(item.x, item.y, p1.x, p1.y, pt.x, pt.y);
      if (dist <= item.radius + 8) {
        item.sliced = true;

        if (item.kind === 'bomb') {
          s.alive = false;
          soundFX.playBomb();
          // Explosion particles
          for (let i = 0; i < 26; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 80 + Math.random() * 240;
            s.particles.push({
              x: item.x,
              y: item.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              color: i % 2 === 0 ? '#EF4444' : '#F59E0B',
              size: 4 + Math.random() * 5,
              alpha: 1,
            });
          }
          setLoseReason('قطعت قنبلة! انفجرت الجولة.');
          setGameState('GAME_OVER');
          return;
        }

        // Fruit sliced!
        soundFX.playSlice();
        s.score += 1;
        setScore(s.score);

        const colors = FRUIT_COLORS[item.kind];
        s.halves.push(
          {
            x: item.x - 6,
            y: item.y,
            vx: item.vx - 70,
            vy: item.vy - 40,
            radius: item.radius,
            color: colors.inner,
            rotation: item.rotation,
            vRot: -3.2,
            alpha: 1,
          },
          {
            x: item.x + 6,
            y: item.y,
            vx: item.vx + 70,
            vy: item.vy - 40,
            radius: item.radius,
            color: colors.inner,
            rotation: item.rotation + Math.PI,
            vRot: 3.2,
            alpha: 1,
          }
        );

        for (let i = 0; i < 12; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 50 + Math.random() * 140;
          s.particles.push({
            x: item.x,
            y: item.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            color: colors.inner,
            size: 3 + Math.random() * 4,
            alpha: 1,
          });
        }
      }
    }
  };

  useEffect(() => {
    if (gameState !== 'PLAYING') return;
    let rafId = 0;

    const tick = (now: number) => {
      const s = stateRef.current;
      if (!s.alive) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - s.lastTime) / 1000));
      s.lastTime = now;

      // Spawn wave of fruits / occasional bomb
      s.spawnTimer -= dt;
      if (s.spawnTimer <= 0) {
        s.spawnTimer = 1.05 + Math.random() * 0.7;
        const count = 1 + Math.floor(Math.random() * 3);
        const kinds: FruitKind[] = ['watermelon', 'orange', 'apple', 'mango', 'banana'];

        for (let i = 0; i < count; i++) {
          const isBomb = Math.random() < 0.22;
          const kind: FruitKind = isBomb
            ? 'bomb'
            : kinds[Math.floor(Math.random() * kinds.length)];
          const x = 56 + Math.random() * (CANVAS_W - 112);
          const centerBias = (CANVAS_W / 2 - x) * 0.55;
          s.items.push({
            id: s.nextId++,
            kind,
            x,
            y: CANVAS_H + 35,
            vx: centerBias + (Math.random() - 0.5) * 90,
            vy: -(485 + Math.random() * 115),
            radius: isBomb ? 25 : 27,
            rotation: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 4,
            sliced: false,
          });
        }
      }

      // Physics update
      for (const item of s.items) {
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        item.vy += GRAVITY * dt;
        item.rotation += item.vRot * dt;

        // Check dropped unsliced fruit
        if (!item.sliced && item.kind !== 'bomb' && item.vy > 0 && item.y > CANVAS_H + 55) {
          item.sliced = true;
          s.lives -= 1;
          setLives(s.lives);
          if (s.lives <= 0) {
            s.alive = false;
            soundFX.playBomb();
            setLoseReason('انتهت المحاولات بسبب سقوط الفواكه!');
            setGameState('GAME_OVER');
            return;
          }
        }
      }

      s.items = s.items.filter((it) => !it.sliced && it.y < CANVAS_H + 70);

      for (const h of s.halves) {
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.vy += GRAVITY * dt;
        h.rotation += h.vRot * dt;
        h.alpha = Math.max(0, h.alpha - dt * 0.9);
      }
      s.halves = s.halves.filter((h) => h.alpha > 0.05 && h.y < CANVAS_H + 80);

      for (const p of s.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += GRAVITY * 0.6 * dt;
        p.alpha = Math.max(0, p.alpha - dt * 1.4);
      }
      s.particles = s.particles.filter((p) => p.alpha > 0.05);

      s.blade = s.blade.filter((b) => now - b.time < 130);

      // Render
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) {
        drawScene(ctx, s);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [gameState]);

  const drawScene = (ctx: CanvasRenderingContext2D, s: typeof stateRef.current) => {
    // Dark tactical dojo wood background
    const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    bg.addColorStop(0, '#12151E');
    bg.addColorStop(1, '#0B0D13');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle wooden plank lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 2;
    for (let y = 40; y < CANVAS_H; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_W, y);
      ctx.stroke();
    }

    // Particles
    for (const p of s.particles) {
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Sliced halves
    for (const h of s.halves) {
      ctx.save();
      ctx.globalAlpha = h.alpha;
      ctx.translate(h.x, h.y);
      ctx.rotate(h.rotation);
      ctx.fillStyle = h.color;
      ctx.beginPath();
      ctx.arc(0, 0, h.radius, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Flying items
    for (const item of s.items) {
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rotation);

      if (item.kind === 'bomb') {
        // Bomb sphere
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#EF4444';
        ctx.stroke();

        // Danger X
        ctx.strokeStyle = '#F87171';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-9, -9);
        ctx.lineTo(9, 9);
        ctx.moveTo(9, -9);
        ctx.lineTo(-9, 9);
        ctx.stroke();

        // Fuse spark
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(16, -20, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const colors = FRUIT_COLORS[item.kind];
        // Outer rind
        ctx.fillStyle = colors.outer;
        ctx.beginPath();
        ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
        ctx.fill();

        // Inner juicy flesh
        ctx.fillStyle = colors.inner;
        ctx.beginPath();
        ctx.arc(0, 0, item.radius - 4.5, 0, Math.PI * 2);
        ctx.fill();

        // Specular highlight
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.arc(-8, -8, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Blade slash trail
    if (s.blade.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < s.blade.length; i++) {
        const p0 = s.blade[i - 1];
        const p1 = s.blade[i];
        const ratio = i / s.blade.length;
        ctx.strokeStyle = `rgba(249, 115, 22, ${ratio})`;
        ctx.lineWidth = 2 + ratio * 7;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0B0D13] select-none touch-none">
      {/* Floating HUD */}
      <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-2 pointer-events-none">
        <div className="flex items-center gap-1 rounded-lg bg-black/55 backdrop-blur-sm border border-white/10 px-2.5 py-1.5" aria-label={`المحاولات المتبقية ${lives}`}>
          {[0, 1, 2].map((idx) => (
            <Heart
              key={idx}
              className={`w-4 h-4 ${idx < lives ? 'text-orange-500 fill-orange-500' : 'text-slate-700'}`}
            />
          ))}
        </div>

        <div className="rounded-lg bg-black/55 backdrop-blur-sm border border-white/10 px-2.5 py-1 flex items-center gap-1.5">
          <span className="text-[10px] text-slate-300">الفواكه</span>
          <span className="font-mono-num text-sm font-extrabold text-amber-400">{score}</span>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className="w-full h-full block cursor-crosshair touch-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          stateRef.current.isPointerDown = true;
          stateRef.current.blade = [];
          addBladePoint(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          addBladePoint(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          stateRef.current.isPointerDown = false;
        }}
        onPointerCancel={() => {
          stateRef.current.isPointerDown = false;
        }}
      />

      {gameState === 'TITLE' && (
        <div className="absolute inset-0 bg-[#0B0E14]/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shadow-lg">
            <Flame className="w-7 h-7 text-slate-950" />
          </div>
          <div className="max-w-xs">
            <h3 className="text-xl font-extrabold text-white">تقطيع الفواكه</h3>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              مرر إصبعك لتقطيع الفواكه الطائرة! احذر من القنابل الحمراء — لو قطعت قنبلة تخسر فوراً.
            </p>
          </div>
          <button
            type="button"
            onClick={startGame}
            className="w-full max-w-xs min-h-[48px] rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98]"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>ابدأ التقطيع</span>
          </button>
        </div>
      )}

      {gameState === 'GAME_OVER' && (
        <div className="absolute inset-0 bg-[#0B0E14]/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-4">
          <div className="text-red-400 font-extrabold text-2xl">انتهت الجولة!</div>
          <p className="text-sm text-slate-200">{loseReason}</p>
          <div className="rounded-xl bg-[#161C29] border border-orange-500/30 px-6 py-3">
            <div className="text-xs text-slate-400">مجموع الفواكه</div>
            <div className="font-mono-num text-3xl font-extrabold text-amber-400 mt-1">{score}</div>
          </div>
          <button
            type="button"
            onClick={startGame}
            className="w-full max-w-xs min-h-[48px] rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98]"
          >
            <RotateCcw className="w-5 h-5" />
            <span>العب مرة أخرى</span>
          </button>
        </div>
      )}
    </div>
  );
}

function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
