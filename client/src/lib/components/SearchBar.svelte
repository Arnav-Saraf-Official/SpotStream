<script lang="ts">
  let { value = '', placeholder = 'Search library...', onSearch }: {
    value?: string;
    placeholder?: string;
    onSearch?: (query: string) => void;
  } = $props();

  let inputRef = $state<HTMLInputElement | null>(null);
  let focused = $state(false);

  let ringClass = $derived(focused ? 'ring-2 ring-sky-500/30 rounded-xl' : '');
  let iconClass = $derived(focused ? 'text-sky-400' : 'text-zinc-500');

  function handleSubmit(e: Event) {
    e.preventDefault();
    onSearch?.(value);
  }

  function clear() {
    value = '';
    onSearch?.('');
    inputRef?.focus();
  }
</script>

<form onsubmit={handleSubmit} class="relative">
  <div class="relative {ringClass} transition-all">
    <!-- Search icon -->
    <svg
      class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-colors {iconClass}"
      fill="none" stroke="currentColor" viewBox="0 0 24 24"
    >
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
    </svg>

    <input
      type="search"
      bind:this={inputRef}
      bind:value
      {placeholder}
      class="w-full bg-zinc-900/60 border border-zinc-800 rounded-xl pl-10 pr-8 py-2.5 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none transition-all"
      onfocus={() => focused = true}
      onblur={() => focused = false}
    />

    <!-- Clear button -->
    {#if value}
      <button
        type="button"
        class="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-zinc-500 hover:text-zinc-300"
        onclick={clear}
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
      </button>
    {/if}
  </div>
</form>
