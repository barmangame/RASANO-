import type {ChatMessage, CrowdLexiconEntry, Language} from '../types/rasano';
import {formatNum, normalizeDigits} from './atlasEngine';

export interface WritingFix {
  id: string;
  from: string;
  to: string;
  reasonFa: string;
  reasonEn: string;
  kind: 'normalize' | 'zwnj' | 'typo' | 'lexicon' | 'spacing';
}

export interface WritingAnalysis {
  polished: string;
  changed: boolean;
  fixes: WritingFix[];
  wordCount: number;
  charCount: number;
  readingTimeSec: number;
}

export interface ExtractedAmount {
  raw: string;
  value: number;
  unit: string;
}

export type MessageIntent = 'financial' | 'schedule' | 'question' | 'technical' | 'general';

export interface ReadingAnalysis {
  wordCount: number;
  charCount: number;
  sentenceCount: number;
  readingTimeSec: number;
  summary: string;
  amounts: ExtractedAmount[];
  amountsSum: number;
  amountsUnit: string;
  links: string[];
  emails: string[];
  phones: string[];
  dates: string[];
  times: string[];
  hashtags: string[];
  mentions: string[];
  paymentIds: string[];
  intent: MessageIntent;
}

const PERSIAN_TYPOS: Array<[string, string, string]> = [
  ['میخوام', 'می‌خواهم', 'اصلاح نیم‌فاصله و فرم نوشتاری'],
  ['میخواهم', 'می‌خواهم', 'اصلاح نیم‌فاصله فعل'],
  ['نمیخوام', 'نمی‌خواهم', 'اصلاح نیم‌فاصله فعل'],
  ['میشود', 'می‌شود', 'اصلاح نیم‌فاصله فعل'],
  ['نمیشود', 'نمی‌شود', 'اصلاح نیم‌فاصله فعل'],
  ['میشه', 'می‌شود', 'اصلاح نیم‌فاصله و فرم رسمی'],
  ['نمیشه', 'نمی‌شود', 'اصلاح نیم‌فاصله و فرم رسمی'],
  ['میکنم', 'می‌کنم', 'اصلاح نیم‌فاصله فعل'],
  ['میکنی', 'می‌کنی', 'اصلاح نیم‌فاصله فعل'],
  ['میکند', 'می‌کند', 'اصلاح نیم‌فاصله فعل'],
  ['میکنیم', 'می‌کنیم', 'اصلاح نیم‌فاصله فعل'],
  ['میکنید', 'می‌کنید', 'اصلاح نیم‌فاصله فعل'],
  ['میکنند', 'می‌کنند', 'اصلاح نیم‌فاصله فعل'],
  ['نمیکنم', 'نمی‌کنم', 'اصلاح نیم‌فاصله فعل'],
  ['نمیکند', 'نمی‌کند', 'اصلاح نیم‌فاصله فعل'],
  ['میتونم', 'می‌توانم', 'اصلاح نیم‌فاصله فعل'],
  ['میتوانم', 'می‌توانم', 'اصلاح نیم‌فاصله فعل'],
  ['میتواند', 'می‌تواند', 'اصلاح نیم‌فاصله فعل'],
  ['نمیتوانم', 'نمی‌توانم', 'اصلاح نیم‌فاصله فعل'],
  ['میرم', 'می‌روم', 'اصلاح نیم‌فاصله فعل'],
  ['میروم', 'می‌روم', 'اصلاح نیم‌فاصله فعل'],
  ['میدونم', 'می‌دانم', 'اصلاح نیم‌فاصله فعل'],
  ['میدانم', 'می‌دانم', 'اصلاح نیم‌فاصله فعل'],
  ['نمیدونم', 'نمی‌دانم', 'اصلاح نیم‌فاصله فعل'],
  ['میاد', 'می‌آید', 'اصلاح نیم‌فاصله فعل'],
  ['میایم', 'می‌آیم', 'اصلاح نیم‌فاصله فعل'],
  ['میبینم', 'می‌بینم', 'اصلاح نیم‌فاصله فعل'],
  ['میگیرم', 'می‌گیرم', 'اصلاح نیم‌فاصله فعل'],
  ['میفرستم', 'می‌فرستم', 'اصلاح نیم‌فاصله فعل'],
  ['میفرستیم', 'می‌فرستیم', 'اصلاح نیم‌فاصله فعل'],
  ['انشاالله', 'انشاءالله', 'اصلاح املای رایج'],
  ['بله حتما', 'بله، حتماً', 'نشانه‌گذاری و تنوین'],
  ['حتما', 'حتماً', 'افزودن تنوین'],
  ['لطفا', 'لطفاً', 'افزودن تنوین'],
  ['واقعا', 'واقعاً', 'افزودن تنوین'],
  ['تقریبا', 'تقریباً', 'افزودن تنوین'],
  ['معمولا', 'معمولاً', 'افزودن تنوین'],
  ['اصلا', 'اصلاً', 'افزودن تنوین'],
  ['قبلا', 'قبلاً', 'افزودن تنوین'],
  ['بعدا', 'بعداً', 'افزودن تنوین'],
  ['فعلا', 'فعلاً', 'افزودن تنوین'],
  ['دقیقا', 'دقیقاً', 'افزودن تنوین'],
  ['کاملا', 'کاملاً', 'افزودن تنوین'],
  ['مثلا', 'مثلاً', 'افزودن تنوین'],
  ['خصوصا', 'خصوصاً', 'افزودن تنوین'],
  ['مخصوصا', 'مخصوصاً', 'افزودن تنوین'],
  ['الان', 'الان', ''],
  ['توضیح', 'توضیح', ''],
  ['باطری', 'باتری', 'اصلاح املای معیار'],
  ['اطاق', 'اتاق', 'اصلاح املای معیار'],
  ['انبار', 'انبار', ''],
  ['سوال', 'سؤال', 'اصلاح همزه'],
  ['مسول', 'مسئول', 'اصلاح همزه'],
  ['مسئولیت', 'مسئولیت', ''],
  ['هیئت', 'هیئت', ''],
  ['بصورت', 'به‌صورت', 'اصلاح نیم‌فاصله'],
  ['بطور', 'به‌طور', 'اصلاح نیم‌فاصله'],
  ['بهمن', 'بهمن', ''],
  ['بموقع', 'به‌موقع', 'اصلاح نیم‌فاصله'],
  ['بعنوان', 'به‌عنوان', 'اصلاح نیم‌فاصله'],
  ['برنامه ها', 'برنامه‌ها', 'اصلاح نیم‌فاصله جمع'],
  ['پیام ها', 'پیام‌ها', 'اصلاح نیم‌فاصله جمع'],
  ['فایل ها', 'فایل‌ها', 'اصلاح نیم‌فاصله جمع'],
  ['عکس ها', 'عکس‌ها', 'اصلاح نیم‌فاصله جمع'],
  ['گروه ها', 'گروه‌ها', 'اصلاح نیم‌فاصله جمع'],
  ['بخاطر', 'به‌خاطر', 'اصلاح نیم‌فاصله'],
  ['بدلیل', 'به‌دلیل', 'اصلاح نیم‌فاصله'],
  ['درواقع', 'در واقع', 'فاصله واژه مرکب'],
  ['درحقیقت', 'در حقیقت', 'فاصله واژه مرکب'],
  ['درنتیجه', 'در نتیجه', 'فاصله واژه مرکب'],
  ['بهمراه', 'به‌همراه', 'اصلاح نیم‌فاصله'],
  ['سپاسگزار', 'سپاسگزار', ''],
  ['سپاسگذار', 'سپاسگزار', 'اصلاح املای معیار'],
  ['تایید', 'تأیید', 'اصلاح همزه'],
  ['تاخیر', 'تأخیر', 'اصلاح همزه'],
  ['متاسفانه', 'متأسفانه', 'اصلاح همزه'],
  ['احتراما', 'احتراماً', 'افزودن تنوین'],
  ['مجددا', 'مجدداً', 'افزودن تنوین'],
  ['نهایتا', 'نهایتاً', 'افزودن تنوین'],
  ['ظاهرا', 'ظاهراً', 'افزودن تنوین'],
  ['قطعا', 'قطعاً', 'افزودن تنوین'],
  ['موقتا', 'موقتاً', 'افزودن تنوین'],
];

const ENGLISH_TYPOS: Array<[string, string]> = [
  ['teh', 'the'],
  ['recieve', 'receive'],
  ['seperate', 'separate'],
  ['seperately', 'separately'],
  ['definately', 'definitely'],
  ['occured', 'occurred'],
  ['occurence', 'occurrence'],
  ['untill', 'until'],
  ['adress', 'address'],
  ['tommorow', 'tomorrow'],
  ['beacuse', 'because'],
  ['thier', 'their'],
  ['wich', 'which'],
  ['mesage', 'message'],
  ['messaeg', 'message'],
  ['calender', 'calendar'],
  ['goverment', 'government'],
  ['enviroment', 'environment'],
  ['immediatly', 'immediately'],
  ['sucess', 'success'],
  ['acheive', 'achieve'],
  ['freind', 'friend'],
  ['accomodate', 'accommodate'],
  ['buisness', 'business'],
  ['comming', 'coming'],
  ['availabe', 'available'],
  ['reponse', 'response'],
];

const PERSIAN_DIGIT_MAP = '۰۱۲۳۴۵۶۷۸۹';

export function convertDigits(input: string, target: 'fa' | 'en'): string {
  if (target === 'en') {
    return input
      .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGIT_MAP.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  }
  return input.replace(/[0-9]/g, (d) => PERSIAN_DIGIT_MAP[Number(d)]);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  const dp: number[] = Array.from({length: n + 1}, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

/**
 * Normalizes Persian/Arabic characters, half-spaces (ZWNJ), spacing, and punctuation.
 */
export function normalizePersianText(input: string): string {
  let s = input;
  // Arabic to Persian letters
  s = s
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ى/g, 'ی')
    .replace(/ة/g, 'ه')
    .replace(/ۀ/g, 'هٔ')
    .replace(/ؤ/g, 'ؤ');

  // Fix common Persian prefix ZWNJ: "می رود" -> "می‌رود", "نمی دانم" -> "نمی‌دانم"
  s = s.replace(/(^|[\s([«"'])((?:ن)?می)\s+([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,})/g, '$1$2\u200c$3');

  // Fix plural / comparative suffixes: "کتاب ها" -> "کتاب‌ها", "خوب تر" -> "خوب‌تر"
  s = s.replace(
    /([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی])\s+(ها|های|هایی|هایم|هایت|هایش|هایمان|هایتان|هایشان|تر|ترین)(?=$|[\s.,!?؟،؛:)\]»"'])/g,
    '$1\u200c$2'
  );

  // Remove spaces before punctuation
  s = s.replace(/\s+([،؛.!?؟:»])/g, '$1');
  // Ensure single space after Persian/Latin comma or colon if followed by a letter
  s = s.replace(/([،؛:!?؟])(?=[آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهیa-zA-Z])/g, '$1 ');
  // Remove space after opening brackets/quotes
  s = s.replace(/([(\[«])\s+/g, '$1');
  // Collapse multiple spaces (preserve newlines)
  s = s.replace(/[ \t]{2,}/g, ' ');
  // Trim trailing spaces on each line
  s = s
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim();

  // Collapse 3+ consecutive newlines
  s = s.replace(/\n{3,}/g, '\n\n');

  return s;
}

export function analyzeWriting(
  input: string,
  lexicon: CrowdLexiconEntry[],
  lang: Language = 'fa'
): WritingAnalysis {
  const raw = input;
  const fixes: WritingFix[] = [];
  let polished = raw;

  // 1. Arabic letter normalization
  if (/[يكىة]/.test(polished)) {
    fixes.push({
      id: 'arabic_chars',
      from: 'ي / ك / ة',
      to: 'ی / ک / ه',
      reasonFa: 'یکدست‌سازی حروف عربی به فارسی استاندارد',
      reasonEn: 'Normalize Arabic glyphs to standard Persian',
      kind: 'normalize',
    });
  }

  // 2. ZWNJ / Spacing normalization
  const normalized = normalizePersianText(polished);
  if (normalized !== polished) {
    if (!fixes.some((f) => f.id === 'arabic_chars') || normalized !== polished.replace(/[يكى]/g, (c) => (c === 'ك' ? 'ک' : 'ی'))) {
      const hasZwnjChange = normalized.includes('\u200c') && normalized.split('\u200c').length > polished.split('\u200c').length;
      fixes.push({
        id: hasZwnjChange ? 'zwnj_fix' : 'spacing_fix',
        from: lang === 'fa' ? 'فاصله و نیم‌فاصله' : 'Spacing & ZWNJ',
        to: lang === 'fa' ? 'نگارش معیار' : 'Standard spacing',
        reasonFa: hasZwnjChange ? 'اصلاح نیم‌فاصله‌های می/نمی و پسوندها' : 'حذف فاصله‌های اضافه و اصلاح نشانه‌گذاری',
        reasonEn: hasZwnjChange ? 'Fixed Persian half-spaces (ZWNJ)' : 'Cleaned extra spaces & punctuation',
        kind: hasZwnjChange ? 'zwnj' : 'spacing',
      });
    }
    polished = normalized;
  }

  // 3. Built-in Persian typo dictionary
  for (const [wrong, right, reason] of PERSIAN_TYPOS) {
    if (!reason || wrong === right) continue;
    const regex = new RegExp(`(^|[\\s(\\[«"'،.!?؟])${wrong}(?=$|[\\s)\\]»"'،.!?؟])`, 'g');
    if (regex.test(polished)) {
      polished = polished.replace(regex, `$1${right}`);
      fixes.push({
        id: `fa_typo_${wrong}`,
        from: wrong,
        to: right,
        reasonFa: reason,
        reasonEn: 'Standard Persian spelling',
        kind: 'typo',
      });
    }
  }

  // 4. Built-in English typo dictionary
  for (const [wrong, right] of ENGLISH_TYPOS) {
    const regex = new RegExp(`\\b${wrong}\\b`, 'gi');
    if (regex.test(polished)) {
      polished = polished.replace(regex, (m) =>
        m[0] === m[0].toUpperCase() ? right[0].toUpperCase() + right.slice(1) : right
      );
      fixes.push({
        id: `en_typo_${wrong}`,
        from: wrong,
        to: right,
        reasonFa: 'اصلاح املای انگلیسی',
        reasonEn: 'Spelling correction',
        kind: 'typo',
      });
    }
  }

  // 5. Fuzzy check against /crowd_lexicon words (high-weight entries only)
  const lexWords = lexicon
    .filter((e) => e.word.trim().length >= 4 && !e.word.trim().includes(' '))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 60);

  if (lexWords.length > 0) {
    const tokens = polished.split(/(\s+|[،.!?؟:;()[\]«»"]+)/);
    const seenLexFixes = new Set<string>();
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok || tok.length < 4 || /^\s+$/.test(tok) || /\d/.test(tok)) continue;
      if (lexWords.some((lw) => lw.word.toLowerCase() === tok.toLowerCase())) continue;

      for (const lw of lexWords) {
        const dist = levenshtein(tok.toLowerCase(), lw.word.toLowerCase());
        if (dist === 1 && !seenLexFixes.has(tok)) {
          seenLexFixes.add(tok);
          fixes.push({
            id: `lex_${tok}_${lw.word}`,
            from: tok,
            to: lw.word,
            reasonFa: 'پیشنهاد از واژگان همگام‌شده (crowd_lexicon)',
            reasonEn: 'Suggested from synced crowd_lexicon',
            kind: 'lexicon',
          });
          break;
        }
      }
    }
  }

  const cleanWords = raw.trim().split(/\s+/).filter(Boolean);
  const wordCount = cleanWords.length;
  const charCount = raw.length;
  const readingTimeSec = Math.max(1, Math.ceil((wordCount / 180) * 60));

  return {
    polished,
    changed: polished !== raw,
    fixes: fixes.slice(0, 12),
    wordCount,
    charCount,
    readingTimeSec,
  };
}

export function needsWritingPolish(input: string): boolean {
  if (input.trim().length < 3) return false;
  if (/[يكىة]/.test(input)) return true;
  if (/[ \t]{2,}/.test(input)) return true;
  if (/(^|[\s([«"'])((?:ن)?می)\s+[آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,}/.test(input)) return true;
  for (const [wrong, right, reason] of PERSIAN_TYPOS) {
    if (!reason || wrong === right) continue;
    const regex = new RegExp(`(^|[\\s(\\[«"'،.!?؟])${wrong}(?=$|[\\s)\\]»"'،.!?؟])`);
    if (regex.test(input)) return true;
  }
  for (const [wrong] of ENGLISH_TYPOS) {
    const regex = new RegExp(`\\b${wrong}\\b`, 'i');
    if (regex.test(input)) return true;
  }
  return false;
}

export function transformText(
  input: string,
  mode:
    | 'bullets'
    | 'numbered'
    | 'dedupe'
    | 'sort_lines'
    | 'clean_links'
    | 'upper'
    | 'lower'
    | 'title'
    | 'formal'
    | 'friendly'
    | 'polite'
    | 'concise'
    | 'digits_fa'
    | 'digits_en',
  lang: Language
): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  const splitLines = () =>
    trimmed
      .split(/\n+/)
      .map((l) => l.replace(/^[-•*\d۰-۹.)\s]+/, '').trim())
      .filter(Boolean);

  switch (mode) {
    case 'digits_fa':
      return convertDigits(input, 'fa');
    case 'digits_en':
      return convertDigits(input, 'en');
    case 'upper':
      return input.toUpperCase();
    case 'lower':
      return input.toLowerCase();
    case 'title':
      return input.replace(/\b[a-z]/g, (c) => c.toUpperCase());
    case 'bullets':
      return splitLines()
        .map((l) => `• ${l}`)
        .join('\n');
    case 'numbered':
      return splitLines()
        .map((l, idx) => `${lang === 'fa' ? convertDigits(String(idx + 1), 'fa') : idx + 1}. ${l}`)
        .join('\n');
    case 'dedupe': {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const line of input.split('\n')) {
        const key = line.trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(line.trim());
      }
      return out.join('\n');
    }
    case 'sort_lines':
      return input
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, lang === 'fa' ? 'fa' : 'en'))
        .join('\n');
    case 'clean_links': {
      const found = input.match(/(?:https?:\/\/|www\.)[^\s<>'")،]+/gi) || [];
      return Array.from(new Set(found)).join('\n') || input;
    }
    case 'formal': {
      let s = normalizePersianText(trimmed);
      s = s
        .replace(/(^|\s)سلام(?=$|\s|،)/g, '$1با سلام و احترام،')
        .replace(/میشه/g, 'می‌شود')
        .replace(/نمیشه/g, 'نمی‌شود')
        .replace(/میخوام/g, 'مایل هستم')
        .replace(/ممنون/g, 'سپاسگزارم')
        .replace(/مرسی/g, 'سپاسگزارم')
        .replace(/الان/g, 'هم‌اکنون')
        .replace(/اوکی/g, 'بسیار خوب');
      if (lang === 'fa' && !/سپاس|ارادتمند|باتشکر|با تشکر/.test(s)) {
        s = `${s}\nبا تشکر.`;
      }
      return s;
    }
    case 'friendly': {
      let s = normalizePersianText(trimmed);
      s = s
        .replace(/با سلام و احترام،?/g, 'سلام دوست عزیز! ')
        .replace(/سپاسگزارم/g, 'ممنون ')
        .replace(/می‌شود/g, 'میشه')
        .replace(/مایل هستم/g, 'می‌خوام');
      if (lang === 'fa' && !/[!😊🙏✨]/.test(s)) {
        s = `${s} 🙏`;
      }
      return s.trim();
    }
    case 'polite': {
      let s = normalizePersianText(trimmed);
      if (lang === 'fa' && !/لطفاً|خواهش/.test(s)) {
        s = `لطفاً در صورت امکان، ${s}`;
      }
      if (lang === 'fa' && !/ممنون|سپاس/.test(s)) {
        s = `${s}\nپیشاپیش از همکاری شما سپاسگزارم.`;
      }
      return s;
    }
    case 'concise': {
      const reading = analyzeReading(trimmed, lang);
      return reading.summary || normalizePersianText(trimmed);
    }
    default:
      return input;
  }
}

export interface SmartMessageTemplate {
  id: string;
  title: string;
  body: string;
}

export function generateSmartTemplates(lang: Language): SmartMessageTemplate[] {
  if (lang === 'fa') {
    return [
      {
        id: 'meeting',
        title: 'هماهنگی جلسه',
        body: 'با سلام، لطفاً زمان مناسب خود برای برگزاری جلسه هماهنگی را اعلام بفرمایید. با تشکر.',
      },
      {
        id: 'invoice',
        title: 'تأیید واریز / فاکتور',
        body: 'سلام، مبلغ صورت‌حساب بررسی و تأیید شد. فایل رسید پرداخت جهت ثبت ارسال می‌گردد.',
      },
      {
        id: 'delivery',
        title: 'تحویل فایل پروژه',
        body: 'با سلام و احترام، نسخه نهایی فایل‌های پروژه آماده و به‌صورت فشرده ارسال شد. لطفاً بررسی بفرمایید.',
      },
      {
        id: 'delay',
        title: 'اطلاع‌رسانی تأخیر محترمانه',
        body: 'سلام وقت بخیر، بابت تأخیر پیش‌آمده پوزش می‌خواهم؛ مورد در دست پیگیری است و به‌زودی نتیجه را اعلام می‌کنم.',
      },
      {
        id: 'yalda_wish',
        title: '🍉 تبریک شب یلدا',
        body: '🍉 شب یلدا مبارک! در بلندترین شب سال، برایتان دلی گرم، لبخندهای ماندگار و جمعی پرمهر آرزومندم.',
      },
      {
        id: 'yalda_invite',
        title: '🕯️ دعوت دورهمی یلدا',
        body: '🕯️ امشب دورهمی یلدایی ما برقرار است؛ با هندوانه، انار و فال حافظ منتظر حضور گرم شما هستیم!',
      },
    ];
  }
  return [
    {
      id: 'meeting',
      title: 'Meeting Follow-up',
      body: 'Hello, please let me know your preferred time slot for our sync meeting. Thanks!',
    },
    {
      id: 'invoice',
      title: 'Payment Confirmation',
      body: 'Hi, the invoice has been reviewed and approved. Attaching the payment receipt for your records.',
    },
    {
      id: 'delivery',
      title: 'Project Delivery',
      body: 'Hello, the final compressed deliverables are ready and attached. Please review and share feedback.',
    },
    {
      id: 'delay',
      title: 'Polite Delay Notice',
      body: 'Hi, apologies for the slight delay — this is actively being processed and I will update you shortly.',
    },
    {
      id: 'yalda_wish',
      title: '🍉 Yalda Night Greeting',
      body: '🍉 Happy Yalda Night! Wishing you warmth, pomegranate sweetness, and bright moments on the longest night of the year.',
    },
    {
      id: 'yalda_invite',
      title: '🕯️ Yalda Gathering Invite',
      body: '🕯️ Join our Yalda Night gathering tonight with watermelon, pomegranate, and Hafez poetry!',
    },
  ];
}

function parseScaledAmount(numStr: string, multStr?: string): number {
  const cleanNum = numStr.replace(/,/g, '');
  const base = parseFloat(cleanNum);
  if (!Number.isFinite(base)) return NaN;
  const m = (multStr || '').trim().toLowerCase();
  if (m === 'میلیارد' || m === 'billion' || m === 'b') return base * 1e9;
  if (m === 'میلیون' || m === 'million' || m === 'm') return base * 1e6;
  if (m === 'هزار' || m === 'thousand' || m === 'k') return base * 1e3;
  return base;
}

/**
 * 100% client-side Reading Assistant: extracts prices + auto sum, links, emails, phones, dates, and extractive summary.
 */
export function analyzeReading(text: string, lang: Language = 'fa'): ReadingAnalysis {
  const clean = text.trim();
  if (!clean) {
    return {
      wordCount: 0,
      charCount: 0,
      sentenceCount: 0,
      readingTimeSec: 0,
      summary: '',
      amounts: [],
      amountsSum: 0,
      amountsUnit: '',
      links: [],
      emails: [],
      phones: [],
      dates: [],
      times: [],
      hashtags: [],
      mentions: [],
      paymentIds: [],
      intent: 'general',
    };
  }

  const normalized = normalizeDigits(clean);
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const charCount = clean.length;
  const readingTimeSec = Math.max(1, Math.ceil((wordCount / 180) * 60));

  // Extract sentences
  const sentences = clean
    .split(/(?<=[.!?؟\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const sentenceCount = sentences.length;

  // Extractive Summary (TF frequency + length + numeric signal)
  let summary = clean;
  if (sentences.length > 2) {
    const freq = new Map<string, number>();
    const stopWords = new Set([
      'و', 'در', 'به', 'از', 'که', 'را', 'با', 'این', 'آن', 'برای', 'است', 'بود', 'شد', 'یک', 'هم', 'تا', 'بر', 'یا',
      'the', 'is', 'in', 'to', 'and', 'of', 'a', 'for', 'on', 'with', 'as', 'at', 'by', 'that', 'this',
    ]);
    for (const w of words) {
      const lw = w.toLowerCase().replace(/[،.!?؟:;()[\]«»"]/g, '');
      if (lw.length < 3 || stopWords.has(lw)) continue;
      freq.set(lw, (freq.get(lw) || 0) + 1);
    }

    const scored = sentences.map((sent, idx) => {
      const tokList = sent.toLowerCase().split(/\s+/);
      let score = idx === 0 ? 1.5 : 0; // slight lead bias
      for (const tok of tokList) {
        const key = tok.replace(/[،.!?؟:;()[\]«»"]/g, '');
        score += freq.get(key) || 0;
      }
      if (/\d/.test(normalizeDigits(sent))) score += 2.2;
      if (sent.length > 25 && sent.length < 220) score += 1;
      return {sent, idx, score: score / Math.sqrt(Math.max(1, tokList.length))};
    });

    const top = scored
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.min(2, sentences.length))
      .sort((a, b) => a.idx - b.idx);
    summary = top.map((x) => x.sent).join(' ');
  }

  // Extract Links
  const links = Array.from(
    new Set(clean.match(/(?:https?:\/\/|www\.)[^\s<>'")،]+/gi) || [])
  );

  // Extract Emails
  const emails = Array.from(
    new Set(clean.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [])
  );

  // Extract Payment IDs (IBAN & 16-digit cards) before phones to avoid false matches inside IBANs
  const paymentIds = Array.from(
    new Set([
      ...(normalized.match(/\bIR\d{24}\b/gi) || []),
      ...(normalized.match(/\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g) || []),
    ])
  );
  let phoneSource = normalized;
  for (const pid of paymentIds) {
    phoneSource = phoneSource.split(pid).join(' ');
  }

  // Extract Phones (Iran mobile/landline & international)
  const phones = Array.from(
    new Set(
      (phoneSource.match(/(?:^|[\s،.(])((?:\+98|0098|0)?9\d{9}|\+\d{10,14}|0\d{2,3}-?\d{7,8})(?=$|[\s،.,)!؟])/g) || []).map(
        (p) => p.replace(/^[^\d+]+/, '').trim()
      )
    )
  );

  // Extract Dates
  const dates = Array.from(
    new Set(
      normalized.match(/\b(?:13\d{2}|14\d{2}|19\d{2}|20\d{2})[\/\-]\d{1,2}[\/\-]\d{1,2}\b/g) || []
    )
  );

  // Extract Currency / Priced Amounts
  const amounts: ExtractedAmount[] = [];
  const amountRegex =
    /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(میلیارد|میلیون|هزار|billion|million|thousand|[kmb](?![a-zA-Z]))?\s*(تومان|ریال|دلار|یورو|toman|rial|usd|eur|\$)/gi;
  let match: RegExpExecArray | null;
  while ((match = amountRegex.exec(normalized)) !== null) {
    const val = parseScaledAmount(match[1], match[2]);
    if (!Number.isFinite(val) || val <= 0) continue;
    const rawUnit = match[3].toLowerCase();
    const unit =
      rawUnit === 'تومان' || rawUnit === 'toman'
        ? lang === 'fa' ? 'تومان' : 'Toman'
        : rawUnit === 'ریال' || rawUnit === 'rial'
        ? lang === 'fa' ? 'ریال' : 'Rial'
        : rawUnit === 'دلار' || rawUnit === 'usd' || rawUnit === '$'
        ? '$'
        : rawUnit === 'یورو' || rawUnit === 'eur'
        ? '€'
        : rawUnit;
    amounts.push({raw: match[0].trim(), value: val, unit});
  }

  let amountsSum = 0;
  let amountsUnit = '';
  if (amounts.length > 0) {
    const primaryUnit = amounts[0].unit;
    const sameUnit = amounts.filter((a) => a.unit === primaryUnit);
    amountsUnit = primaryUnit;
    amountsSum = sameUnit.reduce((acc, a) => acc + a.value, 0);
  }

  const times = Array.from(
    new Set(
      normalized.match(/(?:ساعت\s*)?\b(?:[01]?\d|2[0-3]):[0-5]\d(?:\s*(?:am|pm|صبح|عصر|شب))?/gi) || []
    )
  );
  const hashtags = Array.from(
    new Set(clean.match(/#[\u0600-\u06ffa-zA-Z0-9_]{2,}/g) || [])
  );
  const mentions = Array.from(
    new Set(clean.match(/(?:^|[\s،.(])(@[a-zA-Z0-9_]{3,30})/g)?.map((m) => m.replace(/^[^@]+/, '')) || [])
  );

  let intent: MessageIntent = 'general';
  if (amounts.length > 0 || paymentIds.length > 0 || /فاکتور|پرداخت|تخفیف|مالیات|invoice|payment/i.test(clean)) {
    intent = 'financial';
  } else if (dates.length > 0 || times.length > 0 || /جلسه|قرار|موعد|تحویل|meeting|deadline/i.test(clean)) {
    intent = 'schedule';
  } else if (links.length > 0 || /کد|سرور|فایل|لینک|api|bug|server/i.test(clean)) {
    intent = 'technical';
  } else if (/[؟?]|چطور|چند|آیا|کجا|کی/i.test(clean)) {
    intent = 'question';
  }

  return {
    wordCount,
    charCount,
    sentenceCount,
    readingTimeSec,
    summary,
    amounts,
    amountsSum,
    amountsUnit,
    links,
    emails,
    phones,
    dates,
    times,
    hashtags,
    mentions,
    paymentIds,
    intent,
  };
}

export type LocalSearchFilter = 'all' | 'text' | 'media' | 'file' | 'link';

export function searchLocalMessages(
  messages: ChatMessage[],
  query: string,
  filter: LocalSearchFilter
): ChatMessage[] {
  const q = normalizeDigits(query.trim().toLowerCase());

  return messages
    .filter((m) => !m.deleted)
    .filter((m) => {
      const isMedia =
        m.type === 'photo' ||
        m.type === 'video' ||
        m.type === 'gif' ||
        m.type === 'sticker' ||
        Boolean(m.mimeType?.startsWith('image/') || m.mimeType?.startsWith('video/'));
      const isFile = Boolean(m.fileId) && !isMedia;
      const hasLink = /(?:https?:\/\/|www\.)\S+/i.test(m.text || '');

      if (filter === 'text' && (m.fileId || !m.text)) return false;
      if (filter === 'media' && !isMedia) return false;
      if (filter === 'file' && !isFile) return false;
      if (filter === 'link' && !hasLink) return false;

      if (!q) return true;
      const hay = normalizeDigits(
        `${m.text || ''} ${m.fileName || ''} ${m.senderDisplayName || ''} ${m.senderUsername || ''}`.toLowerCase()
      );
      return hay.includes(q);
    })
    .sort((a, b) => b.sentAt - a.sentAt);
}

export interface ConversationSummary {
  totalMessages: number;
  mediaCount: number;
  highlights: string[];
  extracted: ReadingAnalysis;
}

export function summarizeConversation(
  messages: ChatMessage[],
  lang: Language = 'fa'
): ConversationSummary {
  const visible = messages.filter((m) => !m.deleted);
  const mediaCount = visible.filter((m) => Boolean(m.fileId)).length;
  const textMessages = visible.filter((m) => m.text && m.text.trim().length > 2);

  const combinedText = textMessages.map((m) => m.text.trim()).join('\n');
  const extracted = analyzeReading(combinedText, lang);

  // Pick up to 4 most informative distinct messages as concise takeaways
  const scored = textMessages.map((m, idx) => {
    const txt = normalizeDigits(m.text);
    let score = 0;
    if (/\d/.test(txt)) score += 2.2;
    if (/[؟?]/.test(txt)) score += 1.2;
    if (/https?:|www\./i.test(txt)) score += 2;
    if (/تومان|ریال|مبلغ|فاکتور|قرار|جلسه|ساعت|تحویل|deadline|meeting|invoice|total/i.test(txt)) {
      score += 2.5;
    }
    if (m.text.length >= 20 && m.text.length <= 180) score += 1;
    // Slight recency boost
    score += idx / Math.max(1, textMessages.length);
    return {m, score};
  });

  const highlights = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .sort((a, b) => a.m.sentAt - b.m.sentAt)
    .map((x) => {
      const who = x.m.senderDisplayName || x.m.senderUsername || '';
      const snippet = x.m.text.trim().slice(0, 120);
      return who ? `${who}: ${snippet}` : snippet;
    });

  return {
    totalMessages: visible.length,
    mediaCount,
    highlights,
    extracted,
  };
}

export function formatReadingDuration(seconds: number, lang: Language): string {
  if (seconds < 60) {
    return lang === 'fa' ? `${formatNum(seconds, lang)} ثانیه` : `${seconds}s`;
  }
  const mins = Math.ceil(seconds / 60);
  return lang === 'fa' ? `${formatNum(mins, lang)} دقیقه` : `${mins} min`;
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakTextLocal(text: string, lang: Language, onEnd?: () => void): boolean {
  if (!isSpeechSupported() || !text.trim()) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.trim());
    const hasPersian = /[\u0600-\u06ff]/.test(text);
    const targetLang = hasPersian ? 'fa-IR' : lang === 'fa' ? 'fa-IR' : 'en-US';
    utter.lang = targetLang;
    utter.rate = 0.98;
    const voices = window.speechSynthesis.getVoices();
    const matching = voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2)));
    if (matching) utter.voice = matching;
    utter.onend = () => onEnd?.();
    utter.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeakingLocal(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
