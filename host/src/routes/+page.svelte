<script lang="ts">
  import { onMount } from 'svelte';
  import { GlassCard, Button, ProgressBar } from '$lib/components';
  import type { SystemStatus, Library } from '@spotstream/shared';
  import QRCode from 'qrcode';

  // ─── State ────────────────────────────────────────────
  let system = $state<SystemStatus | null>(null);
  let library = $state<Library | null>(null);
  let serverStatus = $state<'stopped' | 'running' | 'scanning'>('stopped');
  let scanProgress = $state(0);
  let scanLabel = $state('');
  let rootFolder = $state('');
  let error = $state<string | null>(null);
  let statsPoll: ReturnType<typeof setInterval> | undefined;
  let showingSettings = $state(false);
  let browsePath = $state<string | null>(null);
  let browseEntries = $state<Array<{ name: string; path: string; isDirectory: boolean; size: number }>>([]);
  let browseParent = $state<string | null>(null);
  let showingBrowser = $state(false);

  // ─── Derived ──────────────────────────────────────────
  let totalItems = $derived(system?.library.totalItems ?? 0);
  let totalSize = $derived(formatSize(system?.library.totalSize ?? 0));
  let cpuPercent = $derived(system?.resources.cpuPercent ?? 0);
  let memUsed = $derived(system ? `${system.resources.memoryMB} MB` : '--');
  let uptime = $derived(formatUptime(system?.server.uptime ?? 0));
  let hotspotActive = $derived(system?.hotspot.active ?? false);
  let connectedClients = $derived(system?.hotspot.connectedClients ?? 0);
  let activeStreams = $derived(system?.streams.active ?? 0);
  let currentBitrate = $derived(formatBitrate(system?.streams.currentBitrate ?? 0));
  let scanTime = $derived(library?.lastScanned ? formatDate(library.lastScanned) : 'Never');
  let rootFolderDisplay = $derived(rootFolder || 'No folder selected');
  let memPct = $derived(system ? system.resources.memoryMB / system.resources.memoryTotalMB * 100 : 0);
  let browseParts = $derived((browsePath ?? '').split('\\').filter(p => p.length > 0));
  let hotspotSsid = $derived(system?.hotspot.ssid ?? null);
  let hotspotPassword = $derived(system?.hotspot.password ?? null);
  let hotspotIp = $derived(system?.hotspot.ip ?? null);
  let serverPort = $derived(system?.server.port ?? 3000);

  // ─── QR Code generation (rotating) ──────────────────
  let qrSvg = $state<string | null>(null);
  let qrLabel = $state('');
  let qrMode = $state<'wifi' | 'server'>('wifi');
  let qrRotationTimer: ReturnType<typeof setInterval> | undefined;
  let qrFading = $state(false);

  async function generateQr(mode: 'wifi' | 'server'): Promise<string> {
    const serverUrl = `http://${hotspotIp}:${serverPort}`;
    const qrData = mode === 'wifi'
      ? `WIFI:T:WPA;S:${hotspotSsid};P:${hotspotPassword};;`
      : `SPOTSTREAM|${serverUrl}`;
    return QRCode.toString(qrData, {
      type: 'svg', margin: 2, width: 200,
      color: { dark: '#38bdf8', light: '#18181b' },
    });
  }

  $effect(() => {
    if (hotspotActive && hotspotSsid && hotspotPassword && hotspotIp) {
      // Generate initial QR
      qrMode = 'wifi';
      qrFading = false;
      generateQr('wifi').then(svg => {
        qrSvg = svg;
        qrLabel = 'Scan to join WiFi';
      }).catch(() => { qrSvg = null; });

      // Rotate every 5 seconds
      qrRotationTimer = setInterval(() => {
        qrFading = true;
        setTimeout(() => {
          const nextMode = qrMode === 'wifi' ? 'server' : 'wifi';
          qrMode = nextMode;
          generateQr(nextMode).then(svg => {
            qrSvg = svg;
            qrLabel = nextMode === 'wifi' ? 'Scan to join WiFi' : 'Scan to open SpotStream';
            qrFading = false;
          }).catch(() => { qrSvg = null; qrFading = false; });
        }, 300);
      }, 5000);

      return () => {
        if (qrRotationTimer) clearInterval(qrRotationTimer);
      };
    } else {
      qrSvg = null;
      qrLabel = '';
      if (qrRotationTimer) clearInterval(qrRotationTimer);
    }
  });

  // ─── Computed class strings ───────────────────────────
  function statusBadgeClass(): string {
    const base = 'flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium';
    if (serverStatus === 'running') return `${base} bg-emerald-500/10`;
    if (serverStatus === 'scanning') return `${base} bg-amber-500/10`;
    return `${base} bg-zinc-800`;
  }

  function statusDotClass(): string {
    const base = 'w-2 h-2 rounded-full';
    if (serverStatus === 'running') return `${base} bg-emerald-400 animate-pulse`;
    if (serverStatus === 'scanning') return `${base} bg-amber-400 animate-pulse`;
    return `${base} bg-zinc-600`;
  }

  function statusTextClass(): string {
    if (serverStatus === 'running') return 'text-emerald-400';
    if (serverStatus === 'scanning') return 'text-amber-400';
    return 'text-zinc-500';
  }

  function statusLabel(): string {
    if (serverStatus === 'running') return 'Running';
    if (serverStatus === 'scanning') return 'Scanning...';
    return 'Stopped';
  }

  function hotspotBadgeClass(): string {
    const base = 'text-xs font-medium px-2 py-0.5 rounded-full';
    if (hotspotActive) return `${base} bg-emerald-500/10 text-emerald-400`;
    return `${base} bg-zinc-800 text-zinc-500`;
  }

  function cpuBarClass(): string {
    if (cpuPercent > 80) return 'h-full bg-gradient-to-r from-rose-500 to-amber-400 rounded-full transition-all duration-500';
    return 'h-full bg-gradient-to-r from-sky-500 to-cyan-400 rounded-full transition-all duration-500';
  }

  function scanBtnClass(): string {
    const base = 'btn-ripple glass rounded-lg px-5 py-2.5 text-sm font-medium transition-smooth cursor-pointer';
    if (rootFolder) return `${base} text-emerald-400 hover:text-emerald-300`;
    return `${base} text-zinc-500`;
  }

  function hotspotBtnClass(): string {
    const base = 'btn-ripple rounded-lg px-4 py-2 text-sm font-medium transition-smooth cursor-pointer border';
    if (hotspotActive) return `${base} bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 border-rose-500/20`;
    return `${base} bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border-emerald-500/20`;
  }

  // ─── Polling ──────────────────────────────────────────
  async function fetchSystem() {
    try {
      const res = await fetch('/api/v1/system');
      const json = await res.json();
      if (json.success) system = json.data;
    } catch { /* server not running */ }
  }

  async function fetchLibrary() {
    try {
      const res = await fetch('/api/v1/library');
      const json = await res.json();
      if (json.success) library = json.data;
    } catch { /* ignore */ }
  }

  async function loadSettings() {
    try {
      const res = await fetch('/api/v1/settings');
      const json = await res.json();
      if (json.success) {
        const s = json.data;
        if (s.rootFolder) rootFolder = s.rootFolder;
        settingsHotspotName = s.hotspotName ?? 'SpotStream';
        settingsPassword = s.hotspotPassword ?? '';
        settingsPort = s.port ?? 3000;
      }
    } catch { /* ignore */ }
  }

  onMount(() => {
    loadSettings();
    fetchSystem();
    fetchLibrary();
    statsPoll = setInterval(fetchSystem, 3000);
    return () => clearInterval(statsPoll);
  });

  // ─── Browse ───────────────────────────────────────────
  async function openBrowser() {
    showingBrowser = true;
    await browseTo(null);
  }

  async function browseTo(path: string | null) {
    try {
      const url = path ? `/api/v1/browse?path=${encodeURIComponent(path)}` : '/api/v1/browse';
      const res = await fetch(url);
      const json = await res.json();
      if (json.success) {
        browsePath = json.data.path;
        browseEntries = json.data.entries;
        browseParent = json.data.parent ?? null;
      }
    } catch { /* ignore */ }
  }

  function selectBrowsePath(path: string) {
    rootFolder = path;
    showingBrowser = false;
  }

  /** Build a breadcrumb path for a specific segment index */
  function breadcrumbPath(parts: string[], i: number): string {
    let path = '';
    for (let j = 0; j <= i; j++) {
      path += parts[j];
      // Ensure drive letters get a trailing backslash
      if (j === 0 && parts[j].length === 2 && parts[j].endsWith(':')) {
        path += '\\';
      } else if (j < i) {
        path += '\\';
      }
    }
    return path;
  }

  // ─── Actions ──────────────────────────────────────────
  async function handleScan() {
    if (!rootFolder) {
      error = 'Please select a folder first';
      return;
    }

    serverStatus = 'scanning';
    scanProgress = 15;
    scanLabel = 'Scanning library...';
    error = null;

    try {
      const res = await fetch('/api/v1/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rootFolder }),
      });

      scanProgress = 80;
      const json = await res.json();
      if (json.success) {
        serverStatus = 'running';
        scanProgress = 100;
        scanLabel = `Done — ${json.data.totalItems ?? 0} items found`;
        await fetchLibrary();
        await fetchSystem();
      } else {
        error = json.error?.message ?? 'Scan failed';
        serverStatus = 'stopped';
        scanProgress = 0;
      }
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to connect to server';
      serverStatus = 'stopped';
      scanProgress = 0;
    }
  }

  function handleStop() {
    serverStatus = 'stopped';
    error = null;
  }

  function handleRefresh() {
    fetchSystem();
    fetchLibrary();
  }

  async function saveSettings() {
    settingsSaving = true;
    try {
      const res = await fetch('/api/v1/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotspotName: settingsHotspotName,
          hotspotPassword: settingsPassword,
          port: settingsPort,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showingSettings = false;
      } else {
        error = json.error?.message ?? 'Failed to save settings';
      }
    } catch (err) {
      error = err instanceof Error ? err.message : 'Settings save failed';
    }
    settingsSaving = false;
  }

  let hotspotToggling = $state(false);
  let settingsHotspotName = $state('SpotStream');
  let settingsPassword = $state('');
  let settingsPort = $state(3000);
  let settingsSaving = $state(false);
  let hotspotError = $state<string | null>(null);

  async function toggleHotspot() {
    hotspotToggling = true;
    hotspotError = null;
    try {
      const action = hotspotActive ? 'stop' : 'start';
      const body: Record<string, unknown> = { action };
      if (action === 'start') {
        body.ssid = settingsHotspotName;
        if (settingsPassword) body.password = settingsPassword;
      }
      const res = await fetch('/api/v1/hotspot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      await fetchSystem();
      if (!json.success) {
        hotspotError = json.error?.message ?? 'Hotspot action failed';
      }
    } catch (err) {
      hotspotError = err instanceof Error ? err.message : 'Failed to control hotspot';
    }
    hotspotToggling = false;
  }

  // ─── Helpers ──────────────────────────────────────────
  function formatSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
  }

  function formatUptime(secs: number): string {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  }

  function formatDate(iso: string): string {
    return new Date(iso).toLocaleString();
  }

  function formatBitrate(bps: number): string {
    if (bps === 0) return '0 bps';
    const units = ['bps', 'Kbps', 'Mbps'];
    const i = Math.floor(Math.log(bps) / Math.log(1000));
    return `${(bps / Math.pow(1000, i)).toFixed(1)} ${units[i]}`;
  }
</script>

<svelte:head>
  <title>SpotStream — Dashboard</title>
</svelte:head>

<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
  <!-- ─── Header ──────────────────────────────────────── -->
  <header class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
    <div class="flex items-center gap-3">
      <img
        src="/logo.png"
        alt="SpotStream"
        class="w-12 h-12 rounded-xl object-cover shadow-lg shadow-sky-500/20 ring-1 ring-zinc-800"
      />
      <div>
        <h1 class="text-3xl font-bold tracking-tight">
          <span class="text-white">Spot</span><span class="text-sky-400 glow-text">Stream</span>
        </h1>
        <p class="text-zinc-500 text-sm mt-1">Local Media Server</p>
      </div>
    </div>

    <div class="flex items-center gap-3 flex-wrap">
      <!-- Status badge -->
      <div class={statusBadgeClass()}>
        <span class={statusDotClass()}></span>
        <span class={statusTextClass()}>{statusLabel()}</span>
      </div>

      <!-- Action buttons -->
      <button
        class="btn-ripple glass rounded-lg px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-300 transition-smooth cursor-pointer"
        onclick={handleRefresh}
      >
        <span class="flex items-center gap-1.5">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
          Refresh
        </span>
      </button>

      <button
        class="btn-ripple glass rounded-lg px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-300 transition-smooth cursor-pointer"
        onclick={() => showingSettings = !showingSettings}
      >
        <span class="flex items-center gap-1.5">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
          Settings
        </span>
      </button>
    </div>
  </header>

  <!-- ─── Error banner ────────────────────────────────── -->
  {#if error}
    <div class="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex items-center justify-between">
      <span>{error}</span>
      <button class="text-rose-400/60 hover:text-rose-400 ml-4 cursor-pointer" onclick={() => error = null}>&times;</button>
    </div>
  {/if}

  <!-- ─── Scan progress ───────────────────────────────── -->
  {#if serverStatus === 'scanning'}
    <div class="mb-6">
      <ProgressBar value={scanProgress} label={scanLabel} size="md" />
    </div>
  {/if}

  {#if serverStatus === 'running' && scanProgress === 100}
    <div class="mb-6">
      <ProgressBar value={100} label={scanLabel} size="md" />
    </div>
  {/if}

  <!-- ─── Settings panel ──────────────────────────────── -->
  {#if showingSettings}
    <GlassCard class="mb-6">
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-lg font-semibold text-zinc-200">Settings</h2>
        <button
          class="btn-ripple glass rounded-lg px-4 py-2 text-sm font-medium text-emerald-400 hover:text-emerald-300 transition-smooth cursor-pointer"
          onclick={saveSettings}
          disabled={settingsSaving}
        >
          {#if settingsSaving}
            <span class="flex items-center gap-2"><div class="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin"></div>Saving...</span>
          {:else}
            Save Settings
          {/if}
        </button>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label for="s-hotspot" class="text-xs text-zinc-500 block mb-1">Hotspot Name</label>
          <input id="s-hotspot" type="text" bind:value={settingsHotspotName} class="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-300 focus:border-sky-500/50 focus:outline-none" />
        </div>
        <div>
          <label for="s-password" class="text-xs text-zinc-500 block mb-1">Password</label>
          <input id="s-password" type="password" bind:value={settingsPassword} placeholder="Min 8 characters" class="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-300 focus:border-sky-500/50 focus:outline-none" />
        </div>
        <div>
          <label for="s-port" class="text-xs text-zinc-500 block mb-1">Port</label>
          <input id="s-port" type="number" bind:value={settingsPort} class="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-300 focus:border-sky-500/50 focus:outline-none" />
        </div>
      </div>
    </GlassCard>
  {/if}

  <!-- ─── Main grid ───────────────────────────────────── -->
  <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
    <!-- Left column: Controls & Stats -->
    <div class="lg:col-span-2 space-y-6">
      <!-- ─── Controls Card ────────────────────────── -->
      <GlassCard>
        <h2 class="text-lg font-semibold text-zinc-200 mb-4">Server Controls</h2>

        <!-- Folder input row -->
        <div class="flex flex-wrap items-center gap-2 mb-4">
          <div class="flex-1 min-w-[250px] relative">
            <input
              type="text"
              bind:value={rootFolder}
              placeholder="C:\Users\reach\Videos"
              class="w-full bg-zinc-900/80 border border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-zinc-300 font-mono focus:border-sky-500/50 focus:outline-none placeholder:text-zinc-600"
            />
            <button
              class="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-sky-400 transition-colors cursor-pointer"
              onclick={openBrowser}
              title="Browse filesystem"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>
            </button>
          </div>

          {#if serverStatus !== 'scanning'}
            <button class={scanBtnClass()} onclick={handleScan}>
              <span class="flex items-center gap-2">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
                {serverStatus === 'running' ? 'Rescan' : 'Start Server'}
              </span>
            </button>
          {/if}

          {#if serverStatus === 'running' || serverStatus === 'scanning'}
            <button
              class="btn-ripple glass rounded-lg px-4 py-2.5 text-sm font-medium text-rose-400 hover:text-rose-300 transition-smooth cursor-pointer"
              onclick={handleStop}
            >
              <span class="flex items-center gap-2">
                <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>
                Stop
              </span>
            </button>
          {/if}
        </div>

        <div class="text-xs text-zinc-500 truncate">
          <span class="text-zinc-400">Root:</span> {rootFolderDisplay}
        </div>
      </GlassCard>

      <!-- ─── Browser modal ─────────────────────────── -->
      {#if showingBrowser}
        <GlassCard>
          <div class="flex items-center justify-between mb-3">
            <h3 class="text-sm font-semibold text-zinc-300">Browse Filesystem</h3>
            <button class="text-zinc-500 hover:text-zinc-300 cursor-pointer" onclick={() => showingBrowser = false}>&times;</button>
          </div>
          <!-- Breadcrumbs -->
          <div class="flex items-center gap-1 text-xs text-zinc-500 mb-3 flex-wrap">
            <button class="hover:text-sky-400 cursor-pointer" onclick={() => browseTo(null)}>Drives</button>
            {#if browsePath && browseParts.length > 0}
              {#each browseParts as part, i}
                <span class="text-zinc-700">/</span>
                <button
                  class="hover:text-sky-400 cursor-pointer truncate max-w-[120px]"
                  onclick={() => browseTo(breadcrumbPath(browseParts, i))}
                >{part}</button>
              {/each}
            {/if}
          </div>
          <!-- Parent folder -->
          {#if browseParent !== null}
            <button
              class="w-full text-left px-3 py-2 rounded-lg hover:bg-zinc-800/50 text-sm text-zinc-400 flex items-center gap-2 mb-1 cursor-pointer transition-colors"
              onclick={() => browseTo(browseParent)}
            >..</button>
          {/if}
          <!-- Entries -->
          <div class="max-h-64 overflow-y-auto space-y-0.5">
            {#each browseEntries as entry}
              {#if entry.isDirectory}
                <div class="flex items-center group hover:bg-zinc-800/50 rounded-lg pr-1 transition-colors">
                  <button
                    class="flex-1 text-left px-3 py-1.5 text-sm text-zinc-300 flex items-center gap-2 cursor-pointer"
                    onclick={() => browseTo(entry.path)}
                  >
                    <svg class="w-4 h-4 text-amber-500/60 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M19.5 7.5h-5.907l-2-2H4.5v13h15v-11zM4.5 4a1.5 1.5 0 00-1.5 1.5v13A1.5 1.5 0 004.5 20h15a1.5 1.5 0 001.5-1.5v-11A1.5 1.5 0 0019.5 6h-5.157l-1.724-1.724A.75.75 0 0012.087 4H4.5z"/></svg>
                    {entry.name}
                  </button>
                  <button
                    class="opacity-0 group-hover:opacity-100 px-2 py-0.5 rounded text-xs bg-sky-500/20 text-sky-400 hover:bg-sky-500/30 transition-all cursor-pointer flex-shrink-0"
                    onclick={(e) => { e.stopPropagation(); selectBrowsePath(entry.path); }}
                  >Select</button>
                </div>
              {/if}
            {/each}
          </div>
        </GlassCard>
      {/if}

      <!-- ─── Stats Grid ────────────────────────────── -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <GlassCard pad={false}>
          <div class="p-4 text-center">
            <p class="text-2xl font-bold text-sky-400">{totalItems.toLocaleString()}</p>
            <p class="text-xs text-zinc-500 mt-1">Files Indexed</p>
          </div>
        </GlassCard>

        <GlassCard pad={false}>
          <div class="p-4 text-center">
            <p class="text-2xl font-bold text-cyan-400">{totalSize}</p>
            <p class="text-xs text-zinc-500 mt-1">Total Size</p>
          </div>
        </GlassCard>

        <GlassCard pad={false}>
          <div class="p-4 text-center">
            <p class="text-2xl font-bold text-amber-400">{connectedClients}</p>
            <p class="text-xs text-zinc-500 mt-1">Connected Devices</p>
          </div>
        </GlassCard>

        <GlassCard pad={false}>
          <div class="p-4 text-center">
            <p class="text-2xl font-bold text-emerald-400">{activeStreams}</p>
            <p class="text-xs text-zinc-500 mt-1">Active Streams</p>
          </div>
        </GlassCard>
      </div>

      <!-- ─── Resource Monitor ──────────────────────── -->
      <GlassCard>
        <h2 class="text-lg font-semibold text-zinc-200 mb-4">System Resources</h2>
        <div class="space-y-4">
          <div>
            <div class="flex justify-between text-xs text-zinc-400 mb-1">
              <span>CPU</span>
              <span class="text-sky-400">{cpuPercent}%</span>
            </div>
            <div class="w-full h-2 bg-zinc-800/50 rounded-full overflow-hidden">
              <div
                class={cpuBarClass()}
                style="width: {Math.min(100, cpuPercent)}%"
              ></div>
            </div>
          </div>

          <div>
            <div class="flex justify-between text-xs text-zinc-400 mb-1">
              <span>Memory</span>
              <span class="text-violet-400">{memUsed} / {system?.resources.memoryTotalMB ?? '--'} MB</span>
            </div>
            <div class="w-full h-2 bg-zinc-800/50 rounded-full overflow-hidden">
              <div
                class="h-full bg-gradient-to-r from-violet-500 to-purple-400 rounded-full transition-all duration-500"
                style="width: {memPct}%"
              ></div>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-4 mt-4 pt-4 border-t border-zinc-800/50">
          <div class="text-center">
            <p class="text-xs text-zinc-500">Uptime</p>
            <p class="text-base font-semibold text-zinc-300">{uptime}</p>
          </div>
          <div class="text-center">
            <p class="text-xs text-zinc-500">Last Scan</p>
            <p class="text-xs font-medium text-zinc-400">{scanTime}</p>
          </div>
          <div class="text-center">
            <p class="text-xs text-zinc-500">Bitrate</p>
            <p class="text-base font-semibold text-cyan-400">{currentBitrate}</p>
          </div>
        </div>
      </GlassCard>

      <!-- ─── Recent Activity ───────────────────────── -->
      <GlassCard variant="subtle">
        <h2 class="text-sm font-semibold text-zinc-400 mb-3">Recent Activity</h2>
        {#if serverStatus === 'running'}
          <div class="space-y-2">
            <div class="text-xs text-zinc-500 flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400/60"></span>
              Server running on port {system?.server.port ?? 3000}
            </div>
            {#if library?.lastScanned}
              <div class="text-xs text-zinc-500 flex items-center gap-2">
                <span class="w-1.5 h-1.5 rounded-full bg-sky-400/60"></span>
                Library scanned — {library.totalItems} items
              </div>
            {/if}
          </div>
        {:else if serverStatus === 'scanning'}
          <p class="text-xs text-zinc-500 flex items-center gap-2">
            <span class="w-1.5 h-1.5 rounded-full bg-amber-400/60 animate-pulse"></span>
            Scanning in progress...
          </p>
        {:else}
          <p class="text-xs text-zinc-600">Server not started. Select a folder and click Start.</p>
        {/if}
      </GlassCard>
    </div>

    <!-- Right column: Connection & QR -->
    <div class="space-y-6">
      <!-- ─── Connection Status ─────────────────────── -->
      <GlassCard variant="accent">
        <h2 class="text-lg font-semibold text-zinc-200 mb-4">Connection</h2>

        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-sm text-zinc-400">Hotspot</span>
            <span class={hotspotBadgeClass()}>
              {hotspotActive ? 'Active' : 'Offline'}
            </span>
          </div>

          <div class="flex items-center justify-between">
            <span class="text-sm text-zinc-400">SSID</span>
            <span class="text-sm text-zinc-300 font-mono">{system?.hotspot.ssid ?? '--'}</span>
          </div>

          <div class="flex items-center justify-between">
            <span class="text-sm text-zinc-400">Password</span>
            <span class="text-sm text-zinc-300 font-mono">{hotspotPassword ?? '--'}</span>
          </div>

          <div class="flex items-center justify-between">
            <span class="text-sm text-zinc-400">IP</span>
            <span class="text-sm text-zinc-300 font-mono">{hotspotIp ?? '--'}</span>
          </div>

          <div class="flex items-center justify-between">
            <span class="text-sm text-zinc-400">Port</span>
            <span class="text-sm text-zinc-300 font-mono">{serverPort}</span>
          </div>
        </div>

        <!-- QR Code placeholder -->
        <div class="mt-6 flex flex-col items-center gap-3">
          <button
            class={hotspotBtnClass()}
            onclick={toggleHotspot}
            disabled={hotspotToggling}
          >
            {#if hotspotToggling}
              <span class="flex items-center gap-2">
                <div class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
                {hotspotActive ? 'Stopping...' : 'Starting...'}
              </span>
            {:else if hotspotActive}
              <span class="flex items-center gap-2">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>
                Stop Hotspot
              </span>
            {:else}
              <span class="flex items-center gap-2">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.141 0M1.394 9.393c5.857-5.858 15.355-5.858 21.213 0"/></svg>
                Start Hotspot
              </span>
            {/if}
          </button>
          <div class="w-52 h-52 rounded-xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-center overflow-hidden">
            {#if hotspotActive && qrSvg}
              <div class="transition-opacity duration-300 {qrFading ? 'opacity-40' : 'opacity-100'}">
                {@html qrSvg}
              </div>
            {:else if hotspotActive}
              <div class="w-6 h-6 border-2 border-sky-400 border-t-transparent rounded-full animate-spin"></div>
            {:else}
              <div class="text-center text-zinc-600">
                <svg class="w-10 h-10 mx-auto mb-1 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
                </svg>
                <span class="text-xs">Start hotspot to<br/>generate QR code</span>
              </div>
            {/if}
          </div>
          {#if hotspotActive && hotspotIp}
            <p class="text-xs text-sky-400 font-mono mt-2">http://{hotspotIp}:{serverPort}</p>
          {/if}
          {#if hotspotActive && qrLabel}
            <p class="text-xs text-zinc-400 mt-1 transition-opacity duration-300">{qrLabel}</p>
          {/if}
          {#if hotspotError}
            <p class="text-xs text-rose-400 mt-3 text-center">{hotspotError}</p>
          {/if}
          <p class="text-xs text-zinc-600 mt-2">Scan to connect</p>
        </div>
      </GlassCard>

      <!-- ─── Quick Stats ───────────────────────────── -->
      <GlassCard variant="subtle">
        <h3 class="text-sm font-semibold text-zinc-400 mb-3">Server Info</h3>
        <div class="space-y-2 text-sm">
          <div class="flex justify-between">
            <span class="text-zinc-500">Version</span>
            <span class="text-zinc-400 font-mono text-xs">v0.1.0</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-500">Library</span>
            <span class="text-zinc-400">{library?.name ?? '--'}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-500">Items</span>
            <span class="text-zinc-400">{totalItems.toLocaleString()}</span>
          </div>
        </div>
      </GlassCard>
    </div>
  </div>
</div>
