import { writable, get } from 'svelte/store';
import type { MediaItem, Library, BreadcrumbItem, FolderDetail } from '@spotstream/shared';
import { api } from '$lib/services/api';

// ─── Library state ──────────────────────────────────────

export const library = writable<Library | null>(null);
export const loading = writable(false);
export const error = writable<string | null>(null);

// ─── Navigation state ───────────────────────────────────

/** Stack of breadcrumb items for current navigation */
export const breadcrumbs = writable<BreadcrumbItem[]>([]);

/** Currently viewed folder ID (null = root) */
export const currentFolderId = writable<string | null>(null);

/** Current folder's children */
export const currentChildren = writable<MediaItem[]>([]);

// ─── Actions ────────────────────────────────────────────

export async function loadLibrary(): Promise<{ success: boolean; data?: Library; error?: string }> {
  loading.set(true);
  error.set(null);

  const result = await api.getLibrary();
  if (result.success) {
    library.set(result.data);
    // Set root children
    currentChildren.set(result.data.children);
    currentFolderId.set(null);
    breadcrumbs.set([]);
  } else {
    error.set(result.error);
  }
  loading.set(false);
  return { success: result.success, data: result.success ? result.data : undefined, error: result.success ? undefined : result.error };
}

export async function navigateToFolder(id: string): Promise<void> {
  loading.set(true);
  error.set(null);

  const result = await api.getFolder(id);
  if (result.success) {
    currentChildren.set(result.data.folder.children ?? []);
    currentFolderId.set(id);
    breadcrumbs.set(result.data.breadcrumbs);
  } else {
    error.set(result.error);
  }
  loading.set(false);
}

export function navigateToRoot(): void {
  const lib = get(library);
  if (lib) {
    currentChildren.set(lib.children);
    currentFolderId.set(null);
    breadcrumbs.set([]);
  }
}

/** Get the full media URL for streaming */
export function getMediaUrl(item: MediaItem): string {
  return api.getStreamUrl(item.id);
}

/** Get the transcode URL — guarantees H.264 output for mobile compatibility */
export function getTranscodeUrl(item: MediaItem, codec?: string): string {
  return api.getTranscodeUrl(item.id, codec);
}

/** Get thumbnail URL for an item */
export function getThumbnailUrl(item: MediaItem, size = 256): string {
  return api.getThumbUrl(item.id, size);
}
