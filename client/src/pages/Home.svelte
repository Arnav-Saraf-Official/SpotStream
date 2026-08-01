<script lang="ts">
  import { onMount } from 'svelte';
  import { library, loading, error, currentChildren, loadLibrary, navigateToFolder } from '$lib/stores/library';
  import { MediaGrid } from '$lib/components';
  import type { MediaItem, MediaType } from '@spotstream/shared';

  onMount(() => {
    if (!$library) loadLibrary();
  });

  let lib = $derived($library);
  let isLoading = $derived($loading);
  let err = $derived($error);
  let children = $derived($currentChildren);

  // ─── Filter ────────────────────────────────────────
  let activeFilter = $state<MediaType | 'all'>('all');
  const FILTERS: Array<{ label: string; type: MediaType | 'all' }> = [
    { label: 'All', type: 'all' },
    { label: 'Videos', type: 'video' },
    { label: 'Audio', type: 'audio' },
    { label: 'Images', type: 'image' },
    { label: 'Docs', type: 'document' },
  ];

  // Separate folders and files for the home view
  let folders = $derived(children.filter((i: MediaItem) => i.type === 'folder'));
  let allRecent = $derived(children.filter((i: MediaItem) => i.type !== 'folder'));
  let recent = $derived(
    activeFilter === 'all'
      ? allRecent.slice(0, 20)
      : allRecent.filter((i: MediaItem) => i.type === activeFilter).slice(0, 20),
  );
</script>

<div class="flex-1 min-h-0 overflow-y-auto pb-4">
  <!-- Loading state -->
  {#if isLoading}
    <div class="flex items-center justify-center py-20">
      <div class="flex flex-col items-center gap-3">
        <div class="w-8 h-8 border-2 border-sky-500/30 border-t-sky-400 rounded-full animate-spin"></div>
        <p class="text-sm text-zinc-500">Loading library...</p>
      </div>
    </div>
  {:else if err}
    <div class="flex flex-col items-center justify-center py-20 px-4">
      <div class="w-14 h-14 rounded-full bg-rose-500/10 flex items-center justify-center mb-4">
        <svg class="w-6 h-6 text-rose-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z"/></svg>
      </div>
      <p class="text-zinc-400 text-sm text-center mb-3">{err}</p>
      <button
        class="px-4 py-2 rounded-lg bg-sky-500/10 text-sky-400 text-sm font-medium hover:bg-sky-500/20 transition-colors"
        onclick={loadLibrary}
      >Retry</button>
    </div>
  {:else if !lib}
    <!-- Not connected -->
    <div class="flex flex-col items-center justify-center py-20">
      <div class="w-16 h-16 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-4">
        <svg class="w-7 h-7 text-zinc-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.141 0M1.394 9.393c5.857-5.858 15.355-5.858 21.213 0"/></svg>
      </div>
      <p class="text-zinc-400 text-sm mb-2">Not connected to server</p>
      <p class="text-zinc-600 text-xs">Start the SpotStream host on your computer</p>
    </div>
  {:else}
    <!-- Folders section -->
    {#if folders.length > 0}
      <section class="px-4 mt-4">
        <h2 class="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3">Folders</h2>
        <MediaGrid items={folders} emptyMessage="No folders found" />
      </section>
    {/if}

    <!-- Filter bar -->
    {#if allRecent.length > 0}
      <div class="px-4 mt-6 flex items-center gap-1.5 overflow-x-auto pb-1">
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

    <!-- Recent files section -->
    {#if recent.length > 0}
      <section class="px-4 mt-3">
        <h2 class="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3">{activeFilter === 'all' ? 'Recent Files' : FILTERS.find(f => f.type === activeFilter)?.label ?? 'Files'}</h2>
        <MediaGrid items={recent} emptyMessage="No files found" />
      </section>
    {/if}

    <!-- Empty library -->
    {#if children.length === 0}
      <div class="flex flex-col items-center justify-center py-20">
        <div class="w-14 h-14 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3">
          <svg class="w-6 h-6 text-zinc-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>
        </div>
        <p class="text-zinc-500 text-sm">{lib.name} is empty</p>
        <p class="text-zinc-600 text-xs mt-1">Add media files to the server folder</p>
      </div>
    {/if}
  {/if}
</div>
