<script lang="ts">
  import { downloads, type DownloadEntry } from '$lib/stores/downloads';

  let items = $derived($downloads);
  let hasCompleted = $derived(items.some((d) => d.status === 'complete'));

  function statusLabel(status: DownloadEntry['status']): string {
    switch (status) {
      case 'queued': return 'Queued';
      case 'downloading': return 'Downloading';
      case 'paused': return 'Paused';
      case 'complete': return 'Complete';
      case 'error': return 'Error';
    }
  }

  function statusColor(status: DownloadEntry['status']): string {
    switch (status) {
      case 'queued': return 'text-zinc-500';
      case 'downloading': return 'text-sky-400';
      case 'paused': return 'text-amber-400';
      case 'complete': return 'text-emerald-400';
      case 'error': return 'text-rose-400';
    }
  }
</script>

<div class="flex-1 min-h-0 overflow-y-auto pb-4">
  <div class="p-4">
    <!-- Empty state -->
    {#if items.length === 0}
      <div class="flex flex-col items-center justify-center py-20">
        <div class="w-16 h-16 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-4">
          <svg class="w-7 h-7 text-zinc-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
          </svg>
        </div>
        <p class="text-zinc-400 text-sm mb-1">No downloads yet</p>
        <p class="text-zinc-600 text-xs">Long-press a file to download it for offline viewing</p>
      </div>
    {:else}
      <!-- Header -->
      <div class="flex items-center justify-between mb-4">
        <p class="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
          {items.length} download{items.length !== 1 ? 's' : ''}
        </p>
        {#if hasCompleted}
          <button
            class="text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
            onclick={() => downloads.clearCompleted()}
          >
            Clear completed
          </button>
        {/if}
      </div>

      <!-- Download list -->
      <ul class="space-y-2">
        {#each items as entry (entry.id)}
          <li class="bg-zinc-900/60 border border-zinc-800/50 rounded-xl p-3 transition-colors hover:border-zinc-700/50">
            <div class="flex items-start gap-3">
              <!-- Thumbnail / icon placeholder -->
              <div class="w-10 h-10 rounded-lg bg-zinc-800 flex-shrink-0 flex items-center justify-center">
                {#if entry.item.type === 'video'}
                  <svg class="w-5 h-5 text-zinc-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"/>
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
                  </svg>
                {:else if entry.item.type === 'audio'}
                  <svg class="w-5 h-5 text-zinc-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"/>
                  </svg>
                {:else if entry.item.type === 'image'}
                  <svg class="w-5 h-5 text-zinc-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                  </svg>
                {:else}
                  <svg class="w-5 h-5 text-zinc-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/>
                  </svg>
                {/if}
              </div>

              <!-- Info -->
              <div class="flex-1 min-w-0">
                <p class="text-sm text-zinc-200 truncate font-medium">{entry.item.name}</p>
                <div class="flex items-center gap-2 mt-0.5">
                  <span class="text-xs {statusColor(entry.status)}">{statusLabel(entry.status)}</span>
                  <span class="text-xs text-zinc-600">•</span>
                  <span class="text-xs text-zinc-600">{entry.size}</span>
                  {#if entry.status === 'downloading' && entry.speed}
                    <span class="text-xs text-zinc-600">•</span>
                    <span class="text-xs text-zinc-500">{entry.speed}</span>
                  {/if}
                  {#if entry.status === 'error' && entry.error}
                    <span class="text-xs text-rose-500 truncate">{entry.error}</span>
                  {/if}
                </div>

                <!-- Progress bar -->
                {#if entry.status === 'downloading' || entry.status === 'paused'}
                  <div class="mt-2 h-1 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      class="h-full rounded-full transition-all duration-500 ease-out"
                      class:bg-sky-500={entry.status === 'downloading'}
                      class:bg-amber-500={entry.status === 'paused'}
                      style="width: {entry.progress}%"
                    ></div>
                  </div>
                {/if}

                <!-- Completed check -->
                {#if entry.status === 'complete'}
                  <div class="mt-1 flex items-center gap-1">
                    <svg class="w-3.5 h-3.5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>
                    </svg>
                    <span class="text-xs text-emerald-500">Downloaded</span>
                  </div>
                {/if}
              </div>

              <!-- Actions -->
              {#if entry.status === 'downloading'}
                <button
                  class="p-1.5 text-zinc-500 hover:text-amber-400 transition-colors"
                  onclick={() => downloads.pause(entry.id)}
                  title="Pause"
                >
                  <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M6 4h4v16H6zM14 4h4v16h-4z"/>
                  </svg>
                </button>
              {:else if entry.status === 'paused'}
                <button
                  class="p-1.5 text-zinc-500 hover:text-sky-400 transition-colors"
                  onclick={() => downloads.resume(entry.id)}
                  title="Resume"
                >
                  <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z"/>
                  </svg>
                </button>
              {/if}

              <!-- Cancel / remove button -->
              {#if entry.status === 'queued' || entry.status === 'downloading' || entry.status === 'paused' || entry.status === 'error'}
                <button
                  class="p-1.5 text-zinc-600 hover:text-rose-400 transition-colors"
                  onclick={() => downloads.cancel(entry.id)}
                  title="Cancel"
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                  </svg>
                </button>
              {:else if entry.status === 'complete'}
                <button
                  class="p-1.5 text-zinc-600 hover:text-zinc-400 transition-colors"
                  onclick={() => downloads.cancel(entry.id)}
                  title="Remove"
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                  </svg>
                </button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>
