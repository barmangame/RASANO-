import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  CheckCheck,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FileText,
  Forward,
  Info,
  Languages,
  Mic,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Reply,
  Search,
  SendHorizontal,
  Smile,
  SmilePlus,
  Sparkles,
  Square,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import {getT} from '../i18n/translations';
import {evaluateAtlas, formatNum, getQuickReplySuggestions} from '../services/atlasEngine';
import {
  getSentenceCompletion,
  learnFixPair,
  learnFromMessage,
} from '../services/atlasPersonalMemory';
import {
  analyzeReading,
  analyzeWriting,
  formatReadingDuration,
  generateSmartTemplates,
  isSpeechSupported,
  needsWritingPolish,
  searchLocalMessages,
  speakTextLocal,
  stopSpeakingLocal,
  summarizeConversation,
  type LocalSearchFilter,
} from '../services/atlasTextEngine';
import {translateOffline} from '../services/atlasTranslator';
import {
  dataUrlToBlob,
  decompressGzipBlob,
  isGzipSupported,
  triggerDownloadFile,
} from '../services/mediaCompressor';
import {downloadMediaChunked, uploadMediaChunked} from '../services/messengerService';
import type {ChatMessage, ChatThread, CrowdLexiconEntry, Language, UserProfile} from '../types/rasano';
import {
  isSafeMediaDataUrl,
  sanitizeExternalUrl,
  sanitizeFilename,
  validateUploadFile,
} from '../utils/security';
import {Avatar, RasanoLogo} from './UI';
import {MediaOptimizeModal} from './MediaOptimizeModal';
import {
  formatHafezMessage,
  YALDA_GREETINGS,
  YALDA_HAFEZ_POEMS,
  YaldaLanternStar,
  YaldaPomegranate,
  YaldaWatermelon,
} from './YaldaDecor';

interface ChatWindowProps {
  lang: Language;
  yaldaMode?: boolean;
  currentUser: UserProfile;
  thread: ChatThread | null;
  messages: ChatMessage[];
  lexicon: CrowdLexiconEntry[];
  showInfoDrawer: boolean;
  onToggleInfoDrawer: () => void;
  onOpenAtlasLab: () => void;
  onSelectSavedMessages?: () => void;
  onOpenNewGroup?: () => void;
  onBackMobile: () => void;
  onSendMessage: (params: {
    text: string;
    type?: ChatMessage['type'];
    replyId?: string;
    replyText?: string;
    fileId?: string;
    fileName?: string;
    mimeType?: string;
  }) => Promise<void>;
  onEditMessage: (msg: ChatMessage, newText: string) => Promise<void>;
  onDeleteMessage: (msg: ChatMessage) => Promise<void>;
  onForwardRequest: (msg: ChatMessage) => void;
  onBookmarkToSaved?: (msg: ChatMessage) => Promise<void>;
}

const QUICK_EMOJIS = [
  '🍉', '🕯️', '❄️', '🍵', '📖', '🌙', '🥜', '🧣',
  '😀', '😂', '😍', '🥰', '😎', '🤔', '👍', '👏',
  '🙏', '❤️', '🔥', '🎉', '✅', '✨', '💡', '📊',
];

const REACTION_EMOJIS = ['🍉', '❤️', '👍', '🔥', '😂', '👏', '🎉', '🕯️'];

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota / private mode errors
  }
}

function formatRecordTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getDateKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDateHeader(ts: number, lang: Language, todayLabel: string, yesterdayLabel: string): string {
  const d = new Date(ts);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (getDateKey(ts) === getDateKey(now.getTime())) return todayLabel;
  if (getDateKey(ts) === getDateKey(yesterday.getTime())) return yesterdayLabel;

  return d.toLocaleDateString(lang === 'fa' ? 'fa-IR' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function renderSafeMessageText(text: string, isMe: boolean): React.ReactNode {
  const parts = text.split(/((?:https?:\/\/|www\.)[^\s<>'")،]+)/gi);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) => {
    if (/^(?:https?:\/\/|www\.)/i.test(part)) {
      const safeHref = sanitizeExternalUrl(part);
      if (safeHref) {
        return (
          <a
            key={idx}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className={`underline underline-offset-2 break-all ${
              isMe
                ? 'text-[#1d63b8] dark:text-[#8ecaff]'
                : 'text-[#2277cc] dark:text-[#6ab3f3]'
            }`}
          >
            {part}
          </a>
        );
      }
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const MediaAttachmentView: React.FC<{
  msg: ChatMessage;
  lang: Language;
  onPreviewImage?: (img: {src: string; name: string}) => void;
}> = ({msg, lang, onPreviewImage}) => {
  const t = getT(lang);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mime, setMime] = useState<string>(msg.mimeType || '');
  const [loading, setLoading] = useState(false);
  const [extracting, setExtracting] = useState(false);

  useEffect(() => {
    if (!msg.fileId) return;
    let active = true;
    setLoading(true);
    downloadMediaChunked(msg.fileId)
      .then((res) => {
        if (!active || !res) return;
        setMediaUrl(res.dataUrl);
        setMime(res.mimeType);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [msg.fileId]);

  if (!msg.fileId) return null;

  if (loading) {
    return (
      <div className="mb-1.5 rounded-xl bg-black/10 dark:bg-white/5 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        {t.downloadingMedia}
      </div>
    );
  }

  const isImage =
    msg.type === 'photo' || msg.type === 'gif' || msg.type === 'sticker' || mime.startsWith('image/');
  const isVideo = msg.type === 'video' || mime.startsWith('video/');
  const isAudio =
    mime.startsWith('audio/') ||
    /\.(webm|ogg|mp3|m4a|wav|aac)$/i.test(msg.fileName || '') && msg.fileName?.startsWith('voice_');
  const isGzip = Boolean(msg.fileName?.toLowerCase().endsWith('.gz') || mime === 'application/gzip');

  if (mediaUrl && isImage && isSafeMediaDataUrl(mediaUrl, 'image')) {
    const safeName = sanitizeFilename(msg.fileName || 'Attachment');
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPreviewImage?.({src: mediaUrl, name: safeName});
        }}
        title={t.imagePreviewTitle}
        className="mb-1.5 block overflow-hidden rounded-xl bg-black/10 hover:brightness-95 transition cursor-zoom-in"
      >
        <img
          src={mediaUrl}
          alt={safeName}
          referrerPolicy="no-referrer"
          className="max-h-72 w-auto max-w-full object-contain rounded-xl"
        />
      </button>
    );
  }

  if (mediaUrl && isVideo && isSafeMediaDataUrl(mediaUrl, 'video')) {
    return (
      <div className="mb-1.5 overflow-hidden rounded-xl bg-black">
        <video src={mediaUrl} controls className="max-h-72 w-full rounded-xl" />
      </div>
    );
  }

  if (mediaUrl && isAudio && isSafeMediaDataUrl(mediaUrl, 'audio')) {
    return (
      <div className="mb-1.5 rounded-xl bg-black/5 dark:bg-white/10 p-2 flex flex-col gap-1.5 min-w-[210px] sm:min-w-[250px]">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#2b7fd1] dark:text-[#6ab3f3]">
          <Mic className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate" dir="ltr">
            {sanitizeFilename(msg.fileName || 'voice.webm')}
          </span>
        </div>
        <audio src={mediaUrl} controls preload="metadata" className="w-full h-9" />
      </div>
    );
  }

  const handleExtractGzip = async () => {
    if (!mediaUrl || extracting) return;
    setExtracting(true);
    try {
      const gzBlob = dataUrlToBlob(mediaUrl);
      const restored = await decompressGzipBlob(gzBlob, msg.fileName || 'rasano-file.gz');
      triggerDownloadFile(restored, restored.name);
    } catch {
      // Fallback: download raw .gz if decompression fails
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div className="mb-1.5 flex items-center justify-between gap-2.5 rounded-xl bg-black/5 dark:bg-white/10 px-3 py-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 rounded-full bg-[#3390ec]/15 text-[#3390ec] dark:text-[#6ab3f3] flex items-center justify-center shrink-0">
          <FileText className="w-4 h-4" />
        </div>
        <span className="text-xs font-medium truncate" dir="ltr">
          {msg.fileName || msg.fileId}
        </span>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {mediaUrl && isGzip && isGzipSupported() && (
          <button
            type="button"
            disabled={extracting}
            onClick={() => void handleExtractGzip()}
            title={t.atlasDecompressBtn}
            className="p-2 rounded-full text-emerald-600 dark:text-emerald-400 hover:bg-black/10 dark:hover:bg-white/10 shrink-0 transition cursor-pointer"
          >
            <ArchiveRestore className="w-4 h-4" />
          </button>
        )}
        {mediaUrl && (
          <a
            href={mediaUrl}
            download={sanitizeFilename(msg.fileName || 'rasano-file')}
            rel="noopener noreferrer"
            className="p-2 rounded-full hover:bg-black/10 dark:hover:bg-white/10 shrink-0 transition"
            title="Download"
          >
            <Download className="w-4 h-4" />
          </a>
        )}
      </div>
    </div>
  );
};

export const ChatWindow: React.FC<ChatWindowProps> = ({
  lang,
  yaldaMode = true,
  currentUser,
  thread,
  messages,
  lexicon,
  showInfoDrawer,
  onToggleInfoDrawer,
  onOpenAtlasLab,
  onSelectSavedMessages,
  onOpenNewGroup,
  onBackMobile,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onForwardRequest,
  onBookmarkToSaved,
}) => {
  const t = getT(lang);
  const reactionsKey = `rasano_reactions_${currentUser.uid}`;
  const pinsKey = `rasano_pins_${currentUser.uid}`;
  const draftsKey = `rasano_drafts_${currentUser.uid}`;

  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedToastId, setSavedToastId] = useState<string | null>(null);
  const [activeMsgMenuId, setActiveMsgMenuId] = useState<string | null>(null);
  const [openReactionMsgId, setOpenReactionMsgId] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showYaldaPack, setShowYaldaPack] = useState(false);
  const [hafezIndex, setHafezIndex] = useState(() =>
    Math.floor(Math.random() * YALDA_HAFEZ_POEMS.length)
  );
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [previewImage, setPreviewImage] = useState<{src: string; name: string} | null>(null);

  // Telegram extras: reactions, pinned messages, per-chat drafts, voice notes
  const [reactionsMap, setReactionsMap] = useState<Record<string, Record<string, boolean>>>(() =>
    readJsonStorage(reactionsKey, {})
  );
  const [pinnedMap, setPinnedMap] = useState<Record<string, string>>(() =>
    readJsonStorage(pinsKey, {})
  );
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  // ATLAS inline smart tools state
  const [pendingMediaFile, setPendingMediaFile] = useState<File | null>(null);
  const [analyzedMsg, setAnalyzedMsg] = useState<ChatMessage | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [polishedToast, setPolishedToast] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chatSearchQ, setChatSearchQ] = useState('');
  const [chatSearchFilter, setChatSearchFilter] = useState<LocalSearchFilter>('all');
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [translatedMap, setTranslatedMap] = useState<Record<string, string>>({});

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const cancelRecordRef = useRef(false);
  const lastThreadIdRef = useRef<string | null>(null);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({behavior});
  };

  const stopRecorderCleanup = (cancel: boolean) => {
    cancelRecordRef.current = cancel;
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore stop error
      }
    }
    setIsRecording(false);
    setRecordSeconds(0);
  };

  // Load saved draft when switching chats & reset transient UI
  useEffect(() => {
    const nextId = thread?.chatId || null;
    if (lastThreadIdRef.current !== nextId) {
      const savedDrafts = readJsonStorage<Record<string, string>>(draftsKey, {});
      setDraft(nextId ? savedDrafts[nextId] || '' : '');
      setReplyingTo(null);
      setEditingMsg(null);
      lastThreadIdRef.current = nextId;
    }
    scrollToBottom('auto');
    setActiveMsgMenuId(null);
    setOpenReactionMsgId(null);
    setShowEmojiPicker(false);
    setShowTemplates(false);
    setShowYaldaPack(false);
    setPreviewImage(null);
    setUploadError('');
    setAnalyzedMsg(null);
    setSearchOpen(false);
    setChatSearchQ('');
    setChatSearchFilter('all');
    setShowSummaryModal(false);
    setTranslatedMap({});
    stopSpeakingLocal();
    setSpeakingMsgId(null);
    stopRecorderCleanup(true);
  }, [thread?.chatId, draftsKey]);

  // Persist per-chat unsent draft & notify sidebar
  useEffect(() => {
    if (!thread?.chatId || editingMsg) return;
    const savedDrafts = readJsonStorage<Record<string, string>>(draftsKey, {});
    if (draft) {
      savedDrafts[thread.chatId] = draft;
    } else {
      delete savedDrafts[thread.chatId];
    }
    writeJsonStorage(draftsKey, savedDrafts);
    window.dispatchEvent(new CustomEvent('rasano-drafts-updated'));
  }, [draft, thread?.chatId, editingMsg, draftsKey]);

  // Cleanup recorder on unmount
  useEffect(() => {
    return () => {
      stopRecorderCleanup(true);
      stopSpeakingLocal();
    };
  }, []);

  // Esc key closes open overlays, menus, search strip, reply/edit banners
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewImage) {
        setPreviewImage(null);
      } else if (analyzedMsg) {
        setAnalyzedMsg(null);
      } else if (showSummaryModal) {
        setShowSummaryModal(false);
      } else if (pendingMediaFile) {
        setPendingMediaFile(null);
      } else if (showYaldaPack) {
        setShowYaldaPack(false);
      } else if (showTemplates) {
        setShowTemplates(false);
      } else if (showEmojiPicker) {
        setShowEmojiPicker(false);
      } else if (openReactionMsgId) {
        setOpenReactionMsgId(null);
      } else if (activeMsgMenuId) {
        setActiveMsgMenuId(null);
      } else if (searchOpen) {
        setSearchOpen(false);
        setChatSearchQ('');
        setChatSearchFilter('all');
      } else if (replyingTo || editingMsg) {
        setReplyingTo(null);
        setEditingMsg(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    previewImage,
    analyzedMsg,
    showSummaryModal,
    pendingMediaFile,
    showYaldaPack,
    showTemplates,
    showEmojiPicker,
    openReactionMsgId,
    activeMsgMenuId,
    searchOpen,
    replyingTo,
    editingMsg,
  ]);

  useEffect(() => {
    if (!showScrollBottom) {
      scrollToBottom('smooth');
    }
  }, [messages.length]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 136)}px`;
  }, [draft]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 160);
  };

  const liveAtlas = useMemo(() => evaluateAtlas(draft, lang), [draft, lang]);
  const showPolishBtn = useMemo(() => needsWritingPolish(draft), [draft]);

  const lastIncoming = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].senderId !== currentUser.uid && !messages[i].deleted && messages[i].text) {
        return messages[i].text;
      }
    }
    return undefined;
  }, [messages, currentUser.uid]);

  const quickReplies = useMemo(
    () => getQuickReplySuggestions(lastIncoming, lexicon, lang),
    [lastIncoming, lexicon, lang]
  );

  const analyzedData = useMemo(
    () => (analyzedMsg?.text ? analyzeReading(analyzedMsg.text, lang) : null),
    [analyzedMsg, lang]
  );

  const sentenceCompletion = useMemo(
    () => (draft.length >= 2 && !liveAtlas ? getSentenceCompletion(draft, lexicon) : null),
    [draft, lexicon, liveAtlas]
  );

  const visibleMessages = useMemo(() => {
    if (!searchOpen) return messages;
    if (!chatSearchQ.trim() && chatSearchFilter === 'all') return messages;
    return searchLocalMessages(messages, chatSearchQ, chatSearchFilter).sort(
      (a, b) => a.sentAt - b.sentAt
    );
  }, [messages, searchOpen, chatSearchQ, chatSearchFilter]);

  const chatSummary = useMemo(
    () => (showSummaryModal ? summarizeConversation(messages, lang) : null),
    [showSummaryModal, messages, lang]
  );

  // Group messages by day and track consecutive runs from the same sender
  const timelineItems = useMemo(() => {
    const items: Array<
      | {kind: 'date'; key: string; label: string}
      | {kind: 'msg'; msg: ChatMessage; isFirstInGroup: boolean; isLastInGroup: boolean}
    > = [];

    let lastDateKey = '';
    for (let i = 0; i < visibleMessages.length; i++) {
      const m = visibleMessages[i];
      const dKey = getDateKey(m.sentAt);
      if (dKey !== lastDateKey) {
        items.push({
          kind: 'date',
          key: `date_${dKey}_${i}`,
          label: formatDateHeader(m.sentAt, lang, t.today, t.yesterday),
        });
        lastDateKey = dKey;
      }

      const prev = visibleMessages[i - 1];
      const next = visibleMessages[i + 1];
      const sameAsPrev =
        prev &&
        getDateKey(prev.sentAt) === dKey &&
        prev.senderId === m.senderId &&
        m.sentAt - prev.sentAt < 5 * 60 * 1000;
      const sameAsNext =
        next &&
        getDateKey(next.sentAt) === dKey &&
        next.senderId === m.senderId &&
        next.sentAt - m.sentAt < 5 * 60 * 1000;

      items.push({
        kind: 'msg',
        msg: m,
        isFirstInGroup: !sameAsPrev,
        isLastInGroup: !sameAsNext,
      });
    }

    return items;
  }, [visibleMessages, lang, t.today, t.yesterday]);

  const smartTemplates = useMemo(() => generateSmartTemplates(lang), [lang]);

  if (!thread) {
    return (
      <div className="flex-1 h-full flex flex-col items-center justify-center p-6 sm:p-8 text-center tg-chat-wallpaper">
        <div className="rounded-3xl rasano-glass border border-black/[0.08] dark:border-white/[0.09] px-7 py-8 max-w-md w-full space-y-5 rasano-pop-in">
          <div className="flex items-center justify-center gap-4">
            {yaldaMode && <YaldaWatermelon size={44} className="drop-shadow-sm" />}
            <RasanoLogo size={68} className="rounded-2xl shadow-md" />
            {yaldaMode && <YaldaPomegranate size={44} className="drop-shadow-sm" />}
          </div>
          {yaldaMode && (
            <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">
              {t.yaldaGreetingBanner}
            </p>
          )}
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.selectChatPrompt}</h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-[#9cb0c5] leading-relaxed">
              {t.selectChatSub}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onSelectSavedMessages && (
              <button
                type="button"
                onClick={onSelectSavedMessages}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-gradient-to-r from-[#229ED9] to-[#3390ec] hover:brightness-105 active:scale-[0.98] px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-[#3390ec]/25 transition cursor-pointer whitespace-nowrap"
              >
                <Bookmark className="w-4 h-4 shrink-0" />
                <span>{t.savedMessages}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAtlasLab}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-black/[0.09] dark:border-white/[0.1] bg-white/85 dark:bg-[#202b36] hover:bg-white dark:hover:bg-[#283544] active:scale-[0.98] px-4 py-2 text-xs font-semibold text-slate-800 dark:text-white transition cursor-pointer whitespace-nowrap"
            >
              <Cpu className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{t.atlasLab}</span>
            </button>
            {onOpenNewGroup && (
              <button
                type="button"
                onClick={onOpenNewGroup}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-black/[0.09] dark:border-white/[0.1] bg-white/85 dark:bg-[#202b36] hover:bg-white dark:hover:bg-[#283544] active:scale-[0.98] px-4 py-2 text-xs font-semibold text-slate-800 dark:text-white transition cursor-pointer whitespace-nowrap"
              >
                <Users className="w-4 h-4 text-[#3390ec] shrink-0" />
                <span>{t.newGroup}</span>
              </button>
            )}
          </div>

          <p className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] text-[11px] text-slate-500 dark:text-[#7f91a4]">
            {t.studioCredit}
          </p>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    const textToSend = (overrideText ?? draft).trim();
    if (!textToSend || sending) return;

    setSending(true);
    setUploadError('');
    setShowEmojiPicker(false);
    try {
      if (editingMsg) {
        await onEditMessage(editingMsg, textToSend);
        setEditingMsg(null);
      } else {
        await onSendMessage({
          text: textToSend,
          type: 'text',
          replyId: replyingTo?.id,
          replyText: replyingTo?.text?.slice(0, 120),
        });
        setReplyingTo(null);
      }
      learnFromMessage(textToSend);
      if (!overrideText) setDraft('');
      setTimeout(() => scrollToBottom('smooth'), 40);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const check = validateUploadFile(file);
    if (!check.ok) {
      setUploadError(check.code === 'TOO_LARGE' ? t.uploadTooLarge : t.uploadBlockedType);
      return;
    }
    setUploadError('');
    setPendingMediaFile(file);
  };

  const handleSendOptimizedFile = async (selectedFile: File, captionNote?: string) => {
    setUploading(true);
    setUploadError('');
    try {
      const uploaded = await uploadMediaChunked(currentUser.uid, selectedFile);
      const caption = draft.trim() || captionNote || selectedFile.name;
      await onSendMessage({
        text: caption,
        type: uploaded.wireType,
        fileId: uploaded.fileId,
        fileName: uploaded.fileName,
        mimeType: uploaded.mimeType,
        replyId: replyingTo?.id,
        replyText: replyingTo?.text?.slice(0, 120),
      });
      setDraft('');
      setReplyingTo(null);
      setPendingMediaFile(null);
      setTimeout(() => scrollToBottom('smooth'), 60);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      setUploading(false);
    }
  };

  const handlePolishDraft = () => {
    const analysis = analyzeWriting(draft, lexicon, lang);
    if (analysis.changed) {
      for (const fix of analysis.fixes) {
        if (fix.kind === 'typo' || fix.kind === 'lexicon') {
          learnFixPair(fix.from, fix.to);
        }
      }
      setDraft(analysis.polished);
      setPolishedToast(true);
      setTimeout(() => setPolishedToast(false), 1600);
    }
    textareaRef.current?.focus();
  };

  const handleToggleTranslateMsg = (msg: ChatMessage) => {
    if (!msg.text) return;
    setTranslatedMap((prev) => {
      if (prev[msg.id]) {
        const next = {...prev};
        delete next[msg.id];
        return next;
      }
      const res = translateOffline(msg.text, undefined, lexicon, lang);
      return {...prev, [msg.id]: res.translated};
    });
    setActiveMsgMenuId(null);
  };

  const handleToggleSpeakMsg = (msg: ChatMessage) => {
    if (!msg.text) return;
    if (speakingMsgId === msg.id) {
      stopSpeakingLocal();
      setSpeakingMsgId(null);
      return;
    }
    const ok = speakTextLocal(msg.text, lang, () => setSpeakingMsgId(null));
    if (ok) setSpeakingMsgId(msg.id);
  };

  const handleCopy = (msg: ChatMessage) => {
    if (!msg.text) return;
    void navigator.clipboard?.writeText(msg.text);
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1500);
    setActiveMsgMenuId(null);
  };

  const handleToggleReaction = (msgId: string, emoji: string) => {
    setReactionsMap((prev) => {
      const current = {...(prev[msgId] || {})};
      if (current[emoji]) {
        delete current[emoji];
      } else {
        current[emoji] = true;
      }
      const next = {...prev};
      if (Object.keys(current).length === 0) {
        delete next[msgId];
      } else {
        next[msgId] = current;
      }
      writeJsonStorage(reactionsKey, next);
      return next;
    });
    setActiveMsgMenuId(null);
  };

  const handleTogglePin = (msg: ChatMessage) => {
    setPinnedMap((prev) => {
      const next = {...prev};
      if (next[thread.chatId] === msg.id) {
        delete next[thread.chatId];
      } else {
        next[thread.chatId] = msg.id;
      }
      writeJsonStorage(pinsKey, next);
      return next;
    });
    setActiveMsgMenuId(null);
  };

  const handleBookmark = async (msg: ChatMessage) => {
    if (!onBookmarkToSaved) return;
    setActiveMsgMenuId(null);
    try {
      await onBookmarkToSaved(msg);
      setSavedToastId(msg.id);
      setTimeout(() => setSavedToastId(null), 1600);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStartVoiceRecording = async () => {
    if (isRecording || uploading) return;
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setUploadError(t.voiceUnsupported);
      return;
    }
    setUploadError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/ogg')
        ? 'audio/ogg'
        : '';
      const recorder = mimeType ? new MediaRecorder(stream, {mimeType}) : new MediaRecorder(stream);
      recordChunksRef.current = [];
      cancelRecordRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (cancelRecordRef.current) return;
        const cleanMime = (recorder.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(recordChunksRef.current, {type: cleanMime});
        if (blob.size < 200) return;
        const ext = cleanMime.includes('ogg') ? 'ogg' : cleanMime.includes('mp4') ? 'm4a' : 'webm';
        const voiceFile = new File([blob], `voice_${Date.now()}.${ext}`, {type: cleanMime});
        void (async () => {
          setUploading(true);
          try {
            const uploaded = await uploadMediaChunked(currentUser.uid, voiceFile);
            await onSendMessage({
              text: lang === 'fa' ? 'پیام صوتی' : 'Voice message',
              type: 'file',
              fileId: uploaded.fileId,
              fileName: uploaded.fileName,
              mimeType: uploaded.mimeType,
              replyId: replyingTo?.id,
              replyText: replyingTo?.text?.slice(0, 120),
            });
            setReplyingTo(null);
            setTimeout(() => scrollToBottom('smooth'), 60);
          } catch (err) {
            setUploadError(err instanceof Error ? err.message : String(err));
          } finally {
            setUploading(false);
          }
        })();
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setUploadError(t.voiceMicDenied);
    }
  };

  const pinnedMsgId = pinnedMap[thread.chatId];
  const pinnedMessage = pinnedMsgId
    ? messages.find((m) => m.id === pinnedMsgId && !m.deleted) || null
    : null;

  const jumpToMessage = (msgId: string) => {
    const el = document.getElementById(`rasano-msg-${msgId}`);
    if (el) {
      el.scrollIntoView({behavior: 'smooth', block: 'center'});
    }
  };

  const threadDisplayTitle = thread.chatType === 'saved' ? t.savedMessages : thread.title;

  return (
    <section className="flex-1 h-full flex flex-col relative min-w-0 tg-chat-wallpaper">
      {/* Telegram Top Bar */}
      <header className="h-[60px] px-3 sm:px-4 border-b border-black/[0.07] dark:border-white/[0.07] bg-white/95 dark:bg-[#17212b]/95 backdrop-blur-md flex items-center justify-between gap-3 shrink-0 z-10">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBackMobile}
            className="md:hidden min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer shrink-0"
            aria-label="Back"
          >
            {lang === 'fa' ? <ArrowRight className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={onToggleInfoDrawer}
            className="flex items-center gap-3 min-w-0 text-start hover:opacity-90 transition cursor-pointer"
          >
            <Avatar
              name={threadDisplayTitle}
              seed={thread.chatId}
              type={thread.chatType}
              size="md"
            />
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white truncate leading-tight">
                {threadDisplayTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#7f91a4] truncate mt-0.5">
                {thread.chatType === 'saved'
                  ? t.savedSub
                  : thread.chatType === 'group'
                  ? `${thread.grpMembers?.length || 1} ${t.membersCount}`
                  : thread.username
                  ? `@${thread.username}`
                  : t.onlineStatus}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            title={t.atlasTabSearch}
            aria-label={t.atlasTabSearch}
            className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full transition cursor-pointer ${
              searchOpen
                ? 'bg-[#3390ec]/15 text-[#3390ec] dark:text-[#6ab3f3]'
                : 'text-slate-500 dark:text-[#7f91a4] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Search className="w-4.5 h-4.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowSummaryModal(true)}
            title={t.atlasSummarizeChat}
            aria-label={t.atlasSummarizeChat}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-slate-500 dark:text-[#7f91a4] hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
          >
            <Sparkles className="w-4.5 h-4.5" />
          </button>
          <button
            type="button"
            onClick={onOpenAtlasLab}
            title={t.atlasLab}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-[#2277cc] dark:text-[#6ab3f3] hover:bg-[#3390ec]/10 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Cpu className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{t.atlasEngineBadge}</span>
          </button>
          <button
            type="button"
            onClick={onToggleInfoDrawer}
            title={t.chatInfoTitle}
            aria-label={t.chatInfoTitle}
            className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full transition cursor-pointer ${
              showInfoDrawer
                ? 'bg-[#3390ec]/15 text-[#3390ec] dark:text-[#6ab3f3]'
                : 'text-slate-500 dark:text-[#7f91a4] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Info className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Pinned Message Banner */}
      {pinnedMessage && (
        <div className="px-3 sm:px-4 py-1.5 border-b border-black/[0.06] dark:border-white/[0.06] bg-white/95 dark:bg-[#17212b]/95 backdrop-blur-md flex items-center justify-between gap-2 shrink-0 z-10">
          <button
            type="button"
            onClick={() => jumpToMessage(pinnedMessage.id)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-start cursor-pointer"
          >
            <span className="w-0.5 h-7 rounded-full bg-[#3390ec] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#3390ec] dark:text-[#6ab3f3]">
                <Pin className="w-3 h-3 shrink-0" />
                <span>{t.pinnedMessageLabel}</span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {pinnedMessage.text || pinnedMessage.fileName}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => handleTogglePin(pinnedMessage)}
            title={t.unpinMessage}
            aria-label={t.unpinMessage}
            className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Offline Search Strip */}
      {searchOpen && (
        <div className="px-3 sm:px-4 py-2 border-b border-black/[0.07] dark:border-white/[0.07] bg-white/95 dark:bg-[#17212b]/95 backdrop-blur-md space-y-2 shrink-0 z-10">
          <div className="flex items-center gap-2 max-w-3xl mx-auto">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={chatSearchQ}
                onChange={(e) => setChatSearchQ(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full rounded-xl bg-slate-100 dark:bg-[#0e1621] ps-9 pe-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#3390ec]/40"
              />
            </div>
            <span className="text-[11px] text-slate-500 dark:text-[#7f91a4] tabular-nums whitespace-nowrap shrink-0">
              {formatNum(visibleMessages.length, lang)}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setChatSearchQ('');
                setChatSearchFilter('all');
              }}
              className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
              aria-label={t.close}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-3xl mx-auto">
            {(
              [
                ['all', t.atlasSearchAll],
                ['text', t.atlasSearchText],
                ['media', t.atlasSearchMedia],
                ['file', t.atlasSearchFile],
                ['link', t.atlasSearchLink],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setChatSearchFilter(key)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                  chatSearchFilter === key
                    ? 'bg-[#3390ec] text-white'
                    : 'bg-slate-100 dark:bg-[#0e1621] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#202b36]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Scrollable Message Stream */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-3 sm:px-6 lg:px-10 py-3"
      >
        <div className="max-w-3xl mx-auto flex flex-col">
          {messages.length === 0 && (
            <div className="my-12 mx-auto rounded-2xl bg-black/15 dark:bg-[#17212b]/80 backdrop-blur-sm px-5 py-3 text-xs text-white/95 dark:text-slate-300 text-center max-w-xs">
              {t.startTypingHint}
            </div>
          )}

          {timelineItems.map((item) => {
            if (item.kind === 'date') {
              return (
                <div key={item.key} className="flex justify-center my-3">
                  <span className="rounded-full bg-slate-900/25 dark:bg-[#182533]/85 backdrop-blur-sm px-3.5 py-1 text-[11px] font-medium text-white tabular-nums">
                    {item.label}
                  </span>
                </div>
              );
            }

            const {msg, isFirstInGroup, isLastInGroup} = item;
            const isMe = msg.senderId === currentUser.uid;
            const timeStr = new Date(msg.sentAt).toLocaleTimeString(lang === 'fa' ? 'fa-IR' : 'en-US', {
              hour: '2-digit',
              minute: '2-digit',
            });

            // Detect multi-amount totals inline locally
            const msgReading =
              !msg.deleted && msg.text && msg.text.length > 10 ? analyzeReading(msg.text, lang) : null;
            const hasMultiAmounts = Boolean(msgReading && msgReading.amounts.length >= 2);

            const bubbleRadius = isMe
              ? isLastInGroup
                ? 'rounded-2xl rounded-ee-[4px]'
                : 'rounded-2xl'
              : isLastInGroup
              ? 'rounded-2xl rounded-es-[4px]'
              : 'rounded-2xl';

            return (
              <div
                key={msg.id}
                id={`rasano-msg-${msg.id}`}
                className={`flex flex-col rasano-msg-in ${isMe ? 'items-end' : 'items-start'} ${
                  isFirstInGroup ? 'mt-2.5' : 'mt-1'
                } group`}
              >
                <div
                  onClick={() => {
                    setActiveMsgMenuId((prev) => (prev === msg.id ? null : msg.id));
                    setOpenReactionMsgId(null);
                  }}
                  className={`relative max-w-[90%] sm:max-w-[76%] lg:max-w-[68%] px-3.5 pt-2 pb-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-colors ${bubbleRadius} ${
                    isMe
                      ? 'bg-[#eeffde] dark:bg-[#2b5278] text-slate-900 dark:text-[#f5f5f5]'
                      : 'bg-white dark:bg-[#182533] text-slate-900 dark:text-[#f5f5f5]'
                  }`}
                >
                  {thread.chatType === 'group' && !isMe && isFirstInGroup && (
                    <div className="text-xs font-semibold text-[#3390ec] dark:text-[#6ab3f3] mb-0.5">
                      {msg.senderDisplayName || `@${msg.senderUsername}`}
                    </div>
                  )}

                  {msg.fwdFrom && !msg.deleted && (
                    <div className="text-[11px] font-medium text-[#2b7fd1] dark:text-[#6ab3f3] mb-1 flex items-center gap-1">
                      <Forward className="w-3 h-3 shrink-0" />
                      <span>
                        {t.forwardedFromLabel}: {msg.fwdFrom}
                      </span>
                    </div>
                  )}

                  {msg.replyText && !msg.deleted && (
                    <div
                      className={`mb-1.5 rounded-lg px-2.5 py-1.5 text-xs ${
                        isMe
                          ? 'bg-[#3c9a42]/12 dark:bg-white/10 text-slate-700 dark:text-slate-100'
                          : 'bg-[#3390ec]/10 dark:bg-[#5288c1]/18 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <div className="text-[11px] font-semibold text-[#2a8238] dark:text-[#7bc3ff] truncate">
                        {t.replyingTo}
                      </div>
                      <div className="truncate opacity-85">{msg.replyText}</div>
                    </div>
                  )}

                  {!msg.deleted && msg.fileId && (
                    <MediaAttachmentView msg={msg} lang={lang} onPreviewImage={setPreviewImage} />
                  )}

                  {msg.deleted ? (
                    <div className="flex items-end gap-2">
                      <p className="text-xs italic text-slate-500 dark:text-slate-300/75 py-0.5">
                        {t.deletedMessageText}
                      </p>
                      <span className="text-[10px] tabular-nums text-slate-400 dark:text-slate-300/60 shrink-0 ms-auto">
                        {timeStr}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-end gap-x-2.5">
                      {msg.text && (
                        <p className="text-[14.5px] whitespace-pre-wrap break-words leading-[1.55] flex-1 min-w-0">
                          {renderSafeMessageText(msg.text, isMe)}
                        </p>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 text-[10.5px] tabular-nums ms-auto shrink-0 pb-[1px] ${
                          isMe
                            ? 'text-[#4fa854] dark:text-[#86b4e0]'
                            : 'text-slate-400 dark:text-[#708499]'
                        }`}
                      >
                        {msg.editedAt && <span>{t.editedLabel}</span>}
                        <span>{timeStr}</span>
                        {isMe &&
                          (msg.status === 'sending' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <CheckCheck className="w-3.5 h-3.5" />
                          ))}
                      </span>
                    </div>
                  )}

                  {!msg.deleted && translatedMap[msg.id] && (
                    <div className="mt-1.5 pt-1.5 border-t border-black/[0.08] dark:border-white/[0.1] text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#2b7fd1] dark:text-[#6ab3f3] mb-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Languages className="w-3 h-3" />
                          <span>{t.atlasTranslateBtn}</span>
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleTranslateMsg(msg);
                          }}
                          className="opacity-75 hover:opacity-100 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <p dir="auto" className="whitespace-pre-wrap break-words">
                        {translatedMap[msg.id]}
                      </p>
                    </div>
                  )}
                </div>

                {/* Saved Reactions Pills */}
                {!msg.deleted && reactionsMap[msg.id] && Object.keys(reactionsMap[msg.id]).length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {Object.keys(reactionsMap[msg.id]).map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleToggleReaction(msg.id, emoji)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#3390ec]/15 border border-[#3390ec]/30 px-2 py-0.5 text-xs hover:bg-[#3390ec]/25 transition cursor-pointer"
                      >
                        <span>{emoji}</span>
                        <span className="text-[10px] font-medium text-[#2277cc] dark:text-[#7bc3ff] tabular-nums">
                          1
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Inline Local Auto-Total Chip (only when 2+ amounts detected in message) */}
                {hasMultiAmounts && msgReading && (
                  <button
                    type="button"
                    onClick={() => setAnalyzedMsg(msg)}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-600/90 text-white px-2.5 py-0.5 text-[11px] font-medium shadow-xs hover:bg-emerald-500 transition cursor-pointer tabular-nums"
                  >
                    <Cpu className="w-3 h-3" />
                    <span>
                      {t.atlasAmountsTotal}: {formatNum(msgReading.amountsSum, lang)}{' '}
                      {msgReading.amountsUnit}
                    </span>
                  </button>
                )}

                {/* Hover / Tap compact action toolbar + expandable reaction picker */}
                {!msg.deleted && (
                  <div
                    className={`mt-1 flex flex-col ${isMe ? 'items-end' : 'items-start'} gap-1 transition-opacity ${
                      activeMsgMenuId === msg.id || speakingMsgId === msg.id || openReactionMsgId === msg.id
                        ? 'opacity-100'
                        : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto'
                    }`}
                  >
                    {openReactionMsgId === msg.id && (
                      <div className="flex items-center gap-1 rounded-full bg-white/95 dark:bg-[#1f2c3a]/95 border border-black/[0.08] dark:border-white/10 shadow-md px-2 py-1 rasano-pop-in">
                        {REACTION_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              handleToggleReaction(msg.id, emoji);
                              setOpenReactionMsgId(null);
                            }}
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-sm hover:scale-125 transition cursor-pointer ${
                              reactionsMap[msg.id]?.[emoji] ? 'bg-[#3390ec]/20' : 'hover:bg-slate-100 dark:hover:bg-white/10'
                            }`}
                            title={t.reactLabel}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-0.5 rounded-full bg-white/95 dark:bg-[#1f2c3a]/95 backdrop-blur-md border border-black/[0.07] dark:border-white/10 shadow-sm px-1.5 py-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenReactionMsgId((prev) => (prev === msg.id ? null : msg.id))
                        }
                        className={`p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer ${
                          openReactionMsgId === msg.id
                            ? 'text-[#3390ec]'
                            : 'text-slate-600 dark:text-slate-300 hover:text-[#3390ec]'
                        }`}
                        title={t.reactLabel}
                        aria-label={t.reactLabel}
                      >
                        <SmilePlus className="w-3.5 h-3.5" />
                      </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingTo(msg);
                        setEditingMsg(null);
                        setActiveMsgMenuId(null);
                        textareaRef.current?.focus();
                      }}
                      className="p-1.5 rounded-full text-slate-600 dark:text-slate-300 hover:text-[#3390ec] hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                      title={t.reply}
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTogglePin(msg)}
                      className={`p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer ${
                        pinnedMsgId === msg.id
                          ? 'text-[#3390ec]'
                          : 'text-slate-600 dark:text-slate-300 hover:text-[#3390ec]'
                      }`}
                      title={pinnedMsgId === msg.id ? t.unpinMessage : t.pinMessage}
                    >
                      {pinnedMsgId === msg.id ? (
                        <PinOff className="w-3.5 h-3.5" />
                      ) : (
                        <Pin className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {onBookmarkToSaved && thread.chatType !== 'saved' && (
                      <button
                        type="button"
                        onClick={() => void handleBookmark(msg)}
                        className="p-1.5 rounded-full text-slate-600 dark:text-slate-300 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                        title={t.bookmarkToSaved}
                      >
                        {savedToastId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    {msg.text && (
                      <button
                        type="button"
                        onClick={() => {
                          setAnalyzedMsg(msg);
                          setActiveMsgMenuId(null);
                        }}
                        className="p-1.5 rounded-full text-slate-600 dark:text-slate-300 hover:text-emerald-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                        title={t.atlasAnalyzeMsg}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {msg.text && (
                      <button
                        type="button"
                        onClick={() => handleToggleTranslateMsg(msg)}
                        className={`p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer ${
                          translatedMap[msg.id]
                            ? 'text-[#3390ec]'
                            : 'text-slate-600 dark:text-slate-300 hover:text-[#3390ec]'
                        }`}
                        title={t.atlasTranslateBtn}
                      >
                        <Languages className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {msg.text && isSpeechSupported() && (
                      <button
                        type="button"
                        onClick={() => handleToggleSpeakMsg(msg)}
                        className={`p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer ${
                          speakingMsgId === msg.id
                            ? 'text-rose-500'
                            : 'text-slate-600 dark:text-slate-300 hover:text-[#3390ec]'
                        }`}
                        title={speakingMsgId === msg.id ? t.atlasStopAloud : t.atlasReadAloud}
                      >
                        {speakingMsgId === msg.id ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onForwardRequest(msg);
                        setActiveMsgMenuId(null);
                      }}
                      className="p-1.5 rounded-full text-slate-600 dark:text-slate-300 hover:text-emerald-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                      title={t.forward}
                    >
                      <Forward className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(msg)}
                      className="p-1.5 rounded-full text-slate-600 dark:text-slate-300 hover:text-[#3390ec] hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                      title={t.copyText}
                    >
                      {copiedId === msg.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {isMe && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsg(msg);
                            setDraft(msg.text);
                            setReplyingTo(null);
                            setActiveMsgMenuId(null);
                            textareaRef.current?.focus();
                          }}
                          className="p-1.5 rounded-full text-slate-600 dark:text-slate-300 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                          title={t.edit}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void onDeleteMessage(msg);
                            setActiveMsgMenuId(null);
                          }}
                          className="p-1.5 rounded-full text-slate-600 dark:text-slate-300 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                          title={t.deleteMsg}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Floating scroll-to-bottom button */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          title={t.scrollToBottom}
          aria-label={t.scrollToBottom}
          className="absolute bottom-24 end-5 w-10 h-10 rounded-full bg-white dark:bg-[#17212b] border border-black/[0.08] dark:border-white/10 shadow-lg text-slate-600 dark:text-slate-200 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-[#202b36] transition cursor-pointer z-20"
        >
          <ArrowDown className="w-5 h-5" />
        </button>
      )}

      {/* Composer Region */}
      <div className="px-3 sm:px-6 lg:px-10 pb-3 pb-safe shrink-0 z-10">
        <div className="max-w-3xl mx-auto space-y-2">
          {/* Upload / send error notice */}
          {uploadError && (
            <div className="rounded-xl bg-rose-500/90 text-white px-3.5 py-2 text-xs flex items-center justify-between gap-2">
              <span className="truncate">{uploadError}</span>
              <button type="button" onClick={() => setUploadError('')} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Live ATLAS AI Calculation Card */}
          {liveAtlas && (
            <div className="rounded-2xl border border-emerald-500/30 bg-white/95 dark:bg-[#132a2c]/95 backdrop-blur-xl px-4 py-2.5 shadow-md flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <Cpu className="w-3.5 h-3.5 shrink-0" />
                  <span>{liveAtlas.title}</span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {liveAtlas.primaryValue}
                </div>
                {liveAtlas.details.length > 0 && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                    {liveAtlas.details.join(' · ')}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setDraft(liveAtlas.formattedReply)}
                  className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-200 hover:bg-emerald-500/20 transition whitespace-nowrap cursor-pointer"
                >
                  {t.insertAtlasResult}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleSubmit(undefined, `${draft.trim()}\n= ${liveAtlas.formattedReply}`)
                  }
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition whitespace-nowrap cursor-pointer"
                >
                  {t.sendAtlasResult}
                </button>
              </div>
            </div>
          )}

          {/* Quick Polish Banner / Toast */}
          {polishedToast && (
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-white/90 dark:bg-[#17212b]/90 w-fit px-3 py-1 rounded-full shadow-xs">
              {t.atlasPolishedToast}
            </div>
          )}

          {/* Inline Sentence Completion Suggestion */}
          {sentenceCompletion && !editingMsg && (
            <button
              type="button"
              onClick={() => {
                setDraft((prev) => prev + sentenceCompletion);
                textareaRef.current?.focus();
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/92 dark:bg-[#17212b]/92 border border-[#3390ec]/30 px-3 py-1 text-xs text-[#2277cc] dark:text-[#6ab3f3] hover:bg-white dark:hover:bg-[#202b36] transition cursor-pointer shadow-xs"
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span className="font-medium truncate max-w-[220px]">{sentenceCompletion}</span>
              <span className="text-[10px] opacity-65 whitespace-nowrap shrink-0">Tab</span>
            </button>
          )}

          {/* Quick Reply Suggestions */}
          {!draft && !editingMsg && quickReplies.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {quickReplies.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void handleSubmit(undefined, chip)}
                  className="rounded-full bg-white/90 dark:bg-[#17212b]/90 border border-black/[0.06] dark:border-white/[0.08] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#232e3c] transition whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          {/* Smart Message Templates Popover */}
          {showTemplates && (
            <div className="rounded-2xl border border-black/[0.08] dark:border-white/10 bg-white/95 dark:bg-[#17212b]/95 backdrop-blur-lg shadow-xl p-3 space-y-2 max-w-md rasano-pop-in">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-[#d6e0ea]">
                <span>{t.smartTemplatesTitle}</span>
                <button
                  type="button"
                  onClick={() => setShowTemplates(false)}
                  className="p-1 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  aria-label={t.close}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {smartTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setDraft(tpl.body);
                      setShowTemplates(false);
                      textareaRef.current?.focus();
                    }}
                    className="rounded-xl border border-black/[0.06] dark:border-white/[0.07] bg-slate-50 dark:bg-[#202b36] hover:border-[#3390ec]/50 hover:bg-[#3390ec]/[0.06] px-3 py-2 text-start transition cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-[#2277cc] dark:text-[#6ab3f3]">
                      {tpl.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#8ca0b5] line-clamp-2 mt-0.5">
                      {tpl.body}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Yalda Night & Hafez Pack Popover */}
          {showYaldaPack && (
            <div className="rounded-2xl border border-rose-500/25 bg-white/95 dark:bg-[#17212b]/95 backdrop-blur-lg shadow-xl p-3.5 space-y-3 max-w-lg rasano-pop-in">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-300">
                  <YaldaWatermelon size={20} />
                  <span>{t.yaldaPackTitle}</span>
                  <YaldaPomegranate size={20} />
                </div>
                <button
                  type="button"
                  onClick={() => setShowYaldaPack(false)}
                  className="p-1 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  aria-label={t.close}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Offline Hafez Yalda Omen Card */}
              {(() => {
                const poem = YALDA_HAFEZ_POEMS[hafezIndex % YALDA_HAFEZ_POEMS.length];
                const formatted = formatHafezMessage(poem, lang);
                return (
                  <div className="rounded-xl border border-rose-500/20 bg-gradient-to-br from-rose-500/[0.07] via-amber-500/[0.04] to-emerald-500/[0.06] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                        <YaldaLanternStar size={15} />
                        <span>{t.yaldaHafezTitle}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setHafezIndex((i) => (i + 1) % YALDA_HAFEZ_POEMS.length)
                        }
                        className="rounded-lg border border-rose-500/25 bg-white/80 dark:bg-[#202b36] px-2 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-white dark:hover:bg-[#273543] transition cursor-pointer whitespace-nowrap"
                      >
                        {t.yaldaNextHafez}
                      </button>
                    </div>
                    <p dir="rtl" className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-white leading-relaxed">
                      «{poem.coupletFa}»
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-[#9cb0c5] leading-relaxed">
                      {lang === 'fa' ? poem.meaningFa : poem.meaningEn}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(formatted);
                          setShowYaldaPack(false);
                          textareaRef.current?.focus();
                        }}
                        className="rounded-lg border border-black/[0.08] dark:border-white/[0.1] bg-white/85 dark:bg-[#202b36] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-white transition cursor-pointer"
                      >
                        {t.yaldaInsertHafez}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowYaldaPack(false);
                          void handleSubmit(undefined, formatted);
                        }}
                        className="rounded-lg bg-gradient-to-r from-[#be123c] to-[#15803d] hover:brightness-105 px-3 py-1 text-[11px] font-semibold text-white transition cursor-pointer"
                      >
                        {t.yaldaSendHafez}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Yalda Quick Greeting Presets */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {YALDA_GREETINGS.map((yg) => {
                  const body = lang === 'fa' ? yg.textFa : yg.textEn;
                  return (
                    <button
                      key={yg.id}
                      type="button"
                      onClick={() => {
                        setDraft(body);
                        setShowYaldaPack(false);
                        textareaRef.current?.focus();
                      }}
                      className="rounded-xl border border-black/[0.06] dark:border-white/[0.07] bg-slate-50 dark:bg-[#202b36] hover:border-rose-500/40 hover:bg-rose-500/[0.05] px-3 py-2 text-start transition cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                        {lang === 'fa' ? yg.labelFa : yg.labelEn}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#8ca0b5] line-clamp-1 mt-0.5">
                        {body}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Emoji Picker Popover */}
          {showEmojiPicker && (
            <div className="rounded-2xl border border-black/[0.08] dark:border-white/10 bg-white/95 dark:bg-[#17212b]/95 backdrop-blur-lg shadow-xl p-2.5 grid grid-cols-8 gap-1 w-fit rasano-pop-in">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setDraft((prev) => prev + em);
                    textareaRef.current?.focus();
                  }}
                  className="w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center text-lg cursor-pointer transition"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {/* Telegram Floating Composer Bar */}
          <form onSubmit={handleSubmit} className="flex items-end gap-2">
            <div className="flex-1 min-w-0 rounded-2xl bg-white dark:bg-[#17212b] border border-black/[0.07] dark:border-white/[0.08] shadow-sm overflow-hidden">
              {(replyingTo || editingMsg) && (
                <div className="px-3.5 py-2 border-b border-black/[0.06] dark:border-white/[0.06] bg-slate-50/80 dark:bg-[#1c2834] flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex items-center gap-2">
                    {editingMsg ? (
                      <Pencil className="w-3.5 h-3.5 text-[#3390ec] shrink-0" />
                    ) : (
                      <Reply className="w-3.5 h-3.5 text-[#3390ec] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-[#3390ec] dark:text-[#6ab3f3]">
                        {editingMsg ? t.editingMessage : t.replyingTo}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 truncate">
                        {(editingMsg || replyingTo)?.text}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyingTo(null);
                      setEditingMsg(null);
                      if (editingMsg) setDraft('');
                    }}
                    className="p-1 rounded-full text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {isRecording ? (
                <div className="flex items-center justify-between gap-3 px-3 py-2 min-h-[52px]">
                  <div className="flex items-center gap-2.5 text-rose-500 font-semibold text-sm tabular-nums">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                    <span>{formatRecordTime(recordSeconds)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => stopRecorderCleanup(true)}
                    className="rounded-xl px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    {t.voiceCancel}
                  </button>
                </div>
              ) : (
                <div className="flex items-end gap-1 px-1.5 py-1.5">
                  <input ref={fileInputRef} type="file" className="hidden" onChange={handleFilePick} />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    title={t.attachFile}
                    aria-label={t.attachFile}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-500 dark:text-[#7f91a4] hover:text-[#3390ec] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition shrink-0 cursor-pointer"
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>

                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab' && sentenceCompletion && !editingMsg) {
                        e.preventDefault();
                        setDraft((prev) => prev + sentenceCompletion);
                        return;
                      }
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSubmit();
                      }
                    }}
                    placeholder={uploading ? t.uploadingMedia : t.typeMessage}
                    className="flex-1 max-h-36 min-h-[40px] resize-none bg-transparent px-2 py-2 text-[14.5px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#6c7d90] focus:outline-none leading-relaxed"
                  />

                  {showPolishBtn && (
                    <button
                      type="button"
                      onClick={handlePolishDraft}
                      title={t.atlasPolishBtn}
                      aria-label={t.atlasPolishBtn}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 transition shrink-0 cursor-pointer"
                    >
                      <Wand2 className="w-4.5 h-4.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowYaldaPack((v) => !v);
                      setShowTemplates(false);
                      setShowEmojiPicker(false);
                    }}
                    title={t.yaldaPackTitle}
                    aria-label={t.yaldaPackTitle}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full transition shrink-0 cursor-pointer ${
                      showYaldaPack
                        ? 'bg-rose-500/15'
                        : 'hover:bg-rose-500/10'
                    }`}
                  >
                    <YaldaWatermelon size={20} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowTemplates((v) => !v);
                      setShowYaldaPack(false);
                      setShowEmojiPicker(false);
                    }}
                    title={t.smartTemplatesBtn}
                    aria-label={t.smartTemplatesBtn}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full transition shrink-0 cursor-pointer ${
                      showTemplates
                        ? 'text-[#3390ec] bg-[#3390ec]/10'
                        : 'text-slate-500 dark:text-[#7f91a4] hover:text-[#3390ec] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <FileCode2 className="w-4.5 h-4.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowEmojiPicker((v) => !v);
                      setShowTemplates(false);
                      setShowYaldaPack(false);
                    }}
                    title={t.emojiLabel}
                    aria-label={t.emojiLabel}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full transition shrink-0 cursor-pointer ${
                      showEmojiPicker
                        ? 'text-[#3390ec] bg-[#3390ec]/10'
                        : 'text-slate-500 dark:text-[#7f91a4] hover:text-[#3390ec] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <Smile className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>

            {isRecording ? (
              <button
                type="button"
                onClick={() => stopRecorderCleanup(false)}
                aria-label={t.voiceStopAndSend}
                title={t.voiceStopAndSend}
                className="w-12 h-12 rounded-full bg-rose-500 hover:bg-rose-600 text-white shadow-md flex items-center justify-center transition shrink-0 cursor-pointer"
              >
                <Square className="w-4.5 h-4.5 fill-current" />
              </button>
            ) : !draft.trim() && !editingMsg ? (
              <button
                type="button"
                disabled={sending || uploading}
                onClick={() => void handleStartVoiceRecording()}
                aria-label={t.voiceRecord}
                title={t.voiceRecord}
                className="w-12 h-12 rounded-full bg-[#3390ec] hover:bg-[#287fd6] text-white shadow-md flex items-center justify-center disabled:opacity-45 transition shrink-0 cursor-pointer"
              >
                <Mic className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim() || sending || uploading}
                aria-label={t.send}
                className="w-12 h-12 rounded-full bg-[#3390ec] hover:bg-[#287fd6] text-white shadow-md flex items-center justify-center disabled:opacity-45 disabled:hover:bg-[#3390ec] transition shrink-0 cursor-pointer"
              >
                <SendHorizontal className={`w-5 h-5 ${lang === 'fa' ? 'rotate-180' : ''}`} />
              </button>
            )}
          </form>
        </div>
      </div>

      {/* Inline Reading Analyzer Modal */}
      {analyzedMsg && analyzedData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setAnalyzedMsg(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#17212b] p-5 shadow-2xl space-y-3.5 max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4.5 h-4.5 text-[#3390ec]" />
                <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
                  {t.atlasAnalyzeMsg}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAnalyzedMsg(null)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#7f91a4] tabular-nums">
              <span>
                {formatNum(analyzedData.wordCount, lang)} {lang === 'fa' ? 'کلمه' : 'words'} ·{' '}
                {formatReadingDuration(analyzedData.readingTimeSec, lang)}
              </span>
              <span className="font-semibold text-[#2277cc] dark:text-[#6ab3f3]">
                {t.atlasIntentLabel}:{' '}
                {analyzedData.intent === 'financial'
                  ? t.intentFinancial
                  : analyzedData.intent === 'schedule'
                  ? t.intentSchedule
                  : analyzedData.intent === 'technical'
                  ? t.intentTechnical
                  : analyzedData.intent === 'question'
                  ? t.intentQuestion
                  : t.intentGeneral}
              </span>
            </div>

            {analyzedData.summary && (
              <div className="rounded-xl bg-[#3390ec]/[0.08] p-3 text-xs sm:text-sm text-slate-800 dark:text-[#e6edf5] leading-relaxed">
                {analyzedData.summary}
              </div>
            )}

            {analyzedData.amounts.length > 0 && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3 space-y-1.5">
                <div className="flex justify-between items-center text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <span>{t.atlasAmountsTotal}</span>
                  <span className="tabular-nums text-sm">
                    {formatNum(analyzedData.amountsSum, lang)} {analyzedData.amountsUnit}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {analyzedData.amounts.map((a, i) => (
                    <span
                      key={i}
                      className="text-[11px] bg-white/80 dark:bg-[#0e1621] px-2 py-0.5 rounded-md tabular-nums"
                    >
                      {formatNum(a.value, lang)} {a.unit}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(analyzedData.paymentIds.length > 0 ||
              analyzedData.phones.length > 0 ||
              analyzedData.emails.length > 0 ||
              analyzedData.dates.length > 0 ||
              analyzedData.times.length > 0 ||
              analyzedData.hashtags.length > 0 ||
              analyzedData.mentions.length > 0 ||
              analyzedData.links.length > 0) && (
              <div className="space-y-2 text-xs font-mono-tabular" dir="ltr">
                {analyzedData.paymentIds.map((pid) => (
                  <div
                    key={pid}
                    className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 text-emerald-700 dark:text-emerald-300 truncate"
                  >
                    {pid}
                  </div>
                ))}
                {analyzedData.phones.map((p) => (
                  <div key={p} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5">
                    {p}
                  </div>
                ))}
                {analyzedData.emails.map((e) => (
                  <div key={e} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5 truncate">
                    {e}
                  </div>
                ))}
                {analyzedData.dates.map((d) => (
                  <div key={d} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5">
                    {d}
                  </div>
                ))}
                {analyzedData.times.map((tm) => (
                  <div key={tm} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5">
                    {tm}
                  </div>
                ))}
                {analyzedData.hashtags.map((ht) => (
                  <div key={ht} dir="auto" className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5">
                    {ht}
                  </div>
                ))}
                {analyzedData.mentions.map((mn) => (
                  <div key={mn} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5 text-[#3390ec]">
                    {mn}
                  </div>
                ))}
                {analyzedData.links.map((l) => (
                  <div key={l} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5 text-[#3390ec] truncate">
                    {l}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* High-Resolution Image Lightbox Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 backdrop-blur-md p-4 rasano-pop-in"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="w-full max-w-4xl flex items-center justify-between gap-3 mb-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-xs sm:text-sm font-medium truncate" dir="ltr">
              {previewImage.name}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={previewImage.src}
                download={previewImage.name}
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-2 text-xs font-medium transition"
              >
                <Download className="w-4 h-4" />
                <span>{lang === 'fa' ? 'دانلود' : 'Download'}</span>
              </a>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label={t.close}
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <img
            src={previewImage.src}
            alt={previewImage.name}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82dvh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}

      {/* Offline Conversation Summary Modal */}
      {showSummaryModal && chatSummary && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setShowSummaryModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#17212b] p-5 shadow-2xl space-y-3.5 max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4.5 h-4.5 text-emerald-500" />
                <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
                  {t.atlasSummarizeChat}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSummaryModal(false)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                aria-label={t.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-500 dark:text-[#7f91a4] tabular-nums">
              {formatNum(chatSummary.totalMessages, lang)} {t.messagesCountLabel} ·{' '}
              {formatNum(chatSummary.mediaCount, lang)} {t.sharedMediaCount}
            </div>

            {chatSummary.highlights.length > 0 && (
              <div className="space-y-2">
                {chatSummary.highlights.map((hl, i) => (
                  <div
                    key={i}
                    className="rounded-xl bg-[#3390ec]/[0.08] px-3 py-2 text-xs sm:text-sm text-slate-800 dark:text-[#e6edf5] leading-relaxed"
                  >
                    {hl}
                  </div>
                ))}
              </div>
            )}

            {chatSummary.extracted.amounts.length > 0 && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <span>{t.atlasAmountsTotal}</span>
                <span className="tabular-nums text-sm">
                  {formatNum(chatSummary.extracted.amountsSum, lang)}{' '}
                  {chatSummary.extracted.amountsUnit}
                </span>
              </div>
            )}

            {(chatSummary.extracted.phones.length > 0 ||
              chatSummary.extracted.emails.length > 0 ||
              chatSummary.extracted.dates.length > 0 ||
              chatSummary.extracted.times.length > 0 ||
              chatSummary.extracted.links.length > 0) && (
              <div className="space-y-1.5 text-xs font-mono-tabular" dir="ltr">
                {chatSummary.extracted.phones.slice(0, 5).map((p) => (
                  <div key={p} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5">
                    {p}
                  </div>
                ))}
                {chatSummary.extracted.emails.slice(0, 5).map((em) => (
                  <div key={em} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5 truncate">
                    {em}
                  </div>
                ))}
                {chatSummary.extracted.dates.slice(0, 5).map((d) => (
                  <div key={d} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5">
                    {d}
                  </div>
                ))}
                {chatSummary.extracted.times.slice(0, 5).map((tm) => (
                  <div key={tm} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5">
                    {tm}
                  </div>
                ))}
                {chatSummary.extracted.links.slice(0, 5).map((l) => (
                  <div key={l} className="rounded-lg bg-slate-100 dark:bg-[#0e1621] px-3 py-1.5 text-[#3390ec] truncate">
                    {l}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Media Optimization Modal (Canvas image compressor + Gzip file compressor) */}
      {pendingMediaFile && (
        <MediaOptimizeModal
          lang={lang}
          file={pendingMediaFile}
          onCancel={() => setPendingMediaFile(null)}
          onSend={handleSendOptimizedFile}
        />
      )}
    </section>
  );
};
