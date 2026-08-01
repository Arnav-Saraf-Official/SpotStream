import { writable, get } from 'svelte/store';
import type { MediaItem } from '@spotstream/shared';

export interface DownloadEntry {
  id: string;
  item: MediaItem;
  progress: number; // 0–100
  status: 'queued' | 'downloading' | 'paused' | 'complete' | 'error';
  speed: string; // e.g. "2.4 MB/s"
  size: string; // e.g. "45 MB"
  error?: string;
  startedAt?: string;
  completedAt?: string;
}

function createDownloadsStore() {
  const { subscribe, set, update } = writable<DownloadEntry[]>([]);

  return {
    subscribe,

    /** Add a file to the download queue */
    enqueue(item: MediaItem) {
      const existing = get({ subscribe }).find((d) => d.id === item.id);
      if (existing && existing.status !== 'error' && existing.status !== 'complete') return;

      const entry: DownloadEntry = {
        id: item.id,
        item,
        progress: 0,
        status: 'queued',
        speed: '',
        size: formatSize(item.size),
      };

      update((list) => {
        // Replace or add
        const idx = list.findIndex((d) => d.id === item.id);
        if (idx >= 0) {
          const copy = [...list];
          copy[idx] = entry;
          return copy;
        }
        return [...list, entry];
      });

      // Start download after brief delay
      setTimeout(() => this.startDownload(item.id), 300);
    },

    /** Simulate download start */
    startDownload(id: string) {
      const state = get({ subscribe });
      const entry = state.find((d) => d.id === id);
      if (!entry || entry.status !== 'queued') return;

      update((list) =>
        list.map((d) =>
          d.id === id
            ? { ...d, status: 'downloading' as const, startedAt: new Date().toISOString() }
            : d,
        ),
      );

      // Simulate download progress
      this.simulateProgress(id);
    },

    /** Simulate download progress (replace with real fetch later) */
    simulateProgress(id: string) {
      const tick = () => {
        const state = get({ subscribe });
        const entry = state.find((d) => d.id === id);
        if (!entry || entry.status !== 'downloading') return;

        const increment = Math.random() * 15 + 5;
        const newProgress = Math.min(100, entry.progress + increment);
        const speed = `${(Math.random() * 8 + 1).toFixed(1)} MB/s`;

        if (newProgress >= 100) {
          update((list) =>
            list.map((d) =>
              d.id === id
                ? {
                    ...d,
                    progress: 100,
                    status: 'complete' as const,
                    speed: '',
                    completedAt: new Date().toISOString(),
                  }
                : d,
            ),
          );
          return;
        }

        update((list) =>
          list.map((d) => (d.id === id ? { ...d, progress: Math.round(newProgress), speed } : d)),
        );

        setTimeout(tick, 400 + Math.random() * 600);
      };

      setTimeout(tick, 500);
    },

    /** Pause a download */
    pause(id: string) {
      update((list) =>
        list.map((d) => (d.id === id && d.status === 'downloading' ? { ...d, status: 'paused' as const } : d)),
      );
    },

    /** Resume a paused download */
    resume(id: string) {
      const entry = get({ subscribe }).find((d) => d.id === id);
      if (!entry || entry.status !== 'paused') return;

      update((list) =>
        list.map((d) => (d.id === id ? { ...d, status: 'downloading' as const } : d)),
      );
      this.simulateProgress(id);
    },

    /** Cancel a download */
    cancel(id: string) {
      update((list) => list.filter((d) => d.id !== id));
    },

    /** Clear completed downloads */
    clearCompleted() {
      update((list) => list.filter((d) => d.status !== 'complete'));
    },

    /** Reset the store */
    reset() {
      set([]);
    },
  };
}

function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export const downloads = createDownloadsStore();
