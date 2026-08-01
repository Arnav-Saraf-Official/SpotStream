import { writable, get } from 'svelte/store';
import type { WsEvent } from '@spotstream/shared';
import { getServerUrl } from './api';

// ─── State ────────────────────────────────────────────────

export const wsConnected = writable(false);
export const wsEvents = writable<WsEvent[]>([]);
export const connectedClients = writable(0);

let socket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let shouldReconnect = true;
let reconnectAttempts = 0;

// ─── Event callbacks ──────────────────────────────────────

type WsEventCallback = (event: WsEvent) => void;
const listeners = new Set<WsEventCallback>();

export function onWsEvent(cb: WsEventCallback): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function emit(event: WsEvent): void {
  for (const cb of listeners) {
    cb(event);
  }
}

// ─── Connection ───────────────────────────────────────────

export function connect(url?: string): void {
  shouldReconnect = true;

  const wsUrl = url ?? getWsUrl();
  if (!wsUrl) {
    console.warn('[WS] No WebSocket URL available, skipping connect');
    return;
  }

  console.log(`[WS] Connecting to ${wsUrl} (attempt ${reconnectAttempts + 1})`);

  try {
    socket = new WebSocket(wsUrl);

    socket.onopen = () => {
      console.log('[WS] Connected OK');
      reconnectAttempts = 0;
      wsConnected.set(true);
    };

    socket.onclose = (event) => {
      console.log(`[WS] Closed (code=${event.code}, reason=${event.reason || 'none'})`);
      wsConnected.set(false);
      if (shouldReconnect) {
        scheduleReconnect();
      }
    };

    socket.onerror = (event) => {
      console.error('[WS] Error event fired');
    };

    socket.onmessage = (msg) => {
      try {
        const event: WsEvent = JSON.parse(msg.data);
        console.log(`[WS] ← ${event.type}`);

        // Track connected clients
        if (event.type === 'client:joined' || event.type === 'client:left') {
          const payload = event.payload as { totalClients: number };
          connectedClients.set(payload.totalClients);
        }

        // Store latest events (keep last 50)
        wsEvents.update((events) => {
          const updated = [...events, event];
          return updated.slice(-50);
        });

        emit(event);
      } catch {
        console.warn('[WS] Malformed message:', (msg.data as string).substring(0, 200));
      }
    };
  } catch (err) {
    console.error('[WS] Constructor error:', err instanceof Error ? err.message : err);
    scheduleReconnect();
  }
}

export function disconnect(): void {
  console.log('[WS] Disconnecting');
  shouldReconnect = false;
  clearTimeout(reconnectTimer);
  if (socket) {
    socket.close();
    socket = null;
  }
  wsConnected.set(false);
}

function scheduleReconnect(): void {
  clearTimeout(reconnectTimer);
  reconnectAttempts++;
  const delay = Math.min(3000 * reconnectAttempts, 30000);
  console.log(`[WS] Reconnecting in ${delay}ms`);
  reconnectTimer = setTimeout(() => {
    if (shouldReconnect) connect();
  }, delay);
}

function getWsUrl(): string {
  let base = getServerUrl();
  // Convert http(s):// → ws(s)://
  base = base.replace(/^http/, 'ws');
  const url = `${base}/ws`;
  console.log(`[WS] Server URL: ${getServerUrl()}, WS URL: ${url}`);
  return url;
}
