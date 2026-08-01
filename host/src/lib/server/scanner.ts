import { readdir, stat } from 'node:fs/promises';
import { join, extname, basename } from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'node:crypto';
import type { MediaItem, MediaId, MediaType } from '@spotstream/shared';
import { EXTENSION_TO_TYPE, VIDEO_MIMES, AUDIO_MIMES, IMAGE_MIMES, MAX_SCAN_DEPTH } from '@spotstream/shared';
import { libraryStore } from './library-store';

// ─── Persistent ID mapping (path → UUID) ────────────────────
// In production this would be persisted to disk (SQLite)
const pathToId = new Map<string, MediaId>();
const idToPath = new Map<MediaId, string>();

function getOrCreateId(filePath: string): MediaId {
  let id = pathToId.get(filePath);
  if (!id) {
    id = uuidv4();
    pathToId.set(filePath, id);
    idToPath.set(id, filePath);
  }
  return id;
}

// ─── Media type detection ───────────────────────────────────

function detectType(ext: string): MediaType {
  return EXTENSION_TO_TYPE[ext] ?? 'other';
}

function detectMime(ext: string, type: MediaType): string {
  switch (type) {
    case 'video': return VIDEO_MIMES[ext] ?? 'application/octet-stream';
    case 'audio': return AUDIO_MIMES[ext] ?? 'application/octet-stream';
    case 'image': return IMAGE_MIMES[ext] ?? 'application/octet-stream';
    default: return 'application/octet-stream';
  }
}

/** Directories that should always be skipped */
const SKIP_DIRS = new Set([
  '$RECYCLE.BIN', 'System Volume Information', 'node_modules', '__MACOSX',
  '.git', '.svn', '.hg',
]);

/** Files that should always be skipped */
const SKIP_FILES = new Set([
  'Thumbs.db', 'desktop.ini', 'ehthumbs.db', '.DS_Store',
]);

/** Check if a file or directory should be skipped */
function shouldSkip(name: string): boolean {
  if (name.startsWith('.')) return true;
  if (SKIP_FILES.has(name)) return true;
  return false;
}

function shouldSkipDir(name: string): boolean {
  return shouldSkip(name) || SKIP_DIRS.has(name);
}

// ─── Scanner ────────────────────────────────────────────────

export interface ScanProgress {
  phase: 'scanning' | 'done';
  filesFound: number;
  currentPath: string;
}

type ProgressCallback = (progress: ScanProgress) => void;

/** Scan a directory recursively and return flat list of MediaItems */
export async function scanDirectory(
  rootPath: string,
  onProgress?: ProgressCallback,
): Promise<MediaItem[]> {
  const items: MediaItem[] = [];
  let fileCount = 0;

  async function walk(dirPath: string, parentId: MediaId | null, depth: number): Promise<void> {
    if (depth > MAX_SCAN_DEPTH) return;

    let entries;
    try {
      entries = await readdir(dirPath, { withFileTypes: true });
    } catch {
      return; // Skip unreadable directories
    }

    for (const entry of entries) {
      if (shouldSkip(entry.name)) continue;

      const fullPath = join(dirPath, entry.name);
      const id = getOrCreateId(fullPath);

      if (entry.isDirectory()) {
        if (shouldSkipDir(entry.name)) continue;

        const folderItem: MediaItem = {
          id,
          name: entry.name,
          type: 'folder',
          path: fullPath,
          parentId,
          size: 0,
          mime: 'inode/directory',
          thumbnailId: null,
          duration: null,
          lastModified: new Date().toISOString(),
          hash: null,
          children: null, // Populated later by buildTree
        };
        items.push(folderItem);

        // Recurse into folder
        await walk(fullPath, id, depth + 1);
      } else if (entry.isFile()) {
        const ext = extname(entry.name).slice(1).toLowerCase();
        const type = detectType(ext);

        let fileStat;
        try {
          fileStat = await stat(fullPath);
        } catch {
          continue;
        }

        const fileItem: MediaItem = {
          id,
          name: entry.name,
          type,
          path: fullPath,
          parentId,
          size: fileStat.size,
          mime: detectMime(ext, type),
          thumbnailId: null, // Generated lazily
          duration: null,    // Extracted lazily via ffprobe
          lastModified: fileStat.mtime.toISOString(),
          hash: null,        // Computed lazily
          children: null,
        };
        items.push(fileItem);
        fileCount++;

        if (onProgress && fileCount % 50 === 0) {
          onProgress({ phase: 'scanning', filesFound: fileCount, currentPath: fullPath });
        }
      }
    }
  }

  await walk(rootPath, null, 0);

  if (onProgress) {
    onProgress({ phase: 'done', filesFound: fileCount, currentPath: '' });
  }

  return items;
}

/** Perform a full scan and replace the library */
export async function fullScan(rootPath: string, onProgress?: ProgressCallback): Promise<void> {
  const folderName = basename(rootPath);

  // Clear stale path→ID mappings from previous scans
  pathToId.clear();
  idToPath.clear();

  libraryStore.setRootPath(rootPath, folderName);

  // Dynamically import to avoid circular dependency
  const { notifyScanStarted, notifyScanFinished } = await import('./ws-server');
  notifyScanStarted(rootPath);

  const items = await scanDirectory(rootPath, onProgress);
  libraryStore.replace(items);

  const totalSize = items.reduce((s, i) => s + i.size, 0);
  notifyScanFinished(items.length, totalSize);
}

// ─── File watching ──────────────────────────────────────────

let watcher: import('chokidar').FSWatcher | null = null;

export async function startWatching(
  rootPath: string,
  onChange: () => void,
): Promise<void> {
  const chokidar = await import('chokidar');

  watcher = chokidar.watch(rootPath, {
    ignored: /(^|[\/\\])\../, // Ignore dotfiles
    persistent: true,
    ignoreInitial: true,
    depth: MAX_SCAN_DEPTH,
  });

  // Debounce changes
  let debounceTimer: ReturnType<typeof setTimeout>;

  const handleChange = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      onChange();
    }, 500);
  };

  watcher
    .on('add', handleChange)
    .on('change', handleChange)
    .on('unlink', handleChange)
    .on('addDir', handleChange)
    .on('unlinkDir', handleChange);
}

export async function stopWatching(): Promise<void> {
  if (watcher) {
    await watcher.close();
    watcher = null;
  }
}

// ─── Utility ────────────────────────────────────────────────

/** Compute SHA-256 hash of a file (lazy) */
export async function computeHash(filePath: string): Promise<string> {
  const { createReadStream } = await import('node:fs');
  const { pipeline } = await import('node:stream/promises');
  const hash = createHash('sha256');

  const stream = createReadStream(filePath);
  await pipeline(stream, hash as unknown as import('node:stream').Writable);

  return hash.digest('hex');
}
