<script lang="ts">
  import MediaCard from './MediaCard.svelte';
  import type { MediaItem } from '@spotstream/shared';

  let { items = [], emptyMessage = 'This folder is empty' } = $props<{ items: MediaItem[]; emptyMessage?: string }>();
</script>

{#if items.length === 0}
  <div class="flex flex-col items-center justify-center py-16 text-zinc-600">
    <svg class="w-12 h-12 mb-3 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>
    <p class="text-sm">{emptyMessage}</p>
  </div>
{:else}
  <div class="media-grid">
    {#each items as item (item.id)}
      <MediaCard {item} />
    {/each}
  </div>
{/if}
