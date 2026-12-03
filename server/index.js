/**
 * NEON BREACH server.
 * Serves the client, exposes the shared modules and runs the WebSocket game
 * room. Start it with `npm start` and open the printed URL in a browser.
 */

import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { WebSocketServer } from 'ws';

import { serveStatic } from './static.js';
import { Room } from './room.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const HEARTBEAT_MS = 15000;

const room = new Room();
room.start();

const httpServer = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, players: room.players.size, phase: room.phase }));
    return;
  }
  serveStatic(req, res);
});

const wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 64 * 1024 });

/** @type {Map<import('ws').WebSocket, {alive: boolean, player: any}>} */
const connections = new Map();

wss.on('connection', (ws) => {
  const entry = { alive: true, player: null };
  connections.set(ws, entry);

  ws.on('pong', () => {
    entry.alive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (!entry.player) {
      if (msg && msg.t === 'join') {
        entry.player = room.addPlayer(ws, msg.name);
      }
      return;
    }

    try {
      room.handleMessage(entry.player, msg);
    } catch (err) {
      console.error('[room] message error:', err);
    }
  });

  ws.on('close', () => {
    const { player } = entry;
    if (player) room.removePlayer(player.id);
    connections.delete(ws);
  });

  ws.on('error', () => {
    ws.terminate();
  });
});

setInterval(() => {
  for (const [ws, entry] of connections) {
    if (!entry.alive) {
      ws.terminate();
      continue;
    }
    entry.alive = false;
    try {
      ws.ping();
    } catch {
      ws.terminate();
    }
  }
}, HEARTBEAT_MS).unref();

/** First non-internal IPv4 address, so LAN players get a ready-made URL. */
function lanAddress() {
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return null;
}

httpServer.listen(PORT, HOST, () => {
  const lan = lanAddress();
  console.log('');
  console.log('  ███ NEON BREACH ███  deathmatch server online');
  console.log(`  local   http://localhost:${PORT}`);
  if (lan) console.log(`  lan     http://${lan}:${PORT}   <- open this on other machines`);
  console.log(`  tick    ${room.constructor.name === 'Room' ? 24 : 24} Hz, ${room.players.size} players`);
  console.log('');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log('\nshutting down…');
    room.stop();
    wss.close();
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  });
}
