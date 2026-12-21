import type {Language} from '../types/rasano';
import {formatNum} from './atlasEngine';

export type ImageOutputFormat = 'image/webp' | 'image/jpeg' | 'image/png';

export interface ImageCompressionOptions {
  quality: number; // 0.1 to 1.0
  maxWidth: number; // px
  format: ImageOutputFormat;
}

export interface CompressedImageResult {
  file: File;
  blob: Blob;
  dataUrl: string;
  originalSize: number;
  compressedSize: number;
  savedBytes: number;
  savedPercent: number;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  originalChunks: number;
  compressedChunks: number;
}

export interface CompressedFileResult {
  file: File;
  blob: Blob;
  originalSize: number;
  compressedSize: number;
  savedBytes: number;
  savedPercent: number;
  originalChunks: number;
  compressedChunks: number;
  algorithm: 'gzip' | 'none';
}

const CHUNK_RAW_BYTES = Math.floor(280_000 * 0.75); // ~210 KB raw per Firestore chunk

export function estimateFirestoreChunks(bytes: number): number {
  if (bytes <= 0) return 1;
  return Math.max(1, Math.ceil(bytes / CHUNK_RAW_BYTES));
}

export function formatBytes(bytes: number, lang: Language = 'fa'): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return lang === 'fa' ? '۰ بایت' : '0 B';
  }
  const unitsFa = ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت'];
  const unitsEn = ['B', 'KB', 'MB', 'GB'];
  const k = 1024;
  const i = Math.min(3, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = bytes / Math.pow(k, i);
  const rounded = i === 0 ? Math.round(val) : Number(val.toFixed(val < 10 ? 2 : 1));
  return `${formatNum(rounded, lang)} ${lang === 'fa' ? unitsFa[i] : unitsEn[i]}`;
}

function loadImageFromFile(file: File): Promise<{img: HTMLImageElement; objectUrl: string}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({img, objectUrl});
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('IMAGE_DECODE_FAILED'));
    };
    img.src = objectUrl;
  });
}

function replaceExtension(fileName: string, format: ImageOutputFormat): string {
  const base = fileName.replace(/\.[^/.]+$/, '') || 'rasano_image';
  const ext = format === 'image/webp' ? 'webp' : format === 'image/png' ? 'png' : 'jpg';
  return `${base}.${ext}`;
}

/**
 * 100% client-side image compression, resize, format conversion & metadata (EXIF) stripping via Canvas.
 */
export async function compressImageLocal(
  file: File,
  options: ImageCompressionOptions
): Promise<CompressedImageResult> {
  const {img, objectUrl} = await loadImageFromFile(file);
  try {
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;

    const maxDim = Math.max(200, options.maxWidth);
    const scale = origW > maxDim || origH > maxDim ? Math.min(maxDim / origW, maxDim / origH) : 1;
    const width = Math.max(1, Math.round(origW * scale));
    const height = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('CANVAS_UNAVAILABLE');

    if (options.format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('IMAGE_ENCODE_FAILED'));
        },
        options.format,
        options.format === 'image/png' ? undefined : Math.min(1, Math.max(0.1, options.quality))
      );
    });

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

    const outName = replaceExtension(file.name, options.format);
    const outFile = new File([blob], outName, {type: options.format, lastModified: Date.now()});

    const savedBytes = file.size - blob.size;
    const savedPercent = file.size > 0 ? Math.round((savedBytes / file.size) * 100) : 0;

    return {
      file: outFile,
      blob,
      dataUrl,
      originalSize: file.size,
      compressedSize: blob.size,
      savedBytes,
      savedPercent,
      originalWidth: origW,
      originalHeight: origH,
      width,
      height,
      originalChunks: estimateFirestoreChunks(file.size),
      compressedChunks: estimateFirestoreChunks(blob.size),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isGzipSupported(): boolean {
  return typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
}

/**
 * Compresses any file locally using the native browser CompressionStream('gzip').
 */
export async function compressFileGzip(file: File): Promise<CompressedFileResult> {
  if (!isGzipSupported()) {
    return {
      file,
      blob: file,
      originalSize: file.size,
      compressedSize: file.size,
      savedBytes: 0,
      savedPercent: 0,
      originalChunks: estimateFirestoreChunks(file.size),
      compressedChunks: estimateFirestoreChunks(file.size),
      algorithm: 'none',
    };
  }

  const cs = new CompressionStream('gzip');
  const compressedStream = file.stream().pipeThrough(cs);
  const blob = await new Response(compressedStream).blob();
  const outName = file.name.endsWith('.gz') ? file.name : `${file.name}.gz`;
  const outFile = new File([blob], outName, {
    type: 'application/gzip',
    lastModified: Date.now(),
  });

  const savedBytes = file.size - blob.size;
  const savedPercent = file.size > 0 ? Math.round((savedBytes / file.size) * 100) : 0;

  return {
    file: outFile,
    blob,
    originalSize: file.size,
    compressedSize: blob.size,
    savedBytes,
    savedPercent,
    originalChunks: estimateFirestoreChunks(file.size),
    compressedChunks: estimateFirestoreChunks(blob.size),
    algorithm: 'gzip',
  };
}

/**
 * Decompresses a gzip (.gz) Blob locally using native browser DecompressionStream('gzip').
 */
export async function decompressGzipBlob(blob: Blob, fileName: string): Promise<File> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DECOMPRESSION_UNSUPPORTED');
  }
  const ds = new DecompressionStream('gzip');
  const decompressedStream = blob.stream().pipeThrough(ds);
  const outBlob = await new Response(decompressedStream).blob();
  const cleanName = fileName.replace(/\.gz$/i, '') || 'rasano_file';
  return new File([outBlob], cleanName, {type: outBlob.type || 'application/octet-stream'});
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(',');
  const mime = header?.match(/data:([^;]+)/)?.[1] || 'application/octet-stream';
  const binary = atob(b64 || '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], {type: mime});
}

export function triggerDownloadFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
