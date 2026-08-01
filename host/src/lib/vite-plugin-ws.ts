/**
 * Vite plugin that attaches a WebSocket server to the Vite dev server.
 * Self-contained — does NOT import from $server to avoid alias issues.
 */
import type { Plugin } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';

interface WsClient {
  socket: WebSocket;
  id: string;
  ip: string;
}

export function wsVitePlugin(): Plugin {
  let wss: WebSocketServer | null = null;
  const devClients = new Map<string, WsClient>();
  let devCounter = 0;

  function broadcast(data: string): void {
    for (const client of devClients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(data);
      }
    }
  }

  return {
    name: 'spotstream-ws',
    configureServer(server) {
      wss = new WebSocketServer({ noServer: true });

      // Initialize server subsystems on dev start (load settings, auto-scan)
      import('./server/system-info.js').then(({ init }) => {
        init().then(() => {
          console.log('[ws-dev] Server initialized — settings loaded from disk');
        }).catch((err) => {
          console.error('[ws-dev] Init failed:', err);
        });
      });

      server.httpServer?.on('upgrade', (request, socket, head) => {
        const url = new URL(request.url ?? '/', `http://${request.headers.host}`);
        if (url.pathname === '/ws') {
          wss!.handleUpgrade(request, socket, head, (ws) => {
            wss!.emit('connection', ws, request);
          });
        }
      });

      wss.on('connection', (socket, req) => {
        const id = `client-${++devCounter}`;
        const ip = req.socket.remoteAddress ?? 'unknown';

        devClients.set(id, { socket, id, ip });

        // Self-identification
        socket.send(JSON.stringify({
          type: 'client:joined',
          payload: { id, ip, totalClients: devClients.size, self: true },
          timestamp: new Date().toISOString(),
        }));

        // Broadcast to others
        const joinMsg = JSON.stringify({
          type: 'client:joined',
          payload: { id, ip, totalClients: devClients.size },
          timestamp: new Date().toISOString(),
        });
        for (const client of devClients.values()) {
          if (client.id !== id && client.socket.readyState === WebSocket.OPEN) {
            client.socket.send(joinMsg);
          }
        }

        socket.on('close', () => {
          devClients.delete(id);
          const leaveMsg = JSON.stringify({
            type: 'client:left',
            payload: { id, ip, totalClients: devClients.size },
            timestamp: new Date().toISOString(),
          });
          broadcast(leaveMsg);
        });

        socket.on('error', (err) => {
          console.error(`[ws-dev] Client error:`, err.message);
        });
      });

      console.log('[ws-dev] WebSocket ready on ws://localhost:5173/ws');
    },
    closeBundle() {
      wss?.close();
    },
  };
}
