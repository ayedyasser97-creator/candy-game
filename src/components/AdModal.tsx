import { useEffect, useRef, useState } from 'react';
import { Loader2, Smartphone, X } from 'lucide-react';
import { AdRequest } from '../types';
import { soundFX } from '../lib/sound';
import {
  hasNativeAdMobBridge,
  triggerNativeInterstitial,
  triggerNativeRewarded,
} from '../lib/admob';

interface AdModalProps {
  ad: AdRequest | null;
  onFinished: (outcome: { earned: boolean; handled: boolean }) => void;
}

export function AdModal({ ad, onFinished }: AdModalProps) {
  const [statusMode, setStatusMode] = useState<'none' | 'loading_native' | 'native_required'>('none');
  const settledRef = useRef(false);

  useEffect(() => {
    if (!ad) {
      setStatusMode('none');
      return;
    }

    settledRef.current = false;
    let cancelled = false;

    window.dispatchEvent(
      new CustomEvent('admob:show', {
        detail: { purpose: ad.purpose, adUnitId: ad.adUnitId },
      })
    );

    const isInterstitial =
      ad.purpose === 'mandatory_enter_exit' || ad.purpose === 'periodic_interstitial';

    if (hasNativeAdMobBridge()) {
      setStatusMode('loading_native');

      if (isInterstitial) {
        triggerNativeInterstitial()
          .then(async (res) => {
            if (cancelled || settledRef.current) return;
            settledRef.current = true;
            setStatusMode('none');
            if (ad.purpose === 'mandatory_enter_exit') {
              await Promise.resolve(ad.onComplete()).catch(() => {});
            }
            onFinished({ earned: false, handled: res.handled });
          })
          .catch(() => {
            if (cancelled || settledRef.current) return;
            settledRef.current = true;
            setStatusMode('none');
            onFinished({ earned: false, handled: false });
          });
      } else {
        triggerNativeRewarded()
          .then(async (res) => {
            if (cancelled || settledRef.current) return;
            settledRef.current = true;
            setStatusMode('none');

            if (res.handled && res.earned) {
              try {
                await ad.onComplete();
                soundFX.playReward();
                onFinished({ earned: true, handled: true });
                return;
              } catch {
                onFinished({ earned: false, handled: true });
                return;
              }
            }

            onFinished({ earned: false, handled: true });
          })
          .catch(() => {
            if (cancelled || settledRef.current) return;
            settledRef.current = true;
            setStatusMode('none');
            onFinished({ earned: false, handled: true });
          });
      }
    } else {
      // Plain web browser without native Android/iOS AdMob SDK:
      // Never play fake ads or grant fake points.
      if (isInterstitial) {
        settledRef.current = true;
        setStatusMode('none');
        onFinished({ earned: false, handled: false });
      } else {
        setStatusMode('native_required');
      }
    }

    return () => {
      cancelled = true;
    };
  }, [ad, onFinished]);

  if (!ad || statusMode === 'none') return null;

  if (statusMode === 'loading_native') {
    return (
      <div
        data-admob-unit-id={ad.adUnitId}
        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="rounded-2xl bg-[#141A26] border border-amber-500/30 px-6 py-5 flex items-center gap-3 text-white font-bold text-sm shadow-2xl">
          <Loader2 className="w-5 h-5 text-amber-400 animate-spin shrink-0" />
          <span>جاري تشغيل إعلان Google AdMob...</span>
        </div>
      </div>
    );
  }

  return (
    <div
      data-admob-unit-id={ad.adUnitId}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#141A26] border border-amber-500/30 p-5 space-y-4 text-center shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-amber-400">Google AdMob</span>
          <button
            type="button"
            onClick={() => {
              if (settledRef.current) return;
              settledRef.current = true;
              setStatusMode('none');
              onFinished({ earned: false, handled: false });
            }}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-white/5 text-slate-300 hover:text-white"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
          <Smartphone className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base font-extrabold text-white">
            الاعلان الحقيقي يشتغل في تطبيق الاندرويد فقط
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            التطبيق مربوط بوحدات Google AdMob الحقيقية عبر Capacitor، ولا يتم تشغيل أي إعلان وهمي في المتصفح. افتح التطبيق على أندرويد لعرض الإعلان وكسب 10 نقاط.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (settledRef.current) return;
            settledRef.current = true;
            setStatusMode('none');
            onFinished({ earned: false, handled: false });
          }}
          className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-extrabold text-sm hover:brightness-110"
        >
          حسناً
        </button>
      </div>
    </div>
  );
}
