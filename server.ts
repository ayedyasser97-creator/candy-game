import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  DAILY_REWARDS,
  WHEEL_SEGMENTS,
  WHEEL_SPIN_COST,
  WHEEL_FREE_COOLDOWN_MS,
  REWARDED_AD_POINTS,
  REFERRAL_POINTS,
  PLAY_TIMER_TARGET_SECONDS,
  PLAY_TIMER_REDUCE_SECONDS,
  PLAY_TIMER_BONUS_POINTS,
  ENTER_EXIT_AD_THRESHOLD,
  SUBWAY_DAILY_PRIZES,
  STORE_PACKAGES,
} from './shared/catalog';

dotenv.config();

interface StoredPlayer {
  id: string;
  shortId: string;
  secretHash: string;
  name: string;
  points: number;
  totalPointsEarned: number;
  adsWatched: number;
  phone: string | null;
  referralCode: string;
  referredBy: string | null;
  referralAdCompleted: boolean;
  referralCount: number;
  dailyStreak: number;
  lastDailyClaimDate: string | null;
  lastFreeSpinAt: number | null;
  playTimerSeconds: number;
  enterExitCount: number;
  createdAt: number;
}

interface StoredScore {
  playerId: string;
  playerName: string;
  score: number;
  dateKey: string;
  updatedAt: number;
}

interface StoredOrder {
  id: string;
  playerId: string;
  playerShortId?: string;
  playerName: string;
  phone?: string;
  gamePlayerId: string;
  gameType: 'pubg' | 'freefire';
  packageLabel: string;
  requestedAmount?: number;
  pointsCost: number;
  status: 'pending' | 'completed' | 'rejected';
  createdAt: string;
  updatedAt?: string;
}

interface StoredChargeRecord {
  id: string;
  playerId: string;
  playerShortId: string;
  playerName: string;
  phone: string | null;
  gamePlayerId: string | null;
  amount: number;
  pointsDeducted: number;
  orderId: string | null;
  createdAt: string;
}

interface DatabaseSchema {
  players: Record<string, StoredPlayer>;
  subwayScores: StoredScore[];
  dailyAwardsDistributed: Record<string, boolean>;
  orders: StoredOrder[];
  topUpHistory: StoredChargeRecord[];
  adminConfig: {
    passcodeHash: string | null;
    passcodeSalt: string | null;
  };
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TIMEZONE = 'Africa/Cairo';

function getCairoDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function getYesterdayCairoDateKey(): string {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return getCairoDateKey(d);
}

function getSecondsToCairoMidnight(): number {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const second = Number(parts.find((p) => p.type === 'second')?.value ?? 0);
  const elapsed = hour * 3600 + minute * 60 + second;
  return Math.max(1, 86400 - elapsed);
}

function generateUniqueShortId(used: Set<string>): string {
  let candidate = String(crypto.randomInt(100000, 999999));
  while (used.has(candidate)) {
    candidate = String(crypto.randomInt(100000, 999999));
  }
  used.add(candidate);
  return candidate;
}

function loadDb(): DatabaseSchema {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial: DatabaseSchema = {
      players: {},
      subwayScores: [],
      dailyAwardsDistributed: {},
      orders: [],
      topUpHistory: [],
      adminConfig: {
        passcodeHash: null,
        passcodeSalt: null,
      },
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    const players = parsed.players ?? {};
    const usedShortIds = new Set<string>(
      Object.values(players)
        .map((p) => p.shortId)
        .filter((v): v is string => Boolean(v))
    );
    let dirty = false;
    for (const p of Object.values(players)) {
      if (!p.shortId) {
        p.shortId = generateUniqueShortId(usedShortIds);
        dirty = true;
      }
      if (typeof p.totalPointsEarned !== 'number') {
        p.totalPointsEarned = p.points ?? 0;
        dirty = true;
      }
      if (typeof p.adsWatched !== 'number') {
        p.adsWatched = 0;
        dirty = true;
      }
      if (p.phone === undefined) {
        p.phone = null;
        dirty = true;
      }
    }
    const orders = parsed.orders ?? [];
    for (const o of orders) {
      if (!o.playerShortId && players[o.playerId]?.shortId) {
        o.playerShortId = players[o.playerId].shortId;
        dirty = true;
      }
    }
    const loaded: DatabaseSchema = {
      players,
      subwayScores: parsed.subwayScores ?? [],
      dailyAwardsDistributed: parsed.dailyAwardsDistributed ?? {},
      orders,
      topUpHistory: parsed.topUpHistory ?? [],
      adminConfig: parsed.adminConfig ?? { passcodeHash: null, passcodeSalt: null },
    };
    if (dirty) {
      fs.writeFileSync(DB_FILE, JSON.stringify(loaded, null, 2), 'utf-8');
    }
    return loaded;
  } catch {
    return {
      players: {},
      subwayScores: [],
      dailyAwardsDistributed: {},
      orders: [],
      topUpHistory: [],
      adminConfig: { passcodeHash: null, passcodeSalt: null },
    };
  }
}

let db: DatabaseSchema = loadDb();

function saveDb(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

function hashSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: Date.now() + 12 * 60 * 60 * 1000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!timingSafeEqualStr(sig, expectedSig)) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      role: string;
      exp: number;
    };
    return decoded.role === 'admin' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function generateReferralCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'EKS';
  for (let i = 0; i < 5; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

function settlePastDailySubwayPrizes(): void {
  const todayKey = getCairoDateKey();
  const pastDates = Array.from(
    new Set(db.subwayScores.map((s) => s.dateKey).filter((d) => d < todayKey))
  );
  let changed = false;
  for (const dateKey of pastDates) {
    if (db.dailyAwardsDistributed[dateKey]) continue;
    const ranked = db.subwayScores
      .filter((s) => s.dateKey === dateKey)
      .sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt)
      .slice(0, 3);
    ranked.forEach((entry, idx) => {
      const prize = SUBWAY_DAILY_PRIZES[idx];
      const player = db.players[entry.playerId];
      if (player && prize) {
        player.points += prize;
      }
    });
    db.dailyAwardsDistributed[dateKey] = true;
    changed = true;
  }
  if (changed) saveDb();
}

function creditPlayerPoints(p: StoredPlayer, amount: number): void {
  if (amount <= 0) return;
  p.points += amount;
  p.totalPointsEarned = (p.totalPointsEarned ?? 0) + amount;
}

function serializePlayer(p: StoredPlayer) {
  const todayKey = getCairoDateKey();
  const yesterdayKey = getYesterdayCairoDateKey();
  const canClaimDailyToday = p.lastDailyClaimDate !== todayKey;

  let effectiveStreak = p.dailyStreak;
  if (p.lastDailyClaimDate && p.lastDailyClaimDate !== todayKey && p.lastDailyClaimDate !== yesterdayKey) {
    effectiveStreak = 0;
  }

  let nextDailyDay = 1;
  if (!canClaimDailyToday) {
    nextDailyDay = effectiveStreak;
  } else if (p.lastDailyClaimDate === yesterdayKey) {
    nextDailyDay = effectiveStreak >= 10 ? 1 : effectiveStreak + 1;
  } else {
    nextDailyDay = 1;
  }

  return {
    id: p.id,
    shortId: p.shortId,
    name: p.name,
    points: p.points,
    totalPointsEarned: p.totalPointsEarned ?? p.points,
    adsWatched: p.adsWatched ?? 0,
    phone: p.phone ?? null,
    referralCode: p.referralCode,
    referredBy: p.referredBy,
    referralAdCompleted: p.referralAdCompleted,
    referralCount: p.referralCount,
    dailyStreak: effectiveStreak,
    lastDailyClaimDate: p.lastDailyClaimDate,
    lastFreeSpinAt: p.lastFreeSpinAt,
    playTimerSeconds: p.playTimerSeconds,
    enterExitCount: p.enterExitCount,
    todayKey,
    canClaimDailyToday,
    nextDailyDay,
  };
}

function buildAdminStats() {
  const todayKey = getCairoDateKey();
  const todayRequestsCount = db.orders.filter(
    (o) => getCairoDateKey(new Date(o.createdAt)) === todayKey
  ).length;
  const completedChargesCount =
    db.orders.filter((o) => o.status === 'completed').length +
    db.topUpHistory.filter((c) => !c.orderId).length;
  const pendingOrdersCount = db.orders.filter((o) => o.status === 'pending').length;

  return {
    todayRequestsCount,
    completedChargesCount,
    pendingOrdersCount,
    totalPlayers: Object.keys(db.players).length,
  };
}

function buildAdminPlayerDetails(p: StoredPlayer) {
  const playerOrders = db.orders.filter((o) => o.playerId === p.id).slice().reverse();
  const playerCharges = db.topUpHistory.filter((c) => c.playerId === p.id).slice().reverse();
  const gamePlayerIds = Array.from(
    new Set(playerOrders.map((o) => o.gamePlayerId).filter(Boolean))
  );
  const latestOrderPhone = playerOrders.find((o) => o.phone)?.phone ?? null;

  return {
    id: p.id,
    shortId: p.shortId,
    name: p.name,
    points: p.points,
    totalPointsEarned: p.totalPointsEarned ?? p.points,
    adsWatched: p.adsWatched ?? 0,
    phone: p.phone || latestOrderPhone,
    referralCode: p.referralCode,
    gamePlayerIds,
    hasRequestedTopUp: playerOrders.length > 0,
    hasPendingTopUp: playerOrders.some((o) => o.status === 'pending'),
    orders: playerOrders,
    charges: playerCharges,
  };
}

interface AuthedRequest extends Request {
  player?: StoredPlayer;
}

function requirePlayer(req: AuthedRequest, res: Response, next: NextFunction): void {
  const playerId = String(req.headers['x-player-id'] ?? '');
  const playerSecret = String(req.headers['x-player-secret'] ?? '');
  const player = db.players[playerId];
  if (!player || !playerSecret || !timingSafeEqualStr(player.secretHash, hashSecret(playerSecret))) {
    res.status(401).json({ error: 'جلسة اللاعب غير صالحة' });
    return;
  }
  req.player = player;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = String(req.headers.authorization ?? '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !verifyAdminToken(token)) {
    res.status(401).json({ error: 'غير مصرح بالدخول' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // Initialize or restore player session
  app.post('/api/player/init', (req: Request, res: Response) => {
    settlePastDailySubwayPrizes();
    const { playerId, playerSecret } = (req.body ?? {}) as { playerId?: string; playerSecret?: string };

    if (playerId && playerSecret && db.players[playerId]) {
      const existing = db.players[playerId];
      if (timingSafeEqualStr(existing.secretHash, hashSecret(playerSecret))) {
        existing.playTimerSeconds = 0;
        saveDb();
        res.json({
          player: serializePlayer(existing),
          playerId: existing.id,
          playerSecret,
          orders: db.orders.filter((o) => o.playerId === existing.id).slice().reverse(),
        });
        return;
      }
    }

    const newId = crypto.randomUUID();
    const newSecret = crypto.randomBytes(24).toString('hex');
    let code = generateReferralCode();
    const usedCodes = new Set(Object.values(db.players).map((p) => p.referralCode));
    while (usedCodes.has(code)) {
      code = generateReferralCode();
    }

    const shortNum = crypto.randomInt(1000, 9999);
    const usedShortIds = new Set(Object.values(db.players).map((p) => p.shortId).filter(Boolean));
    const created: StoredPlayer = {
      id: newId,
      shortId: generateUniqueShortId(usedShortIds),
      secretHash: hashSecret(newSecret),
      name: `بطل_${shortNum}`,
      points: 0,
      totalPointsEarned: 0,
      adsWatched: 0,
      phone: null,
      referralCode: code,
      referredBy: null,
      referralAdCompleted: false,
      referralCount: 0,
      dailyStreak: 0,
      lastDailyClaimDate: null,
      lastFreeSpinAt: null,
      playTimerSeconds: 0,
      enterExitCount: 0,
      createdAt: Date.now(),
    };

    db.players[newId] = created;
    saveDb();

    res.json({
      player: serializePlayer(created),
      playerId: newId,
      playerSecret: newSecret,
      orders: [],
    });
  });

  // Update player nickname
  app.patch('/api/player/name', requirePlayer, (req: AuthedRequest, res: Response) => {
    const rawName = String(req.body?.name ?? '').trim();
    if (rawName.length < 2 || rawName.length > 24) {
      res.status(400).json({ error: 'يجب أن يكون اسم اللاعب بين حرفين و24 حرفاً' });
      return;
    }
    const player = req.player!;
    player.name = rawName;
    const todayKey = getCairoDateKey();
    for (const s of db.subwayScores) {
      if (s.playerId === player.id && s.dateKey === todayKey) {
        s.playerName = rawName;
      }
    }
    saveDb();
    res.json({ player: serializePlayer(player) });
  });

  // Claim daily reward
  app.post('/api/daily/claim', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    const todayKey = getCairoDateKey();
    const yesterdayKey = getYesterdayCairoDateKey();

    if (player.lastDailyClaimDate === todayKey) {
      res.status(400).json({ error: 'تم استلام جائزة اليوم بالفعل' });
      return;
    }

    let nextDay = 1;
    if (player.lastDailyClaimDate === yesterdayKey) {
      nextDay = player.dailyStreak >= 10 ? 1 : player.dailyStreak + 1;
    } else {
      nextDay = 1;
    }

    const reward = DAILY_REWARDS[nextDay - 1] ?? 10;
    creditPlayerPoints(player, reward);
    player.dailyStreak = nextDay;
    player.lastDailyClaimDate = todayKey;
    saveDb();

    res.json({
      reward,
      day: nextDay,
      player: serializePlayer(player),
    });
  });

  // Rewarded video ad (+10 points ONLY)
  app.post('/api/ads/reward', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    creditPlayerPoints(player, REWARDED_AD_POINTS);
    player.adsWatched = (player.adsWatched ?? 0) + 1;
    saveDb();
    res.json({
      awarded: REWARDED_AD_POINTS,
      player: serializePlayer(player),
    });
  });

  // Enter/Exit mandatory ad counter
  app.post('/api/enter-exit/increment', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    if (player.enterExitCount < ENTER_EXIT_AD_THRESHOLD) {
      player.enterExitCount += 1;
      saveDb();
    }
    res.json({
      enterExitCount: player.enterExitCount,
      requiresMandatoryAd: player.enterExitCount >= ENTER_EXIT_AD_THRESHOLD,
      player: serializePlayer(player),
    });
  });

  app.post('/api/enter-exit/reset', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    player.enterExitCount = 0;
    player.adsWatched = (player.adsWatched ?? 0) + 1;
    saveDb();
    res.json({ player: serializePlayer(player) });
  });

  // Referral code application (only after friend finishes simulated ad)
  app.post('/api/referral/validate', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    if (player.referredBy) {
      res.status(400).json({ error: 'تم استخدام كود دعوة مسبقاً لهذا الحساب' });
      return;
    }
    if (!code) {
      res.status(400).json({ error: 'من فضلك أدخل كود الدعوة' });
      return;
    }
    if (code === player.referralCode) {
      res.status(400).json({ error: 'لا يمكنك استخدام كود الدعوة الخاص بك' });
      return;
    }
    const owner = Object.values(db.players).find((p) => p.referralCode === code);
    if (!owner) {
      res.status(404).json({ error: 'كود الدعوة غير صحيح' });
      return;
    }
    res.json({ valid: true, ownerName: owner.name });
  });

  app.post('/api/referral/complete', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    if (player.referredBy) {
      res.status(400).json({ error: 'تم استخدام كود دعوة مسبقاً لهذا الحساب' });
      return;
    }
    if (code === player.referralCode) {
      res.status(400).json({ error: 'لا يمكنك استخدام كود الدعوة الخاص بك' });
      return;
    }
    const owner = Object.values(db.players).find((p) => p.referralCode === code);
    if (!owner) {
      res.status(404).json({ error: 'كود الدعوة غير موجود' });
      return;
    }

    creditPlayerPoints(owner, REFERRAL_POINTS);
    owner.referralCount += 1;
    creditPlayerPoints(player, REFERRAL_POINTS);
    player.adsWatched = (player.adsWatched ?? 0) + 1;
    player.referredBy = owner.referralCode;
    player.referralAdCompleted = true;
    saveDb();

    res.json({
      awarded: REFERRAL_POINTS,
      ownerName: owner.name,
      player: serializePlayer(player),
    });
  });

  // 10-minute active play timer endpoints
  app.post('/api/timer/sync', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    const rawDelta = Number(req.body?.deltaSeconds ?? 0);
    const delta = Number.isFinite(rawDelta) ? Math.max(0, Math.min(30, Math.floor(rawDelta))) : 0;
    player.playTimerSeconds = Math.min(PLAY_TIMER_TARGET_SECONDS, player.playTimerSeconds + delta);
    saveDb();
    res.json({
      playTimerSeconds: player.playTimerSeconds,
      completed: player.playTimerSeconds >= PLAY_TIMER_TARGET_SECONDS,
      player: serializePlayer(player),
    });
  });

  app.post('/api/timer/reduce', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    player.playTimerSeconds = Math.min(
      PLAY_TIMER_TARGET_SECONDS,
      player.playTimerSeconds + PLAY_TIMER_REDUCE_SECONDS
    );
    player.adsWatched = (player.adsWatched ?? 0) + 1;
    saveDb();
    res.json({
      playTimerSeconds: player.playTimerSeconds,
      completed: player.playTimerSeconds >= PLAY_TIMER_TARGET_SECONDS,
      player: serializePlayer(player),
    });
  });

  app.post('/api/timer/reset', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    player.playTimerSeconds = 0;
    saveDb();
    res.json({
      playTimerSeconds: 0,
      player: serializePlayer(player),
    });
  });

  app.post('/api/timer/claim', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    if (player.playTimerSeconds < PLAY_TIMER_TARGET_SECONDS) {
      res.status(400).json({ error: 'لم يكتمل عداد الـ 10 دقائق بعد' });
      return;
    }
    creditPlayerPoints(player, PLAY_TIMER_BONUS_POINTS);
    player.adsWatched = (player.adsWatched ?? 0) + 1;
    player.playTimerSeconds = 0;
    saveDb();
    res.json({
      awarded: PLAY_TIMER_BONUS_POINTS,
      player: serializePlayer(player),
    });
  });

  // Spin Wheel (1st spin per hour free, subsequent spins 20 points, exact 11 prizes)
  app.post('/api/games/wheel/spin', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    const now = Date.now();
    const isFreeAvailable =
      player.lastFreeSpinAt === null || now - player.lastFreeSpinAt >= WHEEL_FREE_COOLDOWN_MS;

    if (!isFreeAvailable && player.points < WHEEL_SPIN_COST) {
      res.status(400).json({ error: `تحتاج إلى ${WHEEL_SPIN_COST} نقطة على الأقل للفة إضافية` });
      return;
    }

    if (isFreeAvailable) {
      player.lastFreeSpinAt = now;
    } else {
      player.points -= WHEEL_SPIN_COST;
    }

    const prizeIndex = crypto.randomInt(0, WHEEL_SEGMENTS.length);
    const prizePoints = WHEEL_SEGMENTS[prizeIndex];
    creditPlayerPoints(player, prizePoints);
    saveDb();

    res.json({
      prizeIndex,
      prizePoints,
      usedFreeSpin: isFreeAvailable,
      player: serializePlayer(player),
    });
  });

  // Subway daily score submission
  app.post('/api/games/subway/score', requirePlayer, (req: AuthedRequest, res: Response) => {
    settlePastDailySubwayPrizes();
    const player = req.player!;
    const rawScore = Number(req.body?.score ?? 0);
    const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(1_000_000, Math.floor(rawScore))) : 0;
    const todayKey = getCairoDateKey();

    const existing = db.subwayScores.find(
      (s) => s.playerId === player.id && s.dateKey === todayKey
    );

    if (existing) {
      if (score > existing.score) {
        existing.score = score;
        existing.updatedAt = Date.now();
      }
      existing.playerName = player.name;
    } else if (score > 0) {
      db.subwayScores.push({
        playerId: player.id,
        playerName: player.name,
        score,
        dateKey: todayKey,
        updatedAt: Date.now(),
      });
    }

    saveDb();
    res.json({ ok: true, todayKey });
  });

  // Daily Subway Leaderboard
  app.get('/api/leaderboard', requirePlayer, (req: AuthedRequest, res: Response) => {
    settlePastDailySubwayPrizes();
    const player = req.player!;
    const todayKey = getCairoDateKey();
    const yesterdayKey = getYesterdayCairoDateKey();

    const todaySorted = db.subwayScores
      .filter((s) => s.dateKey === todayKey)
      .sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt);

    const entries = todaySorted.map((s, idx) => ({
      playerId: s.playerId,
      playerName: s.playerName,
      score: s.score,
      rank: idx + 1,
    }));

    const myEntry = entries.find((e) => e.playerId === player.id);

    const yesterdayWinners = db.subwayScores
      .filter((s) => s.dateKey === yesterdayKey)
      .sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt)
      .slice(0, 3)
      .map((s, idx) => ({
        playerId: s.playerId,
        playerName: s.playerName,
        score: s.score,
        rank: idx + 1,
      }));

    res.json({
      todayKey,
      secondsToMidnight: getSecondsToCairoMidnight(),
      entries: entries.slice(0, 50),
      myBestToday: myEntry?.score ?? 0,
      myRankToday: myEntry?.rank ?? null,
      yesterdayWinners,
    });
  });

  // Store redemption
  app.post('/api/store/redeem', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    const packageId = String(req.body?.packageId ?? '');
    const gamePlayerId = String(req.body?.gamePlayerId ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();

    const pkg = STORE_PACKAGES.find((p) => p.id === packageId);
    if (!pkg) {
      res.status(400).json({ error: 'الباقة المختارة غير متاحة' });
      return;
    }
    if (gamePlayerId.length < 3 || gamePlayerId.length > 40) {
      res.status(400).json({ error: 'من فضلك أدخل ID اللاعب بشكل صحيح' });
      return;
    }
    if (phone && (phone.length < 6 || phone.length > 24)) {
      res.status(400).json({ error: 'من فضلك أدخل رقم الهاتف بشكل صحيح' });
      return;
    }
    if (player.points < pkg.pointsCost) {
      res.status(400).json({ error: 'نقاطك الحالية غير كافية لهذه الشحنة' });
      return;
    }

    player.points -= pkg.pointsCost;
    if (phone) {
      player.phone = phone;
    }

    const order: StoredOrder = {
      id: `ORD-${crypto.randomInt(100000, 999999)}`,
      playerId: player.id,
      playerShortId: player.shortId,
      playerName: player.name,
      phone: phone || player.phone || undefined,
      gamePlayerId,
      gameType: pkg.gameType,
      packageLabel: pkg.label,
      requestedAmount: pkg.amount,
      pointsCost: pkg.pointsCost,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    db.orders.push(order);
    saveDb();

    res.json({
      message: 'تم استلام طلبك بنجاح',
      order,
      player: serializePlayer(player),
      orders: db.orders.filter((o) => o.playerId === player.id).slice().reverse(),
    });
  });

  app.get('/api/store/orders', requirePlayer, (req: AuthedRequest, res: Response) => {
    const player = req.player!;
    res.json({
      orders: db.orders.filter((o) => o.playerId === player.id).slice().reverse(),
    });
  });

  // Secret Admin Status / First-Run Setup / Login / Orders Management / Player Lookup & Charge
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const hashConfigured = Boolean(db.adminConfig.passcodeHash && db.adminConfig.passcodeSalt);
    res.json({
      needsSetup: !envConfigured && !hashConfigured,
      envManaged: envConfigured,
    });
  });

  app.post('/api/admin/setup', (req: Request, res: Response) => {
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass || (db.adminConfig.passcodeHash && db.adminConfig.passcodeSalt)) {
      res.status(403).json({ error: 'تم إعداد كلمة سر الأدمن بالفعل' });
      return;
    }
    const passcode = String(req.body?.passcode ?? '');
    if (passcode.length < 4 || passcode.length > 64) {
      res.status(400).json({ error: 'يجب أن تكون كلمة السر 4 أحرف على الأقل' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    db.adminConfig = {
      passcodeSalt: salt,
      passcodeHash: hashPasscode(passcode, salt),
    };
    saveDb();
    res.json({ token: signAdminToken() });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const passcode = String(req.body?.passcode ?? '');
    const envPass = process.env.ADMIN_PASSCODE?.trim();

    if (envPass) {
      if (!timingSafeEqualStr(passcode, envPass)) {
        res.status(401).json({ error: 'كلمة السر غير صحيحة' });
        return;
      }
      res.json({ token: signAdminToken() });
      return;
    }

    if (!db.adminConfig.passcodeHash || !db.adminConfig.passcodeSalt) {
      res.status(400).json({ error: 'لم يتم تعيين كلمة سر الأدمن بعد' });
      return;
    }

    const candidateHash = hashPasscode(passcode, db.adminConfig.passcodeSalt);
    if (!timingSafeEqualStr(candidateHash, db.adminConfig.passcodeHash)) {
      res.status(401).json({ error: 'كلمة السر غير صحيحة' });
      return;
    }

    res.json({ token: signAdminToken() });
  });

  app.get('/api/admin/orders', requireAdmin, (_req: Request, res: Response) => {
    const stats = buildAdminStats();
    res.json({
      orders: db.orders.slice().reverse(),
      charges: db.topUpHistory.slice().reverse(),
      stats,
      totalPlayers: stats.totalPlayers,
    });
  });

  app.get('/api/admin/player/:query', requireAdmin, (req: Request, res: Response) => {
    const q = decodeURIComponent(String(req.params.query ?? '')).trim();
    if (!q) {
      res.status(400).json({ error: 'من فضلك أدخل ID اللاعب للبحث' });
      return;
    }
    const qLower = q.toLowerCase();
    const playersList = Object.values(db.players);

    let found =
      playersList.find(
        (p) =>
          p.shortId === q ||
          p.id.toLowerCase() === qLower ||
          p.referralCode.toLowerCase() === qLower ||
          (p.phone && p.phone === q)
      ) ?? null;

    if (!found) {
      const matchedOrder = db.orders.find(
        (o) =>
          o.gamePlayerId.toLowerCase() === qLower ||
          o.id.toLowerCase() === qLower ||
          (o.phone && o.phone === q) ||
          o.playerShortId === q
      );
      if (matchedOrder && db.players[matchedOrder.playerId]) {
        found = db.players[matchedOrder.playerId];
      }
    }

    if (!found) {
      found =
        playersList.find(
          (p) =>
            p.id.toLowerCase().startsWith(qLower) ||
            p.shortId.includes(q) ||
            p.name.toLowerCase().includes(qLower)
        ) ?? null;
    }

    if (!found) {
      res.status(404).json({ error: 'لم يتم العثور على لاعب بهذا الـ ID' });
      return;
    }

    res.json({
      player: buildAdminPlayerDetails(found),
    });
  });

  app.post('/api/admin/player/:id/charge', requireAdmin, (req: Request, res: Response) => {
    const targetKey = decodeURIComponent(String(req.params.id ?? '')).trim();
    const player =
      db.players[targetKey] ??
      Object.values(db.players).find((p) => p.shortId === targetKey);

    if (!player) {
      res.status(404).json({ error: 'اللاعب غير موجود' });
      return;
    }

    const rawAmount = Number(req.body?.amount ?? 0);
    const amount = Number.isFinite(rawAmount) ? Math.floor(rawAmount) : 0;
    if (amount <= 0 || amount > 100000) {
      res.status(400).json({ error: 'من فضلك أدخل مبلغ شحن صحيح (مثلاً 10 أو 20 أو 50)' });
      return;
    }

    const rawDeduct = Number(req.body?.pointsToDeduct ?? 0);
    const pointsToDeduct = Number.isFinite(rawDeduct) ? Math.max(0, Math.floor(rawDeduct)) : 0;
    if (pointsToDeduct > player.points) {
      res.status(400).json({
        error: `نقاط اللاعب الحالية (${player.points}) غير كافية لخصم ${pointsToDeduct} نقطة`,
      });
      return;
    }

    const requestedOrderId = req.body?.orderId ? String(req.body.orderId) : null;
    let fulfilledOrder: StoredOrder | undefined;
    if (requestedOrderId) {
      fulfilledOrder = db.orders.find(
        (o) => o.id === requestedOrderId && o.playerId === player.id && o.status === 'pending'
      );
    } else {
      fulfilledOrder = db.orders.find(
        (o) => o.playerId === player.id && o.status === 'pending'
      );
    }

    if (pointsToDeduct > 0) {
      player.points -= pointsToDeduct;
    }

    const nowIso = new Date().toISOString();
    if (fulfilledOrder) {
      fulfilledOrder.status = 'completed';
      fulfilledOrder.updatedAt = nowIso;
    }

    const latestOrderWithInfo = db.orders
      .slice()
      .reverse()
      .find((o) => o.playerId === player.id);

    const charge: StoredChargeRecord = {
      id: `CHG-${crypto.randomInt(100000, 999999)}`,
      playerId: player.id,
      playerShortId: player.shortId,
      playerName: player.name,
      phone: player.phone || fulfilledOrder?.phone || latestOrderWithInfo?.phone || null,
      gamePlayerId: fulfilledOrder?.gamePlayerId || latestOrderWithInfo?.gamePlayerId || null,
      amount,
      pointsDeducted: pointsToDeduct,
      orderId: fulfilledOrder?.id ?? null,
      createdAt: nowIso,
    };

    db.topUpHistory.push(charge);
    saveDb();

    const stats = buildAdminStats();
    res.json({
      charge,
      playerDetails: buildAdminPlayerDetails(player),
      orders: db.orders.slice().reverse(),
      charges: db.topUpHistory.slice().reverse(),
      stats,
    });
  });

  app.patch('/api/admin/orders/:id', requireAdmin, (req: Request, res: Response) => {
    const orderId = String(req.params.id ?? '');
    const status = req.body?.status;
    if (status !== 'completed' && status !== 'rejected') {
      res.status(400).json({ error: 'حالة غير صالحة' });
      return;
    }
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ error: 'الطلب غير موجود' });
      return;
    }

    // Refund points if transitioning to rejected from pending
    if (order.status === 'pending' && status === 'rejected') {
      const player = db.players[order.playerId];
      if (player) {
        player.points += order.pointsCost;
      }
    }

    order.status = status;
    order.updatedAt = new Date().toISOString();
    saveDb();

    res.json({
      order,
      stats: buildAdminStats(),
    });
  });

  // Vite middleware in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ekseb Points server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
