<script lang="ts">
  import { navigateToFolder, getThumbnailUrl } from '$lib/stores/library';
  import { openPlayer } from '$lib/stores/playback';
  import type { MediaItem } from '@spotstream/shared';
  import { formatSize, formatDuration } from '$lib/utils/format';

  let { item }: { item: MediaItem } = $props();

  function handleClick() {
    if (item.type === 'folder') {
      navigateToFolder(item.id);
    } else if (item.type === 'video' || item.type === 'audio') {
      openPlayer(item);
    }
  }
</script>

<button
  class="touch-ripple group w-full text-left"
  onclick={handleClick}
>
  <!-- Preview image / thumbnail -->
  <div class="relative overflow-hidden rounded-xl bg-zinc-900/50 border border-zinc-800/50 group-hover:border-zinc-700/50 transition-colors">
    <div style="aspect-ratio: 16/10;">
      {#if item.type === 'image'}
        <img
          src={getThumbnailUrl(item, 300)}
          alt={item.name}
          class="w-full h-full object-cover"
          loading="lazy"
        />
      {:else if item.type === 'folder'}
        <div class="w-full h-full bg-gradient-to-br from-blue-900/40 to-indigo-950/60 flex items-center justify-center">
          <svg class="w-10 h-10 text-blue-400/40" fill="currentColor" viewBox="0 0 24 24"><path d="M19.5 7.5h-5.907l-2-2H4.5v13h15v-11zM4.5 4a1.5 1.5 0 00-1.5 1.5v13A1.5 1.5 0 004.5 20h15a1.5 1.5 0 001.5-1.5v-11A1.5 1.5 0 0019.5 6h-5.157l-1.724-1.724A.75.75 0 0012.087 4H4.5z"/></svg>
        </div>
      {:else}
        <div class="w-full h-full bg-gradient-to-br from-zinc-800 to-zinc-900 flex items-center justify-center">
          <span class="text-3xl opacity-40">
            {item.type === 'video' ? '🎬' : item.type === 'audio' ? '🎵' : item.type === 'document' ? '📄' : '📎'}
          </span>
        </div>
      {/if}
    </div>

    <!-- Duration badge (video/audio) -->
    {#if item.duration}
      <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-black/60 text-zinc-300 backdrop-blur-sm">
        {formatDuration(item.duration)}
      </span>
    {/if}

    <!-- Folder child count -->
    {#if item.type === 'folder' && item.children}
      <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-black/60 text-zinc-300 backdrop-blur-sm">
        {item.children.length} items
      </span>
    {/if}
  </div>

  <!-- Name and metadata -->
  <div class="mt-1.5 px-0.5">
    <p class="text-xs font-medium text-zinc-300 truncate leading-tight">{item.name}</p>
    <p class="text-[10px] text-zinc-500 truncate mt-0.5">
      {#if item.type === 'folder'}
        {item.children?.length ?? 0} items
      {:else}
        {item.type} {item.size > 0 ? `· ${formatSize(item.size)}` : ''}
      {/if}
    </p>
  </div>
</button>
