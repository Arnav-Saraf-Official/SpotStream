<script lang="ts">
  import { Particles } from '$lib/components';
  import '../app.css';

  let { children } = $props();
</script>

<div class="relative min-h-screen animated-bg">
  <Particles />
  <div class="relative z-10">
    {@render children()}
  </div>
</div>
