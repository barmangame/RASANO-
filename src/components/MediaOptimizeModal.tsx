import React, {useEffect, useState} from 'react';
import {Archive, Cpu, Image as ImageIcon, ShieldCheck, X} from 'lucide-react';
import {getT} from '../i18n/translations';
import {formatNum} from '../services/atlasEngine';
import {
  compressFileGzip,
  compressImageLocal,
  estimateFirestoreChunks,
  formatBytes,
  isGzipSupported,
  type CompressedFileResult,
  type CompressedImageResult,
  type ImageOutputFormat,
} from '../services/mediaCompressor';
import type {Language} from '../types/rasano';

interface MediaOptimizeModalProps {
  lang: Language;
  file: File;
  onCancel: () => void;
  onSend: (selectedFile: File, captionNote?: string) => Promise<void>;
}

const IMAGE_PRESETS: Array<{
  id: string;
  labelKey: 'atlasPresetFast' | 'atlasPresetBalanced' | 'atlasPresetQuality';
  quality: number;
  maxWidth: number;
  format: ImageOutputFormat;
}> = [
  {id: 'fast', labelKey: 'atlasPresetFast', quality: 0.62, maxWidth: 1024, format: 'image/webp'},
  {id: 'balanced', labelKey: 'atlasPresetBalanced', quality: 0.78, maxWidth: 1280, format: 'image/webp'},
  {id: 'quality', labelKey: 'atlasPresetQuality', quality: 0.9, maxWidth: 1920, format: 'image/jpeg'},
];

export const MediaOptimizeModal: React.FC<MediaOptimizeModalProps> = ({
  lang,
  file,
  onCancel,
  onSend,
}) => {
  const t = getT(lang);
  const isImage = file.type.startsWith('image/') && file.type !== 'image/gif' && file.type !== 'image/svg+xml';

  const [quality, setQuality] = useState(0.78);
  const [maxWidth, setMaxWidth] = useState(1280);
  const [format, setFormat] = useState<ImageOutputFormat>('image/webp');
  const [activePreset, setActivePreset] = useState<string>('balanced');

  const [imgResult, setImgResult] = useState<CompressedImageResult | null>(null);
  const [gzResult, setGzResult] = useState<CompressedFileResult | null>(null);
  const [processing, setProcessing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, sending]);

  useEffect(() => {
    let cancelled = false;
    setError('');
    setProcessing(true);

    if (isImage) {
      compressImageLocal(file, {quality, maxWidth, format})
        .then((res) => {
          if (!cancelled) setImgResult(res);
        })
        .catch(() => {
          if (!cancelled) setError(lang === 'fa' ? 'خطا در بهینه‌سازی تصویر.' : 'Could not optimize image.');
        })
        .finally(() => {
          if (!cancelled) setProcessing(false);
        });
    } else if (isGzipSupported() && !file.name.endsWith('.gz')) {
      compressFileGzip(file)
        .then((res) => {
          if (!cancelled) setGzResult(res);
        })
        .catch(() => {
          if (!cancelled) setError(lang === 'fa' ? 'خطا در فشرده‌سازی فایل.' : 'Could not compress file.');
        })
        .finally(() => {
          if (!cancelled) setProcessing(false);
        });
    } else {
      setProcessing(false);
    }

    return () => {
      cancelled = true;
    };
  }, [file, isImage, quality, maxWidth, format, lang]);

  const handleApplyPreset = (preset: (typeof IMAGE_PRESETS)[number]) => {
    setActivePreset(preset.id);
    setQuality(preset.quality);
    setMaxWidth(preset.maxWidth);
    setFormat(preset.format);
  };

  const handleSendCompressed = async () => {
    setSending(true);
    setError('');
    try {
      if (isImage && imgResult) {
        const note =
          imgResult.savedPercent > 0
            ? lang === 'fa'
              ? `فشرده‌شده با ATLAS (${formatBytes(imgResult.originalSize, lang)} ← ${formatBytes(imgResult.compressedSize, lang)})`
              : `Optimized by ATLAS (${formatBytes(imgResult.originalSize, lang)} → ${formatBytes(imgResult.compressedSize, lang)})`
            : undefined;
        await onSend(imgResult.file, note);
      } else if (!isImage && gzResult && gzResult.algorithm === 'gzip') {
        const note =
          lang === 'fa'
            ? `فایل فشرده Gzip (${formatBytes(gzResult.originalSize, lang)} ← ${formatBytes(gzResult.compressedSize, lang)})`
            : `Gzip compressed (${formatBytes(gzResult.originalSize, lang)} → ${formatBytes(gzResult.compressedSize, lang)})`;
        await onSend(gzResult.file, note);
      } else {
        await onSend(file);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSending(false);
    }
  };

  const handleSendOriginal = async () => {
    setSending(true);
    setError('');
    try {
      await onSend(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSending(false);
    }
  };

  const origChunks = estimateFirestoreChunks(file.size);
  const activeStats = isImage ? imgResult : gzResult;
  const canSendSmaller = Boolean(
    activeStats && activeStats.compressedSize < activeStats.originalSize
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={() => !sending && onCancel()}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#17212b] p-5 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#229ED9] to-[#25D366] text-white flex items-center justify-center shrink-0">
              <Cpu className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-white truncate">
                {t.atlasOptimizeMediaTitle}
              </h3>
              <p className="text-[11.5px] text-slate-500 dark:text-[#7f91a4] truncate" dir="ltr">
                {file.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onCancel}
            className="p-2 rounded-full text-slate-500 dark:text-[#7f91a4] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
            aria-label={t.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Preview */}
        {isImage && imgResult && (
          <div className="rounded-xl overflow-hidden bg-slate-100 dark:bg-[#0e1621] flex items-center justify-center max-h-56">
            <img
              src={imgResult.dataUrl}
              alt={file.name}
              className="max-h-56 w-auto max-w-full object-contain"
            />
          </div>
        )}

        {!isImage && (
          <div className="rounded-xl bg-slate-100 dark:bg-[#0e1621] p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#3390ec]/15 text-[#3390ec] flex items-center justify-center shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-slate-900 dark:text-white truncate" dir="ltr">
                {file.name}
              </div>
              <div className="text-xs text-slate-500 dark:text-[#7f91a4]">
                {isGzipSupported()
                  ? lang === 'fa'
                    ? 'فشرده‌سازی محلی با الگوریتم استاندارد Gzip'
                    : 'Local lossless compression via Gzip stream'
                  : t.atlasGzipUnsupported}
              </div>
            </div>
          </div>
        )}

        {/* Stats Strip */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] border border-black/[0.05] dark:border-white/[0.06] p-2.5">
            <div className="text-[11px] text-slate-500 dark:text-[#7f91a4]">{t.atlasOriginalSize}</div>
            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {formatBytes(file.size, lang)}
            </div>
            <div className="text-[10.5px] text-slate-400 dark:text-[#6c7883] tabular-nums">
              {formatNum(origChunks, lang)} {t.atlasChunksSaved}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] border border-black/[0.05] dark:border-white/[0.06] p-2.5">
            <div className="text-[11px] text-slate-500 dark:text-[#7f91a4]">{t.atlasCompressedSize}</div>
            <div className="text-xs sm:text-sm font-bold text-[#3390ec] mt-0.5 tabular-nums">
              {processing
                ? '...'
                : activeStats
                ? formatBytes(activeStats.compressedSize, lang)
                : formatBytes(file.size, lang)}
            </div>
            <div className="text-[10.5px] text-slate-400 dark:text-[#6c7883] tabular-nums">
              {formatNum(activeStats?.compressedChunks ?? origChunks, lang)} {t.atlasChunksSaved}
            </div>
          </div>

          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-2.5">
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300">{t.atlasSavedLabel}</div>
            <div className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
              {processing
                ? '...'
                : activeStats
                ? `${activeStats.savedPercent > 0 ? '-' : ''}${formatNum(Math.max(0, activeStats.savedPercent), lang)}%`
                : '0%'}
            </div>
            {isImage && imgResult && (
              <div className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 tabular-nums" dir="ltr">
                {imgResult.width}×{imgResult.height}
              </div>
            )}
          </div>
        </div>

        {/* Image Controls */}
        {isImage && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0e1621]">
              {IMAGE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleApplyPreset(p)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                    activePreset === p.id
                      ? 'bg-white dark:bg-[#242f3d] text-[#3390ec] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-[#7f91a4]'
                  }`}
                >
                  {t[p.labelKey]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="flex items-center justify-between text-slate-600 dark:text-[#9cb0c5] mb-1">
                  <span>{lang === 'fa' ? 'کیفیت' : 'Quality'}</span>
                  <span className="font-mono-tabular tabular-nums">{Math.round(quality * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={0.95}
                  step={0.05}
                  value={quality}
                  onChange={(e) => {
                    setActivePreset('custom');
                    setQuality(parseFloat(e.target.value));
                  }}
                  className="w-full accent-[#3390ec]"
                />
              </div>

              <div>
                <div className="text-slate-600 dark:text-[#9cb0c5] mb-1">
                  {lang === 'fa' ? 'حداکثر عرض' : 'Max width'}
                </div>
                <select
                  value={maxWidth}
                  onChange={(e) => {
                    setActivePreset('custom');
                    setMaxWidth(Number(e.target.value));
                  }}
                  className="w-full rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                >
                  <option value={800}>800 px</option>
                  <option value={1024}>1024 px</option>
                  <option value={1280}>1280 px</option>
                  <option value={1920}>1920 px</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-[#9cb0c5]">
                <ImageIcon className="w-3.5 h-3.5" />
                {lang === 'fa' ? 'فرمت خروجی' : 'Format'}
              </span>
              <div className="flex gap-1.5">
                {(['image/webp', 'image/jpeg', 'image/png'] as ImageOutputFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      setActivePreset('custom');
                      setFormat(fmt);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-mono-tabular uppercase border transition cursor-pointer ${
                      format === fmt
                        ? 'border-[#3390ec] bg-[#3390ec]/15 text-[#3390ec] dark:text-[#6ab3f3]'
                        : 'border-black/[0.08] dark:border-white/[0.08] text-slate-600 dark:text-[#7f91a4]'
                    }`}
                  >
                    {fmt.split('/')[1]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{t.atlasExifRemoved}</span>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <button
            type="button"
            disabled={processing || sending || (!canSendSmaller && !isImage)}
            onClick={() => void handleSendCompressed()}
            className="flex-1 min-h-[42px] rounded-xl bg-[#3390ec] hover:bg-[#2b7fd1] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-45 transition cursor-pointer whitespace-nowrap"
          >
            {sending ? t.uploadingMedia : t.atlasSendCompressed}
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSendOriginal()}
            className="min-h-[42px] rounded-xl border border-black/[0.1] dark:border-white/[0.1] px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-[#d6e0ea] hover:bg-slate-100 dark:hover:bg-[#202b36] transition cursor-pointer whitespace-nowrap"
          >
            {t.atlasSendOriginal}
          </button>
        </div>
      </div>
    </div>
  );
};
