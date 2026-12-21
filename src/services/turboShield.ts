import type {PublicProfile} from '../types/rasano';

/**
 * Server Turbo Shield & Rate-Limiter:
 * Client-side caching, query memoization, and write coalescing
 * to minimize Firestore reads/writes and avoid quota/rate limits.
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const PROFILE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const SEARCH_TTL_MS = 45 * 1000; // 45 seconds
const WATERMARK_COALESCE_MS = 3500; // coalesce rapid chat switches

const profileCache = new Map<string, CacheEntry<PublicProfile | null>>();
const searchCache = new Map<string, CacheEntry<PublicProfile[]>>();
const pendingWatermarks = new Map<string, {timestamp: number; timer: ReturnType<typeof setTimeout>}>();

let savedReadsCount = 0;
let savedWritesCount = 0;

export function getCachedProfile(uid: string): {hit: boolean; value: PublicProfile | null} {
  const entry = profileCache.get(uid);
  if (entry && entry.expiresAt > Date.now()) {
    savedReadsCount += 1;
    return {hit: true, value: entry.value};
  }
  return {hit: false, value: null};
}

export function setCachedProfile(uid: string, profile: PublicProfile | null): void {
  profileCache.set(uid, {value: profile, expiresAt: Date.now() + PROFILE_TTL_MS});
}

export function getCachedSearch(queryKey: string): PublicProfile[] | null {
  const key = queryKey.trim().toLowerCase();
  const entry = searchCache.get(key);
  if (entry && entry.expiresAt > Date.now()) {
    savedReadsCount += 1;
    return entry.value;
  }
  return null;
}

export function setCachedSearch(queryKey: string, results: PublicProfile[]): void {
  searchCache.set(queryKey.trim().toLowerCase(), {
    value: results,
    expiresAt: Date.now() + SEARCH_TTL_MS,
  });
}

export function invalidateTurboCaches(): void {
  profileCache.clear();
  searchCache.clear();
}

export function scheduleCoalescedWatermark(
  uid: string,
  chatId: string,
  timestamp: number,
  flushFn: (ts: number) => Promise<void>
): void {
  const key = `${uid}:${chatId}`;
  const existing = pendingWatermarks.get(key);
  if (existing) {
    clearTimeout(existing.timer);
    savedWritesCount += 1;
    existing.timestamp = Math.max(existing.timestamp, timestamp);
    existing.timer = setTimeout(() => {
      const target = pendingWatermarks.get(key);
      pendingWatermarks.delete(key);
      if (target) void flushFn(target.timestamp);
    }, WATERMARK_COALESCE_MS);
    return;
  }

  const timer = setTimeout(() => {
    const target = pendingWatermarks.get(key);
    pendingWatermarks.delete(key);
    if (target) void flushFn(target.timestamp);
  }, WATERMARK_COALESCE_MS);

  pendingWatermarks.set(key, {timestamp, timer});
}

export function getTurboShieldStats(): {savedReads: number; savedWrites: number; cachedProfiles: number} {
  return {
    savedReads: savedReadsCount,
    savedWrites: savedWritesCount,
    cachedProfiles: profileCache.size,
  };
}
