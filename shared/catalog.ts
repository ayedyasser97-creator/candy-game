export interface StorePackage {
  id: string;
  gameType: 'pubg' | 'freefire';
  amount: number;
  label: string;
  pointsCost: number;
}

export const DAILY_REWARDS: readonly number[] = [10, 10, 15, 20, 20, 25, 25, 40, 60, 100];

export const WHEEL_SEGMENTS: readonly number[] = [0, 2, 3, 5, 10, 20, 30, 35, 50, 70, 100];
export const WHEEL_SPIN_COST = 20;
export const WHEEL_FREE_COOLDOWN_MS = 60 * 60 * 1000;

export const REWARDED_AD_POINTS = 10;
export const REFERRAL_POINTS = 25;

export const PLAY_TIMER_TARGET_SECONDS = 600; // 10 minutes
export const PLAY_TIMER_REDUCE_SECONDS = 120; // 2 minutes reduction per video ad
export const PLAY_TIMER_BONUS_POINTS = 100;

export const ENTER_EXIT_AD_THRESHOLD = 5;

export const SUBWAY_DAILY_PRIZES: readonly [number, number, number] = [100, 50, 25];

export const STORE_PACKAGES: readonly StorePackage[] = [
  { id: 'pubg_60', gameType: 'pubg', amount: 60, label: '60 شدة ببجي', pointsCost: 1200 },
  { id: 'pubg_120', gameType: 'pubg', amount: 120, label: '120 شدة ببجي', pointsCost: 2400 },
  { id: 'pubg_240', gameType: 'pubg', amount: 240, label: '240 شدة ببجي', pointsCost: 4800 },
  { id: 'pubg_480', gameType: 'pubg', amount: 480, label: '480 شدة ببجي', pointsCost: 9600 },
  { id: 'pubg_960', gameType: 'pubg', amount: 960, label: '960 شدة ببجي', pointsCost: 19200 },
  { id: 'ff_50', gameType: 'freefire', amount: 50, label: '50 جوهرة فري فاير', pointsCost: 600 },
  { id: 'ff_100', gameType: 'freefire', amount: 100, label: '100 جوهرة فري فاير', pointsCost: 1200 },
  { id: 'ff_200', gameType: 'freefire', amount: 200, label: '200 جوهرة فري فاير', pointsCost: 2400 },
  { id: 'ff_400', gameType: 'freefire', amount: 400, label: '400 جوهرة فري فاير', pointsCost: 4800 },
  { id: 'ff_800', gameType: 'freefire', amount: 800, label: '800 جوهرة فري فاير', pointsCost: 9600 },
];
