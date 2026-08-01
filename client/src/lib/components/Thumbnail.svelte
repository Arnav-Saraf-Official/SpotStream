<script lang="ts">
  import { getThumbnailUrl } from '$lib/stores/library';
  import type { MediaItem } from '@spotstream/shared';

  let { item, size = 200, class: extraClass = '' }: {
    item: MediaItem;
    size?: number;
    class?: string;
  } = $props();

  let imgError = $state(false);

  const typeIcons: Record<string, string> = {
    video: '🎬',
    audio: '🎵',
    image: '🖼️',
    document: '📄',
    folder: '📁',
    other: '📎',
  };

  const typeColors: Record<string, string> = {
    video: 'from-slate-800 to-slate-900',
    audio: 'from-zinc-800 to-zinc-900',
    image: 'from-sky-900 to-slate-900',
    document: 'from-stone-800 to-stone-900',
    folder: 'from-blue-900 to-indigo-950',
    other: 'from-zinc-800 to-zinc-900',
  };

  let icon = $derived(typeIcons[item.type] ?? '📎');
  let colorClass = $derived(typeColors[item.type] ?? 'from-zinc-800 to-zinc-900');
</script>

<div class="relative overflow-hidden rounded-xl bg-zinc-900/50 border border-zinc-800/50 {extraClass}" style="aspect-ratio: 16/10; max-width: {size}px;">
  {#if item.type === 'image' && !imgError}
    <img
      src={getThumbnailUrl(item, size)}
      alt={item.name}
      class="w-full h-full object-cover"
      onerror={() => imgError = true}
      loading="lazy"
    />
  {:else}
    <div class="w-full h-full bg-gradient-to-br {colorClass} flex items-center justify-center">
      <span class="text-3xl sm:text-4xl opacity-50">{icon}</span>
    </div>
  {/if}

  <!-- Type badge -->
  <span class="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-black/40 text-zinc-300 backdrop-blur-sm">
    {item.type}
  </span>
</div>
