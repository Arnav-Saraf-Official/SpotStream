<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { library, breadcrumbs, currentFolderId, navigateToFolder, navigateToRoot, loadLibrary } from '$lib/stores/library';
  import { playerOpen, closePlayer } from '$lib/stores/playback';
  import { connect, disconnect, wsConnected, connectedClients, onWsEvent } from '$lib/services/ws';
  import { getServerUrl } from '$lib/services/api';
  import { TopBar, Breadcrumb, BottomNav, Sidebar } from '$lib/components';
  import Home from '$pages/Home.svelte';
  import Folder from '$pages/Folder.svelte';
  import Search from '$pages/Search.svelte';
  import Downloads from '$pages/Downloads.svelte';
  import Settings from '$pages/Settings.svelte';
  import Player from '$pages/Player.svelte';
  import Scanner from '$pages/Scanner.svelte';

  // ─── Routing state ────────────────────────────────────
  type Page = 'home' | 'folder' | 'search' | 'downloads' | 'settings' | 'player' | 'scanner';
  let page = $state<Page>('home');
  let sidebarOpen = $state(false);

  // ─── Check if host is configured ──────────────────────
  function isHostConfigured(): boolean {
    const url = getServerUrl();
    const origin = window.location.origin.replace(/\/+$/, '');
    return url !== origin && url !== 'https://localhost';
  }

  // Show scanner on first launch if no host URL configured
  if (!isHostConfigured()) {
    page = 'scanner';
  }

  // ─── Derived ──────────────────────────────────────────
  let lib = $derived($library);
  let crumbs = $derived($breadcrumbs);
  let folderId = $derived($currentFolderId);
  let isConnected = $derived($wsConnected);
  let clientCount = $derived($connectedClients);

  let title = $derived.by(() => {
    if (page === 'scanner') return 'Connect';
    if (page === 'search') return 'Search';
    if (page === 'downloads') return 'Downloads';
    if (page === 'settings') return 'Settings';
    if (crumbs.length > 0) return crumbs[crumbs.length - 1].name;
    return lib?.name ?? 'SpotStream';
  });

  let showBack = $derived(page === 'folder' || page === 'player' || crumbs.length > 0);
  let showNav = $derived(page !== 'scanner');

  // ─── Navigation ───────────────────────────────────────
  function goTo(target: string) {
    if (target === 'home') {
      navigateToRoot();
      page = 'home';
    } else if (target === 'search') {
      page = 'search';
    } else if (target === 'downloads') {
      page = 'downloads';
    } else if (target === 'settings') {
      page = 'settings';
    }
  }

  function handleBack() {
    // Back arrow while the player is open should close the video, not just
    // flip the page (which the $playerOpen effect would immediately undo).
    if (page === 'player') {
      closePlayer();
      return;
    }
    if (crumbs.length > 0) {
      const prevIndex = crumbs.length - 2;
      if (prevIndex >= 0) {
        navigateToFolder(crumbs[prevIndex].id);
      } else {
        navigateToRoot();
        page = 'home';
      }
    } else if (folderId) {
      navigateToRoot();
      page = 'home';
    }
  }

  // ─── Init ─────────────────────────────────────────────
  onMount(() => {
    if (!isHostConfigured()) return;

    console.log('[App] Mounted — origin:', window.location.origin);
    console.log('[App] Loading library...');
    loadLibrary().then((result) => {
      if (result.success) {
        console.log('[App] Library loaded:', result.data?.name, result.data?.children?.length, 'top-level folders');
      } else {
        console.error('[App] Library load failed:', result.error);
      }
    });
    console.log('[App] Connecting WebSocket...');
    connect();

    const unsub = onWsEvent((event) => {
      console.log('[App] WS event received:', event.type);
      if (event.type === 'library:updated') {
        loadLibrary();
      }
    });

    return () => {
      unsub();
    };
  });

  onDestroy(() => {
    disconnect();
  });

  // ─── Effects: folder navigation + player ──────────────
  $effect(() => {
    if ($currentFolderId) {
      page = 'folder';
    } else if (page === 'folder') {
      page = 'home';
    }
  });

  $effect(() => {
    if ($playerOpen) {
      page = 'player';
    } else if (page === 'player') {
      page = 'home';
    }
  });
</script>

{#if page === 'scanner'}
  <Scanner />
{:else}
  <div class="h-screen flex flex-col bg-zinc-950">
    <!-- Top bar -->
    <TopBar title={title} onBack={showBack ? handleBack : undefined} backLabel="Back">
      {#snippet children()}
        <div class="flex items-center gap-2">
          <span
            class="w-2 h-2 rounded-full"
            class:bg-emerald-400={isConnected}
            class:bg-zinc-600={!isConnected}
            class:animate-pulse={isConnected}
            title={isConnected ? `${clientCount} connected` : 'Connecting...'}
          ></span>
          <button
            class="p-1.5 text-zinc-400 hover:text-zinc-200 transition-colors"
            onclick={() => sidebarOpen = true}
            aria-label="Menu"
          >
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/></svg>
          </button>
        </div>
      {/snippet}
    </TopBar>

    {#if page === 'folder' && crumbs.length > 0}
      <div class="px-4 border-b border-zinc-800/50 bg-zinc-950/50">
        <Breadcrumb />
      </div>
    {/if}

    <main class="flex-1 overflow-hidden flex flex-col">
      {#if page === 'home'}
        <Home />
      {:else if page === 'folder'}
        <Folder />
      {:else if page === 'search'}
        <Search />
      {:else if page === 'player'}
        <Player />
      {:else if page === 'downloads'}
        <Downloads />
      {:else if page === 'settings'}
        <Settings />
      {/if}
    </main>

    {#if showNav}
      <BottomNav active={page === 'search' ? 'search' : page === 'downloads' ? 'downloads' : page === 'settings' ? 'settings' : 'home'} onNavigate={goTo} />
    {/if}

    <Sidebar open={sidebarOpen} onClose={() => sidebarOpen = false} />
  </div>
{/if}
