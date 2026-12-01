export type AppTab = 'home' | 'games' | 'daily' | 'leaderboard' | 'store' | 'referral';

export type ActiveGame = 'none' | 'subway' | 'fruits' | 'wheel';

export interface PlayerProfile {
  id: string;
  shortId: string;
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
  todayKey: string;
  canClaimDailyToday: boolean;
  nextDailyDay: number;
}

export interface TopUpOrder {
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

export interface AdminChargeRecord {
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

export interface AdminPlayerDetails {
  id: string;
  shortId: string;
  name: string;
  points: number;
  totalPointsEarned: number;
  adsWatched: number;
  phone: string | null;
  referralCode: string;
  gamePlayerIds: string[];
  hasRequestedTopUp: boolean;
  hasPendingTopUp: boolean;
  orders: TopUpOrder[];
  charges: AdminChargeRecord[];
}

export interface AdminStats {
  todayRequestsCount: number;
  completedChargesCount: number;
  pendingOrdersCount: number;
  totalPlayers: number;
}

export interface LeaderboardEntry {
  playerId: string;
  playerName: string;
  score: number;
  rank: number;
}

export interface LeaderboardData {
  todayKey: string;
  secondsToMidnight: number;
  entries: LeaderboardEntry[];
  myBestToday: number;
  myRankToday: number | null;
  yesterdayWinners: LeaderboardEntry[];
}

export type AdPurpose =
  | 'reward_10'
  | 'referral_25'
  | 'timer_reduce'
  | 'timer_complete_100'
  | 'mandatory_enter_exit'
  | 'periodic_interstitial';

export interface AdRequest {
  purpose: AdPurpose;
  adUnitId: string;
  durationSeconds: number;
  onComplete: () => Promise<void> | void;
}
