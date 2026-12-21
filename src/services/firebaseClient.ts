import {deleteApp, getApps, initializeApp, type FirebaseApp} from 'firebase/app';
import {browserLocalPersistence, getAuth, setPersistence, type Auth} from 'firebase/auth';
import {doc, getDocFromServer, getFirestore, type Firestore} from 'firebase/firestore';
import appletFirebaseConfig from '../../firebase-applet-config.json';
import type {FirebaseRuntimeConfig} from '../types/rasano';

export const SHARED_PROJECT_ID = appletFirebaseConfig.projectId || 'gen-lang-client-0604008282';
export const SHARED_AUTH_DOMAIN = appletFirebaseConfig.authDomain || 'gen-lang-client-0604008282.firebaseapp.com';
export const SHARED_MESSAGING_SENDER_ID = appletFirebaseConfig.messagingSenderId || '47008614462';
export const SHARED_STORAGE_BUCKET = appletFirebaseConfig.storageBucket || 'gen-lang-client-0604008282.firebasestorage.app';
export const SHARED_DATABASE_ID =
  appletFirebaseConfig.firestoreDatabaseId || 'ai-studio-android-remixorv-08077b02-57d2-479d-a7c3-0b0134b3c531';
export const SHARED_API_KEY = appletFirebaseConfig.apiKey || '';
export const SHARED_APP_ID = appletFirebaseConfig.appId || '';

const STORAGE_KEY = 'rasano_firebase_web_config_v3';

export function clearCustomFirebaseWebConfig(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('rasano_firebase_web_config_v2');
    localStorage.removeItem('rasano_firebase_web_config');
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

function isValidWebApiKey(v?: string): v is string {
  return Boolean(v && /^AIza[0-9A-Za-z_-]{20,}$/.test(v));
}

function isValidWebAppId(v?: string): v is string {
  return Boolean(v && /^1:\d+:web:[0-9a-zA-Z]+$/.test(v));
}

export function getDefaultSharedConfig(): FirebaseRuntimeConfig {
  let stored: Partial<FirebaseRuntimeConfig> = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      stored = JSON.parse(raw) as Partial<FirebaseRuntimeConfig>;
    }
  } catch {
    stored = {};
  }

  return {
    apiKey: isValidWebApiKey(stored.apiKey) ? stored.apiKey : SHARED_API_KEY,
    appId: isValidWebAppId(stored.appId) ? stored.appId : SHARED_APP_ID,
    projectId: stored.projectId?.trim() || SHARED_PROJECT_ID,
    authDomain: stored.authDomain?.trim() || SHARED_AUTH_DOMAIN,
    messagingSenderId: stored.messagingSenderId?.trim() || SHARED_MESSAGING_SENDER_ID,
    storageBucket: stored.storageBucket?.trim() || SHARED_STORAGE_BUCKET,
    databaseId: stored.databaseId?.trim() || SHARED_DATABASE_ID,
  };
}

/**
 * Extracts apiKey, appId, etc. from raw JSON, JS firebaseConfig snippet, or plain apiKey/appId string.
 */
export function parseFirebaseConfigInput(input: string): Partial<FirebaseRuntimeConfig> {
  const trimmed = input.trim();
  if (!trimmed) return {};

  if (/^AIza[0-9A-Za-z_-]{20,}$/.test(trimmed)) {
    return {apiKey: trimmed};
  }

  if (/^1:\d+:web:[0-9a-zA-Z]+$/.test(trimmed)) {
    return {appId: trimmed};
  }

  const result: Partial<FirebaseRuntimeConfig> = {};
  const extract = (key: string) => {
    const regex = new RegExp(`["'\`]?${key}["'\`]?\\s*[:=]\\s*["'\`]([^"'\`]+)["'\`]`);
    const match = trimmed.match(regex);
    return match?.[1]?.trim();
  };

  const apiKey = extract('apiKey');
  const appId = extract('appId');
  const projectId = extract('projectId');
  const authDomain = extract('authDomain');
  const messagingSenderId = extract('messagingSenderId');
  const storageBucket = extract('storageBucket');
  const databaseId = extract('firestoreDatabaseId') || extract('databaseId');

  if (apiKey) result.apiKey = apiKey;
  if (appId) result.appId = appId;
  if (projectId) result.projectId = projectId;
  if (authDomain) result.authDomain = authDomain;
  if (messagingSenderId) result.messagingSenderId = messagingSenderId;
  if (storageBucket) result.storageBucket = storageBucket;
  if (databaseId) result.databaseId = databaseId;

  return result;
}

export function saveFirebaseWebConfig(partial: Partial<FirebaseRuntimeConfig>): FirebaseRuntimeConfig {
  const current = getDefaultSharedConfig();
  const next: FirebaseRuntimeConfig = {
    ...current,
    ...partial,
    projectId: partial.projectId || SHARED_PROJECT_ID,
    authDomain: partial.authDomain || SHARED_AUTH_DOMAIN,
    messagingSenderId: partial.messagingSenderId || SHARED_MESSAGING_SENDER_ID,
    storageBucket: partial.storageBucket || SHARED_STORAGE_BUCKET,
    databaseId: partial.databaseId || SHARED_DATABASE_ID,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage access errors
  }
  return next;
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedKeySignature = '';

export function isFirebaseConfigured(): boolean {
  const cfg = getDefaultSharedConfig();
  return Boolean(isValidWebApiKey(cfg.apiKey) && cfg.projectId);
}

export async function resetFirebaseInstances(): Promise<void> {
  cachedAuth = null;
  cachedDb = null;
  cachedKeySignature = '';
  const apps = getApps();
  for (const app of apps) {
    await deleteApp(app).catch(() => {});
  }
  cachedApp = null;
}

let testedSignature = '';

async function testConnection(db: Firestore): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function getFirebaseClients(): {app: FirebaseApp; auth: Auth; db: Firestore; config: FirebaseRuntimeConfig} | null {
  const config = getDefaultSharedConfig();
  if (!isValidWebApiKey(config.apiKey)) {
    return null;
  }

  const sig = `${config.apiKey}:${config.appId}:${config.projectId}:${config.databaseId}`;
  if (cachedApp && cachedAuth && cachedDb && cachedKeySignature === sig) {
    return {app: cachedApp, auth: cachedAuth, db: cachedDb, config};
  }

  const existing = getApps()[0];
  const app =
    existing && cachedKeySignature === sig
      ? existing
      : initializeApp(
          {
            apiKey: config.apiKey,
            authDomain: config.authDomain,
            projectId: config.projectId,
            storageBucket: config.storageBucket,
            messagingSenderId: config.messagingSenderId,
            appId: config.appId || undefined,
          },
          existing ? `rasano_${Date.now()}` : undefined
        );

  const auth = getAuth(app);
  void setPersistence(auth, browserLocalPersistence).catch(() => {});

  // Named Firestore database shared with the Android client
  const db = getFirestore(app, config.databaseId || SHARED_DATABASE_ID);

  cachedApp = app;
  cachedAuth = auth;
  cachedDb = db;
  cachedKeySignature = sig;

  if (testedSignature !== sig) {
    testedSignature = sig;
    void testConnection(db);
  }

  return {app, auth, db, config};
}
