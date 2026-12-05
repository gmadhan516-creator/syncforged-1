import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createRoomHub } from './ws-core.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number.parseInt(process.env.HOST_PORT ?? process.env.PORT ?? '4173', 10);
const HOST = process.env.HOST ?? '0.0.0.0';
const PERSISTENCE_DIR = process.env.YPERSISTENCE?.trim() || '';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
};

function getLanIPv4Addresses(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  return Array.from(new Set(ips));
}

const hub = createRoomHub(PERSISTENCE_DIR);

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqPath = decodeURIComponent((req.url ?? '/').split('?')[0]);

  if (reqPath === '/api/info') {
    const ips = getLanIPv4Addresses();
    const urls = ips.map((ip) => `http://${ip}:${PORT}`);
    const wsUrls = ips.map((ip) => `ws://${ip}:${PORT}`);
    if (urls.length === 0) {
      urls.push(`http://localhost:${PORT}`);
      wsUrls.push(`ws://localhost:${PORT}`);
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        hostMode: true,
        port: PORT,
        ips,
        urls,
        wsUrls,
        rooms: hub.getActiveRooms(),
      })
    );
    return;
  }

  if (reqPath === '/rooms') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ rooms: hub.getActiveRooms() }));
    return;
  }

  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('dist/ not built yet. Run "npm run build" or "npm run host".\n');
    return;
  }

  const relPath = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const resolved = path.resolve(DIST_DIR, relPath);
  const safePath = resolved.startsWith(DIST_DIR) ? resolved : path.join(DIST_DIR, 'index.html');
  const filePath =
    fs.existsSync(safePath) && fs.statSync(safePath).isFile()
      ? safePath
      : path.join(DIST_DIR, 'index.html');

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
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
  const ips = getLanIPv4Addresses();
  console.log(`\n[syncforge-host] PSP Ad Hoc LAN Host running on port ${PORT}`);
  console.log(`  Local:   http://localhost:${PORT}/?room=demo`);
  for (const ip of ips) {
    console.log(`  LAN:     http://${ip}:${PORT}/?room=demo`);
  }
  if (ips.length === 0) {
    console.log('  Note:    No external LAN IP detected yet (connect Wi-Fi or start hotspot).');
  }
  console.log('');
});
