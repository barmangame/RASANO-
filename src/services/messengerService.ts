import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  ChatMessage,
  CrowdLexiconEntry,
  MediaRelayMeta,
  OrvexWirePayload,
  PublicProfile,
  RelayMessageDoc,
  UserProfile,
  WireMessageType,
} from '../types/rasano';
import {getFirebaseClients} from './firebaseClient';
import {idbGetMedia, idbSaveLexicon, idbSaveMedia, idbSaveMessage, idbSaveMessagesBatch} from './idb';
import {
  getCachedProfile,
  getCachedSearch,
  scheduleCoalescedWatermark,
  setCachedProfile,
  setCachedSearch,
} from './turboShield';
import {clampText, sanitizeFilename, validateUploadFile} from '../utils/security';
import {decodeWireBody, encodeWireBody, generateMsgId} from './wireProtocol';

const CHUNK_CHAR_SIZE = 280_000; // ~210KB raw bytes per Firestore doc (safely < 1MiB)

export const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

function toEpochMs(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as {toMillis: unknown}).toMillis === 'function') {
    return (val as {toMillis: () => number}).toMillis();
  }
  return Date.now();
}

function requireClients() {
  const clients = getFirebaseClients();
  if (!clients) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }
  return clients;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const clients = getFirebaseClients();
  const currentUser = clients?.auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  const serialized = JSON.stringify(errInfo);
  console.error('Firestore Error: ', serialized);
  throw new Error(serialized);
}

function hashAsciiId(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export async function signInEmail(email: string, password: string): Promise<User> {
  const {auth} = requireClients();
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signInGoogle(): Promise<User> {
  const {auth} = requireClients();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function resetPassword(email: string): Promise<void> {
  const {auth} = requireClients();
  await sendPasswordResetEmail(auth, email.trim());
}

export async function logoutUser(): Promise<void> {
  mirroredSentIds.clear();
  const {auth} = requireClients();
  await signOut(auth);
}

export async function registerWithEmail(params: {
  email: string;
  password: string;
  displayName: string;
  username: string;
  bio?: string;
}): Promise<UserProfile> {
  const {auth, db} = requireClients();
  const usernameLower = normalizeUsername(params.username);
  if (!USERNAME_REGEX.test(usernameLower)) {
    throw new Error('INVALID_USERNAME');
  }

  const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
  const user = cred.user;
  const displayName = clampText(params.displayName.trim() || usernameLower, 100);
  await updateProfile(user, {displayName});

  const now = Date.now();
  const profile: UserProfile = {
    uid: user.uid,
    email: clampText(user.email || params.email.trim(), 254),
    displayName,
    username: usernameLower,
    bio: clampText((params.bio || '').trim(), 300),
    readWatermarks: {},
    twoFactorMethod: 'none',
    twoFactorPinHash: '',
    twoFactorHint: '',
    createdAt: now,
    updatedAt: now,
  };

  try {
    await claimUsernameAndCreateProfile(db, profile);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'USERNAME_TAKEN') {
      await user.delete().catch(() => {});
    }
    throw err;
  }
  return profile;
}

export async function claimUsernameAndCreateProfile(db: Firestore, profile: UserProfile): Promise<void> {
  const usernameLower = normalizeUsername(profile.username);
  if (!USERNAME_REGEX.test(usernameLower)) {
    throw new Error('INVALID_USERNAME');
  }

  const safeDisplayName = clampText(profile.displayName.trim() || usernameLower, 100);
  const safeBio = clampText((profile.bio || '').trim(), 300);
  const safeEmail = clampText((profile.email || '').trim(), 254);
  const safeHint = clampText((profile.twoFactorHint || '').trim(), 140);

  try {
    await runTransaction(db, async (tx) => {
      const unameRef = doc(db, 'usernames', usernameLower);
      const userRef = doc(db, 'users', profile.uid);
      const pubRef = doc(db, 'public_profiles', profile.uid);

      const [unameSnap, userSnap, pubSnap] = await Promise.all([
        tx.get(unameRef),
        tx.get(userRef),
        tx.get(pubRef),
      ]);

      if (unameSnap.exists() && unameSnap.data()?.ownerUid !== profile.uid) {
        throw new Error('USERNAME_TAKEN');
      }

      const existingUserCreatedAt = userSnap.exists() ? userSnap.data()?.createdAt : undefined;
      const existingPubCreatedAt = pubSnap.exists() ? pubSnap.data()?.createdAt : undefined;

      tx.set(unameRef, {
        ownerUid: profile.uid,
        updatedAt: profile.updatedAt,
      });

      tx.set(
        userRef,
        {
          uid: profile.uid,
          email: safeEmail,
          displayName: safeDisplayName,
          username: usernameLower,
          bio: safeBio,
          readWatermarks: profile.readWatermarks || {},
          twoFactorMethod: profile.twoFactorMethod || 'none',
          twoFactorPinHash: profile.twoFactorPinHash || '',
          twoFactorHint: safeHint,
          createdAt: existingUserCreatedAt ?? profile.createdAt,
          updatedAt: profile.updatedAt,
        },
        {merge: true}
      );

      tx.set(
        pubRef,
        {
          uid: profile.uid,
          displayName: safeDisplayName,
          username: usernameLower,
          bio: safeBio,
          createdAt: existingPubCreatedAt ?? profile.createdAt,
          updatedAt: profile.updatedAt,
        },
        {merge: true}
      );
    });
  } catch (err) {
    if (err instanceof Error && (err.message === 'USERNAME_TAKEN' || err.message === 'INVALID_USERNAME')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${profile.uid}`);
  }
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const {db} = requireClients();
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: d.uid || uid,
      email: d.email || '',
      displayName: d.displayName || '',
      username: d.username || '',
      bio: d.bio || '',
      readWatermarks: d.readWatermarks || {},
      twoFactorMethod: d.twoFactorMethod || 'none',
      twoFactorPinHash: d.twoFactorPinHash || '',
      twoFactorHint: d.twoFactorHint || '',
      createdAt: toEpochMs(d.createdAt),
      updatedAt: toEpochMs(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateUserProfileDetails(
  current: UserProfile,
  updates: {displayName: string; bio: string; username?: string; twoFactorHint?: string}
): Promise<UserProfile> {
  const {db} = requireClients();
  const now = Date.now();
  const nextUsername = updates.username ? normalizeUsername(updates.username) : current.username;

  if (nextUsername && !USERNAME_REGEX.test(nextUsername)) {
    throw new Error('INVALID_USERNAME');
  }

  const safeDisplayName = clampText(updates.displayName.trim() || nextUsername, 100);
  const safeBio = clampText(updates.bio.trim(), 300);
  const safeHint = clampText((updates.twoFactorHint ?? current.twoFactorHint ?? '').trim(), 140);

  try {
    await runTransaction(db, async (tx) => {
      const pubRef = doc(db, 'public_profiles', current.uid);
      const pubSnap = await tx.get(pubRef);
      const existingPubCreatedAt = pubSnap.exists() ? pubSnap.data()?.createdAt : undefined;

      if (nextUsername && nextUsername !== current.username) {
        const newUnameRef = doc(db, 'usernames', nextUsername);
        const newSnap = await tx.get(newUnameRef);
        if (newSnap.exists() && newSnap.data()?.ownerUid !== current.uid) {
          throw new Error('USERNAME_TAKEN');
        }
        if (current.username) {
          tx.delete(doc(db, 'usernames', current.username));
        }
        tx.set(newUnameRef, {ownerUid: current.uid, updatedAt: now});
      }

      tx.set(
        doc(db, 'users', current.uid),
        {
          displayName: safeDisplayName,
          bio: safeBio,
          username: nextUsername,
          twoFactorHint: safeHint,
          updatedAt: now,
        },
        {merge: true}
      );

      tx.set(
        pubRef,
        {
          uid: current.uid,
          displayName: safeDisplayName,
          bio: safeBio,
          username: nextUsername,
          createdAt: existingPubCreatedAt ?? current.createdAt,
          updatedAt: now,
        },
        {merge: true}
      );
    });
  } catch (err) {
    if (err instanceof Error && (err.message === 'USERNAME_TAKEN' || err.message === 'INVALID_USERNAME')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${current.uid}`);
  }

  return {
    ...current,
    displayName: safeDisplayName,
    bio: safeBio,
    username: nextUsername,
    twoFactorHint: safeHint,
    updatedAt: now,
  };
}

export async function searchUsersByUsername(rawQuery: string): Promise<PublicProfile[]> {
  const {db} = requireClients();
  const qRaw = rawQuery.trim().replace(/^@+/, '');
  const qLower = qRaw.toLowerCase();
  if (!qRaw) return [];

  const cached = getCachedSearch(qRaw);
  if (cached) return cached;

  const results = new Map<string, PublicProfile>();

  const addProfileDoc = (docId: string, d: Record<string, unknown>) => {
    const uid = String(d.uid || docId);
    if (!results.has(uid)) {
      results.set(uid, {
        uid,
        displayName: String(d.displayName || d.username || uid),
        username: String(d.username || ''),
        bio: String(d.bio || ''),
        createdAt: toEpochMs(d.createdAt),
        updatedAt: toEpochMs(d.updatedAt),
      });
    }
  };

  // 1. Exact username lookup in /usernames/{lower} and /usernames/{raw} (covers mixed-case Android docs)
  const exactCandidates = Array.from(new Set([qLower, qRaw])).filter((s) => s.length >= 2);
  for (const candidate of exactCandidates) {
    try {
      const unameSnap = await getDoc(doc(db, 'usernames', candidate));
      if (unameSnap.exists()) {
        const ownerUid = unameSnap.data()?.ownerUid as string | undefined;
        if (ownerUid) {
          const profSnap = await getDoc(doc(db, 'public_profiles', ownerUid));
          if (profSnap.exists()) {
            addProfileDoc(profSnap.id, profSnap.data() as Record<string, unknown>);
          }
        }
      }
    } catch {
      // Continue with prefix & scan fallbacks
    }
  }

  // 2. Prefix queries on /public_profiles (username & displayName, both lowercase and raw casing)
  const fieldPairs: Array<[string, string]> = [];
  for (const val of exactCandidates) {
    fieldPairs.push(['username', val]);
    fieldPairs.push(['displayName', val]);
  }
  await Promise.all(
    fieldPairs.map(async ([field, val]) => {
      try {
        const qRef = query(
          collection(db, 'public_profiles'),
          where(field, '>=', val),
          where(field, '<=', `${val}\uf8ff`),
          limit(15)
        );
        const snap = await getDocs(qRef);
        snap.forEach((docSnap) => {
          addProfileDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        });
      } catch {
        // Ignore index/rules errors for optional range queries
      }
    })
  );

  // 3. Case-insensitive fallback scan over recent public_profiles so mixed-case IDs like "sync_AEk" always appear
  try {
    const scanSnap = await getDocs(query(collection(db, 'public_profiles'), limit(60)));
    scanSnap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const uname = String(d.username || '').toLowerCase();
      const dname = String(d.displayName || '').toLowerCase();
      const uidStr = String(d.uid || docSnap.id).toLowerCase();
      if (uname.includes(qLower) || dname.includes(qLower) || uidStr.includes(qLower)) {
        addProfileDoc(docSnap.id, d);
      }
    });
  } catch {
    // Ignore scan failure if rules disallow listing
  }

  const list = Array.from(results.values());
  setCachedSearch(qRaw, list);
  return list;
}

export async function getPublicProfile(uid: string): Promise<PublicProfile | null> {
  const cached = getCachedProfile(uid);
  if (cached.hit) return cached.value;

  const {db} = requireClients();
  const path = `public_profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'public_profiles', uid));
    if (!snap.exists()) {
      setCachedProfile(uid, null);
      return null;
    }
    const d = snap.data();
    const profile: PublicProfile = {
      uid: d.uid || uid,
      displayName: d.displayName || d.username || uid,
      username: d.username || '',
      bio: d.bio || '',
      createdAt: toEpochMs(d.createdAt),
      updatedAt: toEpochMs(d.updatedAt),
    };
    setCachedProfile(uid, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function mapRawRecordToChatMessage(
  docId: string,
  data: Record<string, unknown>,
  currentUid: string
): ChatMessage {
  const rawBody = String(
    data.body ?? data.rawBody ?? data.text ?? data.content ?? data.message ?? ''
  );
  const rawMsgId = String(data.msgId ?? data.id ?? docId);
  const decoded = decodeWireBody(rawBody, rawMsgId);

  const rawSender = data.senderId ?? data.fromUid ?? data.from ?? data.authorId;
  const rawRecipient = data.recipientId ?? data.toUid ?? data.to;
  const rawPeer = data.peerId ?? data.peerUid;
  const isExplicitOutgoing =
    data.isMe === true ||
    data.outgoing === true ||
    data.direction === 'out' ||
    data.isOutgoing === true;

  const senderId =
    rawSender !== undefined && rawSender !== ''
      ? String(rawSender)
      : isExplicitOutgoing
      ? currentUid
      : rawPeer
      ? String(rawPeer)
      : currentUid;

  const recipientId =
    rawRecipient !== undefined && rawRecipient !== ''
      ? String(rawRecipient)
      : isExplicitOutgoing && rawPeer
      ? String(rawPeer)
      : currentUid;

  const rawSentAt =
    data.sentAt ?? data.timestamp ?? data.createdAt ?? data.sentAtMs ?? data.time ?? data.updatedAt;

  let chatType: 'saved' | 'direct' | 'group' = 'direct';
  let chatId = '';

  const groupId = decoded.grpId || data.grpId || data.groupId;
  if (groupId) {
    chatType = 'group';
    chatId = String(groupId);
  } else if (senderId === currentUid && recipientId === currentUid) {
    chatType = 'saved';
    chatId = currentUid;
  } else {
    chatType = 'direct';
    chatId = senderId === currentUid ? recipientId : senderId;
  }

  return {
    id: decoded.msgId || docId,
    chatId,
    chatType,
    senderId,
    recipientId,
    senderDisplayName: String(data.senderDisplayName || data.peerName || ''),
    senderUsername: String(data.senderUsername || data.peerUsername || ''),
    type: decoded.t,
    text: decoded.text ?? '',
    rawBody,
    sentAt: toEpochMs(rawSentAt),
    editedAt: data.editedAt ? toEpochMs(data.editedAt) : undefined,
    deleted: Boolean(data.deleted),
    replyId: decoded.replyId,
    replyText: decoded.replyText,
    fwdFrom: decoded.fwdFrom,
    fileId: decoded.fileId,
    fileName: decoded.fileName,
    mimeType: typeof data.mimeType === 'string' ? data.mimeType : undefined,
    grpId: decoded.grpId || (typeof data.groupId === 'string' ? data.groupId : undefined),
    grpName: decoded.grpName || (typeof data.groupName === 'string' ? data.groupName : undefined),
    grpMembers:
      decoded.grpMembers ||
      (Array.isArray(data.groupMembers) ? (data.groupMembers as string[]) : undefined),
    grpAdmin: decoded.grpAdmin || (typeof data.groupAdmin === 'string' ? data.groupAdmin : undefined),
    status: 'synced',
  };
}

function reportListenerError(
  error: unknown,
  operationType: OperationType,
  path: string,
  onError?: (err: Error) => void
): void {
  try {
    handleFirestoreError(error, operationType, path);
  } catch (wrapped) {
    if (onError) {
      onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    } else {
      throw wrapped;
    }
  }
}

/**
 * Subscribe to incoming /relay_messages where recipientId == currentUid.
 * Saves received messages to IndexedDB & /users/{uid}/vault_messages/{msgId},
 * then deletes processed relay docs from /relay_messages.
 */
export function subscribeRelayMessages(
  currentUid: string,
  onMessagesReceived: (msgs: ChatMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const {db} = requireClients();
  const q = query(collection(db, 'relay_messages'), where('recipientId', '==', currentUid), limit(100));

  return onSnapshot(
    q,
    async (snapshot) => {
      const received: ChatMessage[] = [];
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data() as RelayMessageDoc & Record<string, unknown>;
        const msg = mapRawRecordToChatMessage(docSnap.id, data, currentUid);
        received.push(msg);

        try {
          await idbSaveMessage(msg);
          const vaultPath = `users/${currentUid}/vault_messages/${msg.id}`;
          try {
            await setDoc(
              doc(db, 'users', currentUid, 'vault_messages', msg.id),
              {
                id: msg.id,
                senderId: msg.senderId,
                recipientId: msg.recipientId,
                senderDisplayName: clampText(msg.senderDisplayName, 120),
                senderUsername: clampText(msg.senderUsername, 60),
                body: clampText(msg.rawBody, 32768),
                sentAt: msg.sentAt,
                editedAt: msg.editedAt ?? null,
                deleted: Boolean(msg.deleted),
                groupId: msg.grpId ?? null,
                groupName: msg.grpName ? clampText(msg.grpName, 120) : null,
                groupMembers: msg.grpMembers ? msg.grpMembers.slice(0, 100) : null,
                groupAdmin: msg.grpAdmin ?? null,
                updatedAt: Date.now(),
              },
              {merge: true}
            );
          } catch (vaultErr) {
            handleFirestoreError(vaultErr, OperationType.WRITE, vaultPath);
          }

          try {
            await deleteDoc(doc(db, 'relay_messages', docSnap.id));
          } catch (delErr) {
            handleFirestoreError(delErr, OperationType.DELETE, `relay_messages/${docSnap.id}`);
          }
        } catch (err) {
          console.error('Relay message processing error:', err);
        }
      }

      if (received.length > 0) {
        onMessagesReceived(received);
      }
    },
    (err) => {
      reportListenerError(err, OperationType.LIST, 'relay_messages', onError);
    }
  );
}

const mirroredSentIds = new Set<string>();

/**
 * Subscribe to outgoing /relay_messages where senderId == currentUid.
 * This ensures messages sent from the Android phone to another user/group appear
 * on the web client immediately AND get mirrored into your own vault_messages
 * WITHOUT deleting the relay doc (so the recipient's phone still receives it).
 */
export function subscribeSentRelayMessages(
  currentUid: string,
  onMessagesSent: (msgs: ChatMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const {db} = requireClients();
  const q = query(collection(db, 'relay_messages'), where('senderId', '==', currentUid), limit(100));

  return onSnapshot(
    q,
    async (snapshot) => {
      const outgoing: ChatMessage[] = [];
      const seenIds = new Set<string>();

      for (const docSnap of snapshot.docs) {
        const data = docSnap.data() as RelayMessageDoc & Record<string, unknown>;
        const msg = mapRawRecordToChatMessage(docSnap.id, data, currentUid);
        if (seenIds.has(msg.id)) continue;
        seenIds.add(msg.id);
        outgoing.push(msg);

        // Do NOT delete relay doc here (recipient still needs it!)
        // Mirror into local IDB and owner's vault_messages once per message ID
        if (!mirroredSentIds.has(msg.id)) {
          mirroredSentIds.add(msg.id);
          try {
            await idbSaveMessage(msg);
            // Skip Saved Messages double-write since subscribeRelayMessages handles recipientId == currentUid
            if (msg.recipientId !== currentUid) {
              await setDoc(
                doc(db, 'users', currentUid, 'vault_messages', msg.id),
                {
                  id: msg.id,
                  senderId: msg.senderId,
                  recipientId: msg.recipientId,
                  senderDisplayName: clampText(msg.senderDisplayName, 120),
                  senderUsername: clampText(msg.senderUsername, 60),
                  body: clampText(msg.rawBody, 32768),
                  sentAt: msg.sentAt,
                  editedAt: msg.editedAt ?? null,
                  deleted: Boolean(msg.deleted),
                  groupId: msg.grpId ?? null,
                  groupName: msg.grpName ? clampText(msg.grpName, 120) : null,
                  groupMembers: msg.grpMembers ? msg.grpMembers.slice(0, 100) : null,
                  groupAdmin: msg.grpAdmin ?? null,
                  updatedAt: Date.now(),
                },
                {merge: true}
              );
            }
          } catch (err) {
            mirroredSentIds.delete(msg.id);
            console.error('Sent relay mirror error:', err);
          }
        }
      }

      if (outgoing.length > 0) {
        onMessagesSent(outgoing);
      }
    },
    (err) => {
      reportListenerError(err, OperationType.LIST, 'relay_messages', onError);
    }
  );
}

/**
 * Subscribe to /users/{uid}/vault_messages for cross-device sync with Android.
 * Deliberately avoids Firestore orderBy('sentAt') so documents with missing or
 * differently-named timestamp fields written by older/mobile builds are never dropped.
 */
export function subscribeVaultMessages(
  currentUid: string,
  onVaultSync: (msgs: ChatMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const {db} = requireClients();
  const vaultCollectionPath = `users/${currentUid}/vault_messages`;
  const q = query(collection(db, 'users', currentUid, 'vault_messages'), limit(500));

  return onSnapshot(
    q,
    async (snapshot) => {
      const msgs: ChatMessage[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        const msg = mapRawRecordToChatMessage(docSnap.id, data, currentUid);
        mirroredSentIds.add(msg.id);
        msgs.push(msg);
      });
      msgs.sort((a, b) => a.sentAt - b.sentAt);
      await idbSaveMessagesBatch(msgs);
      onVaultSync(msgs);
    },
    (err) => {
      reportListenerError(err, OperationType.LIST, vaultCollectionPath, onError);
    }
  );
}

/**
 * Sends a message (Saved, Direct, or Group) via Orvex wire protocol + vault_messages + relay_messages.
 */
export async function sendChatMessage(params: {
  sender: UserProfile;
  chatType: 'saved' | 'direct' | 'group';
  chatId: string;
  recipientId: string;
  text: string;
  type?: WireMessageType;
  replyId?: string;
  replyText?: string;
  fwdFrom?: string;
  fileId?: string;
  fileName?: string;
  mimeType?: string;
  grpId?: string;
  grpName?: string;
  grpMembers?: string[];
  grpAdmin?: string;
}): Promise<ChatMessage> {
  const {db} = requireClients();
  const msgId = generateMsgId();
  const sentAt = Date.now();
  const msgType: WireMessageType = params.type || 'text';

  const safeText = clampText(params.text, 8000);
  const safeSenderDisplay = clampText(params.sender.displayName, 120);
  const safeSenderUsername = clampText(params.sender.username, 60);
  const safeGrpName = params.grpName ? clampText(params.grpName, 120) : undefined;
  const safeGrpMembers = params.grpMembers ? params.grpMembers.slice(0, 100) : undefined;

  const wirePayload: OrvexWirePayload = {
    t: msgType,
    msgId,
    text: safeText,
    replyId: params.replyId,
    replyText: params.replyText ? clampText(params.replyText, 240) : undefined,
    fwdFrom: params.fwdFrom,
    fileId: params.fileId,
    fileName: params.fileName ? sanitizeFilename(params.fileName) : undefined,
    grpId: params.grpId,
    grpName: safeGrpName,
    grpMembers: safeGrpMembers,
    grpAdmin: params.grpAdmin,
  };

  const rawBody = clampText(encodeWireBody(wirePayload), 32768);

  const localMsg: ChatMessage = {
    id: msgId,
    chatId: params.chatId,
    chatType: params.chatType,
    senderId: params.sender.uid,
    recipientId: params.recipientId,
    senderDisplayName: safeSenderDisplay,
    senderUsername: safeSenderUsername,
    type: msgType,
    text: safeText,
    rawBody,
    sentAt,
    replyId: params.replyId,
    replyText: params.replyText,
    fwdFrom: params.fwdFrom,
    fileId: params.fileId,
    fileName: params.fileName,
    mimeType: params.mimeType,
    grpId: params.grpId,
    grpName: safeGrpName,
    grpMembers: safeGrpMembers,
    grpAdmin: params.grpAdmin,
    status: 'sending',
  };

  await idbSaveMessage(localMsg);

  // Save in sender's vault_messages
  const vaultPath = `users/${params.sender.uid}/vault_messages/${msgId}`;
  try {
    await setDoc(doc(db, 'users', params.sender.uid, 'vault_messages', msgId), {
      id: msgId,
      senderId: params.sender.uid,
      recipientId: params.recipientId,
      senderDisplayName: safeSenderDisplay,
      senderUsername: safeSenderUsername,
      body: rawBody,
      sentAt,
      mimeType: params.mimeType ? clampText(params.mimeType, 128) : null,
      groupId: params.grpId ?? null,
      groupName: safeGrpName ?? null,
      groupMembers: safeGrpMembers ?? null,
      groupAdmin: params.grpAdmin ?? null,
      deleted: false,
      updatedAt: sentAt,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, vaultPath);
  }

  // Deliver to recipient(s) via /relay_messages
  if (params.chatType === 'direct' && params.recipientId !== params.sender.uid) {
    try {
      await setDoc(doc(db, 'relay_messages', msgId), {
        senderId: params.sender.uid,
        recipientId: params.recipientId,
        senderDisplayName: safeSenderDisplay,
        senderUsername: safeSenderUsername,
        body: rawBody,
        sentAt,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `relay_messages/${msgId}`);
    }
  } else if (params.chatType === 'group' && safeGrpMembers && safeGrpMembers.length > 0) {
    try {
      const batch = writeBatch(db);
      for (const memberUid of safeGrpMembers) {
        if (memberUid === params.sender.uid) continue;
        const relayDocId = `${msgId}_${memberUid}`;
        batch.set(doc(db, 'relay_messages', relayDocId), {
          senderId: params.sender.uid,
          recipientId: memberUid,
          senderDisplayName: safeSenderDisplay,
          senderUsername: safeSenderUsername,
          body: rawBody,
          sentAt,
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'relay_messages');
    }
  }

  localMsg.status = 'synced';
  await idbSaveMessage(localMsg);
  return localMsg;
}

export async function editVaultMessage(currentUid: string, message: ChatMessage, newText: string): Promise<ChatMessage> {
  const {db} = requireClients();
  const safeText = clampText(newText, 8000);
  const editedAt = Date.now();
  const updatedWire = clampText(
    encodeWireBody({
      t: message.type,
      msgId: message.id,
      text: safeText,
      replyId: message.replyId,
      replyText: message.replyText,
      fwdFrom: message.fwdFrom,
      fileId: message.fileId,
      fileName: message.fileName,
      grpId: message.grpId,
      grpName: message.grpName,
      grpMembers: message.grpMembers,
      grpAdmin: message.grpAdmin,
    }),
    32768
  );

  const updated: ChatMessage = {
    ...message,
    text: safeText,
    rawBody: updatedWire,
    editedAt,
  };

  await idbSaveMessage(updated);
  const vaultPath = `users/${currentUid}/vault_messages/${message.id}`;
  try {
    await updateDoc(doc(db, 'users', currentUid, 'vault_messages', message.id), {
      body: updatedWire,
      editedAt,
      updatedAt: editedAt,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, vaultPath);
  }

  return updated;
}

export async function deleteVaultMessage(currentUid: string, message: ChatMessage): Promise<ChatMessage> {
  const {db} = requireClients();
  const now = Date.now();
  const updated: ChatMessage = {
    ...message,
    deleted: true,
    text: '',
    editedAt: now,
  };

  await idbSaveMessage(updated);
  const vaultPath = `users/${currentUid}/vault_messages/${message.id}`;
  try {
    await updateDoc(doc(db, 'users', currentUid, 'vault_messages', message.id), {
      deleted: true,
      body: '',
      updatedAt: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, vaultPath);
  }

  return updated;
}

/**
 * Uploads a file as chunked base64 into /media_relay/{fileId} and /media_relay/{fileId}/chunks/{chunkIndex}.
 */
export async function uploadMediaChunked(
  uploaderId: string,
  file: File
): Promise<{fileId: string; fileName: string; mimeType: string; totalSize: number; wireType: WireMessageType}> {
  const validation = validateUploadFile(file);
  if (!validation.ok) {
    throw new Error(validation.code);
  }
  const safeFileName = sanitizeFilename(file.name);
  const {db} = requireClients();
  const fileId = `media_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const mimeType = clampText(file.type || 'application/octet-stream', 128);

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += CHUNK_CHAR_SIZE) {
    chunks.push(base64.slice(i, i + CHUNK_CHAR_SIZE));
  }
  if (chunks.length === 0) chunks.push('');

  const meta: MediaRelayMeta = {
    uploaderId,
    mimeType,
    totalSize: file.size,
    chunkCount: chunks.length,
    createdAt: Date.now(),
  };

  try {
    await setDoc(doc(db, 'media_relay', fileId), meta);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `media_relay/${fileId}`);
  }

  for (let idx = 0; idx < chunks.length; idx++) {
    try {
      await setDoc(doc(db, 'media_relay', fileId, 'chunks', String(idx)), {
        index: idx,
        dataB64: chunks[idx],
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `media_relay/${fileId}/chunks/${idx}`);
    }
  }

  // Cache locally in IndexedDB immediately
  await idbSaveMedia(fileId, mimeType, dataUrl);

  let wireType: WireMessageType = 'file';
  if (mimeType === 'image/gif') wireType = 'gif';
  else if (mimeType.startsWith('image/')) wireType = 'photo';
  else if (mimeType.startsWith('video/')) wireType = 'video';

  return {
    fileId,
    fileName: safeFileName,
    mimeType,
    totalSize: file.size,
    wireType,
  };
}

/**
 * Downloads a chunked file from /media_relay/{fileId}, caches in IndexedDB, and returns a data URL.
 */
export async function downloadMediaChunked(fileId: string): Promise<{dataUrl: string; mimeType: string} | null> {
  const cached = await idbGetMedia(fileId);
  if (cached) {
    return {dataUrl: cached.dataUrl, mimeType: cached.mimeType};
  }

  const {db} = requireClients();
  let metaSnap;
  try {
    metaSnap = await getDoc(doc(db, 'media_relay', fileId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `media_relay/${fileId}`);
  }
  if (!metaSnap.exists()) return null;

  const meta = metaSnap.data() as MediaRelayMeta;
  let chunksSnap;
  try {
    chunksSnap = await getDocs(query(collection(db, 'media_relay', fileId, 'chunks'), limit(100)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `media_relay/${fileId}/chunks`);
  }

  const ordered: {index: number; dataB64: string}[] = [];
  chunksSnap.forEach((c) => {
    const d = c.data();
    ordered.push({
      index: typeof d.index === 'number' ? d.index : Number(c.id),
      dataB64: String(d.dataB64 || ''),
    });
  });

  ordered.sort((a, b) => a.index - b.index);
  const fullB64 = ordered.map((o) => o.dataB64).join('');
  const mimeType = meta.mimeType || 'application/octet-stream';
  const dataUrl = `data:${mimeType};base64,${fullB64}`;

  await idbSaveMedia(fileId, mimeType, dataUrl);
  return {dataUrl, mimeType};
}

/**
 * Subscribe to /crowd_lexicon for ATLAS AI vocabulary sync.
 */
export function subscribeCrowdLexicon(
  onUpdate: (entries: CrowdLexiconEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const {db} = requireClients();
  const q = query(collection(db, 'crowd_lexicon'), where('weight', '>=', 0), limit(120));

  return onSnapshot(
    q,
    async (snapshot) => {
      const entries: CrowdLexiconEntry[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        entries.push({
          id: docSnap.id,
          authorUid: String(d.authorUid || ''),
          word: String(d.word || ''),
          weight: Number(d.weight ?? 1),
          updatedAt: toEpochMs(d.updatedAt),
        });
      });
      entries.sort((a, b) => b.weight - a.weight || b.updatedAt - a.updatedAt);
      await idbSaveLexicon(entries);
      onUpdate(entries);
    },
    (err) => {
      reportListenerError(err, OperationType.LIST, 'crowd_lexicon', onError);
    }
  );
}

export async function addCrowdLexiconWord(authorUid: string, word: string, weight: number): Promise<void> {
  const {db} = requireClients();
  const cleanWord = clampText(word.trim(), 80);
  if (!cleanWord) return;
  const asciiSlug = cleanWord
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  const hash = hashAsciiId(cleanWord.toLowerCase());
  const entryId = `${authorUid}_${asciiSlug ? `${asciiSlug}_` : ''}${hash}`.slice(0, 100);
  const safeWeight = Number.isFinite(weight) ? Math.min(100000, Math.max(0, weight)) : 1;

  try {
    await setDoc(
      doc(db, 'crowd_lexicon', entryId),
      {
        authorUid,
        word: cleanWord,
        weight: safeWeight,
        updatedAt: Date.now(),
      },
      {merge: true}
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `crowd_lexicon/${entryId}`);
  }
}

export async function updateReadWatermark(uid: string, chatId: string, timestamp: number): Promise<void> {
  scheduleCoalescedWatermark(uid, chatId, timestamp, async (ts) => {
    const {db} = requireClients();
    try {
      await updateDoc(doc(db, 'users', uid), {
        [`readWatermarks.${chatId}`]: ts,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      } catch {
        // Keep background watermark coalescer non-blocking after logging FirestoreErrorInfo
      }
    }
  });
}
