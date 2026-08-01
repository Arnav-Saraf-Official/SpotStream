/**
 * SpotStream Electron Main Process
 *
 * In production: imports the SvelteKit build handler + WebSocket server
 * and runs everything inline — no external Node.js needed.
 * In dev mode: opens a BrowserWindow pointing to the Vite dev server.
 */
import { app, BrowserWindow, shell } from 'electron';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { execSync } from 'node:child_process';
import net from 'node:net';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ─── Configuration ──────────────────────────────────────────

const DEFAULT_PORT = 3000;
const DEV_MODE = process.env.NODE_ENV === 'development' || process.argv.includes('--dev');

// ─── Find available port ────────────────────────────────────

async function findPort(preferred) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(preferred, () => server.close(() => resolve(preferred)));
    server.on('error', () => {
      server.close();
      resolve(findPort(preferred + 1));
    });
  });
}

// ─── Load persisted settings ────────────────────────────────

async function loadSettings() {
  try {
    const configPath = join(homedir(), '.spotstream', 'settings.json');
    const data = await readFile(configPath, 'utf-8');
    return JSON.parse(data);
  } catch {
    return { port: DEFAULT_PORT, rootFolder: null };
  }
}

// ─── IP-based access control ────────────────────────────────

const ADMIN_PREFIXES = [
  '/api/v1/system',
  '/api/v1/settings',
  '/api/v1/scan',
  '/api/v1/hotspot',
  '/api/v1/browse',
];
// Note: the bare '/api/v1' route (full library + system incl. hotspot
// password) is also admin-only — handled as an exact match in isAdminRoute().

function isLocalhost(ip) {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function isAdminRoute(url) {
  // Exact match only — a prefix match on '/api/v1' would wrongly block
  // the public read endpoints the phone needs (library, playback, file...).
  if (url === '/' || url === '/api/v1') return true;
  for (const prefix of ADMIN_PREFIXES) {
    if (url.startsWith(prefix)) return true;
  }
  return false;
}

// ─── Start server (production mode only) ────────────────────

let serverInstance = null;
let serverPort = DEFAULT_PORT;
let hotspotPoll = null;

async function startServer() {
  const settings = await loadSettings();
  serverPort = settings.port || DEFAULT_PORT;
  process.env.PORT = String(serverPort);

  if (DEV_MODE) {
    console.log(`[electron] Dev mode — connect to http://localhost:5173`);
    return;
  }

  const { createServer } = await import('node:http');
  const { WebSocketServer, WebSocket } = await import('ws');

  // Node.js ESM on Windows requires file:// URLs for imports.
  // ASAR archives don't support ESM — unpack to real filesystem.
  // __dirname is .../resources/app.asar — replace with .asar.unpacked
  const unpackedDir = __dirname.replace(/\.asar(?=[\/\\]|$)/, '.asar.unpacked');
  const handlerPath = join(unpackedDir, 'build', 'handler.js');
  const handlerUrl = pathToFileURL(handlerPath).href;

  console.log(`[spotstream] Loading handler: ${handlerUrl}`);
  const { handler } = await import(handlerUrl);

  const server = createServer((req, res) => {
    const ip = req.socket.remoteAddress || 'unknown';
    const url = req.url || '/';

    // CORS headers — allow cross-origin from any device on the hotspot
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    // Handle preflight
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    // Block admin routes from non-localhost IPs
    if (isAdminRoute(url) && !isLocalhost(ip)) {
      console.warn(`[security] Blocked admin access to ${url} from ${ip}`);
      if (url.startsWith('/api/')) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Admin endpoints are only accessible from the host machine' },
          timestamp: new Date().toISOString(),
        }));
      } else {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('Access denied. The dashboard is only accessible from the host machine.');
      }
      return;
    }

    handler(req, res);
  });

  // ── WebSocket ──────────────────────────────────────────

  const clients = new Map();
  let clientCounter = 0;

  function broadcast(data) {
    const msg = JSON.stringify(data);
    for (const client of clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(msg);
      }
    }
  }

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const id = `client-${++clientCounter}`;
    const ip = req.socket.remoteAddress ?? 'unknown';
    clients.set(id, { socket, id, ip });

    broadcast({
      type: 'client:joined',
      payload: { id, ip, totalClients: clients.size },
      timestamp: new Date().toISOString(),
    });

    socket.on('close', () => {
      clients.delete(id);
      broadcast({
        type: 'client:left',
        payload: { id, ip, totalClients: clients.size },
        timestamp: new Date().toISOString(),
      });
    });

    socket.send(JSON.stringify({
      type: 'client:joined',
      payload: { id, ip, totalClients: clients.size, self: true },
      timestamp: new Date().toISOString(),
    }));
  });

  // ── Auto-scan ──────────────────────────────────────────

  async function autoScan() {
    const rootFolder = settings.rootFolder;
    if (!rootFolder || !existsSync(rootFolder)) return;

    console.log(`[spotstream] Auto-scanning: ${rootFolder}`);
    try {
      const res = await fetch(`http://localhost:${serverPort}/api/v1/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rootFolder }),
      });
      const json = await res.json();
      if (json.success) {
        console.log(`[spotstream] Ready — ${json.data.totalItems ?? 0} items`);
      }
    } catch (err) {
      console.log(`[spotstream] Auto-scan deferred: ${err.message}`);
    }
  }

  // ── Hotspot status polling ────────────────────────────

  let lastHotspotActive = false;
  let lastHotspotSsid = null;
  hotspotPoll = setInterval(async () => {
    try {
      const res = await fetch(`http://localhost:${serverPort}/api/v1/system`);
      const json = await res.json();
      if (json.success) {
        const h = json.data.hotspot;
        if (h.active !== lastHotspotActive || h.ssid !== lastHotspotSsid) {
          lastHotspotActive = h.active;
          lastHotspotSsid = h.ssid;
          broadcast({
            type: 'hotspot:status',
            payload: { active: h.active, ssid: h.ssid },
            timestamp: new Date().toISOString(),
          });
        }
      }
    } catch { /* server not running yet */ }
  }, 2000);

  // ── Listen ─────────────────────────────────────────────

  return new Promise((resolve) => {
    server.listen(serverPort, () => {
      serverInstance = server;
      console.log(`[spotstream] Server running on http://localhost:${serverPort}`);
      setTimeout(() => autoScan(), 1500);
      resolve();
    });
  });
}

// ─── BrowserWindow ──────────────────────────────────────────

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'SpotStream',
    backgroundColor: '#09090b',
    // App icon (packaged inside the asar via the electron-builder files list)
    icon: join(__dirname, 'icon.png'),
    webPreferences: {
      preload: join(__dirname, 'electron-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    show: false,
  });

  const url = DEV_MODE
    ? 'http://localhost:5173'
    : `http://localhost:${serverPort}`;

  mainWindow.loadURL(url);

  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}


// ─── App Lifecycle ──────────────────────────────────────────

let cleanupStarted = false;

app.whenReady().then(async () => {
  try {
    await startServer();
  } catch (err) {
    console.error('[electron] Server failed to start:', err.message);
  }
  createWindow();
});

// Best-effort kill of a child process by image name. Called during shutdown —
// children that don't auto-terminate (ffmpeg, the C# hotspot manager) would
// otherwise be orphaned and keep running in the background after Electron exits.
function killByImage(name) {
  if (process.platform !== 'win32') return;
  try {
    execSync(`taskkill /f /im ${name}`, { stdio: 'ignore' });
  } catch {
    // Process not running — ignore
  }
}

app.on('before-quit', (event) => {
  // First quit pass: prevent default, run async cleanup (stop the mobile
  // hotspot through the still-running server), then re-trigger quit.
  if (cleanupStarted) return;
  event.preventDefault();
  cleanupStarted = true;

  if (hotspotPoll) clearInterval(hotspotPoll);

  // Stop the Windows mobile hotspot cleanly — needs the server to be up, so
  // this must happen BEFORE the server closes. Capped at 3s so a hung server
  // can't block shutdown.
  const stopHotspot = Promise.race([
    fetch(`http://localhost:${serverPort}/api/v1/hotspot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'stop' }),
    }).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);

  stopHotspot.then(() => {
    try {
      if (serverInstance) {
        serverInstance.close();
        serverInstance = null;
      }
    } finally {
      // Guaranteed to run — a throw here must never leave the app running
      // in the background (that would recreate the bug being fixed).
      app.quit();
    }
  });
});

app.on('will-quit', () => {
  // Kill child processes that would otherwise survive Electron's exit:
  // the C# hotspot manager and any in-flight ffmpeg/ffprobe (repair,
  // transcode, thumbnail generation).
  killByImage('SpotStream.Hotspot.exe');
  killByImage('ffmpeg.exe');
  killByImage('ffprobe.exe');
});

// Clicking the window close button (X) quits the app completely — no
// background/tray persistence.
app.on('window-all-closed', () => {
  app.quit();
});

app.on('activate', () => {
  mainWindow?.show();
});
