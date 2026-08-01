import { WebSocketServer, WebSocket } from 'ws';
import type { WsEvent } from '@spotstream/shared';

// ─── Types ────────────────────────────────────────────────

interface WsClient {
  socket: WebSocket;
  id: string;
  ip: string;
  connectedAt: number;
}

// ─── State ────────────────────────────────────────────────

let wss: WebSocketServer | null = null;
const clients = new Map<string, WsClient>();
let clientCounter = 0;

// ─── Lifecycle ────────────────────────────────────────────

/** Start the WebSocket server on the given HTTP server */
export function startWsServer(server: import('node:http').Server): WebSocketServer {
  if (wss) return wss;

  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const id = `client-${++clientCounter}`;
    const ip = req.socket.remoteAddress ?? 'unknown';

    const client: WsClient = { socket, id, ip, connectedAt: Date.now() };
    clients.set(id, client);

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

    socket.on('error', (err) => {
      console.error(`[ws] Client ${id} error:`, err.message);
    });

    socket.send(JSON.stringify({
      type: 'client:joined',
      payload: { id, ip, totalClients: clients.size, self: true },
      timestamp: new Date().toISOString(),
    }));
  });

  console.log('[ws] WebSocket server ready');
  return wss;
}

/** Stop the WebSocket server */
export function stopWsServer(): void {
  if (wss) {
    wss.close();
    wss = null;
    clients.clear();
  }
}

// ─── Broadcasting ─────────────────────────────────────────

export function broadcast(event: WsEvent): void {
  const data = JSON.stringify(event);
  for (const client of clients.values()) {
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(data);
    }
  }
}

export function sendToClient(clientId: string, event: WsEvent): void {
  const client = clients.get(clientId);
  if (client && client.socket.readyState === WebSocket.OPEN) {
    client.socket.send(JSON.stringify(event));
  }
}

// ─── Convenience helpers ──────────────────────────────────

export function notifyScanStarted(rootPath: string): void {
  broadcast({ type: 'scan:started', payload: { rootPath }, timestamp: new Date().toISOString() });
}

export function notifyScanProgress(filesFound: number, currentPath: string): void {
  broadcast({ type: 'scan:progress', payload: { filesFound, currentPath }, timestamp: new Date().toISOString() });
}

export function notifyScanFinished(totalItems: number, totalSize: number): void {
  broadcast({ type: 'scan:finished', payload: { totalItems, totalSize }, timestamp: new Date().toISOString() });
}

export function notifyLibraryUpdated(): void {
  broadcast({ type: 'library:updated', payload: {}, timestamp: new Date().toISOString() });
}

export function notifyHotspotStatus(active: boolean, ssid: string | null): void {
  broadcast({ type: 'hotspot:status', payload: { active, ssid }, timestamp: new Date().toISOString() });
}

export function notifyStreamStats(active: number, bitrate: number): void {
  broadcast({ type: 'stream:stats', payload: { active, bitrate }, timestamp: new Date().toISOString() });
}

export function getConnectedClientCount(): number {
  return clients.size;
}
