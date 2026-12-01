import {
  AdminChargeRecord,
  AdminPlayerDetails,
  AdminStats,
  LeaderboardData,
  PlayerProfile,
  TopUpOrder,
} from '../types';

const STORAGE_ID_KEY = 'ekseb_player_id';
const STORAGE_SECRET_KEY = 'ekseb_player_secret';

let memoryCreds: { playerId?: string; playerSecret?: string } = {};
let pendingInit: Promise<{ player: PlayerProfile; orders: TopUpOrder[] }> | null = null;

function getStoredCreds(): { playerId?: string; playerSecret?: string } {
  if (memoryCreds.playerId && memoryCreds.playerSecret) {
    return memoryCreds;
  }
  try {
    const playerId = localStorage.getItem(STORAGE_ID_KEY) ?? undefined;
    const playerSecret = localStorage.getItem(STORAGE_SECRET_KEY) ?? undefined;
    if (playerId && playerSecret) {
      memoryCreds = { playerId, playerSecret };
    }
    return memoryCreds;
  } catch {
    return memoryCreds;
  }
}

function saveCreds(playerId: string, playerSecret: string): void {
  memoryCreds = { playerId, playerSecret };
  try {
    localStorage.setItem(STORAGE_ID_KEY, playerId);
    localStorage.setItem(STORAGE_SECRET_KEY, playerSecret);
  } catch {
    // ignore storage errors; in-memory credentials remain active
  }
}

function clearCreds(): void {
  memoryCreds = {};
  try {
    localStorage.removeItem(STORAGE_ID_KEY);
    localStorage.removeItem(STORAGE_SECRET_KEY);
  } catch {
    // ignore
  }
}

async function doFetch(url: string, options: RequestInit): Promise<Response> {
  const { playerId, playerSecret } = getStoredCreds();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (playerId && playerSecret) {
    headers['x-player-id'] = playerId;
    headers['x-player-secret'] = playerSecret;
  }
  return fetch(url, { ...options, headers });
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const current = getStoredCreds();
  if (!current.playerId || !current.playerSecret) {
    await initPlayerSession();
  }

  let res = await doFetch(url, options);

  // If session became invalid on the server, silently recreate a fresh session and retry once
  if (res.status === 401) {
    clearCreds();
    await initPlayerSession();
    res = await doFetch(url, options);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'حدث خطأ غير متوقع');
  }
  return data as T;
}

export async function initPlayerSession(): Promise<{
  player: PlayerProfile;
  orders: TopUpOrder[];
}> {
  if (pendingInit) return pendingInit;

  pendingInit = (async () => {
    const creds = getStoredCreds();
    const res = await fetch('/api/player/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(creds),
    });
    const data = (await res.json()) as {
      player: PlayerProfile;
      playerId: string;
      playerSecret: string;
      orders: TopUpOrder[];
    };
    if (!res.ok) {
      throw new Error('تعذر تحميل بيانات اللاعب');
    }
    saveCreds(data.playerId, data.playerSecret);
    return { player: data.player, orders: data.orders };
  })();

  try {
    return await pendingInit;
  } finally {
    pendingInit = null;
  }
}

export async function updatePlayerName(name: string): Promise<PlayerProfile> {
  const data = await apiFetch<{ player: PlayerProfile }>('/api/player/name', {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  });
  return data.player;
}

export async function claimDailyReward(): Promise<{
  reward: number;
  day: number;
  player: PlayerProfile;
}> {
  return apiFetch('/api/daily/claim', { method: 'POST' });
}

export async function claimRewardedVideoAd(): Promise<{
  awarded: number;
  player: PlayerProfile;
}> {
  return apiFetch('/api/ads/reward', { method: 'POST' });
}

export async function incrementEnterExitCounter(): Promise<{
  enterExitCount: number;
  requiresMandatoryAd: boolean;
  player: PlayerProfile;
}> {
  return apiFetch('/api/enter-exit/increment', { method: 'POST' });
}

export async function resetEnterExitCounter(): Promise<{ player: PlayerProfile }> {
  return apiFetch('/api/enter-exit/reset', { method: 'POST' });
}

export async function validateReferralCode(code: string): Promise<{ valid: boolean; ownerName: string }> {
  return apiFetch('/api/referral/validate', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function completeReferralAd(code: string): Promise<{
  awarded: number;
  ownerName: string;
  player: PlayerProfile;
}> {
  return apiFetch('/api/referral/complete', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function syncPlayTimer(deltaSeconds: number): Promise<{
  playTimerSeconds: number;
  completed: boolean;
  player: PlayerProfile;
}> {
  return apiFetch('/api/timer/sync', {
    method: 'POST',
    body: JSON.stringify({ deltaSeconds }),
  });
}

export async function reducePlayTimerByAd(): Promise<{
  playTimerSeconds: number;
  completed: boolean;
  player: PlayerProfile;
}> {
  return apiFetch('/api/timer/reduce', { method: 'POST' });
}

export async function resetPlayTimer(): Promise<{
  playTimerSeconds: number;
  player: PlayerProfile;
}> {
  return apiFetch('/api/timer/reset', { method: 'POST' });
}

export async function claimPlayTimerBonus(): Promise<{
  awarded: number;
  player: PlayerProfile;
}> {
  return apiFetch('/api/timer/claim', { method: 'POST' });
}

export async function spinWheelServer(): Promise<{
  prizeIndex: number;
  prizePoints: number;
  usedFreeSpin: boolean;
  player: PlayerProfile;
}> {
  return apiFetch('/api/games/wheel/spin', { method: 'POST' });
}

export async function submitSubwayScore(score: number): Promise<{ ok: boolean }> {
  return apiFetch('/api/games/subway/score', {
    method: 'POST',
    body: JSON.stringify({ score }),
  });
}

export async function fetchLeaderboard(): Promise<LeaderboardData> {
  return apiFetch('/api/leaderboard');
}

export async function redeemStorePackage(
  packageId: string,
  gamePlayerId: string,
  phone?: string
): Promise<{
  message: string;
  order: TopUpOrder;
  player: PlayerProfile;
  orders: TopUpOrder[];
}> {
  return apiFetch('/api/store/redeem', {
    method: 'POST',
    body: JSON.stringify({ packageId, gamePlayerId, phone }),
  });
}

// Admin APIs (Bearer token kept strictly in React memory)
export async function getAdminStatus(): Promise<{ needsSetup: boolean; envManaged: boolean }> {
  const res = await fetch('/api/admin/status');
  return res.json();
}

export async function setupAdminPasscode(passcode: string): Promise<{ token: string }> {
  const res = await fetch('/api/admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'فشل الإعداد');
  return data;
}

export async function loginAdmin(passcode: string): Promise<{ token: string }> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'كلمة السر غير صحيحة');
  return data;
}

export async function fetchAdminOrders(token: string): Promise<{
  orders: TopUpOrder[];
  charges: AdminChargeRecord[];
  stats: AdminStats;
  totalPlayers: number;
}> {
  const res = await fetch('/api/admin/orders', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'انتهت الجلسة');
  return data;
}

export async function searchAdminPlayer(
  token: string,
  query: string
): Promise<{ player: AdminPlayerDetails }> {
  const res = await fetch(`/api/admin/player/${encodeURIComponent(query)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'لم يتم العثور على اللاعب');
  return data;
}

export async function chargeAdminPlayer(
  token: string,
  playerId: string,
  payload: { amount: number; pointsToDeduct: number; orderId?: string | null }
): Promise<{
  charge: AdminChargeRecord;
  playerDetails: AdminPlayerDetails;
  orders: TopUpOrder[];
  charges: AdminChargeRecord[];
  stats: AdminStats;
}> {
  const res = await fetch(`/api/admin/player/${encodeURIComponent(playerId)}/charge`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ الشحن');
  return data;
}

export async function updateAdminOrderStatus(
  token: string,
  orderId: string,
  status: 'completed' | 'rejected'
): Promise<{ order: TopUpOrder; stats: AdminStats }> {
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'تعذر تحديث الطلب');
  return data;
}
