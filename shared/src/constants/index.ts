// ─── Server ─────────────────────────────────────────────────

export const DEFAULT_PORT = 3000;
export const API_VERSION = 'v1';
export const API_PREFIX = `/api/${API_VERSION}`;

// ─── Media ──────────────────────────────────────────────────

/** Map of file extensions to media types */
export const EXTENSION_TO_TYPE: Record<string, import('../types/index.js').MediaType> = {
  // Video
  mp4: 'video', mkv: 'video', avi: 'video', webm: 'video', mov: 'video',
  // Audio
  mp3: 'audio', flac: 'audio', wav: 'audio', aac: 'audio', ogg: 'audio',
  wma: 'audio', m4a: 'audio',
  // Image
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image',
  bmp: 'image', svg: 'image',
  // Document
  pdf: 'document', doc: 'document', docx: 'document', txt: 'document',
  epub: 'document', mobi: 'document',
};

/** Video MIME types */
export const VIDEO_MIMES: Record<string, string> = {
  mp4: 'video/mp4',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

/** Audio MIME types */
export const AUDIO_MIMES: Record<string, string> = {
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  wma: 'audio/x-ms-wma',
  m4a: 'audio/mp4',
};

/** Image MIME types */
export const IMAGE_MIMES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
};

// ─── Streaming ──────────────────────────────────────────────

/** Size of each byte-range chunk (1MB) */
export const STREAM_CHUNK_SIZE = 1024 * 1024;

/**
 * Maximum concurrent streams. Generous because mobile WebViews can leave
 * abandoned connections open after a player closes (the idle-slot reaper in
 * stream-tracker reclaims those, but the cap must not be hit in the window
 * before reaping).
 */
export const MAX_CONCURRENT_STREAMS = 24;

// ─── Scanning ───────────────────────────────────────────────

/** Debounce delay for file watcher (ms) */
export const WATCHER_DEBOUNCE_MS = 500;

/** Maximum scan depth to prevent runaway recursion */
export const MAX_SCAN_DEPTH = 20;

// ─── Thumbnails ─────────────────────────────────────────────

export const THUMBNAIL_SIZES = [128, 256, 512] as const;
export const THUMBNAIL_CACHE_DIR = 'thumbs';

// ─── Hotspot ────────────────────────────────────────────────

export const DEFAULT_HOTSPOT_SSID = 'SpotStream';
export const HOTSPOT_MIN_PASSWORD_LENGTH = 8;
