import { useEffect, useState } from 'react';
import { ADMOB_CONFIG, hasNativeAdMobBridge, initializeAdMob } from '../lib/admob';

export function AdMobBanner() {
  const [bannerHeight, setBannerHeight] = useState(50);

  useEffect(() => {
    void initializeAdMob();
    const onSize = (e: Event) => {
      const detail = (e as CustomEvent<{ height?: number }>).detail;
      if (detail?.height && detail.height > 0) {
        setBannerHeight(detail.height);
      }
    };
    window.addEventListener('admob:banner-size', onSize);
    return () => window.removeEventListener('admob:banner-size', onSize);
  }, []);

  const isNative = hasNativeAdMobBridge();

  return (
    <div
      data-admob-app-id={ADMOB_CONFIG.appId}
      data-admob-unit-id={ADMOB_CONFIG.bannerId}
      aria-label="Google AdMob Banner"
      style={{ height: `${bannerHeight}px` }}
      className="w-full shrink-0 bg-[#090C12] border-t border-white/10 flex items-center justify-center overflow-hidden"
    >
      {!isNative && (
        <span className="text-[11px] font-bold text-slate-500 select-none">
          مساحة إعلان AdMob البانر
        </span>
      )}
    </div>
  );
}
