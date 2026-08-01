<script lang="ts">
  import { library, navigateToFolder, navigateToRoot } from '$lib/stores/library';

  let { open = false, onClose }: { open?: boolean; onClose?: () => void } = $props();

  let lib = $derived($library);
</script>

<!-- Overlay -->
{#if open}
  <button
    class="fixed inset-0 bg-black/60 z-40 backdrop-blur-sm"
    onclick={onClose}
  ></button>
{/if}

<!-- Sidebar panel -->
<aside
  class="fixed top-0 left-0 bottom-0 w-72 glass border-r border-zinc-800/50 z-50 transform transition-transform duration-300 ease-out"
  class:translate-x-0={open}
  class:-translate-x-full={!open}
>
  <div class="flex flex-col h-full">
    <!-- Header -->
    <div class="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-800/50">
      <img src="/logo.png" alt="SpotStream" class="w-7 h-7 rounded-lg object-cover" />
      <h2 class="text-sm font-semibold text-zinc-300">
        <span class="text-white">Spot</span><span class="text-sky-400">Stream</span>
      </h2>
      <button class="p-1 text-zinc-500 hover:text-zinc-300 ml-auto" onclick={onClose}>
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
      </button>
    </div>

    <!-- Library tree -->
    <div class="flex-1 overflow-y-auto p-2">
      {#if lib}
        <button
          class="w-full text-left px-3 py-2 rounded-lg text-sm text-zinc-400 hover:bg-zinc-800/40 flex items-center gap-2 transition-colors"
          onclick={() => { navigateToRoot(); onClose?.(); }}
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/></svg>
          {lib.name}
        </button>

        <div class="mt-1">
          {#each lib.children ?? [] as child (child.id)}
            {#if child.type === 'folder'}
              <button
                class="w-full text-left px-3 py-2 rounded-lg text-sm text-zinc-400 hover:bg-zinc-800/40 flex items-center gap-2 transition-colors"
                onclick={() => { navigateToFolder(child.id); onClose?.(); }}
              >
                <svg class="w-4 h-4 text-amber-500/60 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M19.5 7.5h-5.907l-2-2H4.5v13h15v-11zM4.5 4a1.5 1.5 0 00-1.5 1.5v13A1.5 1.5 0 004.5 20h15a1.5 1.5 0 001.5-1.5v-11A1.5 1.5 0 0019.5 6h-5.157l-1.724-1.724A.75.75 0 0012.087 4H4.5z"/></svg>
                <span class="truncate">{child.name}</span>
                <span class="text-xs text-zinc-600 ml-auto">{child.children?.length ?? 0}</span>
              </button>
            {/if}
          {/each}
        </div>
      {:else}
        <div class="text-center py-8 text-zinc-600 text-sm">
          No library loaded
        </div>
      {/if}
    </div>

    <!-- Footer -->
    <div class="px-4 py-3 border-t border-zinc-800/50">
      <p class="text-[10px] text-zinc-600">SpotStream v0.1.1</p>
    </div>
  </div>
</aside>
