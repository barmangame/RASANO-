import type {ChatMessage, ChatThread, CrowdLexiconEntry} from '../types/rasano';

const DB_NAME = 'rasano_local_db';
const DB_VERSION = 1;

const STORES = {
  MESSAGES: 'messages',
  THREADS: 'threads',
  MEDIA: 'media',
  LEXICON: 'lexicon',
} as const;

function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORES.MESSAGES)) {
          const msgStore = db.createObjectStore(STORES.MESSAGES, {keyPath: 'id'});
          msgStore.createIndex('by_chatId', 'chatId', {unique: false});
          msgStore.createIndex('by_sentAt', 'sentAt', {unique: false});
        }
        if (!db.objectStoreNames.contains(STORES.THREADS)) {
          db.createObjectStore(STORES.THREADS, {keyPath: 'chatId'});
        }
        if (!db.objectStoreNames.contains(STORES.MEDIA)) {
          db.createObjectStore(STORES.MEDIA, {keyPath: 'fileId'});
        }
        if (!db.objectStoreNames.contains(STORES.LEXICON)) {
          db.createObjectStore(STORES.LEXICON, {keyPath: 'id'});
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSaveMessage(msg: ChatMessage): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.MESSAGES, 'readwrite');
      tx.objectStore(STORES.MESSAGES).put(msg);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbSaveMessagesBatch(msgs: ChatMessage[]): Promise<void> {
  if (msgs.length === 0) return;
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.MESSAGES, 'readwrite');
      const store = tx.objectStore(STORES.MESSAGES);
      for (const m of msgs) {
        store.put(m);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbGetAllMessages(): Promise<ChatMessage[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.MESSAGES, 'readonly');
      const req = tx.objectStore(STORES.MESSAGES).getAll();
      req.onsuccess = () => {
        const rows = (req.result as ChatMessage[]) || [];
        rows.sort((a, b) => a.sentAt - b.sentAt);
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function idbSaveThread(thread: ChatThread): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.THREADS, 'readwrite');
      tx.objectStore(STORES.THREADS).put(thread);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbGetAllThreads(): Promise<ChatThread[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.THREADS, 'readonly');
      const req = tx.objectStore(STORES.THREADS).getAll();
      req.onsuccess = () => {
        const rows = (req.result as ChatThread[]) || [];
        rows.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function idbSaveMedia(fileId: string, mimeType: string, dataUrl: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.MEDIA, 'readwrite');
      tx.objectStore(STORES.MEDIA).put({fileId, mimeType, dataUrl, cachedAt: Date.now()});
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbGetMedia(
  fileId: string
): Promise<{fileId: string; mimeType: string; dataUrl: string} | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.MEDIA, 'readonly');
      const req = tx.objectStore(STORES.MEDIA).get(fileId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSaveLexicon(entries: CrowdLexiconEntry[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.LEXICON, 'readwrite');
      const store = tx.objectStore(STORES.LEXICON);
      for (const e of entries) store.put(e);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbGetLexicon(): Promise<CrowdLexiconEntry[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.LEXICON, 'readonly');
      const req = tx.objectStore(STORES.LEXICON).getAll();
      req.onsuccess = () => resolve((req.result as CrowdLexiconEntry[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function idbClearUserSession(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORES.MESSAGES, STORES.THREADS], 'readwrite');
      tx.objectStore(STORES.MESSAGES).clear();
      tx.objectStore(STORES.THREADS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbClearMediaCache(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORES.MEDIA, 'readwrite');
      tx.objectStore(STORES.MEDIA).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbGetCacheCounts(): Promise<{messages: number; media: number; lexicon: number}> {
  const db = await openDb();
  if (!db) return {messages: 0, media: 0, lexicon: 0};
  const countStore = (name: string) =>
    new Promise<number>((resolve) => {
      try {
        const tx = db.transaction(name, 'readonly');
        const req = tx.objectStore(name).count();
        req.onsuccess = () => resolve(req.result || 0);
        req.onerror = () => resolve(0);
      } catch {
        resolve(0);
      }
    });
  const [messages, media, lexicon] = await Promise.all([
    countStore(STORES.MESSAGES),
    countStore(STORES.MEDIA),
    countStore(STORES.LEXICON),
  ]);
  return {messages, media, lexicon};
}

