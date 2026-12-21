import type {OrvexWirePayload, WireMessageType} from '../types/rasano';

export const ORVEX_WIRE_PREFIX = '__orvex_v1__:';

export function generateMsgId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Encodes a message according to the RASANO / Orvex Android wire protocol.
 * Plain 1:1 text messages without reply, forward, group, or file metadata
 * are sent as plain strings; all structured messages use `__orvex_v1__:{json}`.
 */
export function encodeWireBody(payload: OrvexWirePayload): string {
  const isPlainText =
    payload.t === 'text' &&
    !payload.replyId &&
    !payload.replyText &&
    !payload.fwdFrom &&
    !payload.fileId &&
    !payload.fileName &&
    !payload.grpId;

  if (isPlainText) {
    return payload.text ?? '';
  }

  const clean: Record<string, unknown> = {
    t: payload.t,
    msgId: payload.msgId,
  };

  if (payload.text !== undefined && payload.text !== '') clean.text = payload.text;
  if (payload.replyId) clean.replyId = payload.replyId;
  if (payload.replyText) clean.replyText = payload.replyText;
  if (payload.fwdFrom) clean.fwdFrom = payload.fwdFrom;
  if (payload.fileId) clean.fileId = payload.fileId;
  if (payload.fileName) clean.fileName = payload.fileName;
  if (payload.grpId) clean.grpId = payload.grpId;
  if (payload.grpName) clean.grpName = payload.grpName;
  if (payload.grpMembers && payload.grpMembers.length > 0) clean.grpMembers = payload.grpMembers;
  if (payload.grpAdmin) clean.grpAdmin = payload.grpAdmin;

  return `${ORVEX_WIRE_PREFIX}${JSON.stringify(clean)}`;
}

/**
 * Decodes either a plain text string or an `__orvex_v1__:{json}` payload.
 */
export function decodeWireBody(rawBody: string, fallbackId?: string): OrvexWirePayload {
  if (typeof rawBody === 'string' && rawBody.startsWith(ORVEX_WIRE_PREFIX)) {
    const jsonPart = rawBody.slice(ORVEX_WIRE_PREFIX.length);
    try {
      const parsed = JSON.parse(jsonPart) as Partial<OrvexWirePayload>;
      const validTypes: WireMessageType[] = ['text', 'photo', 'video', 'sticker', 'gif', 'file'];
      const msgType: WireMessageType =
        parsed.t && validTypes.includes(parsed.t) ? parsed.t : parsed.fileId ? 'file' : 'text';

      return {
        t: msgType,
        msgId: parsed.msgId || fallbackId || generateMsgId(),
        text: typeof parsed.text === 'string' ? parsed.text : '',
        replyId: typeof parsed.replyId === 'string' ? parsed.replyId : undefined,
        replyText: typeof parsed.replyText === 'string' ? parsed.replyText : undefined,
        fwdFrom: typeof parsed.fwdFrom === 'string' ? parsed.fwdFrom : undefined,
        fileId: typeof parsed.fileId === 'string' ? parsed.fileId : undefined,
        fileName: typeof parsed.fileName === 'string' ? parsed.fileName : undefined,
        grpId: typeof parsed.grpId === 'string' ? parsed.grpId : undefined,
        grpName: typeof parsed.grpName === 'string' ? parsed.grpName : undefined,
        grpMembers: Array.isArray(parsed.grpMembers)
          ? parsed.grpMembers.filter((m): m is string => typeof m === 'string')
          : undefined,
        grpAdmin: typeof parsed.grpAdmin === 'string' ? parsed.grpAdmin : undefined,
      };
    } catch {
      return {
        t: 'text',
        msgId: fallbackId || generateMsgId(),
        text: rawBody,
      };
    }
  }

  return {
    t: 'text',
    msgId: fallbackId || generateMsgId(),
    text: typeof rawBody === 'string' ? rawBody : String(rawBody ?? ''),
  };
}
