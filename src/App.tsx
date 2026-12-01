import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Clock,
  Coins,
  Disc3,
  Edit3,
  Gamepad2,
  Home,
  Play,
  PlayCircle,
  ShoppingBag,
  Trophy,
  Users,
  Check,
  X,
} from 'lucide-react';
import {
  PLAY_TIMER_TARGET_SECONDS,
} from '../shared/catalog';
import { ASSETS } from './constants';
import {
  claimPlayTimerBonus,
  claimRewardedVideoAd,
  incrementEnterExitCounter,
  initPlayerSession,
  reducePlayTimerByAd,
  resetEnterExitCounter,
  resetPlayTimer,
  syncPlayTimer,
  updatePlayerName,
} from './lib/api';
import { ActiveGame, AdRequest, AppTab, PlayerProfile, TopUpOrder } from './types';
import { AdModal } from './components/AdModal';
import { PlayTimerBar } from './components/PlayTimerBar';
import { SubwayRunnerGame } from './components/games/SubwayRunnerGame';
import { FruitSlicerGame } from './components/games/FruitSlicerGame';
import { SpinWheelGame } from './components/games/SpinWheelGame';
import { DailyRewardsView } from './components/DailyRewardsView';
import { ReferralView } from './components/ReferralView';
import { LeaderboardView } from './components/LeaderboardView';
import { StoreView } from './components/StoreView';
import { AdminModal } from './components/AdminModal';
import { AdMobBanner } from './components/AdMobBanner';
import { ADMOB_CONFIG, hasNativeAdMobBridge, initializeAdMob } from './lib/admob';

export default function App() {
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [orders, setOrders] = useState<TopUpOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const [tab, setTab] = useState<AppTab>('home');
  const [activeGame, setActiveGame] = useState<ActiveGame>('none');
  const [gameIsRunning, setGameIsRunning] = useState(false);
  const [gameSessionKey, setGameSessionKey] = useState(0);

  const [activeAd, setActiveAd] = useState<AdRequest | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [isAdminRoute, setIsAdminRoute] = useState(
    () =>
      window.location.pathname === '/admin' ||
      new URLSearchParams(window.location.search).get('admin') === '1' ||
      window.location.hash === '#admin'
  );

  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');

  // Secret 5-tap trigger on brand title for Admin Panel
  const secretTapRef = useRef<{ count: number; lastTap: number }>({ count: 0, lastTap: 0 });
  const unsyncedPlaySecondsRef = useRef(0);
  const gameSessionVersionRef = useRef(0);
  const timerTriggerLockRef = useRef(false);
  const mandatoryLockRef = useRef(false);
  const lastInterstitialAtRef = useRef(Date.now());
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const triggerMandatoryEnterExitAd = useCallback(() => {
    if (mandatoryLockRef.current) return;
    mandatoryLockRef.current = true;
    lastInterstitialAtRef.current = Date.now();
    setActiveAd({
      purpose: 'mandatory_enter_exit',
      adUnitId: ADMOB_CONFIG.interstitialId,
      durationSeconds: 10,
      onComplete: async () => {
        const res = await resetEnterExitCounter();
        setPlayer(res.player);
        mandatoryLockRef.current = false;
      },
    });
  }, []);

  const maybeTriggerPeriodicInterstitial = useCallback(() => {
    if (!hasNativeAdMobBridge()) return;
    if (isAdminRoute || activeAd) return;
    const now = Date.now();
    if (now - lastInterstitialAtRef.current < 60_000) return;
    lastInterstitialAtRef.current = now;
    setActiveAd({
      purpose: 'periodic_interstitial',
      adUnitId: ADMOB_CONFIG.interstitialId,
      durationSeconds: 10,
      onComplete: () => {},
    });
  }, [isAdminRoute, activeAd]);

  const triggerTimerCompleteAd = useCallback(() => {
    if (timerTriggerLockRef.current) return;
    timerTriggerLockRef.current = true;
    setGameIsRunning(false);
    setActiveAd({
      purpose: 'timer_complete_100',
      adUnitId: ADMOB_CONFIG.rewardedId,
      durationSeconds: 10,
      onComplete: async () => {
        const res = await claimPlayTimerBonus();
        setPlayer(res.player);
        timerTriggerLockRef.current = false;
      },
    });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const onAdmin =
        window.location.pathname === '/admin' ||
        new URLSearchParams(window.location.search).get('admin') === '1' ||
        window.location.hash === '#admin';
      setIsAdminRoute(onAdmin);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Initialize AdMob SDK + Banner + player session on app start
  useEffect(() => {
    if (!isAdminRoute) {
      void initializeAdMob();
    }
    let mounted = true;
    initPlayerSession()
      .then(async (res) => {
        if (!mounted) return;
        setPlayer(res.player);
        setOrders(res.orders);
        setNameInput(res.player.name);
        setLoading(false);

        // Count initial app entry toward the 5-times enter/exit ad rule
        try {
          const entryRes = await incrementEnterExitCounter();
          if (!mounted) return;
          setPlayer(entryRes.player);
          if (entryRes.requiresMandatoryAd) {
            triggerMandatoryEnterExitAd();
          }
        } catch {
          // ignore
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setInitError(err instanceof Error ? err.message : 'تعذر الاتصال بالخادم');
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [isAdminRoute, triggerMandatoryEnterExitAd]);

  // Show Interstitial Ad periodically ("كل شوية") every 90s when not actively inside a game
  useEffect(() => {
    if (!player || isAdminRoute || activeGame !== 'none') return;
    const timer = window.setInterval(() => {
      maybeTriggerPeriodicInterstitial();
    }, 90_000);
    return () => window.clearInterval(timer);
  }, [player, isAdminRoute, activeGame, maybeTriggerPeriodicInterstitial]);

  // Track real browser visibility changes (exit = hidden, enter = visible)
  useEffect(() => {
    if (!player) return;
    const handleVisibility = async () => {
      try {
        const res = await incrementEnterExitCounter();
        setPlayer(res.player);
        if (res.requiresMandatoryAd && !activeAd) {
          triggerMandatoryEnterExitAd();
        }
      } catch {
        // ignore
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [player, activeAd, triggerMandatoryEnterExitAd]);

  // 10-minute active play timer — ticks ONLY while actively playing a game!
  const isActivelyPlaying = activeGame !== 'none' && gameIsRunning && !activeAd;

  useEffect(() => {
    if (!isActivelyPlaying || !player) return;
    const sessionVersion = gameSessionVersionRef.current;

    const interval = window.setInterval(() => {
      if (sessionVersion !== gameSessionVersionRef.current) return;
      unsyncedPlaySecondsRef.current += 1;

      setPlayer((prev) => {
        if (!prev || sessionVersion !== gameSessionVersionRef.current) return prev;
        const nextSecs = Math.min(PLAY_TIMER_TARGET_SECONDS, prev.playTimerSeconds + 1);
        if (nextSecs >= PLAY_TIMER_TARGET_SECONDS) {
          // Sync immediately and trigger 10-minute reward ad
          const delta = unsyncedPlaySecondsRef.current;
          unsyncedPlaySecondsRef.current = 0;
          syncPlayTimer(delta)
            .then((r) => {
              if (sessionVersion !== gameSessionVersionRef.current) return;
              setPlayer(r.player);
              if (r.completed) triggerTimerCompleteAd();
            })
            .catch(() => {});
        }
        return { ...prev, playTimerSeconds: nextSecs };
      });

      if (unsyncedPlaySecondsRef.current >= 5) {
        const delta = unsyncedPlaySecondsRef.current;
        unsyncedPlaySecondsRef.current = 0;
        syncPlayTimer(delta)
          .then((r) => {
            if (sessionVersion !== gameSessionVersionRef.current) return;
            setPlayer(r.player);
            if (r.completed) triggerTimerCompleteAd();
          })
          .catch(() => {});
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [isActivelyPlaying, player?.id, triggerTimerCompleteAd]);

  const adBusy = Boolean(activeAd);

  const handleWatchRewardedAd = () => {
    if (adBusy) return;
    setActiveAd({
      purpose: 'reward_10',
      adUnitId: ADMOB_CONFIG.rewardedId,
      durationSeconds: 10,
      onComplete: async () => {
        const res = await claimRewardedVideoAd();
        setPlayer(res.player);
        showToast('تم إضافة 10 نقاط');
      },
    });
  };

  const handleReduceTimerAd = () => {
    if (adBusy) return;
    const sessionVersion = gameSessionVersionRef.current;
    setActiveAd({
      purpose: 'timer_reduce',
      adUnitId: ADMOB_CONFIG.rewardedId,
      durationSeconds: 10,
      onComplete: async () => {
        if (sessionVersion !== gameSessionVersionRef.current) return;
        const res = await reducePlayTimerByAd();
        if (sessionVersion !== gameSessionVersionRef.current) return;
        setPlayer(res.player);
        if (res.completed) {
          window.setTimeout(() => triggerTimerCompleteAd(), 150);
        } else {
          showToast('تم خصم دقيقتين من وقت الانتظار');
        }
      },
    });
  };

  const handleExitGameToHome = useCallback(() => {
    gameSessionVersionRef.current += 1;
    unsyncedPlaySecondsRef.current = 0;
    timerTriggerLockRef.current = false;
    setGameIsRunning(false);
    setActiveGame('none');
    setTab('home');
    setPlayer((prev) => (prev ? { ...prev, playTimerSeconds: 0 } : prev));
    resetPlayTimer().catch(() => {});
    window.setTimeout(() => maybeTriggerPeriodicInterstitial(), 250);
  }, [maybeTriggerPeriodicInterstitial]);

  const handleSelectTab = useCallback(
    (nextTab: AppTab) => {
      setTab(nextTab);
      if (nextTab !== 'games') {
        setActiveGame('none');
        setGameIsRunning(false);
      }
      if (nextTab !== tab) {
        maybeTriggerPeriodicInterstitial();
      }
    },
    [tab, maybeTriggerPeriodicInterstitial]
  );

  const openAdminPage = useCallback(() => {
    if (window.location.pathname !== '/admin') {
      window.history.pushState({}, '', '/admin');
    }
    setIsAdminRoute(true);
    setAdminOpen(true);
  }, []);

  const closeAdminPage = useCallback(() => {
    if (window.location.pathname === '/admin' || window.location.hash === '#admin') {
      window.history.pushState({}, '', '/');
    }
    setIsAdminRoute(false);
    setAdminOpen(false);
  }, []);

  const handleSecretBrandTap = () => {
    const now = Date.now();
    if (now - secretTapRef.current.lastTap > 1500) {
      secretTapRef.current.count = 1;
    } else {
      secretTapRef.current.count += 1;
    }
    secretTapRef.current.lastTap = now;
    if (secretTapRef.current.count >= 5) {
      secretTapRef.current.count = 0;
      openAdminPage();
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    try {
      const updated = await updatePlayerName(nameInput.trim());
      setPlayer(updated);
      setEditingName(false);
    } catch {
      // ignore
    }
  };

  const openGame = (game: ActiveGame) => {
    gameSessionVersionRef.current += 1;
    unsyncedPlaySecondsRef.current = 0;
    timerTriggerLockRef.current = false;
    setGameSessionKey((k) => k + 1);
    setPlayer((prev) => (prev ? { ...prev, playTimerSeconds: 0 } : prev));
    resetPlayTimer().catch(() => {});
    setTab('games');
    setActiveGame(game);
    setGameIsRunning(false);
  };

  if (isAdminRoute) {
    return (
      <AdminModal
        open
        fullPage
        onClose={closeAdminPage}
        onOrderUpdated={() => {
          initPlayerSession()
            .then((res) => {
              setPlayer(res.player);
              setOrders(res.orders);
            })
            .catch(() => {});
        }}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0E14] flex items-center justify-center p-6 text-center">
        <div className="space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 mx-auto animate-pulse" />
          <div className="text-base font-bold text-white">جاري تجهيز اكسب نقاط...</div>
        </div>
      </div>
    );
  }

  if (initError || !player) {
    return (
      <div className="min-h-screen bg-[#0B0E14] flex items-center justify-center p-6 text-center">
        <div className="max-w-sm rounded-2xl bg-[#141A26] border border-red-500/30 p-6 space-y-3">
          <div className="text-red-400 font-bold">{initError || 'تعذر تشغيل التطبيق'}</div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'الرئيسية', icon: Home },
    { id: 'games', label: 'الألعاب', icon: Gamepad2 },
    { id: 'daily', label: 'اليومية', icon: CalendarDays },
    { id: 'leaderboard', label: 'المسابقة', icon: Trophy },
    { id: 'store', label: 'المتجر', icon: ShoppingBag },
    { id: 'referral', label: 'الدعوة', icon: Users },
  ];

  const isFullscreenGame = tab === 'games' && activeGame !== 'none';
  const remainingPlaySecs = Math.max(0, PLAY_TIMER_TARGET_SECONDS - player.playTimerSeconds);
  const playRemainingFormatted = `${String(Math.floor(remainingPlaySecs / 60)).padStart(2, '0')}:${String(remainingPlaySecs % 60).padStart(2, '0')}`;

  return (
    <div className={`min-h-screen bg-[#0B0E14] text-slate-100 ${isFullscreenGame ? '' : 'pb-[104px] md:pb-[56px]'}`}>
      {/* Persistent Top Bar (Always shows Points at the top of ALL pages) */}
      {!isFullscreenGame && (
        <header className="sticky top-0 z-30 h-11 md:h-14 bg-[#0D111A]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-4">
          {/* Zone 1: Single-line Brand Title (5-tap secret admin entry) */}
          <button
            type="button"
            onClick={handleSecretBrandTap}
            className="font-display text-lg sm:text-xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-amber-400 to-orange-500 whitespace-nowrap shrink-0 select-none"
          >
            اكسب نقاط
          </button>

          {/* Zone 2: Desktop Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-bold text-slate-300">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  tab === item.id
                    ? 'text-amber-400 border-amber-400'
                    : 'border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Persistent Points Balance */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40">
              <Coins className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="font-mono-num text-sm font-extrabold text-amber-300">
                {player.points.toLocaleString('en-US')}
              </span>
              <span className="text-[11px] font-bold text-amber-200">نقطة</span>
            </div>
          </div>
        </div>
        </header>
      )}

      {/* Main Content */}
      <main className={isFullscreenGame ? '' : 'max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5'}>
        {/* HOME TAB */}
        {tab === 'home' && (
          <div className="space-y-5">
            {/* Hero Banner */}
            <section className="relative rounded-2xl overflow-hidden border border-amber-500/30 bg-[#141A26]">
              <img
                src={ASSETS.heroBanner}
                alt="صندوق إمدادات ببجي وفري فاير"
                referrerPolicy="no-referrer"
                className="w-full h-52 sm:h-72 object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/75 to-transparent" />

              <div className="relative sm:absolute sm:inset-x-0 sm:bottom-0 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1.5 max-w-xl">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
                    {editingName ? (
                      <form onSubmit={handleSaveName} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={nameInput}
                          onChange={(e) => setNameInput(e.target.value)}
                          maxLength={24}
                          className="h-8 px-2.5 rounded-lg bg-[#0B0E14] border border-amber-400 text-white text-xs"
                        />
                        <button
                          type="submit"
                          className="h-8 px-2.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          حفظ
                        </button>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setNameInput(player.name);
                            setEditingName(true);
                          }}
                          className="flex items-center gap-1.5 text-amber-300 hover:text-amber-200"
                        >
                          <span>أهلاً {player.name}</span>
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono-num text-[11px] px-2 py-0.5 rounded bg-black/50 border border-amber-500/30 text-amber-200">
                          ID: {player.shortId}
                        </span>
                      </div>
                    )}
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-black text-white leading-tight">
                    العب واجمع النقاط واشحن ببجي وفري فاير
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-300">
                    جوائز يومية، ألعاب ممتعة، مسابقة صب واي اليومية، ومكافأة 100 نقطة كل 10 دقائق لعب.
                  </p>
                </div>

                {/* Primary CTA: Watch Video & Earn 10 Points */}
                <button
                  type="button"
                  disabled={adBusy}
                  onClick={handleWatchRewardedAd}
                  className="min-h-[48px] px-5 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 hover:brightness-110 active:scale-[0.98] shadow-lg shadow-orange-500/25 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <PlayCircle className="w-5 h-5" />
                  <span>{adBusy ? 'جاري التشغيل...' : 'شاهد اعلان وخد 10 نقاط'}</span>
                </button>
              </div>
            </section>

            {/* Quick Games Launchpad */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold text-white">الألعاب المتاحة</h2>
                <button
                  type="button"
                  onClick={() => setTab('games')}
                  className="text-xs font-bold text-amber-400 hover:underline"
                >
                  عرض الكل
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <button
                  type="button"
                  onClick={() => openGame('subway')}
                  className="group rounded-2xl bg-[#141A26] border border-white/10 hover:border-amber-500/50 overflow-hidden text-right transition-colors"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-[#0D111A]">
                    <img
                      src={ASSETS.subwayThumb}
                      alt="لعبة صب واي"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-4">
                    <h3 className="text-base font-extrabold text-white">لعبة صب واي</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      اقفز فوق الحواجز وتفادَ القطارات السريعة وتصدر المسابقة اليومية!
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openGame('fruits')}
                  className="group rounded-2xl bg-[#141A26] border border-white/10 hover:border-orange-500/50 overflow-hidden text-right transition-colors"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-[#0D111A]">
                    <img
                      src={ASSETS.fruitThumb}
                      alt="تقطيع الفواكه"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-4">
                    <h3 className="text-base font-extrabold text-white">تقطيع الفواكه</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      قطع الفواكه بإصبعك واحذر من القنابل!
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openGame('wheel')}
                  className="group rounded-2xl bg-[#141A26] border border-white/10 hover:border-amber-500/50 overflow-hidden text-right transition-colors flex flex-col"
                >
                  <div className="aspect-[4/3] bg-gradient-to-br from-[#1C1612] via-[#171D2B] to-[#0D111A] flex items-center justify-center">
                    <div className="w-24 h-24 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-xl shadow-orange-500/20 group-hover:rotate-45 transition-transform duration-300">
                      <Disc3 className="w-12 h-12 text-slate-950" />
                    </div>
                  </div>
                  <div className="p-4">
                    <h3 className="text-base font-extrabold text-white">عجلة الحظ</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      أول لفة كل ساعة ببلاش! اربح حتى 100 نقطة في اللفة الواحدة.
                    </p>
                  </div>
                </button>
              </div>
            </section>
          </div>
        )}

        {/* GAMES TAB */}
        {tab === 'games' && activeGame === 'none' && (
          <div className="space-y-4">
            {/* 10-Minute Active Play Timer + Watch Video Reduce Time Button */}
            <PlayTimerBar
              playTimerSeconds={player.playTimerSeconds}
              isActive={isActivelyPlaying}
              disabled={adBusy}
              onReduceTimeClick={handleReduceTimerAd}
            />

            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-white">اختر لعبتك</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    عداد الـ 10 دقائق يشتغل فقط أثناء اللعب الفعلي داخل الألعاب.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={adBusy}
                  onClick={handleWatchRewardedAd}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center gap-1.5 self-start sm:self-auto disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <PlayCircle className="w-4 h-4" />
                  <span>{adBusy ? 'جاري التشغيل...' : 'شاهد اعلان وخد 10 نقاط'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => openGame('subway')}
                  className="rounded-2xl bg-[#141A26] border border-white/10 hover:border-amber-500/50 overflow-hidden text-right transition-colors"
                >
                  <img
                    src={ASSETS.subwayThumb}
                    alt="لعبة صب واي"
                    referrerPolicy="no-referrer"
                    className="w-full aspect-[4/3] object-cover"
                  />
                  <div className="p-4">
                    <h3 className="text-lg font-extrabold text-white">لعبة صب واي</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      نطة 180 بكسل لمدة 0.7 ثانية فوق الحاجز، وتحرك يمين وشمال لتجنب القطار السريع.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openGame('fruits')}
                  className="rounded-2xl bg-[#141A26] border border-white/10 hover:border-orange-500/50 overflow-hidden text-right transition-colors"
                >
                  <img
                    src={ASSETS.fruitThumb}
                    alt="تقطيع الفواكه"
                    referrerPolicy="no-referrer"
                    className="w-full aspect-[4/3] object-cover"
                  />
                  <div className="p-4">
                    <h3 className="text-lg font-extrabold text-white">تقطيع الفواكه</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      اسحب بإصبعك لتقطيع الفواكه. لو قطعت قنبلة تخسر الجولة.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openGame('wheel')}
                  className="rounded-2xl bg-[#141A26] border border-white/10 hover:border-amber-500/50 overflow-hidden text-right transition-colors flex flex-col"
                >
                  <div className="aspect-[4/3] bg-gradient-to-br from-[#1C1612] via-[#171D2B] to-[#0D111A] flex items-center justify-center">
                    <div className="w-24 h-24 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-xl">
                      <Disc3 className="w-12 h-12 text-slate-950" />
                    </div>
                  </div>
                  <div className="p-4">
                    <h3 className="text-lg font-extrabold text-white">عجلة الحظ</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      أول لفة كل ساعة ببلاش، وبعدها بـ 20 نقطة. جوائز من 0 إلى 100 نقطة.
                    </p>
                  </div>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* FULLSCREEN ACTIVE GAME VIEW */}
        {isFullscreenGame && (
          <div className="fixed inset-0 z-40 bg-[#0B0E14] flex flex-col overflow-hidden">
            {/* Persistent Top Game Bar: Only Exit (X), Remaining Wait Time, and Points */}
            <div className="shrink-0 bg-[#0D111A] border-b border-white/10 px-2.5 py-1.5 flex items-center justify-between gap-2 z-20">
              {/* First in RTL = Top-Right: Small, Clear, Always-Visible Exit Button */}
              <button
                type="button"
                onClick={handleExitGameToHome}
                className="h-9 px-2.5 rounded-lg bg-red-500/20 border border-red-500/45 text-red-200 hover:bg-red-500/30 active:scale-95 font-bold text-xs flex items-center gap-1 shrink-0"
                aria-label="خروج إلى الرئيسية"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>خروج</span>
              </button>

              {/* Center: Remaining Wait Time Display */}
              <div className="h-9 px-3 rounded-lg bg-[#161C29] border border-white/10 flex items-center gap-1.5 shrink-0">
                <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="font-mono-num text-xs font-extrabold text-white">
                  {playRemainingFormatted}
                </span>
              </div>

              {/* Last in RTL = Top-Left: Persistent Points Balance */}
              <div className="h-9 px-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center gap-1 shrink-0">
                <Coins className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="font-mono-num text-xs font-extrabold text-amber-300">
                  {player.points.toLocaleString('en-US')}
                </span>
              </div>
            </div>

            {/* Fullscreen Game Area (fills remaining height & width with zero gaps) */}
            <div className="relative flex-1 min-h-0 overflow-hidden">
              {/* Small Floating Circular Button on Top-Right directly beneath Exit button */}
              <button
                type="button"
                disabled={adBusy}
                onClick={handleReduceTimerAd}
                aria-label="شاهد إعلان ونقص 2 دقيقة"
                title="شاهد إعلان ونقص 2 دقيقة"
                className="absolute top-2.5 right-2.5 z-30 w-12 h-12 rounded-full bg-gradient-to-br from-amber-400 via-amber-500 to-orange-600 text-slate-950 border-2 border-amber-200/80 shadow-[0_4px_14px_rgba(245,158,11,0.45)] flex flex-col items-center justify-center gap-0.5 hover:brightness-110 active:scale-95 transition-transform disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="text-[9px] font-black leading-none">2 دقيقة</span>
                <Play className="w-3.5 h-3.5 fill-current" />
              </button>

              {activeGame === 'subway' && (
                <SubwayRunnerGame
                  key={`subway-${gameSessionKey}`}
                  paused={adBusy}
                  onActiveChange={setGameIsRunning}
                  onBack={handleExitGameToHome}
                />
              )}

              {activeGame === 'fruits' && (
                <FruitSlicerGame
                  key={`fruits-${gameSessionKey}`}
                  onActiveChange={setGameIsRunning}
                  onBack={handleExitGameToHome}
                />
              )}

              {activeGame === 'wheel' && (
                <SpinWheelGame
                  key={`wheel-${gameSessionKey}`}
                  player={player}
                  onPlayerUpdated={setPlayer}
                  onActiveChange={setGameIsRunning}
                  onBack={handleExitGameToHome}
                />
              )}
            </div>

            {/* Always-Visible Bottom Banner Ad even during fullscreen games */}
            <AdMobBanner />
          </div>
        )}

        {/* DAILY REWARDS TAB */}
        {tab === 'daily' && (
          <DailyRewardsView player={player} onPlayerUpdated={setPlayer} />
        )}

        {/* LEADERBOARD TAB */}
        {tab === 'leaderboard' && (
          <LeaderboardView
            currentPlayerId={player.id}
            onPlaySubway={() => openGame('subway')}
          />
        )}

        {/* STORE TAB */}
        {tab === 'store' && (
          <StoreView
            player={player}
            orders={orders}
            onRedeemed={(updatedPlayer, updatedOrders) => {
              setPlayer(updatedPlayer);
              setOrders(updatedOrders);
            }}
          />
        )}

        {/* REFERRAL TAB */}
        {tab === 'referral' && (
          <ReferralView
            player={player}
            adBusy={adBusy}
            onPlayerUpdated={setPlayer}
            onTriggerAd={(ad) => {
              if (!adBusy) setActiveAd(ad);
            }}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation + Fixed Bottom Banner Ad on ALL Non-Fullscreen Pages */}
      {!isFullscreenGame && (
        <div className="fixed bottom-0 inset-x-0 z-40">
          {/* Mobile Bottom Tab Bar */}
          <nav className="md:hidden h-12 bg-[#0D111A]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-6 items-center">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`h-full flex flex-col items-center justify-center gap-0.5 ${
                    active ? 'text-amber-400' : 'text-slate-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-bold whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Fixed Bottom AdMob Banner (Every Page) */}
          <AdMobBanner />
        </div>
      )}

      {/* Toast notification */}
      {toastMsg && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-sm shadow-2xl border border-emerald-300 whitespace-nowrap"
        >
          {toastMsg}
        </div>
      )}

      {/* AdMob Bridge Handler */}
      <AdModal
        ad={activeAd}
        onFinished={(outcome) => {
          const prevPurpose = activeAd?.purpose;
          setActiveAd(null);
          timerTriggerLockRef.current = false;
          mandatoryLockRef.current = false;
          lastInterstitialAtRef.current = Date.now();
          if (
            outcome.handled &&
            !outcome.earned &&
            prevPurpose &&
            prevPurpose !== 'mandatory_enter_exit' &&
            prevPurpose !== 'periodic_interstitial'
          ) {
            showToast(
              prevPurpose === 'timer_reduce'
                ? 'لم تكتمل المشاهدة، لم يتم خصم أي وقت'
                : 'لم تكتمل المشاهدة، لم يتم إضافة نقاط'
            );
          }
        }}
      />

      {/* Secret Admin Panel Modal */}
      <AdminModal
        open={adminOpen}
        onClose={closeAdminPage}
        onOrderUpdated={() => {
          initPlayerSession()
            .then((res) => {
              setPlayer(res.player);
              setOrders(res.orders);
            })
            .catch(() => {});
        }}
      />
    </div>
  );
}
