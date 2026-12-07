// 419 Saigon 3D — server: phục vụ trang game + đồng bộ người chơi và chat qua Socket.IO
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = +process.env.MAX_PLAYERS || 150;
const HISTORY = 40;            // số tin nhắn gần nhất gửi cho người mới vào
const CHAT_GAP_MS = 800;       // chống spam: tối thiểu 0,8 giây giữa 2 tin
const BOUNDS = { x0: -5, x1: 3.2, z0: -8, z1: 8 };

const app = express();
app.disable('x-powered-by');
app.use('/vendor', express.static(path.join(__dirname, 'node_modules/three/build'), { maxAge: '30d' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_, res) => res.json({ ok: true, players: players.size }));

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 4096, pingInterval: 20000 });

const players = new Map();     // socket.id -> {id,n,c,x,z,r}
const history = [];            // [{n,c,t,ts}]
const clamp = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 0));
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, '').trim().slice(0, max);
const color = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) ? c : '#e8e0d0';

io.on('connection', socket => {
  let lastChat = 0;
  socket.emit('init', { players: [...players.values()], history });

  socket.on('join', d => {
    if (players.has(socket.id)) return;
    if (players.size >= MAX_PLAYERS) return socket.emit('full');
    const p = { id: socket.id, n: clean(d?.n, 18) || 'Khách', c: color(d?.c),
      x: clamp(d?.x, BOUNDS.x0, BOUNDS.x1), z: clamp(d?.z, BOUNDS.z0, BOUNDS.z1), r: clamp(d?.r, -7, 7) };
    players.set(socket.id, p);
    socket.emit('joined', { id: socket.id });
    socket.broadcast.emit('player', p);
    io.emit('count', players.size);
  });

  socket.on('move', d => {
    const p = players.get(socket.id); if (!p || !d) return;
    p.x = clamp(d.x, BOUNDS.x0, BOUNDS.x1); p.z = clamp(d.z, BOUNDS.z0, BOUNDS.z1); p.r = clamp(d.r, -7, 7);
    socket.broadcast.volatile.emit('move', [p.id, p.x, p.z, p.r]);
  });

  socket.on('look', d => {         // đổi tên / màu khi đang trong quán
    const p = players.get(socket.id); if (!p) return;
    p.n = clean(d?.n, 18) || p.n; p.c = color(d?.c);
    io.emit('player', p);
  });

  socket.on('chat', t => {
    const p = players.get(socket.id); if (!p) return;
    const now = Date.now(); if (now - lastChat < CHAT_GAP_MS) return; lastChat = now;
    const text = clean(t, 120); if (!text) return;
    const msg = { id: p.id, n: p.n, c: p.c, t: text, ts: now };
    history.push(msg); if (history.length > HISTORY) history.shift();
    io.emit('chat', msg);
  });

  socket.on('disconnect', () => {
    if (players.delete(socket.id)) { io.emit('left', socket.id); io.emit('count', players.size); }
  });
});

server.listen(PORT, () => console.log(`419 Saigon 3D đang chạy: http://localhost:${PORT}`));
