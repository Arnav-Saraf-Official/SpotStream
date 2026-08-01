<script lang="ts">
  import { page } from '$app/stores';
</script>

<div class="min-h-screen flex items-center justify-center">
  <div class="text-center">
    <h1 class="text-6xl font-bold text-zinc-700 mb-4">{$page.status}</h1>
    <p class="text-zinc-400 mb-6">{$page.error?.message ?? 'Something went wrong'}</p>
    <a href="/" class="text-sky-400 hover:text-sky-300 transition-colors">Return to Dashboard</a>
  </div>
</div>
