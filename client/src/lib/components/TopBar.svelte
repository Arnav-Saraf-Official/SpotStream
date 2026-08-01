<script lang="ts">
  let { title = 'SpotStream', onBack, backLabel, children }: {
    title?: string;
    onBack?: () => void;
    backLabel?: string;
    children?: import('svelte').Snippet;
  } = $props();
</script>

<header class="glass sticky top-0 z-30 flex items-center justify-between px-4 py-3 h-14 border-b border-zinc-800/50">
  <div class="flex items-center gap-2 min-w-0">
    {#if onBack}
      <button
        class="p-1 -ml-1 text-zinc-400 hover:text-zinc-200 transition-colors flex-shrink-0"
        onclick={onBack}
        aria-label={backLabel ?? 'Back'}
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/></svg>
      </button>
    {/if}
    <h1 class="text-base font-semibold text-zinc-200 truncate">{title}</h1>
  </div>

  {#if children}
    {@render children()}
  {/if}
</header>
