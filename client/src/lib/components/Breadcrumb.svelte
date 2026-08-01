<script lang="ts">
  import { breadcrumbs, navigateToRoot, navigateToFolder } from '$lib/stores/library';

  let crumbs = $derived($breadcrumbs);
</script>

<nav class="flex items-center gap-1 overflow-x-auto py-2 px-4 -mx-4" aria-label="Breadcrumb">
  <!-- Root -->
  <button
    class="text-xs text-zinc-500 hover:text-sky-400 whitespace-nowrap transition-colors flex-shrink-0"
    onclick={navigateToRoot}
  >
    <span class="flex items-center gap-1">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/></svg>
    </span>
  </button>

  {#each crumbs as crumb (crumb.id)}
    <span class="text-zinc-700 text-xs flex-shrink-0">/</span>
    <button
      class="text-xs text-zinc-400 hover:text-zinc-200 whitespace-nowrap transition-colors max-w-[120px] truncate flex-shrink-0"
      onclick={() => navigateToFolder(crumb.id)}
    >{crumb.name}</button>
  {/each}
</nav>
