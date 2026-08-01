import { writable } from 'svelte/store';
import { api, getServerUrl } from '$lib/services/api';
import { API_PREFIX } from '@spotstream/shared';
import type { MediaItem, PlaybackState } from '@spotstream/shared';

// ─── Playback state ─────────────────────────────────────

/** Currently playing media item */
export const currentItem = writable<MediaItem | null>(null);

/** Playback position in seconds */
export const currentPosition = writable(0);

/** Whether the player is visible */
export const playerOpen = writable(false);

/** Whether currently playing */
export const playing = writable(false);

/** Volume 0-1 */
export const volume = writable(1);

/** Playback rate */
export const playbackRate = writable(1);

// ─── Actions ────────────────────────────────────────────

/** Open the player for a specific media item */
export async function openPlayer(item: MediaItem): Promise<void> {
  currentItem.set(item);

  // Try to restore previous playback position
  try {
    const res = await api.getRaw<PlaybackState>(`${API_PREFIX}/playback?itemId=${item.id}`);
    if (res.success && res.data) {
      currentPosition.set(res.data.position ?? 0);
    } else {
      currentPosition.set(0);
    }
  } catch {
    currentPosition.set(0);
  }

  playerOpen.set(true);
  playing.set(true);
}

/** Close the player */
export function closePlayer(): void {
  playing.set(false);
  playerOpen.set(false);
  currentItem.set(null);
  currentPosition.set(0);
}

/** Save playback position to server */
export async function savePosition(itemId: string, position: number, duration: number): Promise<void> {
  try {
    const base = getServerUrl();
    const url = `${base}${API_PREFIX}/playback`;
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemId,
        position: Math.floor(position),
        duration: Math.floor(duration),
        playing: false,
      }),
    });
  } catch {
    // Best-effort
  }
}
