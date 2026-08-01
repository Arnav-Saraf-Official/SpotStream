<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { currentItem, currentPosition, playing, volume, playbackRate, closePlayer, savePosition } from '$lib/stores/playback';
  import { getMediaUrl, getTranscodeUrl } from '$lib/stores/library';
  import { api } from '$lib/services/api';
  import { formatDuration } from '$lib/utils/format';
  import type { MediaItem } from '@spotstream/shared';

  // ─── Refs ──────────────────────────────────────────────
  let videoEl = $state<HTMLVideoElement | null>(null);
  let containerEl = $state<HTMLDivElement | null>(null);
  let progressEl = $state<HTMLDivElement | null>(null);

  // ─── State ─────────────────────────────────────────────
  let item = $derived($currentItem);
  let isPlaying = $derived($playing);
  let vol = $derived($volume);
  let rate = $derived($playbackRate);

  let currentTime = $state(0);
  let duration = $state(0);
  let buffered = $state(0);
  let controlsVisible = $state(true);
  let seeking = $state(false);
  let seekPercent = $state(0);
  let controlsTimer: ReturnType<typeof setTimeout> | undefined;
  let fullscreen = $state(false);
  let videoError = $state(false);
  let errorMessage = $state('');
  let speedOpen = $state(false);
  let transcoding = $state(false);

  // Decoder fallback chain: 0 = direct stream, then transcode attempts
  // Some files have bogus codec tags (e.g. "PNG") — force-decode to find the real one
  const TRANSCODE_CODECS = ['', 'h264', 'hevc', 'mpeg4']; // index 0 = auto
  let transcodeAttempt = $state(0); // 0=direct, 1+=transcode (index-1 into TRANSCODE_CODECS)

  let streamUrl = $derived(
    item
      ? (transcodeAttempt === 0
          ? getMediaUrl(item)
          : getTranscodeUrl(item, TRANSCODE_CODECS[transcodeAttempt - 1] ?? undefined))
      : '',
  );

  // Log the stream URL so we can debug loading issues
  $effect(() => {
    if (streamUrl) {
      console.log('[Player] Stream URL:', streamUrl);
      console.log('[Player] Item:', item?.name, item?.type, item?.mime);
    }
  });

  // ─── Derived ───────────────────────────────────────────
  let timeDisplay = $derived(`${formatDuration(currentTime)} / ${formatDuration(duration)}`);
  let progressPct = $derived(duration > 0 ? (currentTime / duration) * 100 : 0);
  let bufferedPct = $derived(duration > 0 ? (buffered / duration) * 100 : 0);

  // ─── Video events ──────────────────────────────────────
  function onTimeUpdate() {
    if (!videoEl || seeking) return;
    currentTime = videoEl.currentTime;
  }

  function onLoadedMetadata() {
    if (!videoEl) return;
    duration = videoEl.duration;
    // Seek to saved position
    const saved = $currentPosition;
    if (saved > 0 && saved < duration) {
      videoEl.currentTime = saved;
    }
  }

  function onProgress() {
    if (!videoEl || !videoEl.buffered.length) return;
    buffered = videoEl.buffered.end(videoEl.buffered.length - 1);
  }

  let watchdogTimer: ReturnType<typeof setTimeout> | undefined;

  function switchToTranscode() {
    const next = transcodeAttempt + 1;
    if (next > TRANSCODE_CODECS.length) {
      // All codecs exhausted — give up
      console.log('[Player] All transcode attempts failed');
      transcoding = false;
      videoError = true;
      errorMessage = 'Playback failed. The file may use an unsupported codec.';
      return;
    }
    const codec = TRANSCODE_CODECS[next - 1];
    console.log('[Player] Switching to transcode attempt', next, '-', codec || 'auto');
    clearWatchdog();
    transcodeAttempt = next;
    transcoding = true;
    videoError = false;
    // streamUrl will update reactively via $derived
  }

  // Watchdog: if the video stalls without canplay/error/ended, try next fallback.
  // Long timeout (120s) because the host may be repairing a broken-container
  // file on first play (a one-time ~2.5min ffmpeg re-encode, then cached) — a
  // short watchdog would give up before the repair finishes.
  function armWatchdog() {
    clearWatchdog();
    watchdogTimer = setTimeout(() => {
      if (item) {
        console.log('[Player] Watchdog: no playback within 120s — advancing fallback');
        switchToTranscode();
      }
    }, 120000);
  }

  function clearWatchdog() {
    if (watchdogTimer) {
      clearTimeout(watchdogTimer);
      watchdogTimer = undefined;
    }
  }

  // Arm watchdog whenever the stream URL changes (mount, transcode switch)
  $effect(() => {
    if (streamUrl) armWatchdog();
  });

  function onEnded() {
    console.log('[Player] ended — duration:', duration, 'currentTime:', videoEl?.currentTime);
    // Broken stream: duration < 1s means direct play failed — try next fallback
    if (!Number.isFinite(duration) || duration < 1) {
      console.log('[Player] ended with invalid duration — advancing fallback');
      switchToTranscode();
      return;
    }
    if (!videoEl || !item) return;
    savePosition(item.id, videoEl.currentTime, duration);
    closePlayer();
  }

  function onVideoError() {
    // Diagnostic: what's the server's stream count at failure time?
    api.getSystem().then((r) => {
      if (r.success) {
        console.log('[Player] At video error — active streams:', r.data.streams?.active, 'bitrate:', r.data.streams?.currentBitrate);
      }
    }).catch(() => {});

    // Auto-advance fallback on codec error (code 4)
    if (videoEl?.error?.code === 4 && item) {
      console.log('[Player] Codec not supported — advancing fallback');
      switchToTranscode();
      return;
    }

    videoError = true;
    if (videoEl?.error) {
      const code = videoEl.error.code;
      const codes = ['UNKNOWN', 'MEDIA_ERR_ABORTED', 'MEDIA_ERR_NETWORK', 'MEDIA_ERR_DECODE', 'MEDIA_ERR_SRC_NOT_SUPPORTED'];
      console.error(`[Player] Video error code=${code} (${codes[code] ?? 'UNKNOWN'}): ${videoEl.error.message}`);
      errorMessage = videoEl.error.message || `Failed to load ${item?.name ?? 'media'} (code ${code})`;
    } else {
      console.error('[Player] Video error — no error object');
      errorMessage = 'Failed to load video. The file may be unsupported or the server is unreachable.';
    }
  }

  function retryPlayback() {
    videoError = false;
    armWatchdog(); // re-arm — streamUrl didn't change so the $effect won't re-fire
    if (videoEl) {
      videoEl.load();
      videoEl.play().catch(() => {});
    }
  }

  function onCanPlay() {
    clearWatchdog();
    transcoding = false;
    console.log('[Player] canplay — video ready');
  }

  function onPlay() { playing.set(true); }
  function onPause() { playing.set(false); }

  // ─── Controls ──────────────────────────────────────────
  function togglePlay() {
    if (!videoEl) return;
    if (videoEl.paused) {
      videoEl.play();
    } else {
      videoEl.pause();
    }
  }

  function seek(e: MouseEvent) {
    if (!videoEl || !progressEl) return;
    const rect = progressEl.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    videoEl.currentTime = pct * duration;
    currentTime = videoEl.currentTime;
  }

  function setVolume(e: MouseEvent, bar: HTMLDivElement) {
    const rect = bar.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    volume.set(pct);
    if (videoEl) videoEl.volume = pct;
  }

  function toggleFullscreen() {
    if (!containerEl) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      containerEl.requestFullscreen();
    }
  }

  async function togglePiP() {
    if (!videoEl) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await videoEl.requestPictureInPicture();
      }
    } catch {
      // PIP not supported
    }
  }

  function setPlaybackRate(newRate: number) {
    playbackRate.set(newRate);
    if (videoEl) videoEl.playbackRate = newRate;
  }

  function skip(seconds: number) {
    if (!videoEl) return;
    videoEl.currentTime = Math.max(0, Math.min(duration, videoEl.currentTime + seconds));
  }

  // ─── Show/hide controls ────────────────────────────────
  function showControls() {
    controlsVisible = true;
    clearTimeout(controlsTimer);
    controlsTimer = setTimeout(() => {
      if (isPlaying) controlsVisible = false;
    }, 3000);
  }

  // ─── Fullscreen change ─────────────────────────────────
  function onFullscreenChange() {
    fullscreen = !!document.fullscreenElement;
  }

  // ─── Release the media element ─────────────────────────
  // Android WebView can keep the video's network connection (and therefore the
  // server's stream slot) alive after the player closes — leaving the element
  // to be torn down implicitly means the stream may keep running until the app
  // is restarted, eventually exhausting the server's concurrent-stream limit
  // (429) and blocking the next video. Explicitly clearing the element forces
  // the WebView to abort the fetch and free the slot.
  function releaseVideo() {
    if (!videoEl) return;
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
  }

  // ─── Save on close ─────────────────────────────────────
  async function handleClose() {
    if (videoEl && item) {
      await savePosition(item.id, videoEl.currentTime, duration);
    }
    releaseVideo();
    closePlayer();
  }

  // ─── Lifecycle ─────────────────────────────────────────
  onMount(() => {
    console.log('[Player] Mounted — item:', item?.name ?? 'null', 'streamUrl:', streamUrl, 'mime:', item?.mime);
    // Diagnostic: log the server's current stream count so a failed second
    // play can be attributed to 429 (stream limit) vs a client decode issue.
    api.getSystem().then((r) => {
      if (r.success) {
        console.log('[Player] system streams active:', r.data.streams?.active, 'bitrate:', r.data.streams?.currentBitrate);
      }
    }).catch(() => {});
    document.addEventListener('fullscreenchange', onFullscreenChange);
    showControls();
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  });

  onDestroy(() => {
    clearWatchdog();
    if (videoEl && item) {
      savePosition(item.id, videoEl.currentTime, duration);
    }
    releaseVideo();
  });

  // Sync volume and rate to video element
  $effect(() => {
    if (videoEl) {
      videoEl.volume = $volume;
      videoEl.playbackRate = $playbackRate;
    }
  });
</script>

{#if item}
  <div
    bind:this={containerEl}
    class="relative w-full h-full bg-black flex flex-col"
    onmousemove={showControls}
    ontouchstart={showControls}
  >
    <!-- Transcoding overlay -->
    {#if transcoding}
      <div class="absolute inset-0 flex items-center justify-center bg-black/80 z-20">
        <div class="text-center">
          <div class="w-10 h-10 border-2 border-sky-400 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
          <p class="text-sm text-sky-400 font-medium">Transcoding for mobile...</p>
          <p class="text-xs text-zinc-500 mt-1">Converting video to compatible format</p>
        </div>
      </div>
    {/if}

    <!-- Video element -->
    <video
      bind:this={videoEl}
      src={streamUrl}
      class="w-full flex-1 object-contain cursor-pointer"
      crossorigin="anonymous"
      playsinline
      autoplay
      ontimeupdate={onTimeUpdate}
      onloadedmetadata={onLoadedMetadata}
      onprogress={onProgress}
      onended={onEnded}
      onplay={onPlay}
      onpause={onPause}
      oncanplay={onCanPlay}
      onloadstart={() => console.log('[Player] loadstart — beginning to load')}
      onwaiting={() => console.log('[Player] waiting — buffering')}
      onstalled={() => console.log('[Player] stalled — download stalled')}
      onsuspend={() => console.log('[Player] suspend — download paused')}
      onemptied={() => console.log('[Player] emptied — src cleared')}
      onabort={() => console.log('[Player] abort — loading aborted')}
      onclick={togglePlay}
      ondblclick={toggleFullscreen}
      onerror={onVideoError}
    ></video>

    <!-- Error overlay -->
    {#if videoError}
      <div class="absolute inset-0 flex items-center justify-center bg-black/80 z-30">
        <div class="text-center px-6">
          <div class="w-14 h-14 rounded-full bg-rose-500/10 flex items-center justify-center mx-auto mb-4">
            <svg class="w-7 h-7 text-rose-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z"/></svg>
          </div>
          <h3 class="text-sm font-semibold text-white mb-1">Playback Error</h3>
          <p class="text-xs text-zinc-400 mb-4 max-w-[280px]">{errorMessage}</p>
          <div class="flex items-center justify-center gap-3">
            <button
              class="px-4 py-2 rounded-lg bg-sky-500/20 text-sky-400 text-sm font-medium hover:bg-sky-500/30 transition-colors"
              onclick={retryPlayback}
            >Retry</button>
            <button
              class="px-4 py-2 rounded-lg bg-zinc-800 text-zinc-400 text-sm font-medium hover:bg-zinc-700 transition-colors"
              onclick={handleClose}
            >Close</button>
          </div>
        </div>
      </div>
    {/if}

    <!-- Title overlay -->
    {#if controlsVisible}
      <div class="absolute top-0 left-0 right-0 p-4 bg-gradient-to-b from-black/80 to-transparent">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-sm font-semibold text-white truncate">{item.name}</h2>
            <p class="text-xs text-zinc-400">{item.type} · {formatDuration(duration)}</p>
          </div>
          <button
            class="p-2 text-zinc-400 hover:text-white transition-colors"
            onclick={handleClose}
            aria-label="Close player"
          >
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
    {/if}

    <!-- Controls overlay -->
    <div
      class="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 to-transparent transition-opacity duration-300"
      class:opacity-0={!controlsVisible}
      class:opacity-100={controlsVisible}
    >
      <div class="px-4 pb-4 pt-8 space-y-2">
        <!-- Progress bar -->
        <div
          bind:this={progressEl}
          class="group relative h-1 bg-zinc-700/50 rounded-full cursor-pointer hover:h-2 transition-all"
          onclick={seek}
        >
          <!-- Buffered -->
          <div class="absolute inset-y-0 left-0 bg-zinc-600/50 rounded-full" style="width: {bufferedPct}%"></div>
          <!-- Progress -->
          <div class="absolute inset-y-0 left-0 bg-sky-500 rounded-full" style="width: {progressPct}%"></div>
          <!-- Thumb -->
          <div
            class="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 bg-sky-400 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
            style="left: {progressPct}%"
          ></div>
        </div>

        <!-- Controls row -->
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-1">
            <!-- Skip back 10s -->
            <button class="p-2 text-zinc-400 hover:text-white transition-colors" onclick={() => skip(-10)} aria-label="Back 10s">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12.066 11.2a1 1 0 000 1.6l5.334 4A1 1 0 0019 16V8a1 1 0 00-1.6-.8l-5.333 4zM4.066 11.2a1 1 0 000 1.6l5.334 4A1 1 0 0011 16V8a1 1 0 00-1.6-.8l-5.334 4z"/></svg>
            </button>

            <!-- Play/Pause -->
            <button class="p-2 text-white hover:text-sky-400 transition-colors" onclick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'}>
              {#if isPlaying}
                <svg class="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><rect x="6" y="6" width="4" height="12" rx="1"/><rect x="14" y="6" width="4" height="12" rx="1"/></svg>
              {:else}
                <svg class="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5.14v14l11-7-11-7z"/></svg>
              {/if}
            </button>

            <!-- Skip forward 10s -->
            <button class="p-2 text-zinc-400 hover:text-white transition-colors" onclick={() => skip(10)} aria-label="Forward 10s">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.933 12.8a1 1 0 000-1.6L6.6 7.2A1 1 0 005 8v8a1 1 0 001.6.8l5.333-4zM19.933 12.8a1 1 0 000-1.6l-5.333-4A1 1 0 0013 8v8a1 1 0 001.6.8l5.333-4z"/></svg>
            </button>

            <!-- Time display -->
            <span class="text-xs text-zinc-400 ml-2 tabular-nums">{timeDisplay}</span>
          </div>

          <div class="flex items-center gap-1">
            <!-- Playback speed -->
            <div class="relative">
              <button
                class="px-2 py-1 text-xs rounded transition-colors"
                class:text-sky-400={speedOpen}
                class:text-zinc-400={!speedOpen}
                class:hover:text-white={!speedOpen}
                onclick={() => speedOpen = !speedOpen}
                aria-label="Speed"
              >{rate}x</button>
              {#if speedOpen}
                <!-- Backdrop to close on outside click -->
                <button
                  class="fixed inset-0 z-10 cursor-default"
                  onclick={() => speedOpen = false}
                ></button>
                <div class="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-zinc-900 border border-zinc-800 rounded-lg p-1 flex flex-col z-20 shadow-lg">
                  {#each [0.5, 0.75, 1, 1.25, 1.5, 2] as r}
                    <button
                      class="px-3 py-1.5 text-xs rounded whitespace-nowrap transition-colors"
                      class:text-sky-400={rate === r}
                      class:text-zinc-400={rate !== r}
                      class:bg-zinc-800={rate === r}
                      class:hover:bg-zinc-800={rate !== r}
                      onclick={() => { setPlaybackRate(r); speedOpen = false; }}
                    >{r}x</button>
                  {/each}
                </div>
              {/if}
            </div>

            <!-- Volume -->
            <div class="flex items-center gap-1 group">
              <button class="p-1 text-zinc-400 hover:text-white transition-colors" onclick={() => volume.set(vol > 0 ? 0 : 1)} aria-label="Mute">
                {#if vol === 0}
                  <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0014 8.5v7a4.47 4.47 0 002.5-3.5zM14 3.23v2.06a7.007 7.007 0 010 13.42v2.06A9.01 9.01 0 0014 3.23z"/><line x1="23" y1="9" x2="17" y2="15" stroke="currentColor" stroke-width="2"/><line x1="17" y1="9" x2="23" y2="15" stroke="currentColor" stroke-width="2"/></svg>
                {:else if vol < 0.5}
                  <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0014 8.5v7a4.47 4.47 0 002.5-3.5z"/></svg>
                {:else}
                  <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0014 8.5v7a4.47 4.47 0 002.5-3.5zM14 3.23v2.06a7.007 7.007 0 010 13.42v2.06A9.01 9.01 0 0014 3.23z"/></svg>
                {/if}
              </button>
              <div
                class="w-20 h-1 bg-zinc-700/50 rounded-full cursor-pointer hidden sm:block"
                onclick={(e) => setVolume(e, e.currentTarget)}
              >
                <div class="h-full bg-sky-500 rounded-full" style="width: {vol * 100}%"></div>
              </div>
            </div>

            <!-- PIP -->
            <button class="p-1 text-zinc-400 hover:text-white transition-colors" onclick={togglePiP} aria-label="Picture in Picture">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6z"/><rect x="12" y="8" width="8" height="6" rx="1" stroke="currentColor" fill="currentColor" opacity="0.3"/></svg>
            </button>

            <!-- Fullscreen -->
            <button class="p-1 text-zinc-400 hover:text-white transition-colors" onclick={toggleFullscreen} aria-label="Fullscreen">
              {#if fullscreen}
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6h4m4 12h4"/></svg>
              {:else}
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 8V4m0 0h4M4 4l5 5m11-5V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5h-4m4 0l-5-5"/></svg>
              {/if}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
{/if}
