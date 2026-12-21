import React, {useEffect, useRef, useState} from 'react';
import {Cpu} from 'lucide-react';
import {getT} from '../i18n/translations';
import type {Language} from '../types/rasano';
import {RasanoLogo} from './UI';
import {YaldaPomegranate, YaldaWatermelon} from './YaldaDecor';

interface SplashScreenProps {
  lang: Language;
  yaldaMode?: boolean;
  onFinish: () => void;
}

const STUDIO_CHARS = ['B', '&', 'B', ' ', 'S', 'T', 'U', 'D', 'I', 'O'];

export const SplashScreen: React.FC<SplashScreenProps> = ({lang, yaldaMode = true, onFinish}) => {
  const t = getT(lang);
  const [phase, setPhase] = useState<'studio' | 'brand'>('studio');
  const [exiting, setExiting] = useState(false);
  const finishedRef = useRef(false);

  const triggerExit = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setExiting(true);
    window.setTimeout(onFinish, 460);
  };

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setPhase('brand');
      const fastTimer = window.setTimeout(triggerExit, 450);
      return () => window.clearTimeout(fastTimer);
    }

    // Act 1: B&B STUDIO characters rise one-by-one from bottom to center, then drop back down (~1.86s)
    // Act 2: RASANO logo + ATLAS AI spotlight enter center stage, then app opens (~3.85s)
    const brandTimer = window.setTimeout(() => setPhase('brand'), 1860);
    const exitTimer = window.setTimeout(triggerExit, 3850);

    return () => {
      window.clearTimeout(brandTimer);
      window.clearTimeout(exitTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={t.appName}
      onClick={triggerExit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') triggerExit();
      }}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-between overflow-hidden select-none cursor-pointer bg-[#071522] text-white px-6 py-8 sm:py-10 ${
        exiting ? 'rasano-splash-exit' : ''
      }`}
    >
      {/* Subtle Ambient Aurora Background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="rasano-animate-aurora absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(94vw,580px)] h-[min(94vw,580px)] rounded-full blur-3xl"
          style={{
            background:
              phase === 'studio'
                ? 'radial-gradient(circle, rgba(34,158,217,0.22) 0%, rgba(15,23,42,0.12) 55%, transparent 74%)'
                : yaldaMode
                ? 'radial-gradient(circle, rgba(225,29,72,0.24) 0%, rgba(37,211,102,0.18) 46%, transparent 72%)'
                : 'radial-gradient(circle, rgba(37,211,102,0.24) 0%, rgba(34,158,217,0.20) 48%, transparent 74%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      </div>

      {/* Top Spacer */}
      <div className="h-5 shrink-0" />

      {/* Center Stage */}
      <div className="relative flex flex-col items-center justify-center text-center w-full max-w-lg min-h-[320px]">
        {phase === 'studio' ? (
          /* Act 1: B&B STUDIO kinetic character wave (bottom -> center -> bottom) */
          <div className="flex flex-col items-center justify-center py-12" dir="ltr">
            <div
              className="flex items-center justify-center text-3xl sm:text-5xl md:text-[54px] font-bold tracking-[0.14em] text-white"
              aria-label="B&B STUDIO"
            >
              {STUDIO_CHARS.map((ch, idx) => (
                <span
                  key={`${ch}-${idx}`}
                  className={`rasano-animate-studio-char ${
                    ch === ' '
                      ? 'w-3 sm:w-5'
                      : idx < 3
                      ? 'text-transparent bg-clip-text bg-gradient-to-b from-white to-[#7cc4ff]'
                      : 'text-white'
                  }`}
                  style={{animationDelay: `${idx * 48}ms`}}
                >
                  {ch === ' ' ? '\u00A0' : ch}
                </span>
              ))}
            </div>
          </div>
        ) : (
          /* Act 2: App Logo + Prominent ATLAS AI Spotlight */
          <div className="relative flex flex-col items-center justify-center text-center w-full">
            <div className="relative w-32 h-32 sm:w-40 sm:h-40 flex items-center justify-center">
              {/* Outer Rotating Dashed Orbital Ring */}
              <svg
                className="absolute inset-0 w-full h-full rasano-animate-ring opacity-65"
                viewBox="0 0 180 180"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="90"
                  cy="90"
                  r="84"
                  stroke="url(#splash_ring_a)"
                  strokeWidth="1.6"
                  strokeDasharray="18 14 42 18"
                  strokeLinecap="round"
                />
                <defs>
                  <linearGradient id="splash_ring_a" x1="0" y1="0" x2="180" y2="180">
                    <stop offset="0%" stopColor="#25D366" />
                    <stop offset="55%" stopColor="#229ED9" />
                    <stop offset="100%" stopColor="#6ab3f3" />
                  </linearGradient>
                </defs>
              </svg>

              {/* Inner Counter-Rotating Precision Ring */}
              <svg
                className="absolute inset-3 w-[calc(100%-24px)] h-[calc(100%-24px)] rasano-animate-ring-rev opacity-45"
                viewBox="0 0 150 150"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="75"
                  cy="75"
                  r="68"
                  stroke="#25D366"
                  strokeWidth="1"
                  strokeDasharray="8 16"
                  strokeLinecap="round"
                />
              </svg>

              {/* App Logo Container with Shimmer Sweep */}
              <div className="relative rasano-animate-logo rounded-[26px] overflow-hidden shadow-[0_20px_50px_rgba(34,158,217,0.34)]">
                <RasanoLogo size={88} className="block w-[80px] h-[80px] sm:w-[92px] sm:h-[92px]" />
                <div
                  className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent rasano-animate-shimmer"
                  aria-hidden="true"
                />
              </div>
            </div>

            {/* App Name */}
            <h1
              className="mt-5 text-2xl sm:text-3xl font-bold tracking-[0.22em] text-white/95 rasano-animate-rise"
              style={{animationDelay: '110ms'}}
              dir="ltr"
            >
              {t.appName}
            </h1>

            {/* Prominent ATLAS AI Centerpiece */}
            <div
              className="mt-5 w-full max-w-sm border-t border-white/12 pt-4 rasano-animate-atlas-spotlight"
              style={{animationDelay: '220ms'}}
            >
              <div className="flex items-center justify-center gap-2.5" dir="ltr">
                <Cpu className="w-6 h-6 sm:w-7 sm:h-7 text-[#25D366] shrink-0" />
                <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-[#25D366] via-[#5eead4] to-[#38bdf8]">
                  ATLAS AI
                </span>
              </div>

              <p className="mt-2 text-xs sm:text-[13.5px] font-medium text-[#d4e7f7] leading-relaxed">
                {lang === 'fa'
                  ? 'هوش مصنوعی ۱۰۰٪ آفلاین، سریع و محرمانه روی دستگاه شما'
                  : '100% On-Device Offline Intelligence & Privacy Engine'}
              </p>

              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] sm:text-xs text-[#8eb2cf]">
                <span>{lang === 'fa' ? 'نگارش و ترجمه' : 'Writing & Translate'}</span>
                <span aria-hidden="true">·</span>
                <span>{lang === 'fa' ? 'محاسبات دقیق' : 'Smart Math'}</span>
                <span aria-hidden="true">·</span>
                <span>{lang === 'fa' ? 'فشرده‌سازی و سپر توربو' : 'Compression & Turbo'}</span>
              </div>
            </div>

            {yaldaMode && (
              <div
                className="mt-3.5 inline-flex items-center gap-2 text-xs font-medium text-rose-200 rasano-animate-rise"
                style={{animationDelay: '340ms'}}
              >
                <YaldaWatermelon size={20} />
                <span>{lang === 'fa' ? 'یلدای ۱۴۰۵ مبارک' : 'Happy Yalda Night'}</span>
                <YaldaPomegranate size={20} />
              </div>
            )}

            {/* Sleek Gradient Progress Beam */}
            <div
              className="mt-5 w-44 sm:w-52 h-[3px] rounded-full bg-white/10 overflow-hidden rasano-animate-rise"
              style={{animationDelay: '360ms'}}
            >
              <div
                className="h-full w-full rounded-full rasano-animate-progress"
                style={{
                  background: yaldaMode
                    ? 'linear-gradient(90deg, #e11d48 0%, #25D366 55%, #229ED9 100%)'
                    : 'linear-gradient(90deg, #25D366 0%, #229ED9 100%)',
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Studio Attribution */}
      <footer
        className={`relative text-center space-y-1 transition-opacity duration-300 ${
          phase === 'brand' ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <p className="text-xs sm:text-[13px] font-medium text-[#d6e6f5] tracking-wide">
          {t.studioCredit}
        </p>
      </footer>
    </div>
  );
};
