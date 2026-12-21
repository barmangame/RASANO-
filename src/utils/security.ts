export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB safety ceiling

const BLOCKED_EXTENSIONS = new Set([
  'html',
  'htm',
  'xhtml',
  'svg',
  'svgz',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'exe',
  'bat',
  'cmd',
  'sh',
  'ps1',
  'msi',
  'scr',
  'vbs',
  'php',
  'jsp',
]);

const SAFE_INLINE_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
]);

const SAFE_INLINE_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime']);

const SAFE_INLINE_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/aac',
  'audio/x-m4a',
]);

/**
 * Allows only http: and https: URLs to prevent javascript:/data:/vbscript: XSS links.
 */
export function sanitizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates data URLs before rendering inline inside <img>, <video>, or <audio> tags.
 * Explicitly blocks image/svg+xml and arbitrary HTML data URLs.
 */
export function isSafeMediaDataUrl(dataUrl: string, kind: 'image' | 'video' | 'audio'): boolean {
  if (!dataUrl || typeof dataUrl !== 'string') return false;
  const match = /^data:([a-zA-Z0-9/+.-]+);base64,/i.exec(dataUrl);
  if (!match) return false;
  const mime = match[1].toLowerCase();
  if (kind === 'image') return SAFE_INLINE_IMAGE_MIMES.has(mime);
  if (kind === 'video') return SAFE_INLINE_VIDEO_MIMES.has(mime);
  return SAFE_INLINE_AUDIO_MIMES.has(mime);
}

/**
 * Strips directory traversal, control chars, and dangerous characters from filenames.
 */
export function sanitizeFilename(name: string, fallback = 'rasano-file'): string {
  const cleaned = (name || '')
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    ?.replace(/[\u0000-\u001f\u007f<>:"|?*]+/g, '_')
    .replace(/^\.+/, '')
    .trim();

  if (!cleaned) return fallback;
  return cleaned.slice(0, 120);
}

/**
 * Validates uploaded files for size and dangerous executable/markup extensions.
 */
export function validateUploadFile(file: File): {ok: true} | {ok: false; code: 'TOO_LARGE' | 'BLOCKED_TYPE'} {
  if (file.size > MAX_UPLOAD_BYTES) {
    return {ok: false, code: 'TOO_LARGE'};
  }
  const safeName = sanitizeFilename(file.name, '');
  const ext = safeName.includes('.') ? safeName.split('.').pop()?.toLowerCase() || '' : '';
  const mime = (file.type || '').toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext) || mime === 'image/svg+xml' || mime === 'text/html') {
    return {ok: false, code: 'BLOCKED_TYPE'};
  }
  return {ok: true};
}

/**
 * Clamps text payloads to prevent oversized writes.
 */
export function clampText(text: string, maxLen = 8000): string {
  return text.length > maxLen ? text.slice(0, maxLen) : text;
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  level: 'empty' | 'weak' | 'fair' | 'good' | 'strong';
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  if (!password) return {score: 0, level: 'empty'};
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^a-zA-Z0-9]/.test(password)) score += 1;

  const clamped = Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
  const level =
    clamped <= 1 ? 'weak' : clamped === 2 ? 'fair' : clamped === 3 ? 'good' : 'strong';
  return {score: clamped, level};
}
