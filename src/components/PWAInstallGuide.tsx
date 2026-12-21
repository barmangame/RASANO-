import React, {useState} from 'react';
import {Download, Monitor, Share, Smartphone, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/appHooks';
import {getT} from '../i18n/translations';
import type {Language} from '../types/rasano';

interface PWAInstallGuideProps {
  lang: Language;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<{lang: Language}> = ({lang}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = useState(false);
  const t = getT(lang);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 rounded-xl bg-[#3390ec] hover:bg-[#287fd6] px-4 py-2 text-xs font-semibold text-white transition whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4" />
        <span>{t.pwaInstallNow}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSModal(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-[#3390ec]/30 bg-[#3390ec]/10 px-3.5 py-2 text-xs font-medium text-[#2276c9] dark:text-[#78b7f5] hover:bg-[#3390ec]/20 transition whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Share className="w-4 h-4" />
          <span>{t.pwaIosTitle}</span>
        </button>

        {showIOSModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212b] p-6 shadow-2xl">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.pwaIosTitle}</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSModal(false)}
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <p>{t.pwaIosStep1}</p>
                <p>{t.pwaIosStep2}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="mt-5 w-full rounded-xl bg-[#3390ec] hover:bg-[#287fd6] py-2.5 text-sm font-medium text-white transition cursor-pointer"
              >
                {t.close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const PWAInstallGuide: React.FC<PWAInstallGuideProps> = ({lang, compact = false}) => {
  const {isInstallable, isInstalled, install} = usePWAInstall();
  const t = getT(lang);

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#17212b] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#3390ec]/12 text-[#3390ec] dark:text-[#6ab3f3] flex items-center justify-center">
            <Download className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t.pwaGuideTitle}</h3>
        </div>
        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={() => void install()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#3390ec] hover:bg-[#287fd6] px-3.5 py-2 text-xs font-semibold text-white transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.pwaInstallNow}</span>
          </button>
        )}
      </div>

      <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
        <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621]/70 p-3.5 border border-slate-200/60 dark:border-white/[0.06]">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 mb-2">
            <Smartphone className="w-4 h-4 text-[#3390ec] shrink-0" />
            <span>{t.pwaIosTitle}</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{t.pwaIosStep1}</p>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-1">{t.pwaIosStep2}</p>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621]/70 p-3.5 border border-slate-200/60 dark:border-white/[0.06]">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 mb-2">
            <Monitor className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{t.pwaWinTitle}</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{t.pwaWinStep1}</p>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-1">{t.pwaWinStep2}</p>
        </div>
      </div>
    </div>
  );
};
