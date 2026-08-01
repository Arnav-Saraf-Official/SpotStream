<script lang="ts">
  import { getServerUrl, setServerUrl } from '$lib/services/api';

  // Host connection
  let hostUrl = $state(getServerUrl());
  let hostUrlSaved = $state(false);
  let showScanner = $state(false);

  function applyHostUrl() {
    const trimmed = hostUrl.trim().replace(/\/+$/, '');
    if (!trimmed) return;
    setServerUrl(trimmed);
    hostUrlSaved = true;
    setTimeout(() => (hostUrlSaved = false), 2500);
  }
</script>

<div class="flex-1 min-h-0 overflow-y-auto pb-4">
  <div class="p-4 max-w-lg mx-auto">
    <div class="space-y-6">
      <!-- Connection -->
      <section class="bg-zinc-900/60 border border-zinc-800/50 rounded-xl p-4">
        <h3 class="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-4">Connection</h3>
        <p class="text-[11px] text-zinc-500 mb-3">
          Enter your SpotStream server address, or scan the QR code from the host dashboard.
        </p>
        <div class="flex gap-2">
          <input
            type="text"
            bind:value={hostUrl}
            placeholder="http://192.168.137.1:3000"
            class="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-sky-500/50 transition-colors"
          />
          <button
            class="rounded-lg px-4 py-2 text-sm font-semibold transition-all duration-200 whitespace-nowrap cursor-pointer"
            class:bg-sky-500={!hostUrlSaved}
            class:bg-emerald-500={hostUrlSaved}
            class:text-white={true}
            class:hover:bg-sky-600={!hostUrlSaved}
            onclick={applyHostUrl}
          >
            {hostUrlSaved ? '✓ Connected' : 'Connect'}
          </button>
        </div>
        <button
          class="mt-3 w-full rounded-lg px-4 py-2.5 text-sm font-medium text-zinc-300 bg-zinc-800/50 hover:bg-zinc-800 border border-zinc-700/50 transition-colors cursor-pointer flex items-center justify-center gap-2"
          onclick={() => {
            // Clear host URL to force scanner to show on reload
            try { localStorage.removeItem('spotstream_host'); } catch {}
            window.location.reload();
          }}
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v1m6 11h2m-6 0h-2m4 0a9 9 0 11-18 0 9 9 0 0118 0z"/>
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v4"/>
          </svg>
          Scan QR Code
        </button>
      </section>

      <!-- Server info (read-only) -->
      <section class="bg-zinc-900/60 border border-zinc-800/50 rounded-xl p-4">
        <h3 class="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-4">About</h3>

        <div class="space-y-2 text-sm">
          <div class="flex justify-between">
            <span class="text-zinc-500">App</span>
            <span class="text-zinc-400">SpotStream Client</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-500">Version</span>
            <span class="text-zinc-400 font-mono text-xs">v0.1.1</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-500">Server</span>
            <span class="text-zinc-400 font-mono text-xs">{getServerUrl()}</span>
          </div>
        </div>

        <p class="text-[10px] text-zinc-600 mt-4">
          Server configuration (hotspot, folders, media library) is managed on the SpotStream host dashboard.
        </p>
      </section>
    </div>
  </div>
</div>
