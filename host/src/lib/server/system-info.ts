import { totalmem, freemem, cpus } from 'node:os';
import type { SystemStatus } from '@spotstream/shared';
import { libraryStore } from './library-store';
import { settingsStore } from './settings-store';
import { getCachedStatus, startStatusPolling } from './hotspot-bridge';
import { getStreamStats } from './stream-tracker';

const startTime = Date.now();

let _settings = {
  port: 3000,
};

/** Initialize server subsystems: load persisted settings */
export async function init(): Promise<void> {
  const settings = await settingsStore.load();
  _settings.port = settings.port;    // Start hotspot status polling (keeps connectedClients count live)
    startStatusPolling();

    // Auto-scan the persisted root folder if it exists (dev mode)
    const rootFolder = settings.rootFolder;
    if (rootFolder) {
      const { existsSync } = await import('node:fs');
      if (existsSync(rootFolder)) {
        console.log(`[init] Auto-scanning library: ${rootFolder}`);
        try {
          const { fullScan, startWatching, stopWatching } = await import('./scanner');
          await fullScan(rootFolder);
          stopWatching().catch(() => {});
          startWatching(rootFolder, async () => {
            try { await fullScan(rootFolder); } catch { /* silent */ }
          }).catch(() => {});
          console.log('[init] Auto-scan complete');
        } catch (err) {
          console.error('[init] Auto-scan failed:', err);
        }
      }
    }
}

export function setPort(port: number): void {
  _settings.port = port;
}

export function getSystemStatus(): SystemStatus {
  const cpuInfo = cpus();
  const totalMem = totalmem();
  const freeMem = freemem();

  const cpuPercent = Math.round(
    cpuInfo.reduce((acc: number, cpu) => {
      const total = (Object.values(cpu.times) as number[]).reduce((a: number, b: number) => a + b, 0);
      const idle = cpu.times.idle;
      return acc + (1 - idle / total);
    }, 0) / cpuInfo.length * 100,
  );

  const lib = libraryStore.getLibrary();
  const hotspot = getCachedStatus();

  return {
    server: {
      uptime: Math.floor((Date.now() - startTime) / 1000),
      version: '0.1.0',
      port: _settings.port,
    },
    hotspot: {
      active: hotspot.active,
      ssid: hotspot.ssid,
      password: hotspot.password,
      ip: hotspot.ip,
      connectedClients: hotspot.connectedClients,
    },
    library: {
      rootPath: libraryStore.getRootPath(),
      totalItems: lib.totalItems,
      totalSize: lib.totalSize,
      lastScanned: lib.lastScanned,
      scanning: false,
    },
    resources: {
      cpuPercent,
      memoryMB: Math.round((totalMem - freeMem) / 1024 / 1024),
      memoryTotalMB: Math.round(totalMem / 1024 / 1024),
    },
    streams: {
      active: getStreamStats().active,
      currentBitrate: getStreamStats().bitrate,
    },
  };
}
