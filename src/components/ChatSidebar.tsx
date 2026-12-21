import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Bookmark,
  Cpu,
  Globe,
  Menu,
  MessageSquarePlus,
  Moon,
  Search,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {getT} from '../i18n/translations';
import {searchUsersByUsername} from '../services/messengerService';
import type {ChatThread, Language, PublicProfile, ThemeMode, UserProfile} from '../types/rasano';
import {Avatar, RasanoLogo} from './UI';
import {YaldaPomegranate, YaldaWatermelon} from './YaldaDecor';

type ChatFolder = 'all' | 'direct' | 'group' | 'saved';

interface ChatSidebarProps {
  lang: Language;
  theme: ThemeMode;
  yaldaMode: boolean;
  currentUser: UserProfile;
  threads: ChatThread[];
  activeChatId: string | null;
  activeView: 'chat' | 'atlas' | 'settings';
  onSelectThread: (thread: ChatThread) => void;
  onStartDirectChat: (peer: PublicProfile) => void;
  onOpenNewGroup: () => void;
  onOpenAtlasLab: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onToggleYalda: () => void;
}

function readDraftsMap(uid: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(`rasano_drafts_${uid}`);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function formatThreadTime(ts: number, lang: Language): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  if (isSameDay) {
    return d.toLocaleTimeString(lang === 'fa' ? 'fa-IR' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return d.toLocaleDateString(lang === 'fa' ? 'fa-IR' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export const ChatSidebar: React.FC<ChatSidebarProps> = ({
  lang,
  theme,
  yaldaMode,
  currentUser,
  threads,
  activeChatId,
  activeView,
  onSelectThread,
  onStartDirectChat,
  onOpenNewGroup,
  onOpenAtlasLab,
  onOpenSettings,
  onToggleTheme,
  onToggleLang,
  onToggleYalda,
}) => {
  const t = getT(lang);
  const [searchQuery, setSearchQuery] = useState('');
  const [folder, setFolder] = useState<ChatFolder>('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const [userResults, setUserResults] = useState<PublicProfile[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [draftsMap, setDraftsMap] = useState<Record<string, string>>(() =>
    readDraftsMap(currentUser.uid)
  );
  const searchInputRef = useRef<HTMLInputElement>(null);

  const syncDrafts = useCallback(() => {
    setDraftsMap(readDraftsMap(currentUser.uid));
  }, [currentUser.uid]);

  useEffect(() => {
    syncDrafts();
  }, [syncDrafts, activeChatId, activeView, threads.length]);

  useEffect(() => {
    const handler = () => syncDrafts();
    window.addEventListener('rasano-drafts-updated', handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener('rasano-drafts-updated', handler);
      window.removeEventListener('storage', handler);
    };
  }, [syncDrafts]);

  // Press '/' outside inputs to quickly focus sidebar search; Esc closes drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menuOpen) {
        setMenuOpen(false);
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) {
          return;
        }
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const rawQ = searchQuery.trim().replace(/^@+/, '');
  const cleanQ = rawQ.toLowerCase();

  useEffect(() => {
    if (cleanQ.length < 2) {
      setUserResults([]);
      setSearchingUsers(false);
      return;
    }

    let cancelled = false;
    setSearchingUsers(true);
    const timer = setTimeout(async () => {
      try {
        const found = await searchUsersByUsername(rawQ);
        if (!cancelled) {
          setUserResults(found.filter((u) => u.uid !== currentUser.uid));
        }
      } catch {
        if (!cancelled) setUserResults([]);
      } finally {
        if (!cancelled) setSearchingUsers(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [rawQ, cleanQ, currentUser.uid]);

  const savedThread: ChatThread = threads.find((th) => th.chatType === 'saved') || {
    chatId: currentUser.uid,
    chatType: 'saved',
    title: t.savedMessages,
    subtitle: t.savedSub,
    lastMessageText: t.savedSub,
    lastMessageAt: 0,
    unreadCount: 0,
  };

  const unreadByFolder = useMemo(() => {
    let all = 0;
    let direct = 0;
    let group = 0;
    for (const th of threads) {
      if (th.unreadCount <= 0) continue;
      all += th.unreadCount;
      if (th.chatType === 'direct') direct += th.unreadCount;
      if (th.chatType === 'group') group += th.unreadCount;
    }
    return {all, direct, group, saved: 0};
  }, [threads]);

  const filteredThreads = threads
    .filter((th) => th.chatType !== 'saved')
    .filter((th) => {
      if (folder === 'direct') return th.chatType === 'direct';
      if (folder === 'group') return th.chatType === 'group';
      if (folder === 'saved') return false;
      return true;
    })
    .filter((th) => {
      if (!cleanQ) return true;
      return (
        th.title.toLowerCase().includes(cleanQ) ||
        (th.username || '').toLowerCase().includes(cleanQ) ||
        th.lastMessageText.toLowerCase().includes(cleanQ)
      );
    });

  const showSavedRow = !cleanQ && (folder === 'all' || folder === 'saved');

  const folderTabs: {id: ChatFolder; label: string; count: number}[] = [
    {id: 'all', label: t.folderAll, count: unreadByFolder.all},
    {id: 'direct', label: t.folderDirect, count: unreadByFolder.direct},
    {id: 'group', label: t.folderGroups, count: unreadByFolder.group},
    {id: 'saved', label: t.folderSaved, count: 0},
  ];

  const savedDraft = draftsMap[savedThread.chatId]?.trim();

  return (
    <aside className="relative w-full h-full flex flex-col bg-white/95 dark:bg-[#17212b]/95 backdrop-blur-lg border-e border-black/[0.07] dark:border-white/[0.06]">
      {/* Telegram Header: Hamburger Menu + Rounded Search Input */}
      <div className="h-[60px] px-3 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          title={t.menuLabel}
          aria-label={t.menuLabel}
          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full text-slate-600 dark:text-[#8ca0b5] hover:bg-slate-100 dark:hover:bg-[#232e3c] active:scale-95 transition shrink-0 cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 dark:text-[#6c7d90] absolute top-2.5 start-3.5 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full rounded-full bg-slate-100/90 dark:bg-[#242f3d] ps-10 pe-9 py-2 text-[13.5px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#6c7d90] focus:outline-none focus:ring-2 focus:ring-[#3390ec]/60 transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute top-1.5 end-2 p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              aria-label={t.close}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Telegram-style Slide-out Drawer Menu */}
      {menuOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/45 backdrop-blur-xs md:absolute md:bg-black/30"
            onClick={() => setMenuOpen(false)}
          />
          <div className="fixed top-0 start-0 bottom-0 w-72 z-50 md:absolute md:w-[272px] bg-white dark:bg-[#17212b] shadow-2xl flex flex-col border-e border-black/[0.08] dark:border-white/[0.08] rasano-pop-in">
            <div
              className={`p-5 text-white ${
                yaldaMode
                  ? 'bg-gradient-to-br from-[#be123c] via-[#9f1239] to-[#15803d]'
                  : 'bg-gradient-to-br from-[#229ED9] via-[#2789cc] to-[#1b67a0]'
              }`}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                  <RasanoLogo size={46} className="rounded-2xl shadow-md" />
                  {yaldaMode && <YaldaPomegranate size={30} />}
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="p-1.5 rounded-full hover:bg-white/20 cursor-pointer"
                  aria-label={t.close}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-sm font-bold truncate">{currentUser.displayName}</div>
              <div className="text-xs text-white/85 font-mono-tabular truncate" dir="ltr">
                @{currentUser.username}
              </div>
            </div>

            <nav className="flex-1 py-2 overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  onOpenNewGroup();
                  setMenuOpen(false);
                }}
                className="w-full min-h-[44px] flex items-center gap-3.5 px-5 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#232e3c] transition cursor-pointer"
              >
                <Users className="w-5 h-5 text-slate-500 dark:text-[#7f91a4]" />
                <span>{t.newGroup}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectThread(savedThread);
                  setMenuOpen(false);
                }}
                className="w-full min-h-[44px] flex items-center gap-3.5 px-5 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#232e3c] transition cursor-pointer"
              >
                <Bookmark className="w-5 h-5 text-slate-500 dark:text-[#7f91a4]" />
                <span>{t.savedMessages}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenAtlasLab();
                  setMenuOpen(false);
                }}
                className="w-full min-h-[44px] flex items-center gap-3.5 px-5 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#232e3c] transition cursor-pointer"
              >
                <Cpu className="w-5 h-5 text-emerald-500" />
                <span>{t.atlasLab}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  setMenuOpen(false);
                }}
                className="w-full min-h-[44px] flex items-center gap-3.5 px-5 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#232e3c] transition cursor-pointer"
              >
                <Settings className="w-5 h-5 text-slate-500 dark:text-[#7f91a4]" />
                <span>{t.settings}</span>
              </button>

              <div className="my-2 border-t border-black/[0.06] dark:border-white/[0.06]" />

              <button
                type="button"
                onClick={onToggleTheme}
                className="w-full min-h-[44px] flex items-center gap-3.5 px-5 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#232e3c] transition cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="w-5 h-5 text-amber-400" />
                ) : (
                  <Moon className="w-5 h-5 text-slate-500" />
                )}
                <span>{theme === 'dark' ? t.lightMode : t.darkMode}</span>
              </button>
              <button
                type="button"
                onClick={onToggleLang}
                className="w-full min-h-[44px] flex items-center gap-3.5 px-5 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#232e3c] transition cursor-pointer"
              >
                <Globe className="w-5 h-5 text-[#3390ec]" />
                <span>{lang === 'fa' ? 'English (LTR)' : 'فارسی (RTL)'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleYalda}
                className="w-full min-h-[44px] flex items-center justify-between gap-3 px-5 py-2.5 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#232e3c] transition cursor-pointer"
              >
                <span className="flex items-center gap-3.5">
                  <YaldaWatermelon size={20} className="shrink-0" />
                  <span>{t.yaldaModeShort}</span>
                </span>
                <span
                  className={`text-xs font-semibold ${
                    yaldaMode ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'
                  }`}
                >
                  {yaldaMode ? t.yaldaOnLabel : t.yaldaOffLabel}
                </span>
              </button>
            </nav>

            <div className="px-5 py-3.5 border-t border-black/[0.06] dark:border-white/[0.06] text-[11px] text-slate-500 dark:text-[#7f91a4] text-center">
              {t.studioCredit}
            </div>
          </div>
        </>
      )}

      {/* Telegram Folder Tabs Strip */}
      <div className="px-3 flex items-center gap-1 border-b border-black/[0.07] dark:border-white/[0.06] overflow-x-auto no-scrollbar shrink-0">
        {folderTabs.map((tab) => {
          const isActive = folder === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFolder(tab.id)}
              className={`relative px-3 py-2.5 text-xs font-semibold transition whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                isActive
                  ? 'text-[#3390ec] dark:text-[#6ab3f3]'
                  : 'text-slate-500 dark:text-[#7f91a4] hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count > 0 && (
                <span
                  className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                    isActive
                      ? 'bg-[#3390ec] text-white'
                      : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.count}
                </span>
              )}
              {isActive && (
                <span className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-[#3390ec] dark:bg-[#6ab3f3]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto py-1.5">
        {/* Global @username discovery */}
        {cleanQ.length >= 2 && (
          <div className="px-2 pb-2 mb-1 border-b border-black/[0.06] dark:border-white/[0.06]">
            <div className="px-3 py-1.5 text-[11px] font-semibold text-[#3390ec] dark:text-[#6ab3f3]">
              {lang === 'fa' ? 'جستجوی سراسری (@username)' : 'Global Search (@username)'}
            </div>
            {searchingUsers ? (
              <div className="px-3 py-2 text-xs text-slate-500 dark:text-[#7f91a4]">{t.loading}</div>
            ) : userResults.length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-500 dark:text-[#7f91a4]">{t.searchUsersEmpty}</div>
            ) : (
              userResults.map((u) => (
                <button
                  key={u.uid}
                  type="button"
                  onClick={() => {
                    onStartDirectChat(u);
                    setSearchQuery('');
                  }}
                  className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#232e3c] transition text-start cursor-pointer"
                >
                  <Avatar name={u.displayName || u.username} seed={u.uid} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {u.displayName || u.username}
                    </div>
                    <div className="text-xs text-[#3390ec] dark:text-[#6ab3f3] font-mono-tabular truncate" dir="ltr">
                      @{u.username}
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                    {t.startChat}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {/* Pinned ATLAS AI Engine Hub Row */}
        {!cleanQ && folder === 'all' && (
          <div className="px-1.5 mb-0.5">
            <button
              type="button"
              onClick={onOpenAtlasLab}
              className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl text-start transition active:scale-[0.99] cursor-pointer ${
                activeView === 'atlas'
                  ? 'bg-gradient-to-r from-[#229ED9] to-[#3390ec] text-white shadow-sm shadow-[#3390ec]/25'
                  : 'hover:bg-slate-100 dark:hover:bg-[#202b36]'
              }`}
            >
              <div
                className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${
                  activeView === 'atlas'
                    ? 'bg-white/20 text-white'
                    : 'bg-gradient-to-br from-[#229ED9] to-[#25D366] text-white shadow-xs'
                }`}
              >
                <Cpu className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[14.5px] font-semibold truncate ${
                      activeView === 'atlas' ? 'text-white' : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {t.atlasLab}
                  </span>
                  <span
                    className={`text-[10.5px] font-medium shrink-0 ${
                      activeView === 'atlas' ? 'text-white/85' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {lang === 'fa' ? 'آفلاین' : 'Local'}
                  </span>
                </div>
                <p
                  className={`text-[12.5px] truncate mt-0.5 ${
                    activeView === 'atlas' ? 'text-white/85' : 'text-slate-500 dark:text-[#7f91a4]'
                  }`}
                >
                  {lang === 'fa'
                    ? 'تقویم، وام، نگارش، ترجمه و فشرده‌ساز'
                    : 'Calendar, loan, writing, translate & Gzip'}
                </p>
              </div>
            </button>
          </div>
        )}

        {/* Saved Messages Row */}
        {showSavedRow && (
          <div className="px-1.5 mb-0.5">
            <button
              type="button"
              onClick={() => onSelectThread(savedThread)}
              className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl text-start transition active:scale-[0.99] cursor-pointer ${
                activeView === 'chat' && activeChatId === savedThread.chatId
                  ? 'bg-[#3390ec] text-white shadow-sm shadow-[#3390ec]/25'
                  : 'hover:bg-slate-100 dark:hover:bg-[#202b36]'
              }`}
            >
              <Avatar name={t.savedMessages} type="saved" size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[14.5px] font-semibold truncate ${
                      activeView === 'chat' && activeChatId === savedThread.chatId
                        ? 'text-white'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {t.savedMessages}
                  </span>
                  {savedThread.lastMessageAt > 0 && (
                    <span
                      className={`text-[11px] tabular-nums shrink-0 ${
                        activeView === 'chat' && activeChatId === savedThread.chatId
                          ? 'text-white/85'
                          : 'text-slate-400 dark:text-[#6c7d90]'
                      }`}
                    >
                      {formatThreadTime(savedThread.lastMessageAt, lang)}
                    </span>
                  )}
                </div>
                <p
                  className={`text-[13px] truncate mt-0.5 ${
                    activeView === 'chat' && activeChatId === savedThread.chatId
                      ? 'text-white/85'
                      : 'text-slate-500 dark:text-[#7f91a4]'
                  }`}
                >
                  {savedDraft ? (
                    <>
                      <span
                        className={`font-semibold ${
                          activeView === 'chat' && activeChatId === savedThread.chatId
                            ? 'text-white'
                            : 'text-rose-500 dark:text-rose-400'
                        }`}
                      >
                        {t.draftLabel}
                      </span>{' '}
                      {savedDraft}
                    </>
                  ) : (
                    savedThread.lastMessageText || t.savedSub
                  )}
                </p>
              </div>
            </button>
          </div>
        )}

        {/* Direct & Group Threads */}
        {filteredThreads.length === 0 && !cleanQ && !showSavedRow ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">{t.noChatsTitle}</p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-[#7f91a4] leading-relaxed">{t.noChatsDesc}</p>
          </div>
        ) : (
          <div className="px-1.5 space-y-0.5">
            {filteredThreads.map((th) => {
              const isActive = activeView === 'chat' && activeChatId === th.chatId;
              const threadDraft = !isActive ? draftsMap[th.chatId]?.trim() : '';
              return (
                <button
                  key={th.chatId}
                  type="button"
                  onClick={() => onSelectThread(th)}
                  className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl text-start transition active:scale-[0.99] cursor-pointer ${
                    isActive
                      ? 'bg-[#3390ec] text-white shadow-sm shadow-[#3390ec]/25'
                      : 'hover:bg-slate-100 dark:hover:bg-[#202b36]'
                  }`}
                >
                  <Avatar name={th.title} seed={th.chatId} type={th.chatType} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[14.5px] font-semibold truncate ${
                          isActive ? 'text-white' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {th.title}
                      </span>
                      <span
                        className={`text-[11px] tabular-nums shrink-0 ${
                          isActive ? 'text-white/85' : 'text-slate-400 dark:text-[#6c7d90]'
                        }`}
                      >
                        {formatThreadTime(th.lastMessageAt, lang)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p
                        className={`text-[13px] truncate ${
                          isActive ? 'text-white/85' : 'text-slate-500 dark:text-[#7f91a4]'
                        }`}
                      >
                        {threadDraft ? (
                          <>
                            <span className="font-semibold text-rose-500 dark:text-rose-400">
                              {t.draftLabel}
                            </span>{' '}
                            {threadDraft}
                          </>
                        ) : (
                          th.lastMessageText || (th.username ? `@${th.username}` : '')
                        )}
                      </p>
                      {th.unreadCount > 0 && (
                        <span
                          className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums shrink-0 ${
                            isActive
                              ? 'bg-white text-[#3390ec]'
                              : 'bg-[#3390ec] text-white'
                          }`}
                        >
                          {th.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Telegram-style Floating New Group Button */}
      <button
        type="button"
        onClick={onOpenNewGroup}
        title={t.newGroup}
        aria-label={t.newGroup}
        className="hidden md:flex absolute bottom-5 end-5 w-12 h-12 rounded-full bg-gradient-to-br from-[#229ED9] to-[#3390ec] hover:brightness-105 text-white shadow-lg shadow-[#3390ec]/30 items-center justify-center transition active:scale-95 cursor-pointer"
      >
        <MessageSquarePlus className="w-5 h-5" />
      </button>
    </aside>
  );
};
