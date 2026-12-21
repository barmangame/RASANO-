export type Language = 'fa' | 'en';
export type ThemeMode = 'dark' | 'light';

export type WireMessageType = 'text' | 'photo' | 'video' | 'sticker' | 'gif' | 'file';

export interface OrvexWirePayload {
  t: WireMessageType;
  msgId: string;
  text?: string;
  replyId?: string;
  replyText?: string;
  fwdFrom?: string;
  fileId?: string;
  fileName?: string;
  grpId?: string;
  grpName?: string;
  grpMembers?: string[];
  grpAdmin?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  username: string;
  bio: string;
  readWatermarks?: Record<string, number>;
  twoFactorMethod?: string;
  twoFactorPinHash?: string;
  twoFactorHint?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  username: string;
  bio: string;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  chatId: string; // peerUid for 1:1, currentUid for Saved Messages, or grpId for Group
  chatType: 'saved' | 'direct' | 'group';
  senderId: string;
  recipientId: string;
  senderDisplayName: string;
  senderUsername: string;
  type: WireMessageType;
  text: string;
  rawBody: string;
  sentAt: number;
  editedAt?: number;
  deleted?: boolean;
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
  status?: 'sending' | 'sent' | 'synced';
}

export interface ChatThread {
  chatId: string;
  chatType: 'saved' | 'direct' | 'group';
  title: string;
  subtitle?: string;
  username?: string;
  peerUid?: string;
  grpId?: string;
  grpMembers?: string[];
  grpAdmin?: string;
  lastMessageText: string;
  lastMessageAt: number;
  unreadCount: number;
}

export interface RelayMessageDoc {
  senderId: string;
  recipientId: string;
  senderDisplayName: string;
  senderUsername: string;
  body: string;
  sentAt: number;
}

export interface MediaRelayMeta {
  uploaderId: string;
  mimeType: string;
  totalSize: number;
  chunkCount: number;
  createdAt: number;
}

export interface CrowdLexiconEntry {
  id: string;
  authorUid: string;
  word: string;
  weight: number;
  updatedAt: number;
}

export interface FirebaseRuntimeConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  databaseId: string;
}
