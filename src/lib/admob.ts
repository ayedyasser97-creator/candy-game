import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import {
  AdMob,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
  InterstitialAdPluginEvents,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';

export const ADMOB_CONFIG = {
  appId: 'ca-app-pub-8835653048049488~4889225863',
  rewardedId: 'ca-app-pub-8835653048049488/5465162129',
  interstitialId: 'ca-app-pub-8835653048049488/7221931075',
  bannerId: 'ca-app-pub-8835653048049488/2564821566',
} as const;

export interface RewardedAdResult {
  handled: boolean;
  earned: boolean;
  error?: string;
}

export interface InterstitialAdResult {
  handled: boolean;
  shown: boolean;
  error?: string;
}

interface CordovaAdMob {
  banner?: { show: (opts: { id: string; position?: string }) => Promise<void> };
  interstitial?: { load: (opts: { id: string }) => Promise<void>; show: () => Promise<void> };
  rewarded?: { load: (opts: { id: string }) => Promise<void>; show: () => Promise<void> };
}

interface AndroidAdMobBridge {
  init?: (appId: string) => void;
  showBanner?: (adUnitId: string) => void;
  showInterstitial?: (adUnitId: string) => boolean | void;
  showRewarded?: (adUnitId: string) => boolean | void;
}

declare global {
  interface Window {
    admob?: CordovaAdMob;
    AndroidAdMob?: AndroidAdMobBridge;
    AdMobBridge?: AndroidAdMobBridge;
    onUserEarnedReward?: () => void;
    onAdDismissedFullScreenContent?: () => void;
    onAdFailedToShowFullScreenContent?: () => void;
  }
}

let initialized = false;
let initPromise: Promise<void> | null = null;
let interstitialPrepared = false;
let rewardedPrepared = false;

export function isCapacitorNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function hasNativeAdMobBridge(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    isCapacitorNative() ||
      window.admob ||
      window.AndroidAdMob ||
      window.AdMobBridge
  );
}

async function preloadCapacitorAds(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await AdMob.prepareInterstitial({
      adId: ADMOB_CONFIG.interstitialId,
      isTesting: false,
    });
    interstitialPrepared = true;
  } catch {
    interstitialPrepared = false;
  }

  try {
    await AdMob.prepareRewardVideoAd({
      adId: ADMOB_CONFIG.rewardedId,
      isTesting: false,
    });
    rewardedPrepared = true;
  } catch {
    rewardedPrepared = false;
  }
}

export async function showBottomBanner(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await AdMob.showBanner({
      adId: ADMOB_CONFIG.bannerId,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: 0,
      isTesting: false,
    });
  } catch {
    await AdMob.showBanner({
      adId: ADMOB_CONFIG.bannerId,
      adSize: BannerAdSize.BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: 0,
      isTesting: false,
    });
  }
}

export async function initializeAdMob(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      if (isCapacitorNative()) {
        await AdMob.initialize({
          initializeForTesting: false,
        });

        await AdMob.addListener(BannerAdPluginEvents.SizeChanged, (size) => {
          if (typeof size?.height === 'number' && size.height > 0) {
            window.dispatchEvent(
              new CustomEvent('admob:banner-size', { detail: { height: size.height } })
            );
          }
        }).catch(() => undefined);

        await showBottomBanner();

        void preloadCapacitorAds();
        initialized = true;
        return;
      }

      if (window.admob?.banner?.show) {
        await window.admob.banner.show({
          id: ADMOB_CONFIG.bannerId,
          position: 'bottom',
        });
        initialized = true;
        return;
      }

      const androidBridge = window.AndroidAdMob || window.AdMobBridge;
      if (androidBridge) {
        androidBridge.init?.(ADMOB_CONFIG.appId);
        androidBridge.showBanner?.(ADMOB_CONFIG.bannerId);
        initialized = true;
      }
    } catch {
      // Native AdMob SDK is unavailable in plain web browsers
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

export async function triggerNativeInterstitial(): Promise<InterstitialAdResult> {
  await initializeAdMob();

  // 1. Capacitor @capacitor-community/admob SDK
  if (isCapacitorNative()) {
    const handles: PluginListenerHandle[] = [];
    const cleanup = async () => {
      for (const h of handles) {
        try {
          await h.remove();
        } catch {
          // ignore
        }
      }
    };

    try {
      if (!interstitialPrepared) {
        await AdMob.prepareInterstitial({
          adId: ADMOB_CONFIG.interstitialId,
          isTesting: false,
        });
      }
      interstitialPrepared = false;

      const shown = await new Promise<boolean>((resolve) => {
        let done = false;
        const finish = (ok: boolean) => {
          if (done) return;
          done = true;
          resolve(ok);
        };

        Promise.all([
          AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => finish(true)),
          AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => finish(false)),
        ])
          .then((ls) => {
            handles.push(...ls);
            return AdMob.showInterstitial();
          })
          .catch(() => finish(false));
      });

      await cleanup();
      // Preload next interstitial
      AdMob.prepareInterstitial({
        adId: ADMOB_CONFIG.interstitialId,
        isTesting: false,
      })
        .then(() => {
          interstitialPrepared = true;
        })
        .catch(() => {
          interstitialPrepared = false;
        });

      return { handled: true, shown };
    } catch (err) {
      await cleanup();
      interstitialPrepared = false;
      return {
        handled: true,
        shown: false,
        error: err instanceof Error ? err.message : 'تعذر تحميل الإعلان البيني',
      };
    }
  }

  // 2. Cordova AdMob Plus Plugin
  if (window.admob?.interstitial) {
    try {
      await window.admob.interstitial.load({ id: ADMOB_CONFIG.interstitialId });
      await window.admob.interstitial.show();
      return { handled: true, shown: true };
    } catch {
      return { handled: true, shown: false, error: 'تعذر عرض الإعلان البيني' };
    }
  }

  // 3. Native Android WebView JavascriptInterface
  const androidBridge = window.AndroidAdMob || window.AdMobBridge;
  if (androidBridge?.showInterstitial) {
    return await new Promise<InterstitialAdResult>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        delete window.onAdDismissedFullScreenContent;
        delete window.onAdFailedToShowFullScreenContent;
        resolve({ handled: true, shown: ok });
      };
      window.onAdDismissedFullScreenContent = () => finish(true);
      window.onAdFailedToShowFullScreenContent = () => finish(false);
      try {
        const started = androidBridge.showInterstitial?.(ADMOB_CONFIG.interstitialId);
        if (started === false) finish(false);
      } catch {
        finish(false);
      }
    });
  }

  return { handled: false, shown: false };
}

/**
 * Triggers the real AdMob Rewarded Ad (ca-app-pub-8835653048049488/5465162129).
 * Strictly grants `earned = true` ONLY when AdMob's native reward event fires.
 */
export async function triggerNativeRewarded(): Promise<RewardedAdResult> {
  await initializeAdMob();

  // 1. Capacitor @capacitor-community/admob SDK
  if (isCapacitorNative()) {
    let earned = false;
    const handles: PluginListenerHandle[] = [];

    const cleanup = async () => {
      for (const h of handles) {
        try {
          await h.remove();
        } catch {
          // ignore
        }
      }
    };

    try {
      const rewardListener = await AdMob.addListener(
        RewardAdPluginEvents.Rewarded,
        (reward) => {
          if (!reward || Number(reward.amount ?? 1) > 0) {
            earned = true;
          }
        }
      );
      handles.push(rewardListener);

      if (!rewardedPrepared) {
        await AdMob.prepareRewardVideoAd({
          adId: ADMOB_CONFIG.rewardedId,
          isTesting: false,
        });
      }
      rewardedPrepared = false;

      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };

        Promise.all([
          AdMob.addListener(RewardAdPluginEvents.Dismissed, finish),
          AdMob.addListener(RewardAdPluginEvents.FailedToShow, finish),
        ])
          .then((ls) => {
            handles.push(...ls);
            return AdMob.showRewardVideoAd();
          })
          .then((res) => {
            if (res && Number(res.amount) > 0) {
              earned = true;
            }
          })
          .catch(() => finish());
      });

      await cleanup();

      // Preload next rewarded ad
      AdMob.prepareRewardVideoAd({
        adId: ADMOB_CONFIG.rewardedId,
        isTesting: false,
      })
        .then(() => {
          rewardedPrepared = true;
        })
        .catch(() => {
          rewardedPrepared = false;
        });

      return { handled: true, earned };
    } catch (err) {
      await cleanup();
      rewardedPrepared = false;
      return {
        handled: true,
        earned: false,
        error: err instanceof Error ? err.message : 'تعذر تحميل إعلان المكافأة',
      };
    }
  }

  // 2. Cordova AdMob Plus Plugin
  if (window.admob?.rewarded) {
    return await new Promise<RewardedAdResult>((resolve) => {
      let earned = false;
      let settled = false;

      const onReward = () => {
        earned = true;
      };
      const onDismiss = () => finish(true, earned);
      const onFail = () => finish(true, false);

      const finish = (handled: boolean, rewardGranted: boolean) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('admob.rewarded.reward', onReward);
        document.removeEventListener('admob.rewarded.dismiss', onDismiss);
        document.removeEventListener('admob.rewarded.loadfail', onFail);
        document.removeEventListener('admob.rewarded.showfail', onFail);
        resolve({ handled, earned: rewardGranted });
      };

      document.addEventListener('admob.rewarded.reward', onReward);
      document.addEventListener('admob.rewarded.dismiss', onDismiss);
      document.addEventListener('admob.rewarded.loadfail', onFail);
      document.addEventListener('admob.rewarded.showfail', onFail);

      window.admob!.rewarded!
        .load({ id: ADMOB_CONFIG.rewardedId })
        .then(() => window.admob!.rewarded!.show())
        .catch(() => finish(true, false));
    });
  }

  // 3. Native Android WebView JavascriptInterface (`AndroidAdMob` / `AdMobBridge`)
  const androidBridge = window.AndroidAdMob || window.AdMobBridge;
  if (androidBridge?.showRewarded) {
    return await new Promise<RewardedAdResult>((resolve) => {
      let earned = false;
      let settled = false;

      const finish = (handled: boolean, rewardGranted: boolean) => {
        if (settled) return;
        settled = true;
        delete window.onUserEarnedReward;
        delete window.onAdDismissedFullScreenContent;
        delete window.onAdFailedToShowFullScreenContent;
        resolve({ handled, earned: rewardGranted });
      };

      window.onUserEarnedReward = () => {
        earned = true;
      };
      window.onAdDismissedFullScreenContent = () => {
        finish(true, earned);
      };
      window.onAdFailedToShowFullScreenContent = () => {
        finish(true, false);
      };

      try {
        const started = androidBridge.showRewarded?.(ADMOB_CONFIG.rewardedId);
        if (started === false) {
          finish(true, false);
        }
      } catch {
        finish(true, false);
      }
    });
  }

  // 4. Plain web browser without native AdMob SDK
  return { handled: false, earned: false };
}
