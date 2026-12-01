import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, RotateCcw } from 'lucide-react';
import { soundFX } from '../../lib/sound';
import { submitSubwayScore } from '../../lib/api';

interface SubwayRunnerGameProps {
  onActiveChange: (active: boolean) => void;
  onScoreSubmitted?: () => void;
  onBack: () => void;
  paused?: boolean;
}

type Lane = 0 | 1 | 2;
type ObstacleKind = 'low' | 'train';

interface Obstacle {
  id: number;
  lane: Lane;
  y: number;
  kind: ObstacleKind;
  speedMult: number;
  passed: boolean;
}

interface Coin {
  id: number;
  lane: Lane;
  y: number;
  collected: boolean;
}

const CANVAS_W = 380;
const CANVAS_H = 560;
const LANE_CENTERS = [82, 190, 298] as const;
const PLAYER_GROUND_Y = 486;
const JUMP_HEIGHT_PX = 180;
const JUMP_DURATION_MS = 700; // 0.7 seconds exact

export function SubwayRunnerGame({
  onActiveChange,
  onScoreSubmitted,
  paused = false,
}: SubwayRunnerGameProps) {
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [gameState, setGameState] = useState<'PLAYING' | 'GAME_OVER'>('PLAYING');
  const [score, setScore] = useState(0);
  const [coinsCount, setCoinsCount] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [crashReason, setCrashReason] = useState<string>('');

  // Mutable game loop refs for 60fps Canvas performance
  const stateRef = useRef({
    lane: 1 as Lane,
    visualX: LANE_CENTERS[1] as number,
    isJumping: false,
    jumpStart: 0,
    jumpOffset: 0,
    speed: 275,
    distanceScore: 0,
    coinBonus: 0,
    coinsCollected: 0,
    obstacles: [] as Obstacle[],
    coins: [] as Coin[],
    nextId: 1,
    spawnTimer: 0.7,
    roadOffset: 0,
    cityOffset: 0,
    lastTime: 0,
    lastScore: 0,
    alive: true,
  });

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    onActiveChange(gameState === 'PLAYING');
  }, [gameState, onActiveChange]);

  useEffect(() => {
    return () => {
      stateRef.current.alive = false;
      onActiveChange(false);
    };
  }, [onActiveChange]);

  const moveLeft = useCallback(() => {
    if (!stateRef.current.alive) return;
    stateRef.current.lane = Math.max(0, stateRef.current.lane - 1) as Lane;
    soundFX.playTick();
  }, []);

  const moveRight = useCallback(() => {
    if (!stateRef.current.alive) return;
    stateRef.current.lane = Math.min(2, stateRef.current.lane + 1) as Lane;
    soundFX.playTick();
  }, []);

  const jump = useCallback(() => {
    const s = stateRef.current;
    if (!s.alive || s.isJumping) return;
    s.isJumping = true;
    s.jumpStart = performance.now();
    soundFX.playJump();
  }, []);

  const resetRunState = useCallback(() => {
    const s = stateRef.current;
    s.lane = 1;
    s.visualX = LANE_CENTERS[1];
    s.isJumping = false;
    s.jumpStart = 0;
    s.jumpOffset = 0;
    s.speed = 275;
    s.distanceScore = 0;
    s.coinBonus = 0;
    s.coinsCollected = 0;
    // Seed initial approaching 3D train, low hurdle, and coins so scene is alive immediately
    s.obstacles = [
      { id: 1, lane: 0, y: 65, kind: 'train', speedMult: 1.32, passed: false },
      { id: 2, lane: 2, y: 125, kind: 'low', speedMult: 1.0, passed: false },
    ];
    s.coins = [
      { id: 3, lane: 1, y: 215, collected: false },
      { id: 4, lane: 1, y: 265, collected: false },
      { id: 5, lane: 1, y: 315, collected: false },
    ];
    s.nextId = 6;
    s.spawnTimer = 0.85;
    s.roadOffset = 0;
    s.cityOffset = 0;
    s.lastTime = performance.now();
    s.lastScore = 0;
    s.alive = true;
  }, []);

  const startGame = useCallback(() => {
    resetRunState();
    setScore(0);
    setCoinsCount(0);
    setCrashReason('');
    setGameState('PLAYING');
  }, [resetRunState]);

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (gameState !== 'PLAYING') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        moveLeft();
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        moveRight();
      } else if (e.key === 'ArrowUp' || e.key === ' ' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        jump();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, jump, moveLeft, moveRight]);

  // Main 60fps Canvas Loop
  useEffect(() => {
    if (gameState !== 'PLAYING') return;
    resetRunState();
    let rafId = 0;

    const triggerGameOver = (reason: string, finalScore: number) => {
      stateRef.current.alive = false;
      soundFX.playBomb();
      setCrashReason(reason);
      setScore(finalScore);
      setBestScore((prev) => Math.max(prev, finalScore));
      setGameState('GAME_OVER');
      submitSubwayScore(finalScore)
        .then(() => onScoreSubmitted?.())
        .catch(() => {});
    };

    const tick = (now: number) => {
      const s = stateRef.current;
      if (!s.alive) return;

      if (pausedRef.current) {
        s.lastTime = now;
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (ctx) drawFrame(ctx, s);
        rafId = requestAnimationFrame(tick);
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - s.lastTime) / 1000));
      s.lastTime = now;

      // Speed scales gently over time
      s.speed = Math.min(540, s.speed + dt * 7);
      s.roadOffset = (s.roadOffset + s.speed * dt) % 60;
      s.cityOffset = (s.cityOffset + s.speed * 0.65 * dt) % 140;
      s.distanceScore += dt * 18;

      // Smooth lane X interpolation
      const targetX = LANE_CENTERS[s.lane];
      s.visualX += (targetX - s.visualX) * Math.min(1, dt * 18);

      // Jump arc: exact 180px peak over 0.7s (700ms)
      if (s.isJumping) {
        const elapsed = now - s.jumpStart;
        const progress = elapsed / JUMP_DURATION_MS;
        if (progress >= 1) {
          s.isJumping = false;
          s.jumpOffset = 0;
        } else {
          s.jumpOffset = 4 * JUMP_HEIGHT_PX * progress * (1 - progress);
        }
      } else {
        s.jumpOffset = 0;
      }

      // Spawn obstacles & coins smoothly above top edge (no sudden pop-in)
      s.spawnTimer -= dt;
      if (s.spawnTimer <= 0) {
        s.spawnTimer = Math.max(0.62, 1.18 - (s.speed - 275) / 520);
        const candidateLanes = ([0, 1, 2] as Lane[]).filter(
          (l) => !s.obstacles.some((o) => o.lane === l && o.y < 210)
        );

        if (candidateLanes.length > 0) {
          const blockedLane =
            candidateLanes[Math.floor(Math.random() * candidateLanes.length)];
          const kind: ObstacleKind = Math.random() < 0.48 ? 'low' : 'train';
          s.obstacles.push({
            id: s.nextId++,
            lane: blockedLane,
            y: -24,
            kind,
            speedMult: kind === 'train' ? 1.32 : 1.0,
            passed: false,
          });

          // Occasionally add a second obstacle in another clear lane (always leaving >=1 open lane)
          const remainingClear = candidateLanes.filter((l) => l !== blockedLane);
          if (remainingClear.length >= 2 && Math.random() < 0.35) {
            const secondLane =
              remainingClear[Math.floor(Math.random() * remainingClear.length)];
            const secondKind: ObstacleKind = Math.random() < 0.55 ? 'low' : 'train';
            s.obstacles.push({
              id: s.nextId++,
              lane: secondLane,
              y: -24,
              kind: secondKind,
              speedMult: secondKind === 'train' ? 1.32 : 1.0,
              passed: false,
            });
          }
        }

        // Spawn a coin in an open lane
        const freeLane = ([0, 1, 2] as Lane[]).find(
          (l) => !s.obstacles.some((o) => o.y < 110 && o.lane === l)
        );
        if (freeLane !== undefined && Math.random() < 0.85) {
          s.coins.push({
            id: s.nextId++,
            lane: freeLane,
            y: -20,
            collected: false,
          });
        }
      }

      // Move obstacles and check collisions
      for (const obs of s.obstacles) {
        obs.y += s.speed * obs.speedMult * dt;
        const obsX = LANE_CENTERS[obs.lane];
        const sameLane = Math.abs(s.visualX - obsX) < 32;

        if (obs.kind === 'low') {
          const hitZ = obs.y > PLAYER_GROUND_Y - 24 && obs.y < PLAYER_GROUND_Y + 20;
          if (sameLane && hitZ && s.jumpOffset < 42) {
            const total = Math.floor(s.distanceScore + s.coinBonus);
            triggerGameOver('اصطدمت بحاجز واطي! اضغط نط في الوقت المناسب.', total);
            return;
          }
        } else {
          // Train collision footprint: front bumper to rear car
          const hitZ = obs.y > PLAYER_GROUND_Y - 18 && obs.y < PLAYER_GROUND_Y + 100;
          // Player can dodge left/right OR clear it with a well-timed jump
          if (sameLane && hitZ && s.jumpOffset < 78) {
            const total = Math.floor(s.distanceScore + s.coinBonus);
            triggerGameOver('اصطدمت بالقطار! تحرك يمين أو شمال أو اقفز فوقه.', total);
            return;
          }
        }
      }

      // Move coins and collect
      for (const c of s.coins) {
        c.y += s.speed * dt;
        if (!c.collected) {
          const cx = LANE_CENTERS[c.lane];
          const sameLane = Math.abs(s.visualX - cx) < 38;
          const nearPlayer = Math.abs(c.y - (PLAYER_GROUND_Y - s.jumpOffset * 0.35)) < 40;
          if (sameLane && nearPlayer) {
            c.collected = true;
            s.coinBonus += 15;
            s.coinsCollected += 1;
            setCoinsCount(s.coinsCollected);
            soundFX.playCoin();
          }
        }
      }

      s.obstacles = s.obstacles.filter((o) => o.y < CANVAS_H + 180);
      s.coins = s.coins.filter((c) => !c.collected && c.y < CANVAS_H + 60);

      const currentScore = Math.floor(s.distanceScore + s.coinBonus);
      if (currentScore !== s.lastScore) {
        s.lastScore = currentScore;
        setScore(currentScore);
      }

      // Render frame
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        drawFrame(ctx, s);
      }

      rafId = requestAnimationFrame(tick);
    };

    // Draw initial frame synchronously so canvas is visible immediately
    const initialCanvas = canvasRef.current;
    const initialCtx = initialCanvas?.getContext('2d');
    if (initialCtx) {
      drawFrame(initialCtx, stateRef.current);
    }

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [gameState, onScoreSubmitted, resetRunState]);

  const drawFrame = (
    ctx: CanvasRenderingContext2D,
    s: typeof stateRef.current
  ) => {
    // Urban city street background (never pitch black!)
    const streetGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    streetGrad.addColorStop(0, '#1B2840');
    streetGrad.addColorStop(0.5, '#192234');
    streetGrad.addColorStop(1, '#141B29');
    ctx.fillStyle = streetGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Side city buildings & sidewalks along left & right edges
    ctx.fillStyle = '#253249';
    ctx.fillRect(0, 0, 32, CANVAS_H);
    ctx.fillRect(CANVAS_W - 32, 0, 32, CANVAS_H);

    // Scrolling city building blocks + lit windows + streetlamps
    for (let by = -140 + s.cityOffset; by < CANVAS_H + 140; by += 140) {
      // Left building facade
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(2, by + 6, 22, 118);
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(6, by + 18, 5, 8);
      ctx.fillRect(15, by + 18, 5, 8);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(6, by + 40, 5, 8);
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(15, by + 62, 5, 8);
      ctx.fillRect(6, by + 88, 5, 8);

      // Right building facade
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(CANVAS_W - 24, by + 18, 22, 114);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(CANVAS_W - 20, by + 30, 5, 8);
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(CANVAS_W - 11, by + 30, 5, 8);
      ctx.fillRect(CANVAS_W - 20, by + 56, 5, 8);
      ctx.fillStyle = '#FB923C';
      ctx.fillRect(CANVAS_W - 11, by + 84, 5, 8);

      // Sidewalk curb highlights
      ctx.fillStyle = '#475569';
      ctx.fillRect(26, by, 6, 70);
      ctx.fillRect(CANVAS_W - 32, by, 6, 70);
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(26, by + 70, 6, 24);
      ctx.fillRect(CANVAS_W - 32, by + 70, 6, 24);
    }

    // Track lane asphalt & rails
    for (let i = 0; i < 3; i++) {
      const cx = LANE_CENTERS[i];
      ctx.fillStyle = '#222D40';
      ctx.fillRect(cx - 44, 0, 88, CANVAS_H);

      // Railway ties
      ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
      for (let y = -60 + s.roadOffset; y < CANVAS_H; y += 60) {
        ctx.fillRect(cx - 34, y, 68, 6);
      }

      // Steel rails
      ctx.fillStyle = 'rgba(203, 213, 225, 0.35)';
      ctx.fillRect(cx - 30, 0, 3, CANVAS_H);
      ctx.fillRect(cx + 27, 0, 3, CANVAS_H);
    }

    // Lane dividers
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
    ctx.setLineDash([16, 18]);
    ctx.lineDashOffset = -s.roadOffset;
    ctx.lineWidth = 2;
    [136, 244].forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_H);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Coins
    for (const c of s.coins) {
      const cx = LANE_CENTERS[c.lane];
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, c.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = '#F59E0B';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#FEF08A';
      ctx.stroke();
      ctx.fillStyle = '#78350F';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', cx, c.y + 1);
      ctx.restore();
    }

    // Obstacles (sorted back-to-front by y for clean 3D layering)
    const orderedObstacles = [...s.obstacles].sort((a, b) => a.y - b.y);
    for (const obs of orderedObstacles) {
      const ox = LANE_CENTERS[obs.lane];
      if (obs.kind === 'low') {
        // Low hurdle barrier (can jump 180px over it)
        const w = 72;
        const h = 42;
        const top = obs.y - h;
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.roundRect(ox - w / 2, top, w, h, 5);
        ctx.fill();
        // Hazard stripes
        ctx.fillStyle = '#1E293B';
        for (let sx = -w / 2 + 6; sx < w / 2 - 8; sx += 18) {
          ctx.fillRect(ox + sx, top + 6, 9, h - 12);
        }
        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 2;
        ctx.strokeRect(ox - w / 2, top, w, h);
      } else {
        // Sleek 3D Red-and-Black Rushing Train with Headlight Beam
        const depthT = Math.max(0, Math.min(1.05, obs.y / PLAYER_GROUND_Y));
        const scale = 0.64 + 0.36 * depthT;
        const frontW = 68 * scale;
        const backW = 54 * scale;
        const frontH = 52 * scale;
        const roofLen = 78 * scale;
        const frontY = obs.y;
        const frontTopY = frontY - frontH;
        const roofBackY = frontTopY - roofLen;

        ctx.save();

        // 1) Headlight beam shining forward on the tracks
        const beamGrad = ctx.createLinearGradient(0, frontY - 8 * scale, 0, frontY + 95 * scale);
        beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
        beamGrad.addColorStop(0.5, 'rgba(250, 204, 21, 0.14)');
        beamGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(ox - frontW * 0.38, frontY - 4 * scale);
        ctx.lineTo(ox + frontW * 0.38, frontY - 4 * scale);
        ctx.lineTo(ox + frontW * 0.68, frontY + 95 * scale);
        ctx.lineTo(ox - frontW * 0.68, frontY + 95 * scale);
        ctx.closePath();
        ctx.fill();

        // 2) Ground shadow under train
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.beginPath();
        ctx.roundRect(ox - frontW * 0.54, roofBackY + 10 * scale, frontW * 1.08, roofLen + frontH, 10 * scale);
        ctx.fill();

        // 3) 3D Perspective Roof (Black metallic top with twin red racing stripes)
        const roofGrad = ctx.createLinearGradient(0, roofBackY, 0, frontTopY);
        roofGrad.addColorStop(0, '#090C12');
        roofGrad.addColorStop(0.5, '#171E2C');
        roofGrad.addColorStop(1, '#222B3D');
        ctx.fillStyle = roofGrad;
        ctx.beginPath();
        ctx.moveTo(ox - backW / 2, roofBackY);
        ctx.lineTo(ox + backW / 2, roofBackY);
        ctx.lineTo(ox + frontW / 2, frontTopY);
        ctx.lineTo(ox - frontW / 2, frontTopY);
        ctx.closePath();
        ctx.fill();

        // Red racing side borders on 3D roof
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.moveTo(ox - backW / 2, roofBackY);
        ctx.lineTo(ox - backW * 0.34, roofBackY);
        ctx.lineTo(ox - frontW * 0.34, frontTopY);
        ctx.lineTo(ox - frontW / 2, frontTopY);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(ox + backW * 0.34, roofBackY);
        ctx.lineTo(ox + backW / 2, roofBackY);
        ctx.lineTo(ox + frontW / 2, frontTopY);
        ctx.lineTo(ox + frontW * 0.34, frontTopY);
        ctx.closePath();
        ctx.fill();

        // Center AC/vent ridges on roof for realistic depth
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          const t = 0.22 + i * 0.25;
          const vy = roofBackY + roofLen * t;
          const vw = (backW + (frontW - backW) * t) * 0.48;
          const vh = 10 * scale;
          ctx.beginPath();
          ctx.roundRect(ox - vw / 2, vy, vw, vh, 3 * scale);
          ctx.fill();
          ctx.stroke();
        }

        // Roof edge metallic trim
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
        ctx.lineWidth = 1.5 * scale;
        ctx.beginPath();
        ctx.moveTo(ox - backW / 2, roofBackY);
        ctx.lineTo(ox + backW / 2, roofBackY);
        ctx.lineTo(ox + frontW / 2, frontTopY);
        ctx.lineTo(ox - frontW / 2, frontTopY);
        ctx.closePath();
        ctx.stroke();

        // 4) 3D Front Cab Face (Red & Black aerodynamic locomotive nose)
        const cabGrad = ctx.createLinearGradient(0, frontTopY, 0, frontY);
        cabGrad.addColorStop(0, '#111827');
        cabGrad.addColorStop(0.55, '#0B0F17');
        cabGrad.addColorStop(0.56, '#DC2626');
        cabGrad.addColorStop(1, '#7F1D1D');
        ctx.fillStyle = cabGrad;
        ctx.beginPath();
        ctx.roundRect(ox - frontW / 2, frontTopY, frontW, frontH, [4 * scale, 4 * scale, 8 * scale, 8 * scale]);
        ctx.fill();

        // Sleek chrome/red outline around front cab
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 1.8 * scale;
        ctx.stroke();

        // Panoramic tinted cockpit windshield
        const winW = frontW * 0.74;
        const winH = frontH * 0.34;
        const winY = frontTopY + 5 * scale;
        const winGrad = ctx.createLinearGradient(ox - winW / 2, winY, ox + winW / 2, winY + winH);
        winGrad.addColorStop(0, '#0284C7');
        winGrad.addColorStop(0.45, '#38BDF8');
        winGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = winGrad;
        ctx.beginPath();
        ctx.roundRect(ox - winW / 2, winY, winW, winH, 4 * scale);
        ctx.fill();
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1 * scale;
        ctx.stroke();

        // Diagonal windshield reflection shine
        ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.beginPath();
        ctx.moveTo(ox - winW * 0.32, winY + 2 * scale);
        ctx.lineTo(ox - winW * 0.14, winY + 2 * scale);
        ctx.lineTo(ox - winW * 0.28, winY + winH - 2 * scale);
        ctx.lineTo(ox - winW * 0.42, winY + winH - 2 * scale);
        ctx.closePath();
        ctx.fill();

        // Center crimson stripe & silver emblem on nose
        ctx.fillStyle = '#090C12';
        ctx.fillRect(ox - frontW * 0.16, frontTopY + frontH * 0.62, frontW * 0.32, frontH * 0.22);
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(ox - frontW * 0.12, frontTopY + frontH * 0.66, frontW * 0.24, 2 * scale);
        ctx.fillRect(ox - frontW * 0.12, frontTopY + frontH * 0.73, frontW * 0.24, 2 * scale);

        // Dual Glowing Headlights (Left & Right) + Top Marker Light
        const lightY = frontTopY + frontH * 0.69;
        const lightOffset = frontW * 0.32;
        [-lightOffset, lightOffset].forEach((dx) => {
          const lx = ox + dx;
          const glow = ctx.createRadialGradient(lx, lightY, 1, lx, lightY, 11 * scale);
          glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
          glow.addColorStop(0.35, 'rgba(254, 240, 138, 0.85)');
          glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(lx, lightY, 11 * scale, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FEF9C3';
          ctx.beginPath();
          ctx.arc(lx, lightY, 4.2 * scale, 0, Math.PI * 2);
          ctx.fill();
        });

        // Top cab red/amber beacon light
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.roundRect(ox - 5 * scale, frontTopY + 1.5 * scale, 10 * scale, 2.5 * scale, 1.5 * scale);
        ctx.fill();

        // Heavy black lower cowcatcher / bumper bar
        ctx.fillStyle = '#090C12';
        ctx.beginPath();
        ctx.roundRect(ox - frontW * 0.46, frontY - 7 * scale, frontW * 0.92, 7 * scale, 3 * scale);
        ctx.fill();

        ctx.restore();
      }
    }

    // Player shadow (shrinks as player jumps up to 180px)
    const shadowScale = Math.max(0.35, 1 - s.jumpOffset / (JUMP_HEIGHT_PX * 1.4));
    ctx.fillStyle = `rgba(0, 0, 0, ${0.55 * shadowScale})`;
    ctx.beginPath();
    ctx.ellipse(s.visualX, PLAYER_GROUND_Y + 14, 24 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Player character rendered at PLAYER_GROUND_Y - jumpOffset (up to 180px high!)
    const py = PLAYER_GROUND_Y - s.jumpOffset;
    ctx.save();
    ctx.translate(s.visualX, py);

    // Tactical jacket body
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.roundRect(-16, -42, 32, 34, 8);
    ctx.fill();
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Tactical helmet / head
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(0, -54, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Visor
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(-8, -58, 16, 6);

    // Legs animation
    const legSwing = s.isJumping ? 6 : Math.sin(performance.now() / 65) * 6;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(-12, -8, 9, 18 + legSwing * 0.4);
    ctx.fillRect(3, -8, 9, 18 - legSwing * 0.4);

    ctx.restore();
  };

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-[#0C111C]">
      {/* Fullscreen Canvas Arena */}
      <div
        className="relative flex-1 min-h-0 w-full overflow-hidden bg-[#0C111C] select-none touch-none"
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          if (!start || gameState !== 'PLAYING') return;
          const t = e.changedTouches[0];
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 24) {
            if (dx > 0) moveRight();
            else moveLeft();
          } else if (dy < -24) {
            jump();
          }
          touchStartRef.current = null;
        }}
      >
        {/* Floating Score & Coins HUD */}
        <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-2 pointer-events-none">
          <div className="rounded-lg bg-black/55 backdrop-blur-sm border border-white/10 px-2.5 py-1">
            <span className="text-[10px] text-slate-300 ml-1">النتيجة</span>
            <span className="font-mono-num text-sm font-extrabold text-amber-400">{score}</span>
          </div>
          <div className="rounded-lg bg-black/55 backdrop-blur-sm border border-white/10 px-2.5 py-1">
            <span className="text-[10px] text-slate-300 ml-1">العملات</span>
            <span className="font-mono-num text-sm font-extrabold text-yellow-300">{coinsCount}</span>
          </div>
          {bestScore > 0 && (
            <div className="rounded-lg bg-black/55 backdrop-blur-sm border border-white/10 px-2.5 py-1">
              <span className="text-[10px] text-slate-300 ml-1">الأعلى</span>
              <span className="font-mono-num text-sm font-extrabold text-orange-400">{bestScore}</span>
            </div>
          )}
        </div>

        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-full block"
        />

        {gameState === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#0B0E14]/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-4">
            <div className="text-orange-400 font-extrabold text-2xl">انتهت الجولة!</div>
            <p className="text-sm text-slate-200 max-w-xs">{crashReason}</p>
            <div className="rounded-xl bg-[#161C29] border border-amber-500/30 px-6 py-3">
              <div className="text-xs text-slate-400">نتيجتك المسجلة بالمسابقة</div>
              <div className="font-mono-num text-3xl font-extrabold text-amber-400 mt-1">{score}</div>
            </div>
            <button
              type="button"
              onClick={startGame}
              className="w-full max-w-xs min-h-[48px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98]"
            >
              <RotateCcw className="w-5 h-5" />
              <span>العب مرة أخرى</span>
            </button>
          </div>
        )}
      </div>

      {/* Compact Fixed Bottom Controls */}
      <div
        dir="ltr"
        className="shrink-0 w-full bg-[#0D111A] border-t border-white/10 px-2 py-1.5 grid grid-cols-3 gap-2"
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            moveLeft();
          }}
          className="h-11 rounded-lg bg-[#171D2B] border border-white/15 text-white font-bold text-xs flex items-center justify-center gap-1 active:scale-95 active:bg-amber-500/20"
        >
          <ArrowLeft className="w-4 h-4 text-amber-400" />
          <span>شمال</span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            jump();
          }}
          className="h-11 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-1 active:scale-95 shadow-md shadow-amber-500/20"
        >
          <ArrowUp className="w-4 h-4" />
          <span>نط</span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            moveRight();
          }}
          className="h-11 rounded-lg bg-[#171D2B] border border-white/15 text-white font-bold text-xs flex items-center justify-center gap-1 active:scale-95 active:bg-amber-500/20"
        >
          <span>يمين</span>
          <ArrowRight className="w-4 h-4 text-amber-400" />
        </button>
      </div>
    </div>
  );
}
