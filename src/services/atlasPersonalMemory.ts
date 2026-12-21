import type {CrowdLexiconEntry} from '../types/rasano';

export interface PersonalMemorySnapshot {
  wordFreq: Record<string, number>;
  bigrams: Record<string, Record<string, number>>; // prevWord -> { nextWord: count }
  learnedFixes: Record<string, string>;
  totalLearnedMessages: number;
  updatedAt: number;
}

const STORAGE_KEY = 'rasano_atlas_personal_ml_v1';

const EMPTY_MEMORY: PersonalMemorySnapshot = {
  wordFreq: {},
  bigrams: {},
  learnedFixes: {},
  totalLearnedMessages: 0,
  updatedAt: Date.now(),
};

export function loadPersonalMemory(): PersonalMemorySnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {...EMPTY_MEMORY, wordFreq: {}, bigrams: {}, learnedFixes: {}};
    const parsed = JSON.parse(raw) as Partial<PersonalMemorySnapshot>;
    return {
      wordFreq: parsed.wordFreq || {},
      bigrams: parsed.bigrams || {},
      learnedFixes: parsed.learnedFixes || {},
      totalLearnedMessages: parsed.totalLearnedMessages || 0,
      updatedAt: parsed.updatedAt || Date.now(),
    };
  } catch {
    return {...EMPTY_MEMORY, wordFreq: {}, bigrams: {}, learnedFixes: {}};
  }
}

function savePersonalMemory(mem: PersonalMemorySnapshot): void {
  try {
    // Keep footprint compact
    const topWords = Object.entries(mem.wordFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 300);
    mem.wordFreq = Object.fromEntries(topWords);
    mem.updatedAt = Date.now();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mem));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

/**
 * Learns frequent words & next-word transitions strictly on-device.
 */
export function learnFromMessage(text: string): void {
  const clean = text.trim();
  if (clean.length < 3) return;
  const tokens = clean
    .split(/\s+/)
    .map((t) => t.replace(/^[.,!?؟،؛:"'()[\]«»]+|[.,!?؟،؛:"'()[\]«»]+$/g, ''))
    .filter((t) => t.length >= 2 && !/https?:|www\./i.test(t) && !/^\d+$/.test(t));

  if (tokens.length === 0) return;

  const mem = loadPersonalMemory();
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    mem.wordFreq[w] = (mem.wordFreq[w] || 0) + 1;
    if (i < tokens.length - 1) {
      const next = tokens[i + 1];
      if (!mem.bigrams[w]) mem.bigrams[w] = {};
      mem.bigrams[w][next] = (mem.bigrams[w][next] || 0) + 1;
    }
  }
  mem.totalLearnedMessages += 1;
  savePersonalMemory(mem);
}

export function learnFixPair(from: string, to: string): void {
  if (!from || !to || from === to) return;
  const mem = loadPersonalMemory();
  mem.learnedFixes[from] = to;
  mem.wordFreq[to] = (mem.wordFreq[to] || 0) + 2;
  savePersonalMemory(mem);
}

export function clearPersonalMemory(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getTopLearnedWords(limitCount = 20): Array<{word: string; count: number}> {
  const mem = loadPersonalMemory();
  return Object.entries(mem.wordFreq)
    .map(([word, count]) => ({word, count}))
    .sort((a, b) => b.count - a.count)
    .slice(0, limitCount);
}

// Built-in bilingual phrase completions for fast typing
const BUILTIN_COMPLETIONS: Record<string, string[]> = {
  سلام: ['وقت بخیر', 'حالتون چطوره؟', 'فایل را بررسی می‌کنم'],
  با: ['سلام و احترام،', 'تشکر از همراهی شما', 'تخفیف و مالیات'],
  ممنون: ['از پیگیری شما', 'دریافت شد'],
  لطفاً: ['فایل را ارسال کنید', 'بررسی بفرمایید'],
  لطفا: ['فایل را ارسال کنید', 'بررسی بفرمایید'],
  فایل: ['را فشرده و ارسال می‌کنم', 'دریافت شد، سپاس'],
  جلسه: ['ساعت ۱۰ برگزار می‌شود', 'فردا هماهنگ می‌شود'],
  مبلغ: ['کل قابل پرداخت', 'تومان واریز شد'],
  hello: ['how are you?', 'got your message'],
  please: ['check the attached file', 'send me the update'],
  thanks: ['for the update!', 'received safely'],
  meeting: ['is scheduled for tomorrow', 'starts in 15 minutes'],
};

/**
 * Predicts inline sentence completions strictly locally from Personal ML bigrams + built-in phrases + crowd_lexicon.
 */
export function getSentenceCompletion(
  draft: string,
  lexicon: CrowdLexiconEntry[] = []
): string | null {
  const trimmedEnd = draft.trimEnd();
  if (!trimmedEnd || trimmedEnd.length < 2) return null;

  const words = trimmedEnd.split(/\s+/);
  const lastWord = words[words.length - 1];
  const trailingSpace = /\s$/.test(draft);

  const mem = loadPersonalMemory();

  // Case 1: User just finished a word and pressed space -> predict next word/phrase
  if (trailingSpace) {
    const nextCounts = mem.bigrams[lastWord];
    if (nextCounts) {
      const best = Object.entries(nextCounts).sort((a, b) => b[1] - a[1])[0];
      if (best && best[1] >= 1) return best[0];
    }
    const built = BUILTIN_COMPLETIONS[lastWord.toLowerCase()];
    if (built && built.length > 0) return built[0];
    return null;
  }

  // Case 2: Mid-word prefix completion from personal frequency + crowd_lexicon
  if (lastWord.length >= 2) {
    const lower = lastWord.toLowerCase();
    const candidates: Array<{word: string; score: number}> = [];

    for (const [w, c] of Object.entries(mem.wordFreq)) {
      if (w.toLowerCase().startsWith(lower) && w.length > lastWord.length) {
        candidates.push({word: w, score: c * 3});
      }
    }
    for (const entry of lexicon) {
      const w = entry.word.trim();
      if (!w.includes('=') && w.toLowerCase().startsWith(lower) && w.length > lastWord.length) {
        candidates.push({word: w, score: entry.weight});
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      return candidates[0].word.slice(lastWord.length);
    }
  }

  return null;
}
