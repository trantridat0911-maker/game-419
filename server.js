// 419 Saigon 3D: server
// Phục vụ trang game, đồng bộ người chơi, chat, phân quyền chủ quán / nhân viên.
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = +process.env.MAX_PLAYERS || 150;
// Khóa chủ quán: đặt biến môi trường OWNER_KEY trên Render. Thiếu thì tạo tạm (mất khi server khởi động lại).
const OWNER_KEY = process.env.OWNER_KEY || crypto.randomBytes(18).toString('base64url');
if (!process.env.OWNER_KEY) console.warn('[419] Chưa đặt OWNER_KEY. Khóa tạm:', OWNER_KEY);
// Thu hồi mã nhân viên lâu dài: liệt kê mã (phần sau dấu chấm) trong STAFF_REVOKED, cách nhau dấu phẩy.
const REVOKED = new Set((process.env.STAFF_REVOKED || '').split(',').map(s => s.trim()).filter(Boolean));

const HISTORY = 40, CHAT_GAP_MS = 800, TICK_MS = 100;
const BOUNDS = { x0: -5.8, x1: 5.8, z0: -11.2, z1: 14.4 };
const ROLES = ['guest', 'bartender', 'server', 'barback'];   // 'owner' chỉ đến từ OWNER_KEY

const app = express();
app.disable('x-powered-by');
app.use('/vendor', express.static(path.join(__dirname, 'node_modules/three/build'), { maxAge: '30d' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_, res) => res.json({ ok: true, players: players.size }));

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 20000, pingInterval: 20000 });

const players = new Map();   // socket.id -> {id,n,c,x,z,r,role}
const history = [];
const dirty = new Set();
const state = { open: true, party: false };
const muted = new Set();

const clamp = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 0));
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, '').trim().slice(0, max);
const color = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) ? c : '#e8e0d0';
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const sign = data => crypto.createHmac('sha256', OWNER_KEY).update(data).digest('base64url').slice(0, 16);

function makeCode(n, role) {
  const body = Buffer.from(JSON.stringify({ n, r: role, t: Date.now() })).toString('base64url');
  return body + '.' + sign(body);
}
function readCode(code) {
  if (typeof code !== 'string' || code.length > 300) return null;
  const [body, sig] = code.trim().split('.');
  if (!body || !sig || !safeEq(sig, sign(body)) || REVOKED.has(sig)) return null;
  try { const d = JSON.parse(Buffer.from(body, 'base64url').toString()); return ROLES.includes(d.r) && d.r !== 'guest' ? { n: clean(d.n, 18), role: d.r, sig } : null; }
  catch { return null; }
}
const pub = p => ({ id: p.id, n: p.n, c: p.c, x: p.x, z: p.z, r: p.r, role: p.role, mic: !!p.mic, vm: !!p.vm, pa: !!p.pa });
const isOwner = s => players.get(s.id)?.role === 'owner';
const sys = text => io.emit('sys', text);
// ICE servers for voice. Add a TURN relay later with TURN_URL / TURN_USER / TURN_PASS.
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
if (process.env.TURN_URL) ICE.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USER, credential: process.env.TURN_PASS });

io.on('connection', socket => {
  let lastChat = 0;
  socket.emit('init', { players: [...players.values()].map(pub), history, state, ice: ICE });

  socket.on('join', d => {
    if (players.has(socket.id)) return;
    let role = 'guest', n = clean(d?.n, 18) || 'Khách', sig = null;
    if (d?.ownerKey && safeEq(d.ownerKey, OWNER_KEY)) role = 'owner';
    else if (d?.staffCode) { const s = readCode(d.staffCode); if (s) { role = s.role; n = s.n; sig = s.sig; } else socket.emit('badcode'); }
    if (role === 'guest' && !state.open) return socket.emit('closed');
    if (role === 'guest' && players.size >= MAX_PLAYERS) return socket.emit('full');
    const p = { id: socket.id, n, c: color(d?.c), role, sig,
      x: clamp(d?.x, BOUNDS.x0, BOUNDS.x1), z: clamp(d?.z, BOUNDS.z0, BOUNDS.z1), r: clamp(d?.r, -7, 7) };
    players.set(socket.id, p);
    socket.emit('joined', { id: socket.id, role, n });
    socket.broadcast.emit('player', pub(p));
    io.emit('count', players.size);
  });

  socket.on('move', d => {
    const p = players.get(socket.id); if (!p || !d) return;
    p.x = clamp(d.x, BOUNDS.x0, BOUNDS.x1); p.z = clamp(d.z, BOUNDS.z0, BOUNDS.z1); p.r = clamp(d.r, -7, 7);
    dirty.add(socket.id);
  });

  socket.on('look', d => {
    const p = players.get(socket.id); if (!p) return;
    if (p.role === 'guest' || p.role === 'owner') p.n = clean(d?.n, 18) || p.n;   // tên nhân viên cố định theo mã
    p.c = color(d?.c);
    io.emit('player', pub(p));
  });

  socket.on('chat', t => {
    const p = players.get(socket.id); if (!p) return;
    if (muted.has(socket.id)) return socket.emit('sys', 'Chủ quán đã tạm tắt chat của bạn.');
    const now = Date.now(); if (now - lastChat < CHAT_GAP_MS) return; lastChat = now;
    const text = clean(t, 120); if (!text) return;
    const msg = { id: p.id, n: p.n, c: p.c, role: p.role, t: text, ts: now };
    history.push(msg); if (history.length > HISTORY) history.shift();
    io.emit('chat', msg);
  });

  // ---------- chỉ chủ quán ----------
  socket.on('own:setRole', ({ id, role } = {}) => {
    if (!isOwner(socket) || !ROLES.includes(role)) return;
    const p = players.get(id); if (!p || p.role === 'owner') return;
    if (p.sig) REVOKED.add(p.sig);            // mã cũ hết hiệu lực
    p.role = role; p.sig = null;
    const target = io.sockets.sockets.get(id);
    if (role === 'guest') target?.emit('staffcode', null);
    else { const code = makeCode(p.n, role); p.sig = code.split('.')[1]; target?.emit('staffcode', code); }
    target?.emit('joined', { id, role, n: p.n });
    io.emit('player', pub(p));
    socket.emit('own:ok', role === 'guest' ? `Đã thu vai trò của ${p.n}` : `Đã giao ${p.n} làm ${role}`);
  });
  socket.on('own:code', ({ n, role } = {}, ack) => {
    if (!isOwner(socket) || !ROLES.includes(role) || role === 'guest' || typeof ack !== 'function') return;
    const name = clean(n, 18); if (!name) return ack({ error: 'Thiếu tên nhân viên' });
    ack({ code: makeCode(name, role) });
  });
  socket.on('own:revoke', (code, ack) => {
    if (!isOwner(socket)) return;
    const sig = String(code || '').trim().split('.')[1];
    if (sig) REVOKED.add(sig);
    for (const p of players.values()) if (p.sig === sig) { p.role = 'guest'; p.sig = null; io.sockets.sockets.get(p.id)?.emit('staffcode', null); io.emit('player', pub(p)); }
    if (typeof ack === 'function') ack({ sig });
  });
  socket.on('own:state', d => {
    if (!isOwner(socket) || !d) return;
    if (typeof d.open === 'boolean') { state.open = d.open; sys(d.open ? 'Quán đã mở cửa.' : 'Quán tạm đóng cửa đón khách mới.'); }
    if (typeof d.party === 'boolean') state.party = d.party;
    io.emit('state', state);
  });
  socket.on('own:announce', t => { if (isOwner(socket)) { const text = clean(t, 140); if (text) io.emit('announce', text); } });
  socket.on('own:mute', ({ id, on } = {}) => {
    if (!isOwner(socket) || !players.has(id)) return;
    on ? muted.add(id) : muted.delete(id);
    socket.emit('own:ok', (on ? 'Đã tắt chat của ' : 'Đã mở chat cho ') + players.get(id).n);
  });
  socket.on('own:kick', id => {
    if (!isOwner(socket)) return;
    const p = players.get(id); if (!p || p.role === 'owner') return;
    const s = io.sockets.sockets.get(id); s?.emit('kicked'); s?.disconnect(true);
  });

  // ---------- voice: relay WebRTC signals between two people who are both in the bar ----------
  let rtcBudget = 60, rtcT = Date.now();
  socket.on('rtc', m => {
    const now = Date.now(); rtcBudget = Math.min(60, rtcBudget + (now - rtcT) / 25); rtcT = now;
    if (rtcBudget < 1) return; rtcBudget--;
    if (!m || !players.has(socket.id) || !players.has(m.to) || m.to === socket.id) return;
    if (JSON.stringify(m.data || {}).length > 16000) return;
    io.to(m.to).emit('rtc', { from: socket.id, data: m.data });
  });
  socket.on('voice', d => {
    const p = players.get(socket.id); if (!p) return;
    const mic = !!d?.mic && !p.vm;
    if (p.mic !== mic) { p.mic = mic; io.emit('player', pub(p)); }
  });
  socket.on('own:vmute', ({ id, on } = {}) => {
    if (!isOwner(socket)) return;
    const p = players.get(id); if (!p || p.role === 'owner') return;
    p.vm = !!on; if (on) p.mic = false;
    io.sockets.sockets.get(id)?.emit('vmuted', p.vm);
    io.emit('player', pub(p));
    socket.emit('own:ok', (on ? 'Đã tắt micro của ' : 'Đã mở micro cho ') + p.n);
  });
  socket.on('own:pa', on => {
    const p = players.get(socket.id); if (!p || p.role !== 'owner') return;
    p.pa = !!on; io.emit('player', pub(p));
  });

  socket.on('disconnect', () => {
    muted.delete(socket.id); dirty.delete(socket.id);
    if (players.delete(socket.id)) { io.emit('left', socket.id); io.emit('count', players.size); }
  });
});

// Gom vị trí của mọi người thành một gói, 10 lần mỗi giây.
setInterval(() => {
  if (!dirty.size) return;
  const batch = [];
  for (const id of dirty) { const p = players.get(id); if (p) batch.push([id, p.x, p.z, p.r]); }
  dirty.clear();
  io.volatile.emit('pos', batch);
}, TICK_MS);

server.listen(PORT, () => console.log(`419 Saigon 3D đang chạy: http://localhost:${PORT}`));
