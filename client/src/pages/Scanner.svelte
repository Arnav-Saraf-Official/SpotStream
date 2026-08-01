<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { getServerUrl, setServerUrl } from '$lib/services/api';

  let status = $state<'initializing' | 'scanning' | 'found' | 'error' | 'manual'>('initializing');
  let statusMessage = $state('Starting camera...');
  let manualUrl = $state('');
  let foundUrl = $state<string | null>(null);
  let scanner: import('html5-qrcode').Html5Qrcode | null = null;

  onMount(() => {
    console.log('[Scanner] Mounted, checking config...');

    // If already configured, skip scanner
    const existing = getServerUrl();
    const defaultOrigin = window.location.origin.replace(/\/+$/, '');
    console.log('[Scanner] existing URL:', existing, 'origin:', defaultOrigin);

    if (existing !== defaultOrigin && existing !== 'http://localhost' && existing !== 'https://localhost') {
      console.log('[Scanner] Already configured, redirecting...');
      status = 'found';
      foundUrl = existing;
      statusMessage = 'Already connected — redirecting...';
      setTimeout(() => redirectToApp(), 1000);
      return;
    }

    console.log('[Scanner] No host configured, starting scanner...');
    startScanner();
  });

  onDestroy(() => {
    stopScanner();
  });

  async function startScanner() {
    try {
      // Dynamic import — won't crash the component if html5-qrcode fails
      const { Html5Qrcode } = await import('html5-qrcode');
      console.log('[Scanner] html5-qrcode loaded');

      const elementId = 'qr-reader';
      scanner = new Html5Qrcode(elementId);

      status = 'scanning';
      statusMessage = 'Point camera at the SpotStream QR code on your PC screen';

      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        onScanSuccess,
        () => { /* scanning */ }
      );
      console.log('[Scanner] Camera started successfully');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Scanner] Failed:', msg);
      status = 'manual';
      statusMessage = 'Camera unavailable. Enter server address below.';
    }
  }

  function stopScanner() {
    if (scanner) {
      scanner.stop().catch(() => {});
      scanner = null;
    }
  }

  function onScanSuccess(decodedText: string) {
    console.log('[QR] Scanned:', decodedText);

    // Parse SPOTSTREAM format: SPOTSTREAM|http://ip:port|WIFI:...
    if (decodedText.startsWith('SPOTSTREAM|')) {
      const parts = decodedText.split('|');
      const serverUrl = parts[1];
      const wifiData = parts.slice(2).join('|');

      if (serverUrl && serverUrl.startsWith('http')) {
        stopScanner();
        status = 'found';
        foundUrl = serverUrl;
        statusMessage = `Found server at ${serverUrl}`;
        setServerUrl(serverUrl);
        console.log('[QR] Server URL set:', serverUrl);
        if (wifiData) console.log('[QR] WiFi data:', wifiData);
        setTimeout(() => redirectToApp(), 1500);
        return;
      }
    }

    // Also handle plain URLs (fallback)
    if (decodedText.startsWith('http://') || decodedText.startsWith('https://')) {
      stopScanner();
      status = 'found';
      foundUrl = decodedText;
      statusMessage = `Found server at ${decodedText}`;
      setServerUrl(decodedText);
      setTimeout(() => redirectToApp(), 1500);
      return;
    }

    // Handle plain WiFi QR codes
    if (decodedText.startsWith('WIFI:')) {
      stopScanner();
      statusMessage = 'WiFi QR detected. Enter server URL manually below.';
      status = 'manual';
    }
  }

  function redirectToApp() {
    window.location.reload();
  }

  function handleManualSubmit() {
    const trimmed = manualUrl.trim().replace(/\/+$/, '');
    if (!trimmed) return;
    setServerUrl(trimmed);
    status = 'found';
    foundUrl = trimmed;
    statusMessage = `Connected to ${trimmed}`;
    setTimeout(() => redirectToApp(), 1000);
  }

  function skipScanning() {
    stopScanner();
    status = 'manual';
    statusMessage = 'Enter your SpotStream server address';
  }
</script>

<div class="h-screen flex flex-col bg-zinc-950 relative">
  <!-- Brand logo -->
  <div class="absolute top-8 left-0 right-0 z-10 flex justify-center pointer-events-none">
    <img
      src="/logo.png"
      alt="SpotStream"
      class="w-14 h-14 rounded-2xl object-cover shadow-lg shadow-sky-500/20 ring-1 ring-zinc-800"
    />
  </div>

  <!-- QR Scanner area -->
  {#if status === 'initializing' || status === 'scanning'}
    <div id="qr-reader" class="flex-1 w-full"></div>
    <div class="absolute inset-0 pointer-events-none flex items-center justify-center">
      <div class="w-64 h-64 border-2 border-sky-400/60 rounded-2xl shadow-[0_0_40px_rgba(56,189,248,0.15)]"></div>
    </div>
  {/if}

  <!-- Status overlay -->
  <div class="absolute bottom-0 left-0 right-0 p-6 pb-10 bg-gradient-to-t from-zinc-950 via-zinc-950/90 to-transparent">
    <div class="max-w-sm mx-auto text-center space-y-4">
      {#if status === 'scanning' || status === 'initializing'}
        <div class="flex justify-center">
          <div class="w-10 h-10 border-2 border-sky-400 border-t-transparent rounded-full animate-spin"></div>
        </div>
        <p class="text-sm text-zinc-300">{statusMessage}</p>
        <button
          class="text-xs text-zinc-500 hover:text-zinc-300 underline cursor-pointer"
          onclick={skipScanning}
        >
          Enter server address manually
        </button>
      {:else if status === 'found'}
        <div class="flex justify-center">
          <div class="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center">
            <svg class="w-5 h-5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>
            </svg>
          </div>
        </div>
        <p class="text-sm text-emerald-400">{statusMessage}</p>
        <p class="text-xs text-zinc-500 font-mono">{foundUrl}</p>
      {:else if status === 'manual'}
        <h2 class="text-lg font-semibold text-white">Connect to SpotStream</h2>
        <p class="text-xs text-zinc-400">
          Enter your SpotStream server address. This is shown on the host PC's dashboard when the hotspot is active.
        </p>
        <div class="flex gap-2">
          <input
            type="text"
            bind:value={manualUrl}
            placeholder="http://192.168.137.1:3000"
            class="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-4 py-3 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-sky-500/50"
            onkeydown={(e) => e.key === 'Enter' && handleManualSubmit()}
          />
          <button
            class="rounded-lg px-5 py-3 text-sm font-semibold text-white bg-sky-500 hover:bg-sky-600 transition-colors cursor-pointer disabled:opacity-50"
            onclick={handleManualSubmit}
            disabled={!manualUrl.trim()}
          >
            Connect
          </button>
        </div>
        <button
          class="text-xs text-zinc-500 hover:text-zinc-300 underline cursor-pointer mx-auto block mt-2"
          onclick={() => { stopScanner(); status = 'initializing'; startScanner(); }}
        >
          Try scanning again
        </button>
      {:else if status === 'error'}
        <p class="text-sm text-rose-400">{statusMessage}</p>
        <button
          class="text-xs text-zinc-500 hover:text-zinc-300 underline cursor-pointer"
          onclick={() => status = 'manual'}
        >
          Enter address manually
        </button>
        <button
          class="text-xs text-zinc-500 hover:text-zinc-300 underline cursor-pointer block mx-auto mt-2"
          onclick={() => { status = 'initializing'; startScanner(); }}
        >
          Retry camera
        </button>
      {/if}
    </div>
  </div>
</div>

<style>
  :global(#qr-reader) {
    border: none !important;
    background: #09090b !important;
  }
  :global(#qr-reader__scan_region) {
    background: #09090b !important;
  }
  :global(#qr-reader__dashboard) {
    display: none !important;
  }
  :global(#qr-reader__scan_region video) {
    border-radius: 0 !important;
  }
</style>
