import React, {useState} from 'react';
import {
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Database,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import {evaluatePasswordStrength} from '../utils/security';
import {getT} from '../i18n/translations';
import {
  clearCustomFirebaseWebConfig,
  getDefaultSharedConfig,
  isFirebaseConfigured,
  parseFirebaseConfigInput,
  resetFirebaseInstances,
  saveFirebaseWebConfig,
  SHARED_API_KEY,
  SHARED_APP_ID,
  SHARED_DATABASE_ID,
  SHARED_PROJECT_ID,
} from '../services/firebaseClient';
import {
  normalizeUsername,
  registerWithEmail,
  resetPassword,
  signInEmail,
  signInGoogle,
  USERNAME_REGEX,
} from '../services/messengerService';
import type {Language, ThemeMode} from '../types/rasano';
import {PWAInstallButton, PWAInstallGuide} from './PWAInstallGuide';
import {RasanoLogo} from './UI';
import {YaldaPomegranate, YaldaWatermelon} from './YaldaDecor';

interface AuthScreenProps {
  lang: Language;
  theme: ThemeMode;
  yaldaMode: boolean;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onToggleYalda: () => void;
  onOpenOfflineLab: () => void;
  onConfigUpdated: () => void;
}

type AuthMode = 'login' | 'register' | 'reset';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  lang,
  theme,
  yaldaMode,
  onToggleLang,
  onToggleTheme,
  onToggleYalda,
  onOpenOfflineLab,
  onConfigUpdated,
}) => {
  const t = getT(lang);
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Collapsed by default whenever the provisioned config is already ready
  const [configured, setConfigured] = useState(() => isFirebaseConfigured());
  const [showConfigPanel, setShowConfigPanel] = useState(() => !isFirebaseConfigured());
  const [cfgInput, setCfgInput] = useState('');
  const [apiKeyField, setApiKeyField] = useState(() => getDefaultSharedConfig().apiKey);
  const [appIdField, setAppIdField] = useState(() => getDefaultSharedConfig().appId);
  const [copiedHost, setCopiedHost] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const pwStrength = evaluatePasswordStrength(password);
  const pwLabel =
    pwStrength.level === 'strong'
      ? t.pwStrong
      : pwStrength.level === 'good'
      ? t.pwGood
      : pwStrength.level === 'fair'
      ? t.pwFair
      : pwStrength.level === 'weak'
      ? t.pwWeak
      : '';
  const pwBarColor =
    pwStrength.level === 'strong'
      ? 'bg-emerald-500'
      : pwStrength.level === 'good'
      ? 'bg-[#3390ec]'
      : pwStrength.level === 'fair'
      ? 'bg-amber-500'
      : 'bg-rose-500';

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const parsed = parseFirebaseConfigInput(cfgInput);
    const nextApiKey = (parsed.apiKey || apiKeyField).trim();
    const nextAppId = (parsed.appId || appIdField).trim();

    if (!nextApiKey) {
      setErrorMsg(
        lang === 'fa'
          ? 'لطفاً Web API Key یا متن کامل firebaseConfig را وارد کنید.'
          : 'Please enter your Firebase Web API Key or paste firebaseConfig.'
      );
      return;
    }

    saveFirebaseWebConfig({
      ...parsed,
      apiKey: nextApiKey,
      appId: nextAppId,
    });
    await resetFirebaseInstances();
    setApiKeyField(nextApiKey);
    setAppIdField(nextAppId);
    setConfigured(true);
    setShowConfigPanel(false);
    setInfoMsg(t.configReady);
    onConfigUpdated();
  };

  const handleResetToAutoConfig = async () => {
    clearCustomFirebaseWebConfig();
    await resetFirebaseInstances();
    setApiKeyField(SHARED_API_KEY);
    setAppIdField(SHARED_APP_ID);
    setCfgInput('');
    setConfigured(isFirebaseConfigured());
    setErrorMsg('');
    setInfoMsg(t.configReady);
    setShowConfigPanel(false);
    onConfigUpdated();
  };

  const mapAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'FIREBASE_NOT_CONFIGURED') {
      setShowConfigPanel(true);
      return lang === 'fa'
        ? 'ابتدا کلید وب Firebase (API Key) را در تنظیمات اتصال وارد کنید.'
        : 'Please set your Firebase Web API Key in Connection Config first.';
    }
    if (msg === 'INVALID_USERNAME') {
      return lang === 'fa'
        ? 'نام کاربری باید بین ۳ تا ۳۰ کاراکتر شامل حروف کوچک انگلیسی، اعداد و _ باشد.'
        : 'Username must be 3–30 chars using lowercase a-z, 0-9, and _.';
    }
    if (msg === 'USERNAME_TAKEN') {
      return lang === 'fa'
        ? 'این نام کاربری قبلاً رزرو شده است. نام دیگری انتخاب کنید.'
        : 'This username is already taken. Please choose another.';
    }
    if (msg.includes('api-key-not-valid') || msg.includes('API_KEY_INVALID')) {
      setShowConfigPanel(true);
      return lang === 'fa'
        ? 'کلید API فعلی نامعتبر است. روی «استفاده از کلید خودکار» بزنید یا کلید وب جدید وارد کنید.'
        : 'Current API Key is invalid for Web Auth. Click "Use Auto Config" or enter a valid Web API Key.';
    }
    if (msg.includes('auth/unauthorized-domain')) {
      setShowConfigPanel(true);
      return lang === 'fa'
        ? `دامنه فعلی (${currentHost}) در Firebase مجاز نیست. آن را در Authentication > Settings > Authorized domains اضافه کنید.`
        : `Domain (${currentHost}) is not authorized. Add it in Firebase Authentication > Settings > Authorized domains.`;
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return lang === 'fa' ? 'ایمیل یا رمز عبور اشتباه است.' : 'Invalid email or password.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return lang === 'fa' ? 'این ایمیل قبلاً ثبت شده است.' : 'This email is already registered.';
    }
    if (msg.includes('auth/weak-password')) {
      return lang === 'fa'
        ? 'رمز عبور باید حداقل ۶ کاراکتر باشد.'
        : 'Password must be at least 6 characters.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return lang === 'fa' ? 'پنجره ورود با گوگل بسته شد.' : 'Google sign-in popup was closed.';
    }
    if (msg.includes('auth/popup-blocked')) {
      return lang === 'fa'
        ? 'مرورگر پنجره بازشو را مسدود کرد. لطفاً اجازه popup را فعال کنید.'
        : 'Popup was blocked by the browser. Please allow popups and try again.';
    }
    return msg;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);

    try {
      if (mode === 'login') {
        await signInEmail(email, password);
      } else if (mode === 'register') {
        const cleanU = normalizeUsername(username);
        if (!USERNAME_REGEX.test(cleanU)) {
          throw new Error('INVALID_USERNAME');
        }
        await registerWithEmail({
          email,
          password,
          displayName: displayName || cleanU,
          username: cleanU,
          bio,
        });
      } else {
        await resetPassword(email);
        setInfoMsg(
          lang === 'fa'
            ? 'لینک بازیابی رمز عبور به ایمیل شما ارسال شد.'
            : 'Password reset link has been sent to your email.'
        );
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);
    try {
      await signInGoogle();
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg('');
    setInfoMsg('');
  };

  const capabilities = [
    {
      icon: <RefreshCw className="w-4 h-4 text-[#3390ec]" />,
      title: lang === 'fa' ? 'همگام‌سازی فوری' : 'Instant Cross-Sync',
      desc:
        lang === 'fa'
          ? 'انتقال زنده پیام و رسانه بین وب و اندروید'
          : 'Live message & media sync across Web and Android',
    },
    {
      icon: <Calculator className="w-4 h-4 text-emerald-500" />,
      title: lang === 'fa' ? 'موتور آفلاین ATLAS' : 'Offline ATLAS Engine',
      desc:
        lang === 'fa'
          ? 'محاسبه وام، تقویم شمسی، تبدیل واحد و نگارش'
          : 'Loan math, Shamsi calendar, units & writing polish',
    },
    {
      icon: <ShieldCheck className="w-4 h-4 text-sky-500" />,
      title: lang === 'fa' ? 'حریم خصوصی کامل' : 'Device-First Privacy',
      desc:
        lang === 'fa'
          ? 'حذف خودکار EXIF و مسدودسازی فایل ناامن'
          : 'Auto EXIF stripping & unsafe upload blocking',
    },
    {
      icon: <Database className="w-4 h-4 text-indigo-500" />,
      title: lang === 'fa' ? 'آرشیو و ترجمه محلی' : 'Local Archive & Translate',
      desc:
        lang === 'fa'
          ? 'جستجوی فوری آفلاین و مترجم دوزبانه'
          : 'Instant IndexedDB search & offline translator',
    },
  ];

  const inputClass =
    'w-full rounded-xl border border-black/[0.08] dark:border-white/[0.09] bg-slate-50/90 dark:bg-[#1e2936] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#6c7d90] focus:outline-none focus:border-[#3390ec] focus:ring-4 focus:ring-[#3390ec]/15 transition';

  return (
    <div className="min-h-[100dvh] w-full flex flex-col bg-[#eef3f7] dark:bg-[#0e1621] rasano-auth-aurora text-slate-900 dark:text-[#f5f5f5] overflow-y-auto">
      {/* Clean Frosted Header */}
      <header className="sticky top-0 z-20 w-full border-b border-black/[0.06] dark:border-white/[0.06] bg-white/75 dark:bg-[#0e1621]/75 backdrop-blur-lg">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <RasanoLogo size={36} className="rounded-xl shadow-sm shrink-0" />
            <div className="min-w-0">
              <span className="text-[17px] font-bold tracking-tight whitespace-nowrap block leading-none">
                {t.appName}
              </span>
              <span className="hidden sm:block text-[10.5px] text-slate-500 dark:text-[#7f91a4] mt-0.5 truncate">
                {t.studioCredit}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton lang={lang} />
            <button
              type="button"
              onClick={onToggleYalda}
              aria-pressed={yaldaMode}
              title={t.yaldaThemeLabel}
              className={`inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border px-3 py-2 text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                yaldaMode
                  ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15'
                  : 'border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-[#17212b]/90 text-slate-700 dark:text-[#d6e0ea] hover:bg-slate-50 dark:hover:bg-[#202b36]'
              }`}
            >
              <YaldaWatermelon size={18} className="shrink-0" />
              <span className="hidden sm:inline">{t.yaldaModeShort}</span>
            </button>
            <button
              type="button"
              onClick={onOpenOfflineLab}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-[#17212b]/90 px-3 py-2 text-xs font-medium text-slate-700 dark:text-[#d6e0ea] hover:bg-slate-50 dark:hover:bg-[#202b36] active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Cpu className="w-4 h-4 text-[#25D366] shrink-0" />
              <span className="hidden sm:inline">{t.atlasLab}</span>
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-[#17212b]/90 px-3 py-2 text-xs font-medium text-slate-700 dark:text-[#d6e0ea] hover:bg-slate-50 dark:hover:bg-[#202b36] active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer"
              title={t.languageLabel}
            >
              <Globe className="w-4 h-4 text-[#3390ec] shrink-0" />
              <span>{lang === 'fa' ? 'EN' : 'فا'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="w-10 h-10 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-[#17212b]/90 flex items-center justify-center text-slate-700 dark:text-[#d6e0ea] hover:bg-slate-50 dark:hover:bg-[#202b36] active:scale-[0.98] transition shrink-0 cursor-pointer"
              title={t.themeLabel}
              aria-label={t.themeLabel}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main responsive split */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 lg:py-12 flex flex-col items-center justify-center rasano-page-enter">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-9 items-stretch">
          {/* Brand & Capabilities Showcase */}
          <div className="order-2 lg:order-1 lg:col-span-6 flex flex-col justify-between rounded-3xl border border-black/[0.07] dark:border-white/[0.08] rasano-glass p-6 sm:p-8 lg:p-9">
            <div className="space-y-6">
              <div className="flex items-center gap-4">
                <RasanoLogo size={56} className="rounded-2xl shadow-md shrink-0" />
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {t.appName}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-[#8ca0b5] mt-0.5">
                    {t.studioCredit}
                  </p>
                </div>
              </div>

              <p className="text-sm sm:text-[15px] text-slate-700 dark:text-[#d6e0ea] leading-relaxed">
                {t.tagline}
              </p>

              {yaldaMode && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/20 bg-gradient-to-r from-rose-500/[0.09] via-amber-500/[0.05] to-emerald-500/[0.09] px-4 py-3 rasano-pop-in">
                  <div className="flex items-center gap-3 min-w-0">
                    <YaldaWatermelon size={34} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-rose-700 dark:text-rose-300 truncate">
                        {t.yaldaGreetingBanner}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-[#9cb0c5] truncate mt-0.5">
                        {lang === 'fa'
                          ? 'پشتیبانی از فال حافظ آفلاین، هندوانه و انار در چت'
                          : 'Includes offline Hafez omens, Yalda stickers & wallpaper'}
                      </div>
                    </div>
                  </div>
                  <YaldaPomegranate size={34} className="shrink-0" />
                </div>
              )}

              {/* Hairline 2x2 capability grid (no nested cards) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 border-y border-black/[0.07] dark:border-white/[0.07] divide-y sm:divide-y-0 sm:gap-x-6 py-4">
                {capabilities.map((cap, idx) => (
                  <div
                    key={cap.title}
                    className={`py-3 ${idx >= 2 ? 'sm:border-t sm:border-black/[0.06] sm:dark:border-white/[0.06]' : ''}`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                      {cap.icon}
                      <span>{cap.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-[#8ca0b5] leading-relaxed">
                      {cap.desc}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>{t.securityTitle}</span>
                </h3>
                <ul className="space-y-1.5 text-xs sm:text-[12.5px] text-slate-600 dark:text-[#9cb0c5] leading-relaxed">
                  <li>• {t.securityPointAuth}</li>
                  <li>• {t.securityPointLocal}</li>
                  <li>• {t.securityPointExif}</li>
                  <li>• {t.securityPointSafeFiles}</li>
                </ul>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-black/[0.06] dark:border-white/[0.06]">
              <PWAInstallGuide lang={lang} compact />
            </div>
          </div>

          {/* Primary Frosted Auth Card */}
          <div className="order-1 lg:order-2 lg:col-span-6 flex items-center justify-center">
            <div className="w-full max-w-[460px] rounded-3xl border border-black/[0.08] dark:border-white/[0.09] rasano-glass p-6 sm:p-8">
              {/* Brand hero */}
              <div className="flex flex-col items-center text-center mb-6">
                <RasanoLogo size={64} className="rounded-2xl shadow-md mb-3.5 lg:hidden" />
                <h1 className="text-[21px] sm:text-[24px] font-bold tracking-tight text-slate-900 dark:text-white">
                  {mode === 'login' ? t.loginTitle : mode === 'register' ? t.registerTitle : t.resetTitle}
                </h1>
                <p className="mt-1.5 text-[12.5px] sm:text-[13px] text-slate-500 dark:text-[#8ca0b5] leading-relaxed max-w-xs">
                  {lang === 'fa'
                    ? 'همگام‌سازی فوری بین وب و اندروید با ابزارهای آفلاین ATLAS'
                    : 'Real-time Web & Android sync with offline ATLAS tools'}
                </p>
              </div>

              {/* Segmented Mode Tabs */}
              <div
                role="tablist"
                className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-200/75 dark:bg-[#0e1621]/90 mb-5"
              >
                {(['login', 'register', 'reset'] as AuthMode[]).map((tab) => {
                  const active = mode === tab;
                  const label =
                    tab === 'login' ? t.tabLogin : tab === 'register' ? t.tabRegister : t.tabReset;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => switchMode(tab)}
                      className={`min-h-[38px] py-2 px-2 rounded-xl text-[13px] font-semibold whitespace-nowrap transition cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-[#242f3d] text-[#3390ec] dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-[#8ca0b5] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {errorMsg && (
                <div className="mb-4 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-rose-700 dark:text-rose-300 rasano-pop-in">
                  {errorMsg}
                </div>
              )}
              {infoMsg && (
                <div className="mb-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-emerald-700 dark:text-emerald-300 rasano-pop-in">
                  {infoMsg}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <>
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
                          className={`${inputClass} ps-10 pe-3.5 py-2.5`}
                          placeholder={lang === 'fa' ? 'مثلاً: آرمین راد' : 'e.g. Armin Rad'}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
                        {t.username}
                      </label>
                      <div className="relative">
                        <span className="text-slate-400 dark:text-[#6c7883] text-sm font-mono-tabular absolute top-2.5 start-3.5 pointer-events-none">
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
                          className={`${inputClass} font-mono-tabular ps-8 pe-3.5 py-2.5`}
                          placeholder="username_123"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
                    {t.email}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 dark:text-[#6c7883] absolute top-3.5 start-3.5 pointer-events-none" />
                    <input
                      type="email"
                      required
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={`${inputClass} ps-10 pe-3.5 py-2.5`}
                      placeholder="name@example.com"
                    />
                  </div>
                </div>

                {mode !== 'reset' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
                      {t.password}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 dark:text-[#6c7883] absolute top-3.5 start-3.5 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        dir="ltr"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`${inputClass} ps-10 pe-10 py-2.5`}
                        placeholder="••••••••"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-1.5 end-1.5 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    {mode === 'register' && password.length > 0 && (
                      <div className="mt-2 space-y-1">
                        <div className="grid grid-cols-4 gap-1" aria-hidden="true">
                          {[1, 2, 3, 4].map((step) => (
                            <div
                              key={step}
                              className={`h-1 rounded-full transition-colors ${
                                pwStrength.score >= step ? pwBarColor : 'bg-slate-200 dark:bg-white/10'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#9cb0c5]">
                          {pwLabel}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
                      {t.bio}
                    </label>
                    <input
                      type="text"
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className={`${inputClass} px-3.5 py-2.5`}
                      placeholder={lang === 'fa' ? 'درباره خودتان (اختیاری)' : 'About you (optional)'}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#229ED9] to-[#3390ec] hover:brightness-105 active:scale-[0.99] py-2.5 px-4 text-sm font-semibold text-white shadow-md shadow-[#3390ec]/25 transition disabled:opacity-50 cursor-pointer"
                >
                  {busy
                    ? t.loading
                    : mode === 'login'
                    ? t.signIn
                    : mode === 'register'
                    ? t.signUp
                    : t.sendReset}
                </button>
              </form>

              {mode !== 'reset' && (
                <>
                  <div className="my-4 flex items-center gap-3">
                    <div className="h-px flex-1 bg-black/[0.07] dark:bg-white/[0.08]" />
                    <span className="text-[11px] text-slate-400 dark:text-[#6c7883]">
                      {lang === 'fa' ? 'یا' : 'OR'}
                    </span>
                    <div className="h-px flex-1 bg-black/[0.07] dark:bg-white/[0.08]" />
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogle}
                    className="w-full min-h-[44px] rounded-xl border border-black/[0.09] dark:border-white/[0.1] bg-white/95 dark:bg-[#242f3d] hover:bg-slate-50 dark:hover:bg-[#2b3848] active:scale-[0.99] py-2.5 px-4 text-sm font-medium text-slate-800 dark:text-white transition flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>{t.googleSignIn}</span>
                  </button>
                </>
              )}

              {/* Collapsible Firebase Connection Details */}
              <div className="mt-5 pt-4 border-t border-black/[0.06] dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setShowConfigPanel((v) => !v)}
                  className="w-full min-h-[36px] flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#7f91a4] hover:text-slate-800 dark:hover:text-white transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {configured ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    ) : (
                      <KeyRound className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    )}
                    <span className="truncate">{configured ? t.configReady : t.configMissing}</span>
                  </span>
                  {showConfigPanel ? (
                    <ChevronUp className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  )}
                </button>

                {showConfigPanel && (
                  <form onSubmit={handleSaveConfig} className="mt-3 space-y-2.5 rasano-pop-in">
                    <p className="text-[11.5px] text-slate-500 dark:text-[#7f91a4] leading-relaxed">
                      {t.firebaseConfigDesc}
                    </p>

                    <div
                      dir="ltr"
                      className="rounded-xl bg-slate-100/80 dark:bg-[#0e1621]/90 p-2.5 text-[11px] font-mono-tabular text-slate-600 dark:text-[#9cb0c5] space-y-1"
                    >
                      <div className="truncate">
                        Project: <span className="text-[#3390ec]">{SHARED_PROJECT_ID}</span>
                      </div>
                      <div className="truncate">
                        DB: <span className="text-emerald-500">{SHARED_DATABASE_ID}</span>
                      </div>
                      {currentHost && (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/[0.06] dark:border-white/[0.06]">
                          <span className="truncate">{currentHost}</span>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(currentHost);
                              setCopiedHost(true);
                              setTimeout(() => setCopiedHost(false), 1500);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-black/[0.08] dark:border-white/[0.1] px-1.5 py-0.5 text-[10px] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                          >
                            {copiedHost ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedHost ? t.copiedToast : 'Copy'}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <textarea
                      rows={2}
                      dir="ltr"
                      value={cfgInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCfgInput(val);
                        const parsed = parseFirebaseConfigInput(val);
                        if (parsed.apiKey) setApiKeyField(parsed.apiKey);
                        if (parsed.appId) setAppIdField(parsed.appId);
                      }}
                      placeholder={t.pasteConfigPlaceholder}
                      className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] p-2.5 text-[11.5px] font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                    />
                    <div className="grid grid-cols-1 gap-2" dir="ltr">
                      <input
                        type="text"
                        value={apiKeyField}
                        onChange={(e) => setApiKeyField(e.target.value)}
                        placeholder="Web apiKey (AIza...)"
                        className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3 py-2 text-[11.5px] font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                      />
                      <input
                        type="text"
                        value={appIdField}
                        onChange={(e) => setAppIdField(e.target.value)}
                        placeholder="appId (1:47008614462:web:...)"
                        className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3 py-2 text-[11.5px] font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="flex-1 rounded-xl bg-[#3390ec] hover:bg-[#2b7fd1] py-2 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        {t.saveConfig}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResetToAutoConfig()}
                        className="rounded-xl border border-black/[0.08] dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-700 dark:text-[#d6e0ea] hover:bg-slate-100 dark:hover:bg-[#202b36] transition whitespace-nowrap cursor-pointer"
                      >
                        {lang === 'fa' ? 'کلید خودکار' : 'Auto Config'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full py-4 px-4 text-center text-xs text-slate-500 dark:text-[#7f91a4] shrink-0">
        {t.studioCredit}
      </footer>
    </div>
  );
};
