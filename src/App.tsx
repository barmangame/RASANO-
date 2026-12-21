import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {onAuthStateChanged, type User} from 'firebase/auth';
import {AlertCircle, Cpu, MessageCircle, RotateCcw, Settings, WifiOff, X} from 'lucide-react';
import {AtlasLabView} from './components/AtlasAI';
import {AuthScreen} from './components/AuthScreen';
import {ChatInfoDrawer} from './components/ChatInfoDrawer';
import {ChatSidebar} from './components/ChatSidebar';
import {ChatWindow} from './components/ChatWindow';
import {ForwardModal, NewGroupModal, UsernameClaimModal} from './components/Modals';
import {SettingsView} from './components/SettingsView';
import {SplashScreen} from './components/SplashScreen';
import {useOnlineStatus} from './hooks/appHooks';
import {getT} from './i18n/translations';
import {getFirebaseClients} from './services/firebaseClient';
import {
  idbClearUserSession,
  idbGetAllMessages,
  idbGetAllThreads,
  idbGetLexicon,
  idbSaveThread,
} from './services/idb';
import {
  deleteVaultMessage,
  editVaultMessage,
  fetchUserProfile,
  getPublicProfile,
  logoutUser,
  sendChatMessage,
  subscribeCrowdLexicon,
  subscribeRelayMessages,
  subscribeSentRelayMessages,
  subscribeVaultMessages,
  updateReadWatermark,
} from './services/messengerService';
import type {
  ChatMessage,
  ChatThread,
  CrowdLexiconEntry,
  Language,
  PublicProfile,
  ThemeMode,
  UserProfile,
} from './types/rasano';

function readStoredValue(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredValue(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage access errors in restricted/private contexts
  }
}

export default function App() {
  const [lang, setLang] = useState<Language>(() => (readStoredValue('rasano_lang') === 'en' ? 'en' : 'fa'));
  const [theme, setTheme] = useState<ThemeMode>(() =>
    readStoredValue('rasano_theme') === 'light' ? 'light' : 'dark'
  );
  const [yaldaMode, setYaldaMode] = useState<boolean>(() => readStoredValue('rasano_yalda') !== 'off');

  const t = getT(lang);
  const isOnline = useOnlineStatus();

  const [configVersion, setConfigVersion] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [needsUsernameClaim, setNeedsUsernameClaim] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [offlineLabOpen, setOfflineLabOpen] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [customThreads, setCustomThreads] = useState<Record<string, ChatThread>>({});
  const [peerCache, setPeerCache] = useState<Record<string, PublicProfile>>({});
  const [lexicon, setLexicon] = useState<CrowdLexiconEntry[]>([]);

  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'chat' | 'atlas' | 'settings'>('chat');
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);

  const [showNewGroup, setShowNewGroup] = useState(false);
  const [forwardMsg, setForwardMsg] = useState<ChatMessage | null>(null);

  // Sync HTML lang/dir and dark class
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    writeStoredValue('rasano_lang', lang);
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    writeStoredValue('rasano_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.classList.toggle('yalda', yaldaMode);
    writeStoredValue('rasano_yalda', yaldaMode ? 'on' : 'off');
  }, [yaldaMode]);

  // Load offline lexicon initially
  useEffect(() => {
    void idbGetLexicon().then((rows) => {
      if (rows.length > 0) setLexicon(rows);
    });
  }, []);

  const loadUserProfile = useCallback(async (uid: string) => {
    setProfileError(null);
    try {
      const prof = await fetchUserProfile(uid);
      if (prof && prof.username) {
        setProfile(prof);
        setNeedsUsernameClaim(false);
      } else {
        setProfile(null);
        setNeedsUsernameClaim(true);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setProfileError(msg);
      setNeedsUsernameClaim(false);
    }
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const clients = getFirebaseClients();
    if (!clients) {
      setAuthUser(null);
      setProfile(null);
      setProfileError(null);
      setAuthReady(true);
      return;
    }

    setAuthReady(false);
    const unsub = onAuthStateChanged(clients.auth, async (user) => {
      setAuthUser(user);
      if (!user) {
        setProfile(null);
        setNeedsUsernameClaim(false);
        setProfileError(null);
        setSyncError(null);
        setAuthReady(true);
        return;
      }

      try {
        const [cachedMsgs, cachedThreads] = await Promise.all([
          idbGetAllMessages(),
          idbGetAllThreads(),
        ]);
        if (cachedMsgs.length > 0) setMessages(cachedMsgs);
        if (cachedThreads.length > 0) {
          const map: Record<string, ChatThread> = {};
          for (const th of cachedThreads) map[th.chatId] = th;
          setCustomThreads(map);
        }
      } catch {
        // IndexedDB read failure shouldn't block authentication
      }

      await loadUserProfile(user.uid);
      setAuthReady(true);
    });

    return () => unsub();
  }, [configVersion, loadUserProfile]);

  // Firestore real-time subscriptions once user profile is ready
  useEffect(() => {
    if (!profile) return;
    setSyncError(null);

    const handleSubError = () => {
      setSyncError(t.syncErrorBanner);
    };

    const unsubVault = subscribeVaultMessages(
      profile.uid,
      (vaultMsgs) => {
        setSyncError(null);
        setMessages((prev) => {
          const byId = new Map<string, ChatMessage>();
          for (const m of prev) byId.set(m.id, m);
          for (const m of vaultMsgs) byId.set(m.id, m);
          return Array.from(byId.values()).sort((a, b) => a.sentAt - b.sentAt);
        });
      },
      handleSubError
    );

    const unsubRelay = subscribeRelayMessages(
      profile.uid,
      (received) => {
        setMessages((prev) => {
          const byId = new Map<string, ChatMessage>();
          for (const m of prev) byId.set(m.id, m);
          for (const m of received) byId.set(m.id, m);
          return Array.from(byId.values()).sort((a, b) => a.sentAt - b.sentAt);
        });
      },
      handleSubError
    );

    const unsubSentRelay = subscribeSentRelayMessages(
      profile.uid,
      (sentFromOtherDevice) => {
        setMessages((prev) => {
          const byId = new Map<string, ChatMessage>();
          for (const m of prev) byId.set(m.id, m);
          for (const m of sentFromOtherDevice) byId.set(m.id, m);
          return Array.from(byId.values()).sort((a, b) => a.sentAt - b.sentAt);
        });
      },
      () => {
        // Non-blocking if security rules restrict querying outgoing relay_messages
      }
    );

    const unsubLexicon = subscribeCrowdLexicon(
      (entries) => {
        setLexicon(entries);
      },
      () => {
        // Crowd lexicon failure is non-critical; keep cached entries silently
      }
    );

    return () => {
      unsubVault();
      unsubRelay();
      unsubSentRelay();
      unsubLexicon();
    };
  }, [profile?.uid, t.syncErrorBanner]);

  // Resolve missing peer profiles lazily for direct chats
  useEffect(() => {
    if (!profile) return;
    const missingUids = new Set<string>();
    for (const m of messages) {
      if (m.chatType === 'direct' && m.chatId !== profile.uid && !peerCache[m.chatId]) {
        missingUids.add(m.chatId);
      }
    }
    if (missingUids.size === 0) return;

    missingUids.forEach((uid) => {
      void getPublicProfile(uid)
        .then((pub) => {
          if (pub) {
            setPeerCache((prev) => ({...prev, [uid]: pub}));
          }
        })
        .catch(() => {});
    });
  }, [messages, profile, peerCache]);

  // Derive conversation threads from messages + manually opened threads
  const threads = useMemo<ChatThread[]>(() => {
    if (!profile) return [];
    const map = new Map<string, ChatThread>();

    for (const [cid, th] of Object.entries(customThreads)) {
      map.set(cid, th);
    }

    for (const m of messages) {
      const existing = map.get(m.chatId);
      const preview = m.deleted ? t.deletedMessageText : m.text || m.fileName || '';
      const watermark = profile.readWatermarks?.[m.chatId] || 0;
      const isUnread =
        m.senderId !== profile.uid && m.sentAt > watermark && m.chatId !== activeChatId;

      if (m.chatType === 'saved') {
        map.set(m.chatId, {
          chatId: m.chatId,
          chatType: 'saved',
          title: t.savedMessages,
          subtitle: t.savedSub,
          lastMessageText: preview,
          lastMessageAt: Math.max(existing?.lastMessageAt || 0, m.sentAt),
          unreadCount: 0,
        });
      } else if (m.chatType === 'group') {
        map.set(m.chatId, {
          chatId: m.chatId,
          chatType: 'group',
          title: m.grpName || existing?.title || t.groupBadge,
          grpId: m.grpId || m.chatId,
          grpMembers: m.grpMembers || existing?.grpMembers || [],
          grpAdmin: m.grpAdmin || existing?.grpAdmin,
          lastMessageText: preview,
          lastMessageAt: Math.max(existing?.lastMessageAt || 0, m.sentAt),
          unreadCount: (existing?.unreadCount || 0) + (isUnread ? 1 : 0),
        });
      } else {
        const peer = peerCache[m.chatId];
        const fallbackTitle =
          m.senderId !== profile.uid
            ? m.senderDisplayName || m.senderUsername || m.chatId.slice(0, 8)
            : existing?.title || m.chatId.slice(0, 8);
        map.set(m.chatId, {
          chatId: m.chatId,
          chatType: 'direct',
          peerUid: m.chatId,
          title: peer?.displayName || fallbackTitle,
          username:
            peer?.username || (m.senderId !== profile.uid ? m.senderUsername : existing?.username),
          lastMessageText: preview,
          lastMessageAt: Math.max(existing?.lastMessageAt || 0, m.sentAt),
          unreadCount: (existing?.unreadCount || 0) + (isUnread ? 1 : 0),
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastMessageAt - a.lastMessageAt);
  }, [profile, messages, customThreads, peerCache, activeChatId, t]);

  const activeThread = useMemo(() => {
    if (!activeChatId) return null;
    return threads.find((th) => th.chatId === activeChatId) || customThreads[activeChatId] || null;
  }, [activeChatId, threads, customThreads]);

  const activeMessages = useMemo(() => {
    if (!activeChatId) return [];
    return messages.filter((m) => m.chatId === activeChatId);
  }, [messages, activeChatId]);

  const handleSelectThread = useCallback(
    (th: ChatThread) => {
      setCustomThreads((prev) => ({...prev, [th.chatId]: th}));
      setActiveChatId(th.chatId);
      setActiveView('chat');
      setMobileShowDetail(true);
      if (profile) {
        void updateReadWatermark(profile.uid, th.chatId, Date.now());
      }
    },
    [profile]
  );

  const handleStartDirectChat = useCallback(
    (peer: PublicProfile) => {
      setPeerCache((prev) => ({...prev, [peer.uid]: peer}));
      const th: ChatThread = {
        chatId: peer.uid,
        chatType: 'direct',
        peerUid: peer.uid,
        title: peer.displayName || peer.username,
        username: peer.username,
        lastMessageText: '',
        lastMessageAt: Date.now(),
        unreadCount: 0,
      };
      void idbSaveThread(th);
      handleSelectThread(th);
    },
    [handleSelectThread]
  );

  const handleCreateGroup = async (groupName: string, members: PublicProfile[]) => {
    if (!profile) return;
    const grpId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const memberUids = Array.from(new Set([profile.uid, ...members.map((m) => m.uid)]));
    const th: ChatThread = {
      chatId: grpId,
      chatType: 'group',
      title: groupName,
      grpId,
      grpMembers: memberUids,
      grpAdmin: profile.uid,
      lastMessageText: '',
      lastMessageAt: Date.now(),
      unreadCount: 0,
    };
    await idbSaveThread(th);
    setCustomThreads((prev) => ({...prev, [grpId]: th}));

    const sent = await sendChatMessage({
      sender: profile,
      chatType: 'group',
      chatId: grpId,
      recipientId: grpId,
      text: lang === 'fa' ? `گروه «${groupName}» ایجاد شد` : `Group "${groupName}" created`,
      grpId,
      grpName: groupName,
      grpMembers: memberUids,
      grpAdmin: profile.uid,
    });
    setMessages((prev) => [...prev, sent]);
    handleSelectThread(th);
  };

  const handleSendInActiveChat = async (params: {
    text: string;
    type?: ChatMessage['type'];
    replyId?: string;
    replyText?: string;
    fileId?: string;
    fileName?: string;
    mimeType?: string;
  }) => {
    if (!profile || !activeThread) return;
    const recipientId =
      activeThread.chatType === 'saved'
        ? profile.uid
        : activeThread.chatType === 'group'
        ? activeThread.grpId || activeThread.chatId
        : activeThread.peerUid || activeThread.chatId;

    const msg = await sendChatMessage({
      sender: profile,
      chatType: activeThread.chatType,
      chatId: activeThread.chatId,
      recipientId,
      text: params.text,
      type: params.type,
      replyId: params.replyId,
      replyText: params.replyText,
      fileId: params.fileId,
      fileName: params.fileName,
      mimeType: params.mimeType,
      grpId: activeThread.grpId,
      grpName: activeThread.chatType === 'group' ? activeThread.title : undefined,
      grpMembers: activeThread.grpMembers,
      grpAdmin: activeThread.grpAdmin,
    });

    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
  };

  const handleForwardTo = async (target: ChatThread) => {
    if (!profile || !forwardMsg) return;
    const recipientId =
      target.chatType === 'saved'
        ? profile.uid
        : target.chatType === 'group'
        ? target.grpId || target.chatId
        : target.peerUid || target.chatId;

    const fwdLabel =
      forwardMsg.senderId === profile.uid
        ? profile.displayName || profile.username
        : forwardMsg.senderDisplayName || forwardMsg.senderUsername || t.you;

    const sent = await sendChatMessage({
      sender: profile,
      chatType: target.chatType,
      chatId: target.chatId,
      recipientId,
      text: forwardMsg.text,
      type: forwardMsg.type,
      fwdFrom: forwardMsg.fwdFrom || fwdLabel,
      fileId: forwardMsg.fileId,
      fileName: forwardMsg.fileName,
      mimeType: forwardMsg.mimeType,
      grpId: target.grpId,
      grpName: target.chatType === 'group' ? target.title : undefined,
      grpMembers: target.grpMembers,
      grpAdmin: target.grpAdmin,
    });

    setMessages((prev) => [...prev, sent]);
    setForwardMsg(null);
    handleSelectThread(target);
  };

  const handleEditMessage = async (msg: ChatMessage, newText: string) => {
    if (!profile) return;
    const updated = await editVaultMessage(profile.uid, msg, newText);
    setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  };

  const handleDeleteMessage = async (msg: ChatMessage) => {
    if (!profile) return;
    const updated = await deleteVaultMessage(profile.uid, msg);
    setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  };

  const handleBookmarkToSaved = async (msg: ChatMessage) => {
    if (!profile) return;
    const fwdLabel =
      msg.senderId === profile.uid
        ? profile.displayName || profile.username
        : msg.senderDisplayName || msg.senderUsername || t.you;
    const sent = await sendChatMessage({
      sender: profile,
      chatType: 'saved',
      chatId: profile.uid,
      recipientId: profile.uid,
      text: msg.text,
      type: msg.type,
      fwdFrom: msg.fwdFrom || fwdLabel,
      fileId: msg.fileId,
      fileName: msg.fileName,
      mimeType: msg.mimeType,
    });
    setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
  };

  const handleSignOut = async () => {
    await logoutUser();
    await idbClearUserSession();
    setMessages([]);
    setCustomThreads({});
    setActiveChatId(null);
    setShowInfoDrawer(false);
    setProfile(null);
    setProfileError(null);
    setSyncError(null);
  };

  // Offline ATLAS AI Lab standalone mode from login screen
  if (!authUser && offlineLabOpen) {
    return (
      <>
        {showSplash && <SplashScreen lang={lang} yaldaMode={yaldaMode} onFinish={() => setShowSplash(false)} />}
        <div className="h-[100dvh] w-full flex flex-col bg-[#eef3f7] dark:bg-[#0e1621] rasano-page-enter">
          <AtlasLabView
            lang={lang}
            currentUser={null}
            lexicon={lexicon}
            messages={messages}
            onBack={() => setOfflineLabOpen(false)}
          />
        </div>
      </>
    );
  }

  if (!authReady) {
    return (
      <>
        {showSplash && <SplashScreen lang={lang} yaldaMode={yaldaMode} onFinish={() => setShowSplash(false)} />}
        <div className="h-[100dvh] w-full flex items-center justify-center bg-[#eef3f7] dark:bg-[#0e1621] text-slate-600 dark:text-[#7f91a4] text-sm">
          {t.loading}
        </div>
      </>
    );
  }

  if (!authUser) {
    return (
      <>
        {showSplash && <SplashScreen lang={lang} yaldaMode={yaldaMode} onFinish={() => setShowSplash(false)} />}
        <AuthScreen
          lang={lang}
          theme={theme}
          yaldaMode={yaldaMode}
          onToggleLang={() => setLang((l) => (l === 'fa' ? 'en' : 'fa'))}
          onToggleTheme={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
          onToggleYalda={() => setYaldaMode((y) => !y)}
          onOpenOfflineLab={() => setOfflineLabOpen(true)}
          onConfigUpdated={() => setConfigVersion((v) => v + 1)}
        />
      </>
    );
  }

  if (profileError && !profile) {
    return (
      <div className="min-h-[100dvh] w-full flex items-center justify-center p-6 bg-[#eef3f7] dark:bg-[#0e1621] text-slate-900 dark:text-white">
        <div className="w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#17212b] p-6 text-center shadow-lg space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold">{t.profileLoadError}</h2>
          <p
            dir="ltr"
            className="text-xs font-mono-tabular text-slate-500 dark:text-[#7f91a4] break-words"
          >
            {profileError}
          </p>
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadUserProfile(authUser.uid)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#3390ec] hover:bg-[#2b7fd1] text-white px-4 py-2 text-xs font-semibold transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.retryLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-xl border border-black/[0.08] dark:border-white/[0.1] px-4 py-2 text-xs font-medium text-slate-700 dark:text-[#d6e0ea] hover:bg-slate-100 dark:hover:bg-[#202b36] transition cursor-pointer"
            >
              {t.signOut}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (needsUsernameClaim || !profile) {
    return (
      <UsernameClaimModal
        lang={lang}
        authUser={authUser}
        onClaimed={(newProf) => {
          setProfile(newProf);
          setNeedsUsernameClaim(false);
        }}
      />
    );
  }

  return (
    <>
      {showSplash && <SplashScreen lang={lang} yaldaMode={yaldaMode} onFinish={() => setShowSplash(false)} />}
      <div className="h-[100dvh] w-full flex flex-col overflow-hidden bg-[#eef3f7] dark:bg-[#0e1621] text-slate-900 dark:text-[#f5f5f5] rasano-page-enter">
      {/* Offline Banner */}
      {!isOnline && (
        <div className="px-4 py-1.5 bg-amber-500/95 text-white text-xs font-medium flex items-center justify-center gap-2 shrink-0">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>{t.offlineBanner}</span>
        </div>
      )}

      {/* Subtle Sync Error Banner */}
      {isOnline && syncError && (
        <div className="px-4 py-1.5 bg-rose-500/15 border-b border-rose-500/20 text-rose-700 dark:text-rose-200 text-xs flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{syncError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncError(null)}
            className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
            aria-label={t.close}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Telegram-style Split Workspace */}
      <div className="flex-1 min-h-0 w-full flex overflow-hidden relative">
        {/* Sidebar: Right side in RTL, Left side in LTR */}
        <div
          className={`w-full md:w-[320px] lg:w-[360px] shrink-0 h-full ${
            mobileShowDetail ? 'hidden md:block' : 'block'
          }`}
        >
          <ChatSidebar
            lang={lang}
            theme={theme}
            yaldaMode={yaldaMode}
            currentUser={profile}
            threads={threads}
            activeChatId={activeChatId}
            activeView={activeView}
            onSelectThread={handleSelectThread}
            onStartDirectChat={handleStartDirectChat}
            onOpenNewGroup={() => setShowNewGroup(true)}
            onOpenAtlasLab={() => {
              setActiveView('atlas');
              setShowInfoDrawer(false);
              setMobileShowDetail(true);
            }}
            onOpenSettings={() => {
              setActiveView('settings');
              setShowInfoDrawer(false);
              setMobileShowDetail(true);
            }}
            onToggleTheme={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
            onToggleLang={() => setLang((l) => (l === 'fa' ? 'en' : 'fa'))}
            onToggleYalda={() => setYaldaMode((y) => !y)}
          />
        </div>

        {/* Workspace Detail Pane */}
        <main
          className={`flex-1 min-w-0 h-full flex flex-col ${
            mobileShowDetail ? 'flex' : 'hidden md:flex'
          }`}
        >
          {activeView === 'atlas' ? (
            <AtlasLabView
              lang={lang}
              currentUser={profile}
              lexicon={lexicon}
              messages={messages}
              onBack={() => {
                setActiveView('chat');
                setMobileShowDetail(false);
              }}
              onSendToSaved={async (text) => {
                const sent = await sendChatMessage({
                  sender: profile,
                  chatType: 'saved',
                  chatId: profile.uid,
                  recipientId: profile.uid,
                  text,
                  type: 'text',
                });
                setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
              }}
            />
          ) : activeView === 'settings' ? (
            <SettingsView
              lang={lang}
              theme={theme}
              yaldaMode={yaldaMode}
              currentUser={profile}
              onBack={() => {
                setActiveView('chat');
                setMobileShowDetail(false);
              }}
              onToggleLang={() => setLang((l) => (l === 'fa' ? 'en' : 'fa'))}
              onToggleTheme={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
              onToggleYalda={() => setYaldaMode((y) => !y)}
              onProfileUpdated={(next) => setProfile(next)}
              onSignOut={handleSignOut}
            />
          ) : (
            <ChatWindow
              lang={lang}
              yaldaMode={yaldaMode}
              currentUser={profile}
              thread={activeThread}
              messages={activeMessages}
              lexicon={lexicon}
              showInfoDrawer={showInfoDrawer}
              onToggleInfoDrawer={() => setShowInfoDrawer((v) => !v)}
              onOpenAtlasLab={() => {
                setActiveView('atlas');
                setShowInfoDrawer(false);
                setMobileShowDetail(true);
              }}
              onSelectSavedMessages={() => {
                const existingSaved = threads.find((th) => th.chatType === 'saved');
                handleSelectThread(
                  existingSaved || {
                    chatId: profile.uid,
                    chatType: 'saved',
                    title: t.savedMessages,
                    subtitle: t.savedSub,
                    lastMessageText: '',
                    lastMessageAt: Date.now(),
                    unreadCount: 0,
                  }
                );
              }}
              onOpenNewGroup={() => setShowNewGroup(true)}
              onBackMobile={() => {
                setMobileShowDetail(false);
                setShowInfoDrawer(false);
              }}
              onSendMessage={handleSendInActiveChat}
              onEditMessage={handleEditMessage}
              onDeleteMessage={handleDeleteMessage}
              onForwardRequest={(msg) => setForwardMsg(msg)}
              onBookmarkToSaved={handleBookmarkToSaved}
            />
          )}
        </main>

        {/* Collapsible Chat Info Drawer (Docked on xl+, slide overlay on smaller screens) */}
        {activeView === 'chat' && activeThread && showInfoDrawer && (
          <>
            <div
              className="xl:hidden fixed inset-0 bg-black/45 backdrop-blur-xs z-20"
              onClick={() => setShowInfoDrawer(false)}
            />
            <div className="fixed xl:static inset-y-0 end-0 z-30 h-full max-w-[85vw] rasano-pop-in">
              <ChatInfoDrawer
                lang={lang}
                thread={activeThread}
                messages={activeMessages}
                peerProfile={
                  activeThread.peerUid ? peerCache[activeThread.peerUid] : undefined
                }
                onClose={() => setShowInfoDrawer(false)}
              />
            </div>
          </>
        )}
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {!mobileShowDetail && (
        <nav className="md:hidden shrink-0 border-t border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] grid grid-cols-3 pb-safe">
          <button
            type="button"
            onClick={() => setActiveView('chat')}
            className={`min-h-[52px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              activeView === 'chat' ? 'text-[#3390ec]' : 'text-slate-500 dark:text-[#7f91a4]'
            }`}
          >
            <MessageCircle className="w-5 h-5" />
            <span>{t.chats}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveView('atlas');
              setShowInfoDrawer(false);
              setMobileShowDetail(true);
            }}
            className={`min-h-[52px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              activeView === 'atlas' ? 'text-[#25D366]' : 'text-slate-500 dark:text-[#7f91a4]'
            }`}
          >
            <Cpu className="w-5 h-5" />
            <span>{t.atlasLab}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveView('settings');
              setShowInfoDrawer(false);
              setMobileShowDetail(true);
            }}
            className={`min-h-[52px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              activeView === 'settings' ? 'text-[#3390ec]' : 'text-slate-500 dark:text-[#7f91a4]'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span>{t.settings}</span>
          </button>
        </nav>
      )}

      {/* Modals */}
      {showNewGroup && (
        <NewGroupModal
          lang={lang}
          currentUser={profile}
          onClose={() => setShowNewGroup(false)}
          onCreateGroup={handleCreateGroup}
        />
      )}

      {forwardMsg && (
        <ForwardModal
          lang={lang}
          currentUser={profile}
          message={forwardMsg}
          threads={threads}
          onForwardTo={handleForwardTo}
          onClose={() => setForwardMsg(null)}
        />
      )}
      </div>
    </>
  );
}
