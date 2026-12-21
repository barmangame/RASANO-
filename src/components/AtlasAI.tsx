import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Brain,
  Calculator,
  Check,
  Copy,
  Cpu,
  Download,
  FileImage,
  Languages,
  PenLine,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import {getT} from '../i18n/translations';
import {evaluateAtlas, formatNum} from '../services/atlasEngine';
import {
  clearPersonalMemory,
  getTopLearnedWords,
  loadPersonalMemory,
} from '../services/atlasPersonalMemory';
import {
  analyzeReading,
  analyzeWriting,
  formatReadingDuration,
  generateSmartTemplates,
  isSpeechSupported,
  searchLocalMessages,
  speakTextLocal,
  stopSpeakingLocal,
  transformText,
  type LocalSearchFilter,
} from '../services/atlasTextEngine';
import {translateOffline} from '../services/atlasTranslator';
import {idbClearMediaCache, idbGetCacheCounts} from '../services/idb';
import {
  compressFileGzip,
  compressImageLocal,
  decompressGzipBlob,
  formatBytes,
  isGzipSupported,
  triggerDownloadFile,
  type CompressedFileResult,
  type CompressedImageResult,
  type ImageOutputFormat,
} from '../services/mediaCompressor';
import {addCrowdLexiconWord} from '../services/messengerService';
import type {ChatMessage, CrowdLexiconEntry, Language, UserProfile} from '../types/rasano';

interface AtlasLabViewProps {
  lang: Language;
  currentUser: UserProfile | null;
  lexicon: CrowdLexiconEntry[];
  messages?: ChatMessage[];
  onBack?: () => void;
  onSendToSaved?: (text: string) => Promise<void>;
}

type AtlasTab = 'calc' | 'write' | 'read' | 'translate' | 'search' | 'compress' | 'learning';

const PRESETS_FA = [
  'شب یلدا',
  'وام ۱۰۰ میلیون ۲۴ ماه ۱۸ درصد',
  '1405/01/15 به میلادی',
  'فاصله 1404/01/01 تا 1404/12/29',
  'حاشیه سود خرید ۲۰۰ هزار فروش ۲۶۰ هزار',
  '۵۰۰ هزار با ۲۰ درصد تخفیف و ۹ درصد مالیات',
  'تقسیم ۴۸۰ هزار تومان بین ۴ نفر',
  '2(3+4) + cosd(60)',
  '2 bar به psi',
  'آمار ۱۲، ۱۸، ۲۵، ۹، ۳۰، ۲۱',
  '120 km/h به m/s',
  '۲۵۰ هزار تومان به ریال',
];

const PRESETS_EN = [
  'yalda',
  'loan 100m 24 months 18%',
  '2026-03-21 to shamsi',
  '500000 with 20% discount and 9% tax',
  'split 480000 between 4 people',
  'change from 200 to 250',
  '2(3+4) + cosd(60)',
  '2 bar to psi',
  'sum 50k 120k 85k toman',
  '120 km/h to m/s',
  '2.5 GB to MB',
];

const SAMPLE_WRITE_FA =
  'سلام میخوام بدونم فایل ها و عکس ها رو بصورت فشرده ارسال میکنید ؟  لطفا  اطلاع بدید ممنون';
const SAMPLE_READ_FA =
  'با سلام @sync_aek، فاکتور خرید پروژه #فوری به شرح زیر است:\nطراحی رابط کاربری مبلغ ۲٬۵۰۰٬۰۰۰ تومان و بهینه‌سازی سرعت ۸۵۰ هزار تومان.\nشماره شبا: IR120540100012345678901234\nبرای هماهنگی ساعت 14:30 با شماره 09123456789 تماس بگیرید یا به billing@rasano.app ایمیل بزنید.\nموعد تحویل نهایی 1405/01/20 است. لینک فایل‌ها: https://rasano.app/docs';

const SAMPLE_WRITE_EN =
  'hello  recieve the seperate file tommorow .  please adress teh mesage immediately';
const SAMPLE_READ_EN =
  'Hi @sync_aek, #urgent project invoice: UI design costs 2500000 toman and optimization 850k toman. IBAN IR120540100012345678901234. Call 09123456789 at 14:30 or email billing@rasano.app before 2026-12-31. Docs: https://rasano.app/docs';

export const AtlasLabView: React.FC<AtlasLabViewProps> = ({
  lang,
  currentUser,
  lexicon,
  messages = [],
  onBack,
  onSendToSaved,
}) => {
  const t = getT(lang);
  const presets = lang === 'fa' ? PRESETS_FA : PRESETS_EN;

  const [tab, setTab] = useState<AtlasTab>('calc');

  const smartTemplates = useMemo(() => generateSmartTemplates(lang), [lang]);

  // Calculator
  const [calcQuery, setCalcQuery] = useState(presets[0]);
  const [copiedCalc, setCopiedCalc] = useState(false);
  const calcResult = useMemo(() => evaluateAtlas(calcQuery, lang), [calcQuery, lang]);

  // Writing
  const [writeInput, setWriteInput] = useState(lang === 'fa' ? SAMPLE_WRITE_FA : SAMPLE_WRITE_EN);
  const [copiedWrite, setCopiedWrite] = useState(false);
  const writeAnalysis = useMemo(
    () => analyzeWriting(writeInput, lexicon, lang),
    [writeInput, lexicon, lang]
  );

  // Reading
  const [readInput, setReadInput] = useState(lang === 'fa' ? SAMPLE_READ_FA : SAMPLE_READ_EN);
  const [speaking, setSpeaking] = useState(false);
  const readAnalysis = useMemo(() => analyzeReading(readInput, lang), [readInput, lang]);

  // Offline Translator
  const [trInput, setTrInput] = useState(
    lang === 'fa'
      ? 'سلام، فایل فشرده را ارسال می‌کنم. لطفاً بررسی کنید.'
      : 'Hello, I am sending the compressed file. Please check it.'
  );
  const [trDir, setTrDir] = useState<'fa-en' | 'en-fa'>(lang === 'fa' ? 'fa-en' : 'en-fa');
  const [copiedTr, setCopiedTr] = useState(false);
  const trResult = useMemo(
    () => translateOffline(trInput, trDir, lexicon, lang),
    [trInput, trDir, lexicon, lang]
  );

  // Local Offline Search
  const [searchQ, setSearchQ] = useState('');
  const [searchFilter, setSearchFilter] = useState<LocalSearchFilter>('all');
  const searchResults = useMemo(
    () => searchLocalMessages(messages, searchQ, searchFilter).slice(0, 40),
    [messages, searchQ, searchFilter]
  );

  // Compressor & Optimizer
  const imgPickerRef = useRef<HTMLInputElement>(null);
  const filePickerRef = useRef<HTMLInputElement>(null);
  const [compImgFile, setCompImgFile] = useState<File | null>(null);
  const [compQuality, setCompQuality] = useState(0.75);
  const [compMaxWidth, setCompMaxWidth] = useState(1280);
  const [compFormat, setCompFormat] = useState<ImageOutputFormat>('image/webp');
  const [compImgResult, setCompImgResult] = useState<CompressedImageResult | null>(null);
  const [compFileResult, setCompFileResult] = useState<CompressedFileResult | null>(null);
  const [compBusy, setCompBusy] = useState(false);
  const [compError, setCompError] = useState('');
  const [cacheCounts, setCacheCounts] = useState<{messages: number; media: number; lexicon: number}>({
    messages: 0,
    media: 0,
    lexicon: 0,
  });

  // Learning (Personal ML + Crowd ML)
  const [memVersion, setMemVersion] = useState(0);
  const [newWord, setNewWord] = useState('');
  const [newWeight, setNewWeight] = useState('1.5');
  const [addingWord, setAddingWord] = useState(false);
  const [lexError, setLexError] = useState('');

  const [savedToast, setSavedToast] = useState('');

  const personalStats = useMemo(() => {
    void memVersion;
    return {
      mem: loadPersonalMemory(),
      topWords: getTopLearnedWords(16),
    };
  }, [memVersion]);

  useEffect(() => {
    if (tab === 'compress') {
      void idbGetCacheCounts().then(setCacheCounts);
    }
  }, [tab]);

  const notify = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(''), 2000);
  };

  const runImageCompression = async (
    file: File,
    quality: number,
    maxWidth: number,
    format: ImageOutputFormat
  ) => {
    setCompBusy(true);
    setCompError('');
    try {
      const res = await compressImageLocal(file, {quality, maxWidth, format});
      setCompImgResult(res);
    } catch {
      setCompError(lang === 'fa' ? 'فشرده‌سازی تصویر ناموفق بود.' : 'Image compression failed.');
    } finally {
      setCompBusy(false);
    }
  };

  const handlePickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompImgFile(file);
    void runImageCompression(file, compQuality, compMaxWidth, compFormat);
    e.target.value = '';
  };

  const handlePickGenericFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompBusy(true);
    setCompError('');
    try {
      if (file.name.endsWith('.gz')) {
        const extracted = await decompressGzipBlob(file, file.name);
        triggerDownloadFile(extracted, extracted.name);
        setCompFileResult(null);
      } else {
        const res = await compressFileGzip(file);
        setCompFileResult(res);
      }
    } catch (err) {
      setCompError(err instanceof Error ? err.message : String(err));
    } finally {
      setCompBusy(false);
    }
  };

  const handleClearMediaCache = async () => {
    await idbClearMediaCache();
    const next = await idbGetCacheCounts();
    setCacheCounts(next);
    notify(lang === 'fa' ? 'کش رسانه پاکسازی شد' : 'Media cache cleared');
  };

  const handleAddLexicon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newWord.trim() || addingWord) return;
    setAddingWord(true);
    setLexError('');
    try {
      await addCrowdLexiconWord(currentUser.uid, newWord, parseFloat(newWeight) || 1);
      setNewWord('');
      notify(lang === 'fa' ? 'در Crowd ML همگام شد' : 'Synced to Crowd ML');
    } catch (err) {
      setLexError(err instanceof Error ? err.message : String(err));
    } finally {
      setAddingWord(false);
    }
  };

  const handlePublishLearnedWord = async (word: string, count: number) => {
    if (!currentUser) return;
    setLexError('');
    try {
      await addCrowdLexiconWord(currentUser.uid, word, Math.min(20, 1 + count * 0.25));
      notify(lang === 'fa' ? `«${word}» به Crowd ML ارسال شد` : `Synced "${word}"`);
    } catch (err) {
      setLexError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleSpeech = () => {
    if (speaking) {
      stopSpeakingLocal();
      setSpeaking(false);
      return;
    }
    const started = speakTextLocal(readInput, lang, () => setSpeaking(false));
    setSpeaking(started);
  };

  const tabs: Array<{id: AtlasTab; label: string; icon: React.ReactNode}> = [
    {id: 'calc', label: t.atlasTabCalc, icon: <Calculator className="w-4 h-4 shrink-0" />},
    {id: 'write', label: t.atlasTabWrite, icon: <PenLine className="w-4 h-4 shrink-0" />},
    {id: 'read', label: t.atlasTabRead, icon: <BookOpen className="w-4 h-4 shrink-0" />},
    {id: 'translate', label: t.atlasTabTranslate, icon: <Languages className="w-4 h-4 shrink-0" />},
    {id: 'search', label: t.atlasTabSearch, icon: <Search className="w-4 h-4 shrink-0" />},
    {id: 'compress', label: t.atlasTabCompress, icon: <Archive className="w-4 h-4 shrink-0" />},
    {id: 'learning', label: t.atlasTabLearning, icon: <Brain className="w-4 h-4 shrink-0" />},
  ];

  const searchFilters: Array<{id: LocalSearchFilter; label: string}> = [
    {id: 'all', label: t.atlasSearchAll},
    {id: 'text', label: t.atlasSearchText},
    {id: 'media', label: t.atlasSearchMedia},
    {id: 'file', label: t.atlasSearchFile},
    {id: 'link', label: t.atlasSearchLink},
  ];

  return (
    <div className="flex-1 h-full flex flex-col bg-[#eef3f7] dark:bg-[#0e1621]">
      {/* Header */}
      <header className="h-[60px] px-4 sm:px-6 border-b border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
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
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#229ED9] to-[#25D366] text-white flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold text-slate-900 dark:text-white truncate">
              {t.atlasLabTitle}
            </h1>
            <p className="text-[11.5px] text-slate-500 dark:text-[#7f91a4] truncate">{t.atlasLabSub}</p>
          </div>
        </div>
        {savedToast && (
          <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
            {savedToast}
          </span>
        )}
      </header>

      {/* Utility Navigation Tabs */}
      <div className="bg-white dark:bg-[#17212b] border-b border-black/[0.07] dark:border-white/[0.06] px-3 sm:px-6 shrink-0">
        <div className="max-w-4xl mx-auto flex items-center gap-1 overflow-x-auto no-scrollbar py-2">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                  active
                    ? 'bg-[#3390ec]/15 text-[#2277cc] dark:text-[#6ab3f3]'
                    : 'text-slate-600 dark:text-[#7f91a4] hover:bg-slate-100 dark:hover:bg-[#202b36]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-5 rasano-page-enter">
          {/* 1. EXACT CALCULATION, CALENDAR, LOAN & 12-UNIT CONVERTER */}
          {tab === 'calc' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <section className="lg:col-span-6 rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-4">
                <textarea
                  rows={3}
                  value={calcQuery}
                  onChange={(e) => setCalcQuery(e.target.value)}
                  placeholder={t.atlasInputPlaceholder}
                  className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-4 py-3 text-sm sm:text-base text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                />

                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-[#7f91a4] mb-2">
                    {t.atlasPresets}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {presets.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setCalcQuery(p)}
                        className={`rounded-xl border px-3 py-1.5 text-xs transition cursor-pointer ${
                          calcQuery === p
                            ? 'border-[#3390ec]/50 bg-[#3390ec]/10 text-[#2277cc] dark:text-[#6ab3f3] font-medium'
                            : 'border-black/[0.07] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] text-slate-700 dark:text-[#d6e0ea] hover:bg-[#3390ec]/10'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className="lg:col-span-6 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] dark:bg-[#162a2d] p-5 min-h-[210px] flex flex-col justify-between gap-4">
                {calcResult ? (
                  <>
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          {calcResult.title}
                        </span>
                        <span className="text-[11px] font-mono-tabular uppercase text-emerald-700/75 dark:text-emerald-300/75">
                          {calcResult.category}
                        </span>
                      </div>
                      <div className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums break-words">
                        {calcResult.primaryValue}
                      </div>
                      {calcResult.details.length > 0 && (
                        <div className="pt-2 border-t border-emerald-500/15 space-y-1 text-xs sm:text-sm text-slate-700 dark:text-[#d6e0ea] tabular-nums">
                          {calcResult.details.map((line, i) => (
                            <div key={i}>{line}</div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-emerald-500/15">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(calcResult.formattedReply);
                          setCopiedCalc(true);
                          setTimeout(() => setCopiedCalc(false), 1500);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-white/75 dark:bg-[#0e1621]/70 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-white hover:bg-white dark:hover:bg-[#0e1621] transition cursor-pointer"
                      >
                        {copiedCalc ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedCalc ? t.copiedToast : t.copyText}</span>
                      </button>

                      {onSendToSaved && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onSendToSaved(`${calcQuery}\n= ${calcResult.formattedReply}`);
                            notify(lang === 'fa' ? 'به پیام‌های ذخیره ارسال شد' : 'Sent to Saved Messages');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{t.atlasSendToSaved}</span>
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-sm text-slate-600 dark:text-[#9cb0c5] leading-relaxed">
                    {lang === 'fa'
                      ? 'پشتیبانی از ریاضی علمی، محاسبه اقساط وام، حاشیه سود، تبدیل تقویم شمسی ↔ میلادی، تاریخ امروز، آمار و تبدیل ۱۲ گروه واحد (فشار، زاویه، طول، وزن، حجم، مساحت، دما، زمان، سرعت، انرژی، داده و ریال/تومان).'
                      : 'Supports scientific math, loan installments, profit margin, Shamsi ↔ Gregorian dates, statistics, and 12 unit groups (pressure, angle, length, weight, volume, area, temp, time, speed, energy, data & currency).'}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 2. WRITING ASSISTANT, TEMPLATES & TONES */}
          {tab === 'write' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <section className="lg:col-span-7 rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#7f91a4] tabular-nums">
                  <span>
                    {formatNum(writeAnalysis.wordCount, lang)} {lang === 'fa' ? 'کلمه' : 'words'} ·{' '}
                    {formatNum(writeAnalysis.charCount, lang)} {lang === 'fa' ? 'نویسه' : 'chars'} ·{' '}
                    {formatReadingDuration(writeAnalysis.readingTimeSec, lang)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!writeAnalysis.changed}
                      onClick={() => setWriteInput(writeAnalysis.polished)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#3390ec] hover:bg-[#2b7fd1] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>{t.atlasPolishBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(writeInput);
                        setCopiedWrite(true);
                        setTimeout(() => setCopiedWrite(false), 1500);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] dark:border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#d6e0ea] cursor-pointer"
                    >
                      {copiedWrite ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedWrite ? t.copiedToast : t.copyText}</span>
                    </button>
                  </div>
                </div>

                <textarea
                  rows={5}
                  value={writeInput}
                  onChange={(e) => setWriteInput(e.target.value)}
                  className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-4 py-3 text-sm leading-relaxed text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                />

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['formal', t.atlasToneFormal],
                      ['friendly', t.atlasToneFriendly],
                      ['polite', t.atlasTonePolite],
                      ['concise', t.atlasToneConcise],
                      ['bullets', lang === 'fa' ? 'بولت‌پوینت' : 'Bullets'],
                      ['numbered', lang === 'fa' ? 'شماره‌گذاری' : 'Numbered'],
                      ['sort_lines', t.sortLinesBtn],
                      ['dedupe', lang === 'fa' ? 'حذف خطوط تکراری' : 'Dedupe'],
                      ['clean_links', t.cleanLinksBtn],
                      ['digits_fa', lang === 'fa' ? 'اعداد ۰-۹' : 'Persian digits'],
                      ['digits_en', lang === 'fa' ? 'اعداد 0-9' : 'Latin digits'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setWriteInput((prev) => transformText(prev, mode, lang))}
                      className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#d6e0ea] hover:bg-[#3390ec]/10 transition cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2">
                  <div className="text-xs font-semibold text-slate-500 dark:text-[#7f91a4]">
                    {t.smartTemplatesTitle}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {smartTemplates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setWriteInput(tpl.body)}
                        className="rounded-xl border border-[#3390ec]/25 bg-[#3390ec]/[0.06] hover:bg-[#3390ec]/15 px-3 py-1.5 text-xs font-medium text-[#2277cc] dark:text-[#6ab3f3] transition cursor-pointer"
                      >
                        {tpl.title}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className="lg:col-span-5 rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-3">
                <div className="text-xs font-semibold text-slate-700 dark:text-[#d6e0ea]">
                  {lang === 'fa' ? 'پیشنهادهای نگارشی' : 'Writing fixes'} ({formatNum(writeAnalysis.fixes.length, lang)})
                </div>
                {writeAnalysis.fixes.length === 0 ? (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400">
                    {lang === 'fa' ? 'متن یکدست است.' : 'No issues detected.'}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[380px] overflow-y-auto">
                    {writeAnalysis.fixes.map((fix) => (
                      <div
                        key={fix.id}
                        className="rounded-xl bg-slate-50 dark:bg-[#0e1621] border border-black/[0.05] dark:border-white/[0.06] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                          <span className="line-through text-rose-500">{fix.from}</span>
                          <span>→</span>
                          <span className="text-emerald-600 dark:text-emerald-400">{fix.to}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#7f91a4] mt-0.5">
                          {lang === 'fa' ? fix.reasonFa : fix.reasonEn}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 3. READING ASSISTANT */}
          {tab === 'read' && (
            <section className="rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-[#7f91a4] tabular-nums">
                  <span>
                    {formatNum(readAnalysis.wordCount, lang)} {lang === 'fa' ? 'کلمه' : 'words'} ·{' '}
                    {formatReadingDuration(readAnalysis.readingTimeSec, lang)}
                  </span>
                  <span className="font-semibold text-[#2277cc] dark:text-[#6ab3f3]">
                    {t.atlasIntentLabel}:{' '}
                    {readAnalysis.intent === 'financial'
                      ? t.intentFinancial
                      : readAnalysis.intent === 'schedule'
                      ? t.intentSchedule
                      : readAnalysis.intent === 'technical'
                      ? t.intentTechnical
                      : readAnalysis.intent === 'question'
                      ? t.intentQuestion
                      : t.intentGeneral}
                  </span>
                </div>
                {isSpeechSupported() && (
                  <button
                    type="button"
                    onClick={handleToggleSpeech}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      speaking ? 'bg-rose-500 text-white' : 'bg-[#3390ec] hover:bg-[#2b7fd1] text-white'
                    }`}
                  >
                    {speaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    <span>{speaking ? t.atlasStopAloud : t.atlasReadAloud}</span>
                  </button>
                )}
              </div>

              <textarea
                rows={4}
                value={readInput}
                onChange={(e) => setReadInput(e.target.value)}
                className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-4 py-3 text-sm leading-relaxed text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
              />

              {readAnalysis.summary && (
                <div className="rounded-xl bg-[#3390ec]/[0.08] border border-[#3390ec]/20 p-3.5">
                  <div className="text-xs font-semibold text-[#2277cc] dark:text-[#6ab3f3] mb-1">
                    {lang === 'fa' ? 'خلاصه استخراجی' : 'Extractive Summary'}
                  </div>
                  <p className="text-sm text-slate-800 dark:text-[#e6edf5] leading-relaxed">
                    {readAnalysis.summary}
                  </p>
                </div>
              )}

              {readAnalysis.amounts.length > 0 && (
                <div className="rounded-xl bg-emerald-500/[0.08] border border-emerald-500/20 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      {t.atlasAmountsTotal}
                    </span>
                    <span className="text-base font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatNum(readAnalysis.amountsSum, lang)} {readAnalysis.amountsUnit}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {readAnalysis.amounts.map((a, idx) => (
                      <span
                        key={idx}
                        className="rounded-lg bg-white/80 dark:bg-[#0e1621] px-2.5 py-1 text-xs tabular-nums text-slate-700 dark:text-[#d6e0ea]"
                      >
                        {formatNum(a.value, lang)} {a.unit}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {readAnalysis.paymentIds.length > 0 && (
                  <div className="rounded-xl bg-emerald-500/[0.08] border border-emerald-500/20 p-3 sm:col-span-2 lg:col-span-1">
                    <div className="font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                      {t.paymentIdsLabel}
                    </div>
                    <div className="space-y-1 font-mono-tabular" dir="ltr">
                      {readAnalysis.paymentIds.map((pid) => (
                        <div key={pid} className="truncate">{pid}</div>
                      ))}
                    </div>
                  </div>
                )}
                {readAnalysis.phones.length > 0 && (
                  <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] p-3">
                    <div className="font-semibold text-slate-600 dark:text-[#9cb0c5] mb-1">
                      {lang === 'fa' ? 'شماره تماس‌ها' : 'Phones'}
                    </div>
                    <div className="space-y-1 font-mono-tabular" dir="ltr">
                      {readAnalysis.phones.map((p) => (
                        <div key={p}>{p}</div>
                      ))}
                    </div>
                  </div>
                )}
                {readAnalysis.emails.length > 0 && (
                  <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] p-3">
                    <div className="font-semibold text-slate-600 dark:text-[#9cb0c5] mb-1">
                      {lang === 'fa' ? 'ایمیل‌ها' : 'Emails'}
                    </div>
                    <div className="space-y-1 font-mono-tabular" dir="ltr">
                      {readAnalysis.emails.map((em) => (
                        <div key={em} className="truncate">{em}</div>
                      ))}
                    </div>
                  </div>
                )}
                {readAnalysis.dates.length > 0 && (
                  <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] p-3">
                    <div className="font-semibold text-slate-600 dark:text-[#9cb0c5] mb-1">
                      {lang === 'fa' ? 'تاریخ‌ها' : 'Dates'}
                    </div>
                    <div className="space-y-1 font-mono-tabular" dir="ltr">
                      {readAnalysis.dates.map((dt) => (
                        <div key={dt}>{dt}</div>
                      ))}
                    </div>
                  </div>
                )}
                {readAnalysis.times.length > 0 && (
                  <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] p-3">
                    <div className="font-semibold text-slate-600 dark:text-[#9cb0c5] mb-1">
                      {lang === 'fa' ? 'زمان‌ها' : 'Times'}
                    </div>
                    <div className="space-y-1 font-mono-tabular">
                      {readAnalysis.times.map((tm) => (
                        <div key={tm}>{tm}</div>
                      ))}
                    </div>
                  </div>
                )}
                {(readAnalysis.mentions.length > 0 || readAnalysis.hashtags.length > 0) && (
                  <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] p-3">
                    <div className="font-semibold text-slate-600 dark:text-[#9cb0c5] mb-1">
                      {t.mentionsLabel} · {t.hashtagsLabel}
                    </div>
                    <div className="space-y-1 font-mono-tabular">
                      {readAnalysis.mentions.map((mn) => (
                        <div key={mn} className="text-[#3390ec]" dir="ltr">{mn}</div>
                      ))}
                      {readAnalysis.hashtags.map((ht) => (
                        <div key={ht}>{ht}</div>
                      ))}
                    </div>
                  </div>
                )}
                {readAnalysis.links.length > 0 && (
                  <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] p-3 sm:col-span-2">
                    <div className="font-semibold text-slate-600 dark:text-[#9cb0c5] mb-1">
                      {lang === 'fa' ? 'لینک‌ها' : 'Links'}
                    </div>
                    <div className="space-y-1 font-mono-tabular" dir="ltr">
                      {readAnalysis.links.map((lnk) => (
                        <div key={lnk} className="text-[#3390ec] truncate">{lnk}</div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 4. OFFLINE TRANSLATOR */}
          {tab === 'translate' && (
            <section className="rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Languages className="w-4.5 h-4.5 text-[#3390ec]" />
                  <span>{trDir === 'fa-en' ? 'فارسی → English' : 'English → فارسی'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTrDir((d) => (d === 'fa-en' ? 'en-fa' : 'fa-en'));
                    if (trResult.translated) setTrInput(trResult.translated);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.1] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#d6e0ea] hover:bg-slate-100 dark:hover:bg-[#202b36] cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>{lang === 'fa' ? 'جابجایی جهت' : 'Swap'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <textarea
                  rows={5}
                  dir={trDir === 'fa-en' ? 'rtl' : 'ltr'}
                  value={trInput}
                  onChange={(e) => setTrInput(e.target.value)}
                  className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-4 py-3 text-sm leading-relaxed text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                />
                <div
                  dir={trDir === 'fa-en' ? 'ltr' : 'rtl'}
                  className="rounded-xl border border-[#3390ec]/20 bg-[#3390ec]/[0.06] px-4 py-3 text-sm leading-relaxed text-slate-900 dark:text-white min-h-[120px] flex flex-col justify-between gap-3"
                >
                  <p className="whitespace-pre-wrap">{trResult.translated || '...'}</p>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                    <span className="text-[11px] text-slate-500 dark:text-[#7f91a4] tabular-nums">
                      {lang === 'fa' ? 'پوشش واژگان محلی:' : 'Local match:'} {trResult.coveragePercent}%
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(trResult.translated);
                        setCopiedTr(true);
                        setTimeout(() => setCopiedTr(false), 1500);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#3390ec] cursor-pointer"
                    >
                      {copiedTr ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedTr ? t.copiedToast : t.copyText}</span>
                    </button>
                  </div>
                </div>
              </div>

              <p className="text-[11.5px] text-slate-500 dark:text-[#7f91a4]">
                {lang === 'fa'
                  ? 'نکته: برای افزودن واژه اختصاصی به مترجم آفلاین، آن را در بخش یادگیری با فرمت «فارسی=English» ثبت کنید.'
                  : 'Tip: Add custom offline dictionary pairs in Learning using the format "persian=english".'}
              </p>
            </section>
          )}

          {/* 5. ULTRA-FAST OFFLINE SEARCH */}
          {tab === 'search' && (
            <section className="rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 dark:text-[#6c7d90] absolute top-3 start-3.5" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder={lang === 'fa' ? 'جستجوی فوری در کل پیام‌های ذخیره‌شده...' : 'Instant local search across cached messages...'}
                  className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] ps-10 pe-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {searchFilters.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSearchFilter(f.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      searchFilter === f.id
                        ? 'bg-[#3390ec] text-white'
                        : 'bg-slate-100 dark:bg-[#242f3d] text-slate-600 dark:text-[#9cb0c5]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06] max-h-96 overflow-y-auto">
                {searchResults.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-[#7f91a4]">
                    {lang === 'fa' ? 'نتیجه‌ای در حافظه محلی یافت نشد.' : 'No matching messages in local cache.'}
                  </p>
                ) : (
                  searchResults.map((m) => (
                    <div key={m.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#3390ec]">
                          {m.senderDisplayName || m.senderUsername || t.savedMessages}
                        </span>
                        <span className="text-slate-400 dark:text-[#6c7883] tabular-nums">
                          {new Date(m.sentAt).toLocaleDateString(lang === 'fa' ? 'fa-IR' : 'en-US')}
                        </span>
                      </div>
                      <p className="text-sm text-slate-800 dark:text-[#e6edf5] line-clamp-2 break-words">
                        {m.text || m.fileName}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {/* 6. IMAGE/FILE COMPRESSOR & CACHE OPTIMIZER */}
          {tab === 'compress' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileImage className="w-5 h-5 text-[#3390ec]" />
                      <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                        {lang === 'fa' ? 'فشرده‌ساز هوشمند تصویر' : 'Smart Image Compressor'}
                      </h2>
                    </div>
                    <input ref={imgPickerRef} type="file" accept="image/*" className="hidden" onChange={handlePickImage} />
                    <button
                      type="button"
                      onClick={() => imgPickerRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#3390ec] hover:bg-[#2b7fd1] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{lang === 'fa' ? 'انتخاب عکس' : 'Pick image'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="flex justify-between text-slate-600 dark:text-[#9cb0c5] mb-1">
                        <span>{lang === 'fa' ? 'کیفیت' : 'Quality'}</span>
                        <span className="font-mono-tabular tabular-nums">{Math.round(compQuality * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={0.95}
                        step={0.05}
                        value={compQuality}
                        onChange={(e) => {
                          const q = parseFloat(e.target.value);
                          setCompQuality(q);
                          if (compImgFile) void runImageCompression(compImgFile, q, compMaxWidth, compFormat);
                        }}
                        className="w-full accent-[#3390ec]"
                      />
                    </div>
                    <div>
                      <div className="text-slate-600 dark:text-[#9cb0c5] mb-1">{lang === 'fa' ? 'فرمت' : 'Format'}</div>
                      <select
                        value={compFormat}
                        onChange={(e) => {
                          const f = e.target.value as ImageOutputFormat;
                          setCompFormat(f);
                          if (compImgFile) void runImageCompression(compImgFile, compQuality, compMaxWidth, f);
                        }}
                        className="w-full rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-2.5 py-1.5 text-xs"
                      >
                        <option value="image/webp">WebP</option>
                        <option value="image/jpeg">JPEG</option>
                        <option value="image/png">PNG</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-[#9cb0c5]">{lang === 'fa' ? 'حداکثر عرض' : 'Max width'}</span>
                    <select
                      value={compMaxWidth}
                      onChange={(e) => {
                        const w = Number(e.target.value);
                        setCompMaxWidth(w);
                        if (compImgFile) void runImageCompression(compImgFile, compQuality, w, compFormat);
                      }}
                      className="rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-2.5 py-1.5 text-xs"
                    >
                      <option value={800}>800 px</option>
                      <option value={1024}>1024 px</option>
                      <option value={1280}>1280 px</option>
                      <option value={1920}>1920 px</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.atlasExifRemoved}</span>
                  </div>

                  {compImgResult && (
                    <div className="space-y-3 pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
                      <div className="rounded-xl overflow-hidden bg-slate-100 dark:bg-[#0e1621] flex items-center justify-center max-h-48">
                        <img src={compImgResult.dataUrl} alt="Optimized" className="max-h-48 object-contain" />
                      </div>
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span>
                          {formatBytes(compImgResult.originalSize, lang)} →{' '}
                          <strong className="text-[#3390ec]">{formatBytes(compImgResult.compressedSize, lang)}</strong>
                        </span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          -{formatNum(Math.max(0, compImgResult.savedPercent), lang)}%
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerDownloadFile(compImgResult.blob, compImgResult.file.name)}
                        className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>{t.atlasDownloadOptimized}</span>
                      </button>
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Archive className="w-5 h-5 text-emerald-500" />
                      <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                        {lang === 'fa' ? 'فشرده‌ساز و بازکننده Gzip' : 'Gzip File Compressor'}
                      </h2>
                    </div>
                    <input ref={filePickerRef} type="file" className="hidden" onChange={(e) => void handlePickGenericFile(e)} />
                    <button
                      type="button"
                      disabled={compBusy || !isGzipSupported()}
                      onClick={() => filePickerRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{lang === 'fa' ? 'انتخاب فایل' : 'Pick file'}</span>
                    </button>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-[#7f91a4] leading-relaxed">
                    {isGzipSupported()
                      ? lang === 'fa'
                        ? 'فایل‌های اسناد، JSON، CSV یا لاگ را با Gzip فشرده کنید یا فایل .gz را برای استخراج انتخاب کنید.'
                        : 'Compress documents, JSON, CSV, or logs with Gzip, or pick a .gz file to extract locally.'
                      : t.atlasGzipUnsupported}
                  </p>

                  {compError && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                      {compError}
                    </div>
                  )}

                  {compFileResult && (
                    <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] p-4 space-y-3">
                      <div className="text-xs font-medium truncate" dir="ltr">{compFileResult.file.name}</div>
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span>
                          {formatBytes(compFileResult.originalSize, lang)} →{' '}
                          <strong className="text-[#3390ec]">{formatBytes(compFileResult.compressedSize, lang)}</strong>
                        </span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {compFileResult.savedPercent > 0 ? '-' : ''}
                          {formatNum(Math.max(0, compFileResult.savedPercent), lang)}%
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerDownloadFile(compFileResult.blob, compFileResult.file.name)}
                        className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3390ec] hover:bg-[#2b7fd1] text-white text-xs font-semibold cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>{t.atlasDownloadOptimized}</span>
                      </button>
                    </div>
                  )}
                </section>
              </div>

              {/* Local Cache Optimizer */}
              <section className="rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {lang === 'fa' ? 'بهینه‌سازی حافظه محلی' : 'Local Cache Optimizer'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#7f91a4] tabular-nums">
                    {lang === 'fa'
                      ? `${formatNum(cacheCounts.messages, lang)} پیام · ${formatNum(cacheCounts.media, lang)} رسانه کش‌شده · ${formatNum(cacheCounts.lexicon, lang)} واژه`
                      : `${cacheCounts.messages} messages · ${cacheCounts.media} cached media · ${cacheCounts.lexicon} words`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleClearMediaCache()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] dark:border-white/[0.1] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-[#d6e0ea] hover:bg-slate-100 dark:hover:bg-[#202b36] cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.atlasClearMediaCache}</span>
                </button>
              </section>
            </div>
          )}

          {/* 7. PERSONAL ML & CROWD ML */}
          {tab === 'learning' && (
            <div className="space-y-5">
              {/* Personal Memory */}
              <section className="rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                      {t.atlasPersonalMlTitle}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-[#7f91a4] mt-0.5 tabular-nums">
                      {lang === 'fa'
                        ? `${formatNum(personalStats.mem.totalLearnedMessages, lang)} پیام تحلیل‌شده روی دستگاه`
                        : `${personalStats.mem.totalLearnedMessages} messages learned on-device`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearPersonalMemory();
                      setMemVersion((v) => v + 1);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/25 text-rose-600 dark:text-rose-400 px-3 py-1.5 text-xs font-medium hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.atlasClearMemory}</span>
                  </button>
                </div>

                {personalStats.topWords.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#7f91a4]">
                    {lang === 'fa'
                      ? 'با ارسال پیام در چت‌ها، ATLAS کلمات و الگوهای پرکاربرد شما را به‌صورت خودکار و فقط روی همین دستگاه یاد می‌گیرد.'
                      : 'As you send messages, ATLAS learns your frequent words locally for smarter completions.'}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {personalStats.topWords.map((item) => (
                      <button
                        key={item.word}
                        type="button"
                        disabled={!currentUser}
                        title={t.atlasSyncWordToCrowd}
                        onClick={() => void handlePublishLearnedWord(item.word, item.count)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3 py-1.5 text-xs text-slate-800 dark:text-white hover:border-[#3390ec]/50 cursor-pointer tabular-nums"
                      >
                        <span>{item.word}</span>
                        <span className="text-[10.5px] text-slate-400">×{formatNum(item.count, lang)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Crowd ML Sync */}
              <section className="rounded-2xl border border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-white">
                    {t.crowdLexiconTitle}
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-[#7f91a4] tabular-nums">
                    {lexicon.length} {lang === 'fa' ? 'مدخل' : 'entries'}
                  </span>
                </div>

                {lexError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {lexError}
                  </div>
                )}

                {currentUser && (
                  <form onSubmit={handleAddLexicon} className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={newWord}
                      onChange={(e) => setNewWord(e.target.value)}
                      placeholder={lang === 'fa' ? 'واژه یا جفت ترجمه (مثلاً سلام=hello)' : 'Word or pair (e.g. سلام=hello)'}
                      className="flex-1 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                    />
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      max="100"
                      dir="ltr"
                      value={newWeight}
                      onChange={(e) => setNewWeight(e.target.value)}
                      placeholder={t.crowdLexiconWeight}
                      className="w-full sm:w-28 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                    />
                    <button
                      type="submit"
                      disabled={addingWord || !newWord.trim()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3390ec] hover:bg-[#2b7fd1] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 transition whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{t.crowdLexiconAdd}</span>
                    </button>
                  </form>
                )}

                {lexicon.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#7f91a4]">
                    {lang === 'fa'
                      ? 'واژگان همگام‌شده از crowd_lexicon اینجا نمایش داده می‌شوند.'
                      : 'Synced words from crowd_lexicon appear here.'}
                  </p>
                ) : (
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06] max-h-72 overflow-y-auto">
                    {lexicon.map((entry) => (
                      <div key={entry.id} className="py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
                        <span className="font-medium text-slate-800 dark:text-white">{entry.word}</span>
                        <span className="text-xs text-slate-500 dark:text-[#7f91a4] font-mono-tabular tabular-nums">
                          {t.crowdLexiconWeight}: {entry.weight}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          <p className="pt-2 pb-4 text-center text-xs text-slate-500 dark:text-[#7f91a4]">
            {t.studioCredit}
          </p>
        </div>
      </div>
    </div>
  );
};
