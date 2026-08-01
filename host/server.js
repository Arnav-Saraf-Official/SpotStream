/**
 * Production server entry for SpotStream Host.
 *
 * Usage: node server.js  (from host/ directory after `pnpm build`)
 *
 * Loads persisted settings from ~/.spotstream/settings.json,
 * auto-scans the previously configured root folder, and starts
 * the SvelteKit + WebSocket server on the configured port.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { WebSocketServer, WebSocket } from 'ws';
import { existsSync } from 'node:fs';

// ─── Settings ──────────────────────────────────────────────

const DEFAULT_SETTINGS = {
  hotspotName: 'SpotStream',
  hotspotPassword: '',
  port: 3000,
  theme: 'dark',
  internetSharing: false,
  rootFolder: null,
};

const CONFIG_PATH = join(homedir(), '.spotstream', 'settings.json');

async function loadSettings() {
  try {
    const data = await readFile(CONFIG_PATH, 'utf-8');
    const parsed = JSON.parse(data);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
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

// ─── Init ───────────────────────────────────────────────────

const settings = await loadSettings();
const PORT = parseInt(process.env.PORT || String(settings.port), 10);

console.log('[spotstream] Settings loaded from disk');
if (settings.rootFolder) {
  console.log(`[spotstream] Root folder: ${settings.rootFolder}`);
}

// ─── SvelteKit handler ────────────────────────────────────

const { handler } = await import('./build/handler.js');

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

// ─── WebSocket server ─────────────────────────────────────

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

// ─── Auto-scan on startup ─────────────────────────────────

async function autoScan() {
  if (!settings.rootFolder) return;

  if (!existsSync(settings.rootFolder)) {
    console.log(`[spotstream] Root folder no longer exists: ${settings.rootFolder}`);
    return;
  }

  console.log(`[spotstream] Auto-scanning library: ${settings.rootFolder}`);
  try {
    const body = JSON.stringify({ rootFolder: settings.rootFolder });
    const res = await fetch(`http://localhost:${PORT}/api/v1/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    const json = await res.json();
    if (json.success) {
      console.log(`[spotstream] Library ready — ${json.data.totalItems ?? 0} items`);
    } else {
      console.log(`[spotstream] Scan warning: ${json.error?.message ?? 'unknown'}`);
    }
  } catch (err) {
    console.log(`[spotstream] Auto-scan failed (server may not be ready yet): ${err.message}`);
  }
}

// ─── Start ────────────────────────────────────────────────

server.listen(PORT, async () => {
  console.log(`[spotstream] Server running on http://localhost:${PORT}`);
  console.log(`[spotstream] WebSocket available at ws://localhost:${PORT}/ws`);

  // Run auto-scan after a short delay to ensure the server is fully ready
  setTimeout(() => autoScan(), 1000);
});
