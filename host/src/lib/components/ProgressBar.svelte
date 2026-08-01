<script lang="ts">
  import { onMount } from 'svelte';

  let { value, max = 100, label = '', size = 'md' } = $props();

  let pct = $derived(Math.min(100, Math.max(0, (value / max) * 100)));

  const sizes: Record<string, string> = {
    sm: 'h-1',
    md: 'h-2',
    lg: 'h-3',
  };

  let animatedPct = $state(0);

  onMount(() => {
    animatedPct = pct;
  });

  // Sync animatedPct when value changes
  $effect(() => {
    animatedPct = pct;
  });
</script>

<div class="w-full">
  {#if label}
    <div class="flex justify-between text-xs text-zinc-400 mb-1">
      <span>{label}</span>
      <span>{Math.round(pct)}%</span>
    </div>
  {/if}
  <div class="w-full bg-zinc-800/50 rounded-full overflow-hidden {sizes[size]}">
    <div
      class="h-full bg-gradient-to-r from-sky-500 to-cyan-400 rounded-full transition-all duration-700 ease-out"
      style="width: {animatedPct}%"
    ></div>
  </div>
</div>
