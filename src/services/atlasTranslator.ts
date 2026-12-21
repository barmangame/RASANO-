import type {CrowdLexiconEntry, Language} from '../types/rasano';

export interface TranslationResult {
  translated: string;
  direction: 'fa-en' | 'en-fa';
  matchedCount: number;
  unmatchedCount: number;
  coveragePercent: number;
}

// Curated bidirectional offline phrasebook (longest phrases match first)
const PHRASE_PAIRS: Array<[string, string]> = [
  // Greetings & courtesy
  ['سلام وقت بخیر', 'hello, good day'],
  ['صبح بخیر', 'good morning'],
  ['عصر بخیر', 'good afternoon'],
  ['شب بخیر', 'good night'],
  ['روز بخیر', 'have a good day'],
  ['حالت چطوره', 'how are you'],
  ['حال شما چطور است', 'how are you'],
  ['خوبم ممنون', 'i am fine, thank you'],
  ['خیلی ممنون', 'thank you very much'],
  ['ممنونم از شما', 'thank you'],
  ['خواهش می‌کنم', 'you are welcome'],
  ['خواهش میکنم', 'you are welcome'],
  ['ببخشید دیر شد', 'sorry for the delay'],
  ['خسته نباشید', 'good job, well done'],
  ['موفق باشید', 'wish you success'],
  ['با احترام', 'best regards'],
  ['با تشکر', 'thanks'],
  ['خداحافظ', 'goodbye'],
  ['فعلاً', 'see you later'],
  ['می‌بینمت', 'see you'],
  ['درود بر شما', 'greetings'],
  ['سلام', 'hello'],
  ['درود', 'hello'],
  ['ممنون', 'thank you'],
  ['مرسی', 'thanks'],
  ['سپاسگزارم', 'thank you'],
  ['سپاس', 'thanks'],
  ['ببخشید', 'excuse me'],
  ['معذرت', 'sorry'],
  ['لطفاً', 'please'],
  ['لطفا', 'please'],
  ['حتماً', 'certainly'],
  ['حتما', 'certainly'],

  // Common messenger actions & phrases
  ['پیام دریافت شد', 'message received'],
  ['دریافت شد', 'received'],
  ['بررسی می‌کنم', 'i will check it'],
  ['بررسی میکنم', 'i will check it'],
  ['الان بررسی می‌کنم', 'checking right now'],
  ['ارسال شد', 'sent'],
  ['ارسال می‌کنم', 'i am sending it'],
  ['فایل را فرستادم', 'i sent the file'],
  ['عکس را فرستادم', 'i sent the photo'],
  ['فایل را ارسال کنید', 'please send the file'],
  ['عکس را ارسال کنید', 'please send the photo'],
  ['لینک را بفرست', 'send the link'],
  ['شماره تماس', 'phone number'],
  ['آدرس ایمیل', 'email address'],
  ['قرار ملاقات', 'meeting'],
  ['زمان تحویل', 'delivery time'],
  ['موعد تحویل', 'deadline'],
  ['گزارش نهایی', 'final report'],
  ['نسخه جدید', 'new version'],
  ['به زودی', 'soon'],
  ['به‌زودی', 'soon'],
  ['همین الان', 'right now'],
  ['بعداً صحبت می‌کنیم', 'talk later'],
  ['تماس می‌گیرم', 'i will call'],
  ['پاسخ می‌دهم', 'i will reply'],
  ['موافقم', 'i agree'],
  ['مخالفم', 'i disagree'],
  ['مشکلی نیست', 'no problem'],
  ['عالی است', 'great'],
  ['عالی', 'great'],
  ['بسیار خوب', 'very good'],
  ['باشه', 'okay'],
  ['اوکی', 'okay'],
  ['بله', 'yes'],
  ['خیر', 'no'],
  ['نه', 'no'],

  // Finance & work
  ['صورت حساب', 'invoice'],
  ['صورت‌حساب', 'invoice'],
  ['فاکتور خرید', 'purchase invoice'],
  ['فاکتور', 'invoice'],
  ['مبلغ کل', 'total amount'],
  ['جمع کل', 'grand total'],
  ['مبلغ نهایی', 'final amount'],
  ['تخفیف ویژه', 'special discount'],
  ['ارزش افزوده', 'vat'],
  ['تخفیف', 'discount'],
  ['مالیات', 'tax'],
  ['هزینه', 'cost'],
  ['قیمت', 'price'],
  ['پرداخت', 'payment'],
  ['پرداخت شد', 'paid'],
  ['واریز شد', 'transferred'],
  ['شماره کارت', 'card number'],
  ['رسید پرداخت', 'payment receipt'],
  ['رسید', 'receipt'],
  ['قرارداد', 'contract'],
  ['تایید شد', 'approved'],
  ['تأیید شد', 'approved'],
  ['پروژه', 'project'],
  ['تیم', 'team'],
  ['جلسه', 'meeting'],
  ['وظیفه', 'task'],
  ['توضیحات', 'description'],
  ['گزارش', 'report'],
  ['بودجه', 'budget'],
  ['تومان', 'toman'],
  ['ریال', 'rial'],
  ['دلار', 'dollar'],
  ['یورو', 'euro'],
  ['درصد', 'percent'],
  ['سود', 'profit'],
  ['سهم هر نفر', 'per person share'],
  ['تقسیم دنگ', 'bill split'],

  // Tech & files
  ['فایل فشرده', 'compressed file'],
  ['فشرده‌سازی', 'compression'],
  ['پشتیبان‌گیری', 'backup'],
  ['همگام‌سازی', 'sync'],
  ['آفلاین', 'offline'],
  ['آنلاین', 'online'],
  ['پیام‌رسان', 'messenger'],
  ['هوش مصنوعی', 'artificial intelligence'],
  ['حریم خصوصی', 'privacy'],
  ['امنیت', 'security'],
  ['رمز عبور', 'password'],
  ['نام کاربری', 'username'],
  ['تنظیمات', 'settings'],
  ['پروفایل', 'profile'],
  ['گروه', 'group'],
  ['کانال', 'channel'],
  ['فایل', 'file'],
  ['عکس', 'photo'],
  ['تصویر', 'image'],
  ['ویدیو', 'video'],
  ['صدا', 'audio'],
  ['پیام', 'message'],
  ['لینک', 'link'],
  ['سند', 'document'],
  ['حجم', 'size'],
  ['کیفیت', 'quality'],
  ['سرعت', 'speed'],
  ['دانلود', 'download'],
  ['آپلود', 'upload'],
  ['به‌روزرسانی', 'update'],
  ['نسخه', 'version'],
  ['خطا', 'error'],
  ['اتصال', 'connection'],
  ['اینترنت', 'internet'],
  ['گوشی', 'phone'],
  ['رایانه', 'computer'],
  ['لپ‌تاپ', 'laptop'],
  ['برنامه', 'app'],
  ['وب‌سایت', 'website'],
  ['سرور', 'server'],
  ['حافظه', 'memory'],
  ['داده', 'data'],

  // Time & common words
  ['امروز', 'today'],
  ['فردا', 'tomorrow'],
  ['دیروز', 'yesterday'],
  ['الان', 'now'],
  ['ساعت', 'hour'],
  ['دقیقه', 'minute'],
  ['ثانیه', 'second'],
  ['روز', 'day'],
  ['هفته', 'week'],
  ['ماه', 'month'],
  ['سال', 'year'],
  ['صبح', 'morning'],
  ['ظهر', 'noon'],
  ['عصر', 'afternoon'],
  ['شب', 'night'],
  ['تاریخ', 'date'],
  ['زمان', 'time'],
  ['مکان', 'location'],
  ['آدرس', 'address'],
  ['شماره', 'number'],
  ['نام', 'name'],
  ['کاربر', 'user'],
  ['دوست', 'friend'],
  ['همکار', 'colleague'],
  ['مشتری', 'client'],
  ['شرکت', 'company'],
  ['سفارش', 'order'],
  ['خرید', 'purchase'],
  ['فروش', 'sale'],
  ['ارسال', 'send'],
  ['دریافت', 'receive'],
  ['خواندن', 'read'],
  ['نوشتن', 'write'],
  ['ذخیره', 'save'],
  ['حذف', 'delete'],
  ['ویرایش', 'edit'],
  ['جستجو', 'search'],
  ['خلاصه', 'summary'],
  ['ترجمه', 'translation'],
  ['پیشنهاد', 'suggestion'],
  ['اصلاح', 'correction'],
  ['کمک', 'help'],
  ['سؤال', 'question'],
  ['پاسخ', 'answer'],
  ['جدید', 'new'],
  ['قدیمی', 'old'],
  ['مهم', 'important'],
  ['فوری', 'urgent'],
  ['سریع', 'fast'],
  ['دقیق', 'accurate'],
  ['امن', 'secure'],
  ['رایگان', 'free'],
  ['کاملاً', 'completely'],
  ['خوب', 'good'],
  ['بد', 'bad'],
  ['بزرگ', 'large'],
  ['کوچک', 'small'],
  ['زیاد', 'many'],
  ['کم', 'few'],
  ['همه', 'all'],
  ['من', 'i'],
  ['تو', 'you'],
  ['شما', 'you'],
  ['ما', 'we'],
  ['آنها', 'they'],
  ['این', 'this'],
  ['آن', 'that'],
  ['و', 'and'],
  ['یا', 'or'],
  ['در', 'in'],
  ['با', 'with'],
  ['بدون', 'without'],
  ['برای', 'for'],
  ['از', 'from'],
  ['به', 'to'],
  ['تا', 'until'],
  ['است', 'is'],
  ['هست', 'is'],
  ['نیست', 'is not'],
  ['دارد', 'has'],
  ['ندارد', 'does not have'],
  ['لطفاً بررسی کنید', 'please check it'],
  ['لطفاً ارسال کنید', 'please send it'],
  ['پیام صوتی', 'voice message'],
  ['سنجاق شد', 'pinned'],
  ['آماده است', 'is ready'],
  ['انجام شد', 'completed'],
  ['در حال انجام', 'in progress'],
  ['در دست بررسی', 'under review'],
  ['لغو شد', 'cancelled'],
  ['تأیید', 'confirmation'],
  ['مهلت', 'deadline'],
  ['وام', 'loan'],
  ['قسط', 'installment'],
  ['تقویم', 'calendar'],
  ['شماره حساب', 'account number'],
  ['کد پیگیری', 'tracking code'],
  ['نسخه پشتیبان', 'backup copy'],
  ['طراحی', 'design'],
  ['توسعه', 'development'],
  ['کاربر گرامی', 'dear user'],
  ['تشکر می‌کنم', 'thank you'],
  ['منتظر پاسخ شما هستم', 'waiting for your reply'],
  // Shab-e Yalda seasonal vocabulary
  ['شب یلدا مبارک', 'happy yalda night'],
  ['یلدا مبارک', 'happy yalda'],
  ['شب یلدا', 'yalda night'],
  ['شب چله', 'chelle night'],
  ['فال حافظ', 'hafez fortune'],
  ['هندوانه', 'watermelon'],
  ['هندونه', 'watermelon'],
  ['انار', 'pomegranate'],
  ['آجیل', 'mixed nuts'],
  ['حافظ', 'hafez'],
  ['دورهمی', 'gathering'],
  ['زمستان', 'winter'],
  ['شمع', 'candle'],
  ['برف', 'snow'],
];

function detectDirection(text: string, preferred?: 'fa-en' | 'en-fa'): 'fa-en' | 'en-fa' {
  if (preferred) return preferred;
  const faChars = (text.match(/[\u0600-\u06ff]/g) || []).length;
  const enChars = (text.match(/[a-zA-Z]/g) || []).length;
  return faChars >= enChars ? 'fa-en' : 'en-fa';
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 100% offline bilingual translator (Persian <-> English) using curated phrasebook
 * plus optional user-synced "source=target" pairs from /crowd_lexicon.
 */
export function translateOffline(
  input: string,
  direction?: 'fa-en' | 'en-fa',
  lexicon: CrowdLexiconEntry[] = [],
  _lang: Language = 'fa'
): TranslationResult {
  const clean = input.trim();
  const dir = detectDirection(clean, direction);
  if (!clean) {
    return {
      translated: '',
      direction: dir,
      matchedCount: 0,
      unmatchedCount: 0,
      coveragePercent: 0,
    };
  }

  // Merge optional "fa=en" custom lexicon pairs
  const extraPairs: Array<[string, string]> = [];
  for (const entry of lexicon) {
    if (entry.word.includes('=')) {
      const [a, b] = entry.word.split('=').map((p) => p.trim());
      if (a && b) extraPairs.push([a, b]);
    }
  }

  const allPairs = [...extraPairs, ...PHRASE_PAIRS];

  // Build ordered replacement map (longest source phrase first)
  const mapEntries: Array<[string, string]> = allPairs
    .map(([fa, en]): [string, string] => (dir === 'fa-en' ? [fa, en] : [en, fa]))
    .sort((a, b) => b[0].length - a[0].length);

  let out = dir === 'en-fa' ? clean : clean.replace(/ي/g, 'ی').replace(/ك/g, 'ک');
  let matchedWords = 0;
  const totalWords = Math.max(1, clean.split(/\s+/).filter(Boolean).length);

  // Use placeholder tokens so replacements never cascade into each other
  const placeholders: string[] = [];
  for (const [src, dst] of mapEntries) {
    if (!src) continue;
    const isAscii = /^[a-zA-Z0-9\s'-]+$/.test(src);
    const regex = isAscii
      ? new RegExp(`\\b${escapeRegExp(src)}\\b`, 'gi')
      : new RegExp(`(^|[\\s،.!?؟:;()[\\]«»"])${escapeRegExp(src)}(?=$|[\\s،.!?؟:;()[\\]«»"])`, 'g');

    if (regex.test(out)) {
      out = out.replace(regex, (...args) => {
        const prefix = isAscii ? '' : String(args[1] || '');
        const idx = placeholders.length;
        placeholders.push(dst);
        matchedWords += src.split(/\s+/).filter(Boolean).length;
        return `${prefix}__TR_${idx}__`;
      });
    }
  }

  // Restore placeholders
  for (let i = 0; i < placeholders.length; i++) {
    out = out.replace(new RegExp(`__TR_${i}__`, 'g'), placeholders[i]);
  }

  // Clean minor spacing & punctuation for target language
  if (dir === 'fa-en') {
    out = out
      .replace(/،/g, ',')
      .replace(/؛/g, ';')
      .replace(/؟/g, '?')
      .replace(/(^|\s)را(?=$|\s|[.,!?])/g, '$1')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,.;!?])/g, '$1')
      .trim();
    if (out.length > 0) {
      out = out.charAt(0).toUpperCase() + out.slice(1);
    }
  } else {
    out = out
      .replace(/\bthe\b/gi, '')
      .replace(/,/g, '،')
      .replace(/\?/g, '؟')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([،؛.!?؟])/g, '$1')
      .trim();
  }

  const matchedCount = Math.min(totalWords, matchedWords);
  const unmatchedCount = Math.max(0, totalWords - matchedCount);
  const coveragePercent = Math.min(100, Math.round((matchedCount / totalWords) * 100));

  return {
    translated: out,
    direction: dir,
    matchedCount,
    unmatchedCount,
    coveragePercent,
  };
}
