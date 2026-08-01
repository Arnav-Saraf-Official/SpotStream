<script lang="ts">
  import { onMount } from 'svelte';

  interface Particle {
    x: number;
    y: number;
    size: number;
    duration: number;
    delay: number;
  }

  let particles: Particle[] = $state([]);

  onMount(() => {
    particles = Array.from({ length: 30 }, () => ({
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: Math.random() * 2 + 1,
      duration: Math.random() * 20 + 15,
      delay: Math.random() * 15,
    }));
  });
</script>

<div class="particles">
  {#each particles as p, i (i)}
    <div
      class="particle"
      style="
        left: {p.x}%;
        width: {p.size}px;
        height: {p.size}px;
        animation-duration: {p.duration}s;
        animation-delay: {p.delay}s;
      "
    ></div>
  {/each}
</div>
