const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg'
};

const rooms = new Map();

function genCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += String(Math.floor(Math.random() * 10));
  }
  return rooms.has(code) ? genCode() : code;
}

function genSeed() {
  return crypto.randomBytes(4).readUInt32BE(0) || 133742;
}

function sanitizeProfile(p) {
  const nick = String(p?.nick || '').trim().slice(0, 18);
  const country = String(p?.country || 'INT').trim().slice(0, 4).toUpperCase();
  return { nick: nick || 'Игрок', country: country || 'INT' };
}

function send(ws, data) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(data));
  }
}

function broadcast(room, data, exceptWs = null) {
  for (const color of ['white', 'black']) {
    const client = room.players[color];
    if (client && client !== exceptWs) {
      send(client, data);
    }
  }
}

function serveStatic(req, res) {
  const rawPath = (req.url || '/').split('?')[0];

  // Путь из URL приходит percent-encoded (например, пробелы как %20),
  // поэтому декодируем его до обращения к файловой системе.
  let cleanUrl;
  try {
    cleanUrl = decodeURIComponent(rawPath);
  } catch (_) {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }

  let relPath = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
  relPath = path.normalize(relPath);

  if (relPath.startsWith('..')) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const filePath = path.join(PUBLIC_DIR, relPath);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(serveStatic);
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.roomId = null;
  ws.color = null;
  ws.hasSurrendered = false;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (_) {
      return;
    }

    if (msg.type === 'CREATE_ROOM') {
      const code = genCode();
      const profile = sanitizeProfile(msg.profile);
      const mode = ['moba', 'chessroyale'].includes(msg.mode) ? msg.mode : 'rpg';
      const seed = genSeed();
      rooms.set(code, {
        mode,
        seed,
        players: { white: ws, black: null },
        profiles: { white: profile, black: null },
        turn: 'white',
        finished: false
      });
      ws.roomId = code;
      ws.color = 'white';
      send(ws, { type: 'ROOM_CREATED', roomId: code, color: 'white', mode, seed });
      return;
    }

    if (msg.type === 'JOIN_ROOM') {
      const code = String(msg.roomId || '').toUpperCase().trim();
      const room = rooms.get(code);
      if (!room) return send(ws, { type: 'ERROR', message: 'Комната не найдена' });
      if (room.players.black) return send(ws, { type: 'ERROR', message: 'Комната уже заполнена' });

      const profile = sanitizeProfile(msg.profile);
      room.players.black = ws;
      room.profiles.black = profile;
      ws.roomId = code;
      ws.color = 'black';

      send(ws, { type: 'ROOM_JOINED', roomId: code, color: 'black', mode: room.mode, seed: room.seed });
      broadcast(room, {
        type: 'GAME_START',
        roomId: code,
        mode: room.mode,
        seed: room.seed,
        turn: 'white',
        profiles: room.profiles
      });
      return;
    }

    const room = ws.roomId ? rooms.get(ws.roomId) : null;
    if (!room) return;

    if (msg.type === 'ACTION' && msg.action) {
      broadcast(room, { type: 'OPPONENT_ACTION', action: msg.action }, ws);
      if (msg.action.kind === 'RESTART') {
        room.finished = false;
        room.turn = 'white';
        room.seed = genSeed();
      } else if (msg.action.endTurn) {
        room.turn = room.turn === 'white' ? 'black' : 'white';
      }
      return;
    }

    if (msg.type === 'DRAW_OFFER' || msg.type === 'DRAW_DECLINE' || msg.type === 'DRAW_ACCEPT') {
      if (msg.type === 'DRAW_ACCEPT') room.finished = true;
      broadcast(room, { type: msg.type, from: ws.color }, ws);
      return;
    }

    if (msg.type === 'SURRENDER' || msg.type === 'TIMEOUT') {
      ws.hasSurrendered = true;
      room.finished = true;
      broadcast(room, { type: msg.type, from: ws.color }, ws);
    }
  });

  ws.on('close', () => {
    const code = ws.roomId;
    const quitterColor = ws.color;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;

    if (room.players.white === ws) room.players.white = null;
    if (room.players.black === ws) room.players.black = null;

    const hasOpponent = Boolean(room.players.white || room.players.black);
    if (hasOpponent && !room.finished && !ws.hasSurrendered && quitterColor) {
      const winner = quitterColor === 'white' ? 'black' : 'white';
      room.finished = true;
      broadcast(room, {
        type: 'OPPONENT_FORFEIT',
        loser: quitterColor,
        winner
      });
    } else if (hasOpponent) {
      broadcast(room, { type: 'OPPONENT_LEFT', color: quitterColor });
    }

    if (!room.players.white && !room.players.black) {
      rooms.delete(code);
    }
  });
});

server.listen(PORT, () => {
  console.log(`RPG-Chess server running on http://localhost:${PORT}`);
});