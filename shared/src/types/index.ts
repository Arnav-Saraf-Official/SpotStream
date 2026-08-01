// ─── Media item types ───────────────────────────────────────

/** Unique stable identifier (UUID v4) */
export type MediaId = string;

/** All supported media types */
export type MediaType = 'folder' | 'video' | 'audio' | 'image' | 'document' | 'other';

/** Supported video container formats */
export type VideoFormat = 'mp4' | 'mkv' | 'avi' | 'webm' | 'mov';

/** Supported audio formats */
export type AudioFormat = 'mp3' | 'flac' | 'wav' | 'aac' | 'ogg' | 'wma' | 'm4a';

/** Supported image formats */
export type ImageFormat = 'jpg' | 'jpeg' | 'png' | 'gif' | 'webp' | 'bmp' | 'svg';

/** Supported document formats */
export type DocumentFormat = 'pdf' | 'doc' | 'docx' | 'txt' | 'epub' | 'mobi';

/** All supported file extensions */
export type MediaExtension = VideoFormat | AudioFormat | ImageFormat | DocumentFormat;

// ─── Media item ─────────────────────────────────────────────

export interface MediaItem {
  id: MediaId;
  name: string;
  type: MediaType;
  /** Absolute path on host filesystem */
  path: string;
  /** Parent folder id (null for root-level items) */
  parentId: MediaId | null;
  /** File size in bytes (0 for folders) */
  size: number;
  /** MIME type (e.g. "video/mp4") */
  mime: string;
  /** Thumbnail id for retrieval via /api/v1/thumb/:id */
  thumbnailId: string | null;
  /** Duration in seconds (video/audio only) */
  duration: number | null;
  /** ISO 8601 timestamp */
  lastModified: string;
  /** Content hash (SHA-256, computed lazily) */
  hash: string | null;
  /** Children (populated when item is a folder) */
  children: MediaItem[] | null;
}

// ─── Library ────────────────────────────────────────────────

export interface Library {
  /** Root folder name */
  name: string;
  /** Absolute path to the root folder on disk */
  rootPath: string;
  /** Recursive tree of media items */
  children: MediaItem[];
  /** ISO 8601 timestamp of last scan */
  lastScanned: string | null;
  /** Total number of items (excluding folders) */
  totalItems: number;
  /** Total size in bytes */
  totalSize: number;
}

// ─── API response envelopes ─────────────────────────────────

export interface ApiResponse<T> {
  success: true;
  data: T;
  timestamp: string;
}

export interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
  };
  timestamp: string;
}

// ─── Folder detail (with children) ──────────────────────────

export interface FolderDetail {
  folder: MediaItem;
  breadcrumbs: BreadcrumbItem[];
}

export interface BreadcrumbItem {
  id: MediaId;
  name: string;
}

// ─── Search ─────────────────────────────────────────────────

export interface SearchQuery {
  q: string;
  limit?: number;
  types?: MediaType[];
}

export interface SearchResult {
  item: MediaItem;
  /** Relevance score 0-1 */
  score: number;
}

// ─── System status ──────────────────────────────────────────

export interface SystemStatus {
  server: {
    uptime: number;
    version: string;
    port: number;
  };
  hotspot: {
    active: boolean;
    ssid: string | null;
    password: string | null;
    ip: string | null;
    connectedClients: number;
  };
  library: {
    rootPath: string | null;
    totalItems: number;
    totalSize: number;
    lastScanned: string | null;
    scanning: boolean;
  };
  resources: {
    cpuPercent: number;
    memoryMB: number;
    memoryTotalMB: number;
  };
  streams: {
    active: number;
    currentBitrate: number;
  };
}

// ─── WebSocket events ───────────────────────────────────────

export type WsEventType =
  | 'client:joined'
  | 'client:left'
  | 'library:updated'
  | 'scan:started'
  | 'scan:finished'
  | 'scan:progress'
  | 'hotspot:status'
  | 'stream:stats'
  | 'download:progress';

export interface WsEvent {
  type: WsEventType;
  payload: unknown;
  timestamp: string;
}

// ─── Settings ───────────────────────────────────────────────

export interface HostSettings {
  hotspotName: string;
  hotspotPassword: string;
  port: number;
  theme: 'dark' | 'darker';
  internetSharing: boolean;
  rootFolder: string | null;
}

export interface ClientSettings {
  theme: 'dark' | 'light';
  playbackQuality: 'auto' | 'original' | '720p' | '1080p';
  cacheSizeMB: number;
  downloadPath: string;
}

// ─── Playback state ─────────────────────────────────────────

export interface PlaybackState {
  itemId: MediaId;
  position: number;
  duration: number;
  playing: boolean;
  volume: number;
  playbackRate: number;
  subtitleTrack: string | null;
  lastUpdated: string;
}
