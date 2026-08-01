<script lang="ts">
  import { currentChildren, currentFolderId, loading, error, breadcrumbs, navigateToFolder, navigateToRoot } from '$lib/stores/library';
  import { MediaGrid } from '$lib/components';
  import type { MediaItem, MediaType } from '@spotstream/shared';

  let allChildren = $derived($currentChildren);
  let isLoading = $derived($loading);
  let err = $derived($error);

  // ─── Filter ────────────────────────────────────────
  let activeFilter = $state<MediaType | 'all'>('all');
  const FILTERS: Array<{ label: string; type: MediaType | 'all' }> = [
    { label: 'All', type: 'all' },
    { label: 'Videos', type: 'video' },
    { label: 'Audio', type: 'audio' },
    { label: 'Images', type: 'image' },
    { label: 'Docs', type: 'document' },
  ];

  let children = $derived(
    activeFilter === 'all'
      ? allChildren
      : allChildren.filter((i: MediaItem) => i.type === activeFilter),
  );
</script>

<div class="flex-1 min-h-0 overflow-y-auto pb-4">
  {#if isLoading}
    <div class="flex items-center justify-center py-20">
      <div class="w-8 h-8 border-2 border-sky-500/30 border-t-sky-400 rounded-full animate-spin"></div>
    </div>
  {:else if err}
    <div class="flex flex-col items-center justify-center py-20 px-4">
      <p class="text-rose-400 text-sm text-center mb-3">{err}</p>
      <button
        class="px-4 py-2 rounded-lg bg-zinc-800 text-zinc-300 text-sm"
        onclick={navigateToRoot}
      >Go Back</button>
    </div>
  {:else}
    <!-- Filter bar -->
    {#if allChildren.length > 0}
      <div class="px-4 pt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
        {#each FILTERS as f}
          <button
            class="px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors {activeFilter === f.type ? 'bg-sky-500/20 text-sky-400' : 'bg-zinc-900 text-zinc-500 hover:text-zinc-300'}"
            onclick={() => activeFilter = f.type}
          >
            {f.label}
          </button>
        {/each}
      </div>
    {/if}

    <section class="p-4">
      <MediaGrid items={children} emptyMessage="This folder is empty" />
    </section>
  {/if}
</div>
