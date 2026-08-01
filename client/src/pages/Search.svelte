<script lang="ts">
  import { api } from '$lib/services/api';
  import { MediaGrid } from '$lib/components';
  import type { MediaItem, SearchResult } from '@spotstream/shared';

  let query = $state('');
  let results = $state<SearchResult[]>([]);
  let searching = $state(false);
  let searched = $state(false);

  let items = $derived(results.map(r => r.item));

  async function doSearch(q: string) {
    if (!q.trim()) {
      results = [];
      searched = false;
      return;
    }
    searching = true;
    searched = true;
    const res = await api.search(q);
    if (res.success) {
      results = res.data.results;
    }
    searching = false;
  }

  // Search is triggered by oninput — no need for form submit
</script>

<div class="flex-1 min-h-0 overflow-y-auto pb-4">
  <div class="p-4">
    <!-- Search input -->
    <div class="relative mb-4">
      <svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
      </svg>
      <input
        type="search"
        bind:value={query}
        placeholder="Search by name..."
        oninput={() => doSearch(query)}
        class="w-full bg-zinc-900/60 border border-zinc-800 rounded-xl pl-10 pr-8 py-2.5 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-sky-500/50 transition-colors"
      />
      {#if query}
        <button
          type="button"
          class="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-zinc-500 hover:text-zinc-300"
          onclick={() => { query = ''; results = []; searched = false; }}
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      {/if}
    </div>

    <!-- Results -->
    {#if searching}
      <div class="flex justify-center py-12">
        <div class="w-6 h-6 border-2 border-sky-500/30 border-t-sky-400 rounded-full animate-spin"></div>
      </div>
    {:else if searched && results.length === 0}
      <div class="text-center py-12">
        <p class="text-zinc-500 text-sm">No results for "{query}"</p>
      </div>
    {:else if results.length > 0}
      <p class="text-xs text-zinc-500 mb-3">{results.length} result{results.length !== 1 ? 's' : ''}</p>
      <MediaGrid items={items} />
    {/if}
  </div>
</div>
