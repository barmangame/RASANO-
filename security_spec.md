# RASANO Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path under `/databases/{database}/documents` is explicitly denied (`allow read, write: if false`).
2. **PII Isolation**: `/users/{userId}` contains private PII (`email`, `readWatermarks`, `twoFactorPinHash`) and is strictly readable and writable only by the owner (`request.auth.uid == userId`), with `list` permanently disabled.
3. **Public Directory Separation**: `/public_profiles/{userId}` holds only non-PII discovery fields (`uid`, `displayName`, `username`, `bio`, timestamps) and can only be created or updated by its owner (`uid == request.auth.uid`).
4. **Atomic Handle Ownership**: `/usernames/{username}` maps a valid handle to `ownerUid == request.auth.uid`; updates and deletes require existing ownership.
5. **Private Vault Ownership**: `/users/{userId}/vault_messages/{messageId}` is strictly owner-scoped (`request.auth.uid == userId`) and checks parent `/users/{userId}` existence on writes.
6. **Participant-Scoped Relay**: `/relay_messages/{messageId}` can only be created by `senderId == request.auth.uid`, read/listed only where `senderId == request.auth.uid` or `recipientId == request.auth.uid`, and deleted only by a participant.
7. **Master Gate Media Chunks**: `/media_relay/{fileId}/chunks/{chunkIndex}` requires parent `/media_relay/{fileId}` existence for reads and verifies parent `uploaderId == request.auth.uid` via `get()` on chunk creation.
8. **Author-Owned Lexicon**: `/crowd_lexicon/{entryId}` entries can only be created, updated, or deleted by `authorUid == request.auth.uid`.

## 2. "Dirty Dozen" Adversarial Test Payloads
1. **Unauthenticated PII Read**: Unauthenticated `get` on `/users/alice` -> `PERMISSION_DENIED`.
2. **Cross-User PII Read**: Authenticated `bob` tries `get` on `/users/alice` -> `PERMISSION_DENIED`.
3. **PII Blanket List**: Authenticated `bob` tries `list` on `/users` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on User**: `alice` writes `{ uid: 'alice', displayName: 'A', username: 'alice', isAdmin: true }` to `/users/alice` -> `PERMISSION_DENIED`.
5. **Handle Hijack**: `bob` tries to overwrite or delete `/usernames/alice` (`ownerUid: 'alice'`) -> `PERMISSION_DENIED`.
6. **Sender Spoofing in Relay**: `bob` creates `/relay_messages/m1` with `senderId: 'alice'` -> `PERMISSION_DENIED`.
7. **Unauthorized Relay Snooping**: `charlie` tries `get` or `list` on `/relay_messages` belonging to `alice` -> `PERMISSION_DENIED`.
8. **Vault Intrusion**: `bob` reads or writes `/users/alice/vault_messages/m1` -> `PERMISSION_DENIED`.
9. **Immutable Timestamp Tampering**: `alice` updates `/users/alice` changing `createdAt` -> `PERMISSION_DENIED`.
10. **Orphaned / Foreign Media Chunk Upload**: `bob` writes `/media_relay/file1/chunks/0` when parent `uploaderId` is `'alice'` -> `PERMISSION_DENIED`.
11. **ID Poisoning / Oversized Payload**: `alice` writes `/relay_messages/` with a >128 char ID or >32KB `body` -> `PERMISSION_DENIED`.
12. **Crowd Lexicon Tampering**: `bob` updates or deletes `/crowd_lexicon/entry1` owned by `alice` -> `PERMISSION_DENIED`.
