import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { createInterface, type Interface } from 'node:readline';

// ─── Types ────────────────────────────────────────────────

interface HotspotStatus {
  active: boolean;
  ssid: string | null;
  password: string | null;
  ip: string | null;
  connectedClients: number;
  error: string | null;
}

// ─── Process management ───────────────────────────────────

let nativeProcess: ChildProcess | null = null;
let rl: Interface | null = null;
let pendingResolve: ((status: HotspotStatus) => void) | null = null;
let pendingReject: ((err: Error) => void) | null = null;
let pendingTimeout: ReturnType<typeof setTimeout> | null = null;

/** Resolve path to C# hotspot executable. Handles dev and packaged Electron. */
function getExecutablePath(): string {
  const platform = globalThis.process.platform;
  if (platform !== 'win32') {
    return join(import.meta.dirname, '..', '..', '..', '..', 'native', 'SpotStream.Hotspot', 'bin', 'Release', 'net9.0', 'publish', 'SpotStream.Hotspot');
  }

  // Packaged Electron app: C# exe lives in extraResources/hotspot/
  const resourcesPath = (globalThis.process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resourcesPath) {
    return join(resourcesPath, 'hotspot', 'SpotStream.Hotspot.exe');
  }

  // Dev mode: walk up from source to the native project
  const nativeDir = join(import.meta.dirname, '..', '..', '..', '..', 'native', 'SpotStream.Hotspot');
  return join(nativeDir, 'bin', 'Release', 'net9.0-windows10.0.19041.0', 'win-x64', 'publish', 'SpotStream.Hotspot.exe');
}

/** Check if the hotspot manager is available */
export function isAvailable(): boolean {
  if (globalThis.process.platform !== 'win32') return false;
  return true;
}

/**
 * Start the C# hotspot process and set up a single persistent readline interface.
 * Resolves when the process is confirmed running.
 */
async function startProcess(): Promise<void> {
  if (nativeProcess && rl) return;

  const exePath = getExecutablePath();

  return new Promise((resolve, reject) => {
    try {
      nativeProcess = spawn(exePath, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      reject(new Error(`Failed to spawn hotspot manager: ${err instanceof Error ? err.message : err}`));
      return;
    }

    const startupTimeout = setTimeout(() => {
      reject(new Error('Hotspot process start timed out'));
    }, 10000);

    nativeProcess.on('error', (err) => {
      clearTimeout(startupTimeout);
      nativeProcess = null;
      reject(new Error(`Hotspot process error: ${err.message}`));
    });

    nativeProcess.on('exit', (code) => {
      clearTimeout(startupTimeout);
      nativeProcess = null;
      rl = null;
      // If there's a pending command, reject it
      if (pendingReject) {
        pendingReject(new Error(`Hotspot process exited with code ${code}`));
        pendingReject = null;
        pendingResolve = null;
        if (pendingTimeout) clearTimeout(pendingTimeout);
      }
    });

    // Drain stderr (non-blocking) and log for diagnostics
    let stderrBuf = '';
    nativeProcess.stderr?.on('data', (data: Buffer) => {
      stderrBuf += data.toString();
      // Log each complete line
      const lines = stderrBuf.split('\n');
      stderrBuf = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim()) console.error(`[hotspot:stderr] ${line.trim()}`);
      }
    });

    // Single persistent readline on stdout — all responses come through this
    if (nativeProcess.stdout) {
      rl = createInterface({ input: nativeProcess.stdout });
      rl.on('line', (line: string) => {
        if (!pendingResolve) return; // No command waiting for response

        const resolve = pendingResolve;
        const reject = pendingReject;
        pendingResolve = null;
        pendingReject = null;
        if (pendingTimeout) {
          clearTimeout(pendingTimeout);
          pendingTimeout = null;
        }

        // resolve is always set when we enter this branch,
        // but guard reject for type-safety
        try {
          const status = parseStatus(line);
          resolve(status);
        } catch {
          if (reject) reject(new Error(`Invalid hotspot response: ${line}`));
        }
      });
    }

    // Process is spawned and stdout pipe is set up — it's ready
    // (it blocks on Console.ReadLine, so we can write commands immediately)
    clearTimeout(startupTimeout);
    resolve();
  });
}

/** Parse a JSON line from the C# process into our HotspotStatus shape */
function parseStatus(line: string): HotspotStatus {
  const raw = JSON.parse(line);
  return {
    active: raw.Active ?? raw.active ?? false,
    ssid: raw.Ssid ?? raw.ssid ?? null,
    password: raw.Password ?? raw.password ?? null,
    ip: raw.Ip ?? raw.ip ?? null,
    connectedClients: raw.ConnectedClients ?? raw.connectedClients ?? 0,
    error: raw.Error ?? raw.error ?? null,
  };
}

/**
 * Send a command to the hotspot manager and return the response.
 * Auto-starts the process if not running.
 * Uses the single persistent readline for responses — no duplicate interfaces.
 */
async function sendCommand(command: Record<string, unknown>): Promise<HotspotStatus> {
  if (!nativeProcess || !rl) {
    await startProcess();
  }

  if (!nativeProcess || !nativeProcess.stdin) {
    throw new Error('Hotspot process not available');
  }

  // Reject any stale pending request (shouldn't happen, but guard it)
  if (pendingReject) {
    pendingReject(new Error('Command superseded'));
    pendingReject = null;
    pendingResolve = null;
    if (pendingTimeout) clearTimeout(pendingTimeout);
  }

  return new Promise((resolve, reject) => {
    pendingResolve = resolve;
    pendingReject = reject;

    pendingTimeout = setTimeout(() => {
      pendingResolve = null;
      pendingReject = null;
      reject(new Error('Hotspot command timed out (15s)'));
    }, 15000);

    nativeProcess!.stdin!.write(JSON.stringify(command) + '\n');
  });
}

function stopProcess(): void {
  if (rl) {
    rl.close();
    rl = null;
  }
  if (nativeProcess) {
    nativeProcess.stdin?.end();
    nativeProcess.kill();
    nativeProcess = null;
  }
  if (pendingTimeout) clearTimeout(pendingTimeout);
  pendingResolve = null;
  pendingReject = null;
}

// ─── Public API ───────────────────────────────────────────

let cachedStatus: HotspotStatus = {
  active: false,
  ssid: null,
  password: null,
  ip: null,
  connectedClients: 0,
  error: null,
};

let pollingInterval: ReturnType<typeof setInterval> | null = null;
let lastPollError = false;

export function getCachedStatus(): HotspotStatus {
  return { ...cachedStatus };
}

/** Start background polling to keep connectedClients count fresh */
export function startStatusPolling(): void {
  if (pollingInterval) return;

  pollingInterval = setInterval(async () => {
    try {
      const status = await sendCommand({ command: 'status' });
      cachedStatus = status;
      if (lastPollError) {
        console.log('[hotspot] Status polling restored');
        lastPollError = false;
      }
    } catch {
      if (!lastPollError) {
        lastPollError = true;
        // Silent — hotspot process may not be running yet
      }
    }
  }, 3000);

  // Don't block process exit
  if (pollingInterval.unref) pollingInterval.unref();
}

export function stopStatusPolling(): void {
  if (pollingInterval) {
    clearInterval(pollingInterval);
    pollingInterval = null;
  }
}

/** Notify WebSocket clients of hotspot status change */
async function notifyWsHotspot(status: HotspotStatus): Promise<void> {
  try {
    const { notifyHotspotStatus } = await import('./ws-server');
    notifyHotspotStatus(status.active, status.ssid);
  } catch { /* WS not available */ }
}

export async function startHotspot(ssid?: string, password?: string): Promise<HotspotStatus> {
  try {
    const status = await sendCommand({
      command: 'start',
      ssid: ssid || 'SpotStream',
      ...(password ? { password } : {}),
    });
    cachedStatus = status;
    notifyWsHotspot(status);
    return status;
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Failed to start hotspot';
    console.error(`[hotspot] Start failed: ${errorMsg}`);
    cachedStatus = {
      active: false,
      ssid: null,
      password: null,
      ip: null,
      connectedClients: 0,
      error: errorMsg,
    };
    return cachedStatus;
  }
}

export async function stopHotspot(): Promise<HotspotStatus> {
  try {
    const status = await sendCommand({ command: 'stop' });
    cachedStatus = status;
    notifyWsHotspot(status);
    return status;
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Failed to stop hotspot';
    console.error(`[hotspot] Stop failed: ${errorMsg}`);
    cachedStatus = {
      active: false,
      ssid: null,
      password: null,
      ip: null,
      connectedClients: 0,
      error: errorMsg,
    };
    return cachedStatus;
  }
}

export async function getHotspotStatus(): Promise<HotspotStatus> {
  try {
    const status = await sendCommand({ command: 'status' });
    cachedStatus = status;
    return status;
  } catch {
    return { ...cachedStatus };
  }
}

export function shutdown(): void {
  stopProcess();
}
