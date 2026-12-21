import React, {useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Globe,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import {getT} from '../i18n/translations';
import {clearPersonalMemory} from '../services/atlasPersonalMemory';
import {idbClearMediaCache} from '../services/idb';
import {updateUserProfileDetails} from '../services/messengerService';
import type {Language, ThemeMode, UserProfile} from '../types/rasano';
import {Avatar} from './UI';
import {PWAInstallGuide} from './PWAInstallGuide';
import {YaldaPomegranate, YaldaWatermelon} from './YaldaDecor';

interface SettingsViewProps {
  lang: Language;
  theme: ThemeMode;
  yaldaMode: boolean;
  currentUser: UserProfile;
  onBack?: () => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onToggleYalda: () => void;
  onProfileUpdated: (next: UserProfile) => void;
  onSignOut: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  lang,
  theme,
  yaldaMode,
  currentUser,
  onBack,
  onToggleLang,
  onToggleTheme,
  onToggleYalda,
  onProfileUpdated,
  onSignOut,
}) => {
  const t = getT(lang);
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio);
  const [twoFactorHint, setTwoFactorHint] = useState(currentUser.twoFactorHint || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [securityMsg, setSecurityMsg] = useState('');

  const handleClearLocalData = async () => {
    clearPersonalMemory();
    await idbClearMediaCache();
    setSecurityMsg(t.securityLocalCleared);
    window.setTimeout(() => setSecurityMsg(''), 2500);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    setError('');
    try {
      const updated = await updateUserProfileDetails(currentUser, {
        displayName,
        username,
        bio,
        twoFactorHint,
      });
      onProfileUpdated(updated);
      setFeedback(lang === 'fa' ? 'پروفایل با موفقیت ذخیره و همگام شد.' : 'Profile updated and synced.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(
        msg === 'USERNAME_TAKEN'
          ? lang === 'fa'
            ? 'این نام کاربری قبلاً گرفته شده است.'
            : 'Username already taken.'
          : msg
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-[#eef3f7] dark:bg-[#0e1621]">
      {/* Telegram-style Header */}
      <header className="h-[60px] px-4 sm:px-6 border-b border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] flex items-center gap-3 shrink-0">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 flex items-center justify-center rounded-full text-slate-600 dark:text-[#7f91a4] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
            aria-label="Back"
          >
            {lang === 'fa' ? <ArrowRight className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
          </button>
        )}
        <h1 className="text-[16px] font-semibold text-slate-900 dark:text-white">
          {t.profileSettings}
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-2xl mx-auto space-y-5 rasano-page-enter">
          {/* Profile Form with Telegram-style Banner */}
          <form
            onSubmit={handleSave}
            className="rounded-3xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] overflow-hidden shadow-xs"
          >
            <div
              className={`px-5 py-5 text-white flex items-center justify-between gap-4 ${
                yaldaMode
                  ? 'bg-gradient-to-br from-[#be123c] via-[#9f1239] to-[#15803d]'
                  : 'bg-gradient-to-br from-[#229ED9] via-[#2789cc] to-[#1b67a0]'
              }`}
            >
              <div className="flex items-center gap-4 min-w-0">
                <Avatar
                  seed={currentUser.uid}
                  name={currentUser.displayName || currentUser.username}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="text-base font-bold truncate">
                    {currentUser.displayName}
                  </div>
                  <div className="text-xs text-white/90 font-mono-tabular truncate text-start" dir="ltr">
                    @{currentUser.username}
                  </div>
                  <div className="text-xs text-white/75 truncate mt-0.5" dir="ltr">
                    {currentUser.email}
                  </div>
                </div>
              </div>
              {yaldaMode && (
                <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                  <YaldaWatermelon size={34} />
                  <YaldaPomegranate size={34} />
                </div>
              )}
            </div>

            <div className="p-5 space-y-4">
              {feedback && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300 rasano-pop-in">
                  {feedback}
                </div>
              )}
              {error && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300 rasano-pop-in">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
                  {t.displayName}
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 dark:text-[#6c7883] absolute top-3.5 start-3.5 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] ps-10 pe-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
                  {t.username}
                </label>
                <div className="relative">
                  <span className="absolute top-2.5 start-3.5 text-slate-400 dark:text-[#6c7883] font-mono-tabular pointer-events-none">
                    @
                  </span>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={username}
                    onChange={(e) =>
                      setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                    }
                    className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] ps-8 pe-3.5 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
                  {t.bio}
                </label>
                <input
                  type="text"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
                  {t.twoFactorHintLabel}
                </label>
                <input
                  type="text"
                  value={twoFactorHint}
                  onChange={(e) => setTwoFactorHint(e.target.value)}
                  className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#229ED9] to-[#3390ec] hover:brightness-105 active:scale-[0.99] py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#3390ec]/25 disabled:opacity-50 transition cursor-pointer"
              >
                {saving ? t.loading : t.saveProfile}
              </button>
            </div>
          </form>

          {/* Appearance & Language Segmented Controls */}
          <div className="rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-white">
                <Globe className="w-4 h-4 text-[#3390ec]" />
                <span>{t.languageLabel}</span>
              </div>
              <div
                role="group"
                aria-label={t.languageLabel}
                className="inline-grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0e1621]"
              >
                <button
                  type="button"
                  onClick={() => lang !== 'fa' && onToggleLang()}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    lang === 'fa'
                      ? 'bg-white dark:bg-[#242f3d] text-[#3390ec] dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-[#7f91a4] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  فارسی
                </button>
                <button
                  type="button"
                  onClick={() => lang !== 'en' && onToggleLang()}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    lang === 'en'
                      ? 'bg-white dark:bg-[#242f3d] text-[#3390ec] dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-[#7f91a4] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  English
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-black/[0.06] dark:border-white/[0.06]">
              <div className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-white">
                {theme === 'dark' ? (
                  <Moon className="w-4 h-4 text-[#3390ec]" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-500" />
                )}
                <span>{t.themeLabel}</span>
              </div>
              <div
                role="group"
                aria-label={t.themeLabel}
                className="inline-grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0e1621]"
              >
                <button
                  type="button"
                  onClick={() => theme !== 'light' && onToggleTheme()}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    theme === 'light'
                      ? 'bg-white text-amber-600 shadow-xs'
                      : 'text-slate-500 dark:text-[#7f91a4] hover:text-white'
                  }`}
                >
                  {t.lightMode}
                </button>
                <button
                  type="button"
                  onClick={() => theme !== 'dark' && onToggleTheme()}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    theme === 'dark'
                      ? 'bg-[#242f3d] text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {t.darkMode}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-black/[0.06] dark:border-white/[0.06]">
              <div className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-white">
                <YaldaPomegranate size={18} className="shrink-0" />
                <span>{t.yaldaThemeLabel}</span>
              </div>
              <div
                role="group"
                aria-label={t.yaldaThemeLabel}
                className="inline-grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0e1621]"
              >
                <button
                  type="button"
                  onClick={() => !yaldaMode && onToggleYalda()}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    yaldaMode
                      ? 'bg-white dark:bg-[#242f3d] text-rose-600 dark:text-rose-400 shadow-xs'
                      : 'text-slate-500 dark:text-[#7f91a4] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t.yaldaOnLabel}
                </button>
                <button
                  type="button"
                  onClick={() => yaldaMode && onToggleYalda()}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    !yaldaMode
                      ? 'bg-white dark:bg-[#242f3d] text-[#3390ec] dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-[#7f91a4] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t.yaldaOffLabel}
                </button>
              </div>
            </div>
          </div>

          {/* Security & Privacy */}
          <section className="rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="w-4.5 h-4.5 text-emerald-500 shrink-0" />
              <span>{t.securityTitle}</span>
            </div>
            <ul className="space-y-2 text-xs sm:text-[13px] text-slate-600 dark:text-[#9cb0c5] leading-relaxed">
              <li>{t.securityPointAuth}</li>
              <li>{t.securityPointLocal}</li>
              <li>{t.securityPointExif}</li>
              <li>{t.securityPointSafeFiles}</li>
            </ul>
            {securityMsg && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                {securityMsg}
              </div>
            )}
            <button
              type="button"
              onClick={() => void handleClearLocalData()}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] hover:bg-slate-100 dark:hover:bg-[#2b3848] py-2 px-4 text-xs font-medium text-slate-700 dark:text-[#d6e0ea] transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4 text-slate-500 dark:text-[#9cb0c5]" />
              <span>{t.securityClearAllLocal}</span>
            </button>
          </section>

          {/* PWA Install Guide */}
          <PWAInstallGuide lang={lang} />

          {/* Sign Out */}
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-2xl border border-rose-500/25 bg-rose-500/10 py-3 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.signOut}</span>
          </button>

          <p className="pt-2 pb-4 text-center text-xs text-slate-500 dark:text-[#7f91a4]">
            {t.studioCredit}
          </p>
        </div>
      </div>
    </div>
  );
};
