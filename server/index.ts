import http from 'node:http';
import { WebSocketServer } from 'ws';
import { createRoomHub } from './ws-core.js';

const PORT = Number.parseInt(process.env.PORT ?? '1234', 10);
const HOST = process.env.HOST ?? '0.0.0.0';
const PERSISTENCE_DIR = process.env.YPERSISTENCE?.trim() || '';

const hub = createRoomHub(PERSISTENCE_DIR);
export const setupWSConnection = hub.setupWSConnection;

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqPath = (req.url ?? '/').split('?')[0];
  if (reqPath === '/rooms') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ rooms: hub.getActiveRooms() }));
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('SyncForge y-websocket server ok\n');
});

const wss = new WebSocketServer({ noServer: true });
wss.on('connection', hub.setupWSConnection);

server.on('upgrade', (req, socket, head) => {
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req);
  });
});

function shutdown(): void {
  hub.flushAll();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, HOST, () => {
  const persistNote = PERSISTENCE_DIR ? ` (persistence: ${PERSISTENCE_DIR})` : '';
  console.log(`[syncforge-ws] listening on ws://${HOST}:${PORT}${persistNote}`);
});
