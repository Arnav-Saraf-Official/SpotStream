/**
 * Centralized stream tracker — shared between the file streaming endpoint
 * (which increments/decrements) and system-info (which reports counts).
 *
 * Each active stream holds a lease with its own last-activity timestamp.
 * A periodic reaper frees leases that have been idle too long — mobile players
 * sometimes abandon their connection without the server seeing it close (e.g.
 * an Android WebView media element that never aborts its fetch when the player
 * closes), which would otherwise leak slots until MAX_CONCURRENT_STREAMS is hit
 * and every new stream gets a 429. Reaping is per-lease, so leaked slots from
 * closed videos are reclaimed even while other streams keep flowing.
 */

interface StreamLease {
  lastActivity: number;
}

const leases = new Map<number, StreamLease>();
let nextLeaseId = 1;
let lastSecondBytes = 0;
let currentBitrate = 0;

// Periodic bitrate calculation (every second)
const bitrateInterval = setInterval(() => {
  currentBitrate = lastSecondBytes * 8; // bytes → bits
  lastSecondBytes = 0;
}, 1000);

// Allow the interval to not block process exit
if (bitrateInterval.unref) bitrateInterval.unref();

// A stream that hasn't transferred a byte in this long is almost certainly
// abandoned (or fully buffered/paused — reaping is harmless either way, since
// resuming playback re-requests a byte range and re-increments).
const REAP_IDLE_MS = 60_000;

const reaperInterval = setInterval(() => {
  const now = Date.now();
  let reaped = 0;
  for (const [id, lease] of leases) {
    if (now - lease.lastActivity > REAP_IDLE_MS) {
      leases.delete(id);
      reaped++;
    }
  }
  if (reaped > 0) {
    console.warn(`[stream] Reaped ${reaped} idle stream(s) — no bytes transferred for ${REAP_IDLE_MS}ms`);
  }
}, 15_000);

if (reaperInterval.unref) reaperInterval.unref();

/** Register a new stream and return its lease id (used to touch/release it). */
export function incrementStreams(): number {
  const id = nextLeaseId++;
  leases.set(id, { lastActivity: Date.now() });
  return id;
}

/** Release a stream lease (no-op if the reaper already removed it). */
export function decrementStreams(leaseId?: number): number {
  if (leaseId !== undefined) leases.delete(leaseId);
  return leases.size;
}

/** Record transferred bytes; touches the lease so the reaper doesn't reap it. */
export function addBytesTransferred(bytes: number, leaseId?: number): void {
  if (leaseId !== undefined) {
    const lease = leases.get(leaseId);
    if (lease) lease.lastActivity = Date.now();
  }
  lastSecondBytes += bytes;
}

export function getStreamStats(): { active: number; bitrate: number } {
  return {
    active: leases.size,
    bitrate: currentBitrate,
  };
}
