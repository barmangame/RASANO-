import React, {useEffect, useState} from 'react';
import type {User} from 'firebase/auth';
import {Forward, Plus, Search, Users, X} from 'lucide-react';
import {getT} from '../i18n/translations';
import {getFirebaseClients} from '../services/firebaseClient';
import {
  claimUsernameAndCreateProfile,
  normalizeUsername,
  searchUsersByUsername,
  USERNAME_REGEX,
} from '../services/messengerService';
import type {ChatMessage, ChatThread, Language, PublicProfile, UserProfile} from '../types/rasano';
import {Avatar, RasanoLogo} from './UI';

/* ---------- ForwardModal ---------- */

interface ForwardModalProps {
  lang: Language;
  currentUser: UserProfile;
  message: ChatMessage;
  threads: ChatThread[];
  onForwardTo: (target: ChatThread) => Promise<void>;
  onClose: () => void;
}

export const ForwardModal: React.FC<ForwardModalProps> = ({
  lang,
  currentUser,
  message,
  threads,
  onForwardTo,
  onClose,
}) => {
  const t = getT(lang);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const savedTarget: ChatThread = threads.find((th) => th.chatType === 'saved') || {
    chatId: currentUser.uid,
    chatType: 'saved',
    title: t.savedMessages,
    lastMessageText: '',
    lastMessageAt: 0,
    unreadCount: 0,
  };

  const targets = [savedTarget, ...threads.filter((th) => th.chatType !== 'saved')];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#17212b] p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Forward className="w-5 h-5 text-[#3390ec]" />
            <h3 className="text-[16px] font-bold text-slate-900 dark:text-white">
              {t.forwardToTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-500 dark:text-[#7f91a4] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            aria-label={t.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mb-3 rounded-xl bg-slate-100 dark:bg-[#0e1621] px-3 py-2 text-xs text-slate-600 dark:text-[#9cb0c5] truncate">
          {message.text || message.fileName}
        </p>

        <div className="max-h-72 overflow-y-auto -mx-2 px-2 space-y-0.5">
          {targets.map((th) => (
            <button
              key={th.chatId}
              type="button"
              onClick={() => void onForwardTo(th)}
              className="w-full flex items-center gap-3 py-2 px-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-[#202b36] transition text-start cursor-pointer"
            >
              <Avatar
                seed={th.chatId}
                name={th.chatType === 'saved' ? t.savedMessages : th.title}
                type={th.chatType}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-slate-900 dark:text-white truncate">
                  {th.chatType === 'saved' ? t.savedMessages : th.title}
                </div>
                {th.username && (
                  <div
                    className="text-xs text-slate-500 dark:text-[#7f91a4] font-mono-tabular text-start"
                    dir="ltr"
                  >
                    @{th.username}
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ---------- NewGroupModal ---------- */

interface NewGroupModalProps {
  lang: Language;
  currentUser: UserProfile;
  onClose: () => void;
  onCreateGroup: (groupName: string, members: PublicProfile[]) => Promise<void>;
}

export const NewGroupModal: React.FC<NewGroupModalProps> = ({
  lang,
  currentUser,
  onClose,
  onCreateGroup,
}) => {
  const t = getT(lang);
  const [groupName, setGroupName] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PublicProfile[]>([]);
  const [selected, setSelected] = useState<PublicProfile[]>([]);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSearch = async (val: string) => {
    setQuery(val);
    const raw = val.trim().replace(/^@+/, '');
    if (raw.length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    try {
      const found = await searchUsersByUsername(raw);
      setResults(
        found.filter((u) => u.uid !== currentUser.uid && !selected.some((s) => s.uid === u.uid))
      );
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const addMember = (u: PublicProfile) => {
    setSelected((prev) => [...prev, u]);
    setResults((prev) => prev.filter((r) => r.uid !== u.uid));
    setQuery('');
  };

  const removeMember = (uid: string) => {
    setSelected((prev) => prev.filter((m) => m.uid !== uid));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim() || selected.length === 0 || busy) return;
    setBusy(true);
    try {
      await onCreateGroup(groupName.trim(), selected);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#17212b] p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-[#3390ec]/15 text-[#3390ec] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <h3 className="text-[16px] font-bold text-slate-900 dark:text-white">
              {t.createGroupTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-500 dark:text-[#7f91a4] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            aria-label={t.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
              {t.groupName}
            </label>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
              placeholder={lang === 'fa' ? 'مثلاً: تیم پروژه' : 'e.g. Project Team'}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
              {t.addMemberByUsername}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-[#6c7883] absolute top-3 start-3.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => void handleSearch(e.target.value)}
                className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] ps-10 pe-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
                placeholder="@username"
              />
            </div>

            {searching && (
              <p className="mt-2 text-xs text-slate-400 dark:text-[#7f91a4]">{t.loading}</p>
            )}

            {!searching && results.length > 0 && (
              <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-black/[0.07] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                {results.map((u) => (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => addMember(u)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-[#202b36] transition cursor-pointer"
                  >
                    <Avatar seed={u.uid} name={u.displayName || u.username} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium text-slate-900 dark:text-white truncate">
                        {u.displayName}
                      </div>
                      <div
                        dir="ltr"
                        className="text-[11px] text-slate-500 dark:text-[#7f91a4] font-mono-tabular truncate text-start"
                      >
                        @{u.username}
                      </div>
                    </div>
                    <Plus className="w-4 h-4 text-[#3390ec] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {selected.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {selected.map((m) => (
                <button
                  key={m.uid}
                  type="button"
                  onClick={() => removeMember(m.uid)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#3390ec]/15 text-[#2277cc] dark:text-[#6ab3f3] ps-1 pe-2.5 py-0.5 text-xs font-medium cursor-pointer"
                >
                  <Avatar
                    seed={m.uid}
                    name={m.displayName || m.username}
                    size="sm"
                    className="!w-5 !h-5 !text-[10px]"
                  />
                  <span>@{m.username}</span>
                  <X className="w-3 h-3" />
                </button>
              ))}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !groupName.trim() || selected.length === 0}
            className="w-full min-h-[44px] rounded-xl bg-[#3390ec] hover:bg-[#2b7fd1] py-2.5 text-sm font-semibold text-white disabled:opacity-40 transition cursor-pointer"
          >
            {busy ? t.loading : t.createGroupBtn}
          </button>
        </form>
      </div>
    </div>
  );
};

/* ---------- UsernameClaimModal ---------- */

interface UsernameClaimModalProps {
  lang: Language;
  authUser: User;
  onClaimed: (profile: UserProfile) => void;
}

export const UsernameClaimModal: React.FC<UsernameClaimModalProps> = ({
  lang,
  authUser,
  onClaimed,
}) => {
  const t = getT(lang);
  const defaultSuggestion = normalizeUsername(
    (authUser.email?.split('@')[0] || 'user') + '_' + authUser.uid.slice(0, 4)
  ).slice(0, 24);

  const [displayName, setDisplayName] = useState(authUser.displayName || 'RASANO User');
  const [username, setUsername] = useState(defaultSuggestion);
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = normalizeUsername(username);
    if (!USERNAME_REGEX.test(clean)) {
      setError(
        lang === 'fa'
          ? 'نام کاربری باید بین ۳ تا ۳۰ کاراکتر (حروف کوچک انگلیسی، اعداد و _) باشد.'
          : 'Username must be 3–30 chars (lowercase a-z, 0-9, _).'
      );
      return;
    }

    const clients = getFirebaseClients();
    if (!clients) {
      setError(lang === 'fa' ? 'اتصال Firebase برقرار نیست.' : 'Firebase connection is unavailable.');
      return;
    }

    setBusy(true);
    try {
      const now = Date.now();
      const profile: UserProfile = {
        uid: authUser.uid,
        email: authUser.email || '',
        displayName: displayName.trim() || clean,
        username: clean,
        bio: bio.trim(),
        readWatermarks: {},
        twoFactorMethod: 'none',
        twoFactorPinHash: '',
        twoFactorHint: '',
        createdAt: now,
        updatedAt: now,
      };
      await claimUsernameAndCreateProfile(clients.db, profile);
      onClaimed(profile);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'USERNAME_TAKEN') {
        setError(lang === 'fa' ? 'این نام کاربری قبلاً ثبت شده است.' : 'Username is already taken.');
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#17212b] p-6 sm:p-7 shadow-2xl text-slate-900 dark:text-white">
        <div className="flex items-center gap-3 mb-5">
          <RasanoLogo size={42} className="rounded-xl shrink-0" />
          <div>
            <h2 className="text-[17px] font-bold">{t.completeUsernameTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-[#7f91a4] mt-0.5 leading-relaxed">
              {t.completeUsernameDesc}
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
              {t.displayName}
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
              {t.username}
            </label>
            <div className="relative">
              <span className="absolute top-2.5 start-3.5 text-slate-400 dark:text-[#6c7883] font-mono-tabular">
                @
              </span>
              <input
                type="text"
                required
                dir="ltr"
                value={username}
                onChange={(e) =>
                  setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                }
                className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] ps-8 pe-3.5 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#9cb0c5] mb-1">
              {t.bio}
            </label>
            <input
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-[#242f3d] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3390ec]"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-xl bg-[#3390ec] hover:bg-[#2b7fd1] py-2.5 text-sm font-semibold text-white disabled:opacity-50 transition cursor-pointer"
          >
            {busy ? t.loading : t.confirmUsername}
          </button>
        </form>
      </div>
    </div>
  );
};
