import React from 'react';
import {AlertTriangle, Bookmark, RotateCcw, Users} from 'lucide-react';
import {getT} from '../i18n/translations';
import type {Language} from '../types/rasano';

/* ---------- RasanoLogo ---------- */

interface RasanoLogoProps {
  size?: number;
  className?: string;
}

export const RasanoLogo: React.FC<RasanoLogoProps> = ({size = 44, className = ''}) => {
  const uid = React.useId().replace(/:/g, '');
  const gradId = `rasano_grad_${uid}`;
  const planeId = `rasano_plane_${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="RASANO Logo"
    >
      <defs>
        <linearGradient id={gradId} x1="88" y1="88" x2="424" y2="424" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#229ED9" />
          <stop offset="100%" stopColor="#25D366" />
        </linearGradient>
        <linearGradient id={planeId} x1="175" y1="180" x2="340" y2="320" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E6F9F5" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="118" fill="#082334" />
      <path
        d="M256 92C164.321 92 90 163.933 90 252.667C90 285.94 100.464 316.846 118.374 342.444L96 416L173.44 395.214C197.926 406.819 226.153 413.333 256 413.333C347.679 413.333 422 341.4 422 252.667C422 163.933 347.679 92 256 92Z"
        fill={`url(#${gradId})`}
      />
      <path
        d="M256 106C172.053 106 104 171.665 104 252.667C104 284.132 114.274 313.274 131.737 337.139L134.977 341.566L121.62 385.512L168.18 373.012L172.52 375.069C196.605 386.482 225.37 399.333 256 399.333C339.947 399.333 408 333.668 408 252.667C408 171.665 339.947 106 256 106Z"
        stroke="#FFFFFF"
        strokeOpacity="0.22"
        strokeWidth="3"
      />
      <path
        d="M342.5 182.2L164.8 250.7C152.7 255.6 152.8 262.4 162.6 265.4L208.2 279.6L313.8 213.0C318.8 209.9 323.4 211.6 319.6 214.9L234.0 292.1L230.9 339.1C235.5 339.1 237.5 337.0 240.1 334.5L262.2 313.0L308.1 346.9C316.6 351.6 322.7 349.2 324.8 339.1L355.0 196.8C358.1 184.4 350.3 178.8 342.5 182.2Z"
        fill={`url(#${planeId})`}
      />
      <path
        d="M208.2 279.6L234.0 292.1L230.9 339.1L262.2 313.0L227.5 287.4L319.6 214.9L208.2 279.6Z"
        fill="#0C4A6E"
        fillOpacity="0.18"
      />
    </svg>
  );
};

/* ---------- Avatar ---------- */

const TELEGRAM_GRADIENTS = [
  'from-[#3390ec] to-[#1b6ec2]',
  'from-[#25b869] to-[#168d4e]',
  'from-[#e17055] to-[#d63031]',
  'from-[#8b5cf6] to-[#6366f1]',
  'from-[#0ea5e9] to-[#0284c7]',
  'from-[#f59e0b] to-[#ea580c]',
  'from-[#14b8a6] to-[#0f766e]',
];

function pickGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return TELEGRAM_GRADIENTS[Math.abs(hash) % TELEGRAM_GRADIENTS.length];
}

interface AvatarProps {
  name: string;
  seed?: string;
  type?: 'saved' | 'direct' | 'group';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-20 h-20 text-2xl',
};

const ICON_SIZES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-5 h-5',
  xl: 'w-9 h-9',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  seed,
  type = 'direct',
  size = 'lg',
  className = '',
}) => {
  const letter = (name || '?').trim().slice(0, 1).toUpperCase();
  const gradient =
    type === 'saved'
      ? 'from-[#229ED9] to-[#25D366]'
      : type === 'group'
      ? 'from-[#10b981] to-[#0d9488]'
      : pickGradient(seed || name || 'rasano');

  return (
    <div
      className={`rounded-full bg-gradient-to-br ${gradient} text-white font-semibold flex items-center justify-center shrink-0 select-none ${SIZE_CLASSES[size]} ${className}`}
      aria-hidden="true"
    >
      {type === 'saved' ? (
        <Bookmark className={ICON_SIZES[size]} />
      ) : type === 'group' && !name ? (
        <Users className={ICON_SIZES[size]} />
      ) : (
        <span>{letter}</span>
      )}
    </div>
  );
};

/* ---------- ErrorBoundary ---------- */

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

interface ErrorBoundaryProps {
  lang: Language;
  children: React.ReactNode;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {hasError: false, errorMessage: ''};
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {hasError: true, errorMessage: error.message || String(error)};
  }

  componentDidCatch(error: Error): void {
    console.error('RASANO ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const t = getT(this.props.lang);
    return (
      <div className="min-h-screen w-full flex items-center justify-center p-6 bg-[#eef3f7] dark:bg-[#0e1621] text-slate-900 dark:text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212b] p-6 text-center shadow-lg space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold">{t.errorBoundaryTitle}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{t.errorBoundaryDesc}</p>
          {this.state.errorMessage && (
            <p
              dir="ltr"
              className="text-xs font-mono-tabular text-rose-600 dark:text-rose-300 bg-rose-500/10 rounded-xl p-3 break-words text-start"
            >
              {this.state.errorMessage}
            </p>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#3390ec] hover:bg-[#2b7fd1] text-white px-5 py-2.5 text-sm font-semibold transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t.reloadApp}</span>
          </button>
        </div>
      </div>
    );
  }
}
