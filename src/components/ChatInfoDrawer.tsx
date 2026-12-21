import React from 'react';
import {Check, Copy, Download, FileText, MessageSquare, Users, X} from 'lucide-react';
import {getT} from '../i18n/translations';
import {triggerDownloadFile} from '../services/mediaCompressor';
import type {ChatMessage, ChatThread, Language, PublicProfile} from '../types/rasano';
import {sanitizeFilename} from '../utils/security';
import {Avatar} from './UI';

interface ChatInfoDrawerProps {
  lang: Language;
  thread: ChatThread;
  messages: ChatMessage[];
  peerProfile?: PublicProfile;
  onClose: () => void;
}

export const ChatInfoDrawer: React.FC<ChatInfoDrawerProps> = ({
  lang,
  thread,
  messages,
  peerProfile,
  onClose,
}) => {
  const t = getT(lang);
  const [copied, setCopied] = React.useState(false);

  const mediaCount = messages.filter((m) => !m.deleted && m.fileId).length;
  const visibleMessageCount = messages.filter((m) => !m.deleted).length;
  const title = thread.chatType === 'saved' ? t.savedMessages : thread.title;
  const username = peerProfile?.username || thread.username;
  const bio = peerProfile?.bio || (thread.chatType === 'saved' ? t.savedSub : '');

  const typeLabel =
    thread.chatType === 'saved'
      ? t.savedChatLabel
      : thread.chatType === 'group'
      ? t.groupChatLabel
      : t.directChatLabel;

  const handleCopyUsername = () => {
    if (!username) return;
    void navigator.clipboard?.writeText(`@${username}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleExportChat = (format: 'txt' | 'json') => {
    const visible = messages.filter((m) => !m.deleted);
    const safeBase = sanitizeFilename(`rasano-${thread.username || title}`, 'rasano-chat');
    if (format === 'json') {
      const payload = {
        app: 'RASANO',
        exportedAt: new Date().toISOString(),
        chat: {id: thread.chatId, type: thread.chatType, title, username: username || null},
        messageCount: visible.length,
        messages: visible.map((m) => ({
          id: m.id,
          sender: m.senderDisplayName || m.senderUsername || m.senderId,
          sentAt: new Date(m.sentAt).toISOString(),
          type: m.type,
          text: m.text,
          fileName: m.fileName || null,
          edited: Boolean(m.editedAt),
        })),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json;charset=utf-8'});
      triggerDownloadFile(blob, `${safeBase}.json`);
      return;
    }

    const lines = [
      `RASANO — ${title}`,
      `${t.messagesCountLabel}: ${visible.length}`,
      '----------------------------------------',
      ...visible.map((m) => {
        const dt = new Date(m.sentAt).toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US');
        const sender = m.senderDisplayName || m.senderUsername || m.senderId;
        const body = m.text || m.fileName || `[${m.type}]`;
        return `[${dt}] ${sender}: ${body}`;
      }),
    ];
    const blob = new Blob([lines.join('\n')], {type: 'text/plain;charset=utf-8'});
    triggerDownloadFile(blob, `${safeBase}.txt`);
  };

  return (
    <aside className="w-full sm:w-[300px] lg:w-[320px] h-full shrink-0 border-s border-black/[0.07] dark:border-white/[0.06] bg-white dark:bg-[#17212b] flex flex-col z-20">
      <div className="h-[60px] px-4 border-b border-black/[0.07] dark:border-white/[0.06] flex items-center justify-between shrink-0">
        <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">{t.chatInfoTitle}</h3>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-full text-slate-500 dark:text-[#7f91a4] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
          aria-label={t.close}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Hero Profile Block */}
        <div className="p-6 flex flex-col items-center text-center border-b border-black/[0.06] dark:border-white/[0.06]">
          <Avatar name={title} seed={thread.chatId} type={thread.chatType} size="xl" className="shadow-md mb-3.5" />
          <h4 className="text-base font-bold text-slate-900 dark:text-white">{title}</h4>
          <p className="text-xs text-slate-500 dark:text-[#7f91a4] mt-1">{typeLabel}</p>
        </div>

        {/* Details List */}
        <div className="p-4 space-y-4">
          {username && (
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#3390ec] dark:text-[#6ab3f3] font-mono-tabular truncate" dir="ltr">
                  @{username}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#7f91a4] mt-0.5">{t.infoUsername}</div>
              </div>
              <button
                type="button"
                onClick={handleCopyUsername}
                className="p-2 rounded-full text-slate-400 hover:text-[#3390ec] hover:bg-slate-100 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                title={t.copyText}
              >
                {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          )}

          {bio && (
            <div>
              <div className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">{bio}</div>
              <div className="text-xs text-slate-500 dark:text-[#7f91a4] mt-0.5">{t.infoBio}</div>
            </div>
          )}

          <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] p-3 text-center">
              <MessageSquare className="w-4 h-4 text-[#3390ec] mx-auto mb-1" />
              <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums">
                {visibleMessageCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#7f91a4]">{t.messagesCountLabel}</div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-[#0e1621] p-3 text-center">
              <FileText className="w-4 h-4 text-emerald-500 mx-auto mb-1" />
              <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums">{mediaCount}</div>
              <div className="text-[11px] text-slate-500 dark:text-[#7f91a4]">{t.sharedMediaCount}</div>
            </div>
          </div>

          {thread.chatType === 'group' && thread.grpMembers && (
            <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-[#7f91a4] mb-2">
                <Users className="w-4 h-4" />
                <span>
                  {t.infoMembers} ({thread.grpMembers.length})
                </span>
              </div>
              <div className="space-y-1.5">
                {thread.grpMembers.map((uid) => (
                  <div
                    key={uid}
                    dir="ltr"
                    className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300 truncate px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0e1621]"
                  >
                    {uid}
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* Export Chat History */}
          <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-[#7f91a4]">
              {t.exportChatTitle}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={visibleMessageCount === 0}
                onClick={() => handleExportChat('txt')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-[#0e1621] hover:bg-slate-200 dark:hover:bg-[#202b36] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#3390ec]" />
                <span className="whitespace-nowrap">{t.exportTxt}</span>
              </button>
              <button
                type="button"
                disabled={visibleMessageCount === 0}
                onClick={() => handleExportChat('json')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-[#0e1621] hover:bg-slate-200 dark:hover:bg-[#202b36] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-500" />
                <span className="whitespace-nowrap">{t.exportJson}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};
