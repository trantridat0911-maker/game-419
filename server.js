// 419 Saigon 3D: server
// Phục vụ trang game, đồng bộ người chơi, chat, phân quyền chủ quán / nhân viên.
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const compression = require('compression');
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
// Hẻm 158 trước mặt tiền 419: nơi khách mới xuất hiện, vào quán qua cửa vòm.
const STREET = { x0: -9, x1: 0.05, z0: 14.3, z1: 22 };
// hẻm 158 runs west from the lane (ALLEY) and comes out on Nguyễn Công Trứ's sidewalk (NCT); mirrors the client's bounds
const ALLEY = { x0: -28, x1: -8, z0: 15.8, z1: 20.4 }, NCT = { x0: -30.6, x1: -27, z0: 2.3, z1: 34 };
const CHOW = { x0: -8.7, x1: -6.3, z0: 21, z1: 26.6 };   // Chowchow (158/9): the shop behind the open front
const FLOWER = { x0: -5.7, x1: -3.3, z0: 21, z1: 26.6 };   // the flower shop (158/7) next door
const ECOR = { x0: -26.7, x1: -20.3, z0: 19.4, z1: 25.1 };   // ECO Pet Hotel's lobby (158/17–19)
const inStreetAll = (x, z) => x < NCT.x1 + .6 || (x < STREET.x1 && z >= STREET.z0);
function streetClamp(x, z) { let bx = x, bz = z, bd = Infinity;
  for (const r of [STREET, ALLEY, NCT, CHOW, FLOWER, ECOR]) { const cx = clamp(x, r.x0, r.x1), cz = clamp(z, r.z0, r.z1), d = (cx - x) ** 2 + (cz - z) ** 2; if (d < bd) { bd = d; bx = cx; bz = cz } }
  return { x: bx, z: bz } }
// Phòng họp riêng của chủ quán, sau bức tường cuối quán (sau bàn 18). Cửa ở đoạn x d0..d1.
const ROOM = { x0: -12.9, x1: -0.9, z0: -17.1, z1: -11.088, d0: -2.35, d1: -1.05 };
// Phòng ngủ riêng sau kệ sách bí mật ở tường sau phòng họp; cùng quyền vào và cùng cách âm như phòng họp.
const BED = { x0: -7.4, x1: -0.9, z0: -23.8 };
// Phòng poker sau bức tường khu DJ: cửa vòm ở x d0..d1 (tường z = NZ), phòng từ z0 tới tường trước z1.
const PK = { x0: -0.7, x1: 6.4, z0: -19.8, z1: -8.224, nz: -7.456, nx: -0.864, nx2: 4.128, d0: -0.7, d1: 1.3 };
const HALL = { x0: 6.4, x1: 21.6, z0: -24, z1: -8.4 };
// Phòng Tiến Lên: sau cửa ở tường đông của Tour Hall (đoạn z d0..d1), 4 bàn × 4 ghế (mirrors the client)
const TLR = { x0: 21.6, x1: 31.6, z0: -24, z1: -8.4, d0: -21.8, d1: -19.4 };   // tour hall, through the door in the card room's east wall (mirrors the client)
// Khu vườn ngoài trời bên phải sảnh vào (cửa hông ở tường phải của sảnh). Chỉ ở đây mới được hút thuốc.
const GARDEN = { x0: 0.05, x1: 9.5, z0: 11.104, z1: 20 };
// Hồ bơi phía đông khu vườn, qua lối mở ở hàng rào phía đông của vườn.
const POOL = { x0: 9.5, x1: 24, z0: 9, z1: 22 };
// Cánh tây (phòng game + Studio 419), qua cửa ở tường gạch bên trái giữa bàn 17 và 18.
const WEST = { x0: -15, x1: -5.8, z0: -10.6, z1: 0 };
// Phòng karaoke cách âm, phía nam cánh tây (cửa ở tường nam của phòng game).
const KARA = { x0: -15, x1: -5.8, z0: 0, z1: 9 };
const ROLES = ['guest', 'bartender', 'server', 'barback', 'dj'];   // 'owner' chỉ đến từ OWNER_KEY

const app = express();
app.disable('x-powered-by');
// The three big files (page, three.js, socket.io) are compressed once at startup and then sent from memory, so 50 guests
// opening the game at the same moment cost the small server almost nothing. Anything else falls through to gzip on the fly.
const PACKED = require('./packed')([
  ['/', path.join(__dirname, 'public/index.html'), 'text/html; charset=utf-8', 'no-cache'],
  ['/vendor/three.min.js', path.join(__dirname, 'node_modules/three/build/three.min.js'), 'application/javascript; charset=utf-8', 'public, max-age=2592000'],
  ['/vendor/socket.io.min.js', path.join(__dirname, 'node_modules/socket.io/client-dist/socket.io.min.js'), 'application/javascript; charset=utf-8', 'public, max-age=86400'],
]);
// The bar lives at bar419.onrender.com: older addresses send everyone there.
const OLD_HOSTS = ['game-419.onrender.com', 'four19onlinebar.onrender.com'], HOME = 'https://bar419.onrender.com';
app.use((req, res, next) => OLD_HOSTS.includes(req.headers.host) && req.path !== '/health' ? res.redirect(301, HOME + req.originalUrl) : next());
app.use(PACKED);
app.use(compression());
app.use('/vendor', express.static(path.join(__dirname, 'node_modules/three/build'), { maxAge: '30d' }));
// pictures are kept by the phone for a day; the page itself and the service worker are always checked for a new version
app.use(express.static(path.join(__dirname, 'public'), { setHeaders: (res, f) => { if (/\.(png|jpe?g|webp)$/.test(f)) res.setHeader('Cache-Control', 'public, max-age=86400'); } }));
// ECO Pet Hotel & Clinic (158/17–19 in the alley) is its own 3D world; its door here leads there. Set ECO_URL on Render.
app.get('/eco', (_, res) => {
  const u = String(process.env.ECO_URL || '');
  if (/^https:\/\/[^\s"'<>]+$/.test(u)) return res.redirect(302, u);
  res.type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ECO · sắp mở</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0f3653;color:#fff;font:16px system-ui,sans-serif;text-align:center"><div><img src="/eco-logo.png" alt="ECO" style="width:120px;background:#fff;border-radius:16px;padding:12px"><h1 style="font-weight:700">ECO Pet Hotel &amp; Clinic</h1><p>Không gian ECO sắp mở. Hẹn bạn quay lại sau!</p><p><a href="/" style="color:#9fd0f0">← Về 419 Saigon</a></p></div></body>');
});
app.get('/health', (_, res) => res.json({ ok: true, players: players.size }));

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 20000, pingInterval: 20000 });

const players = new Map();   // socket.id -> {id,n,c,x,z,r,role}
const history = [];
const dirty = new Set();
const state = { open: true, party: false, ambVol: 60 };
const muted = new Set();
const roomPass = new Set();  // vào được phòng họp: nhập đúng mã cửa, hoặc được chủ quán mời
const bedPass = new Set();   // vào được phòng ngủ sau kệ sách: chỉ khách chủ quán mời
// Mã cửa phòng họp. Đổi được mà không sửa code: đặt biến môi trường ROOM_CODE trên Render.
const ROOM_CODE = String(process.env.ROOM_CODE || '419419');
const codeTries = new Map();  // socket id -> mốc thời gian các lần nhập sai gần đây
const inRoom = p => !!p && p.z < ROOM.z1 && p.x < ROOM.x1 + .1;
const inPool = p => !!p && p.x > POOL.x0 && p.z > POOL.z0;
const inWest = p => !!p && p.x < WEST.x1 && p.z > WEST.z0 && p.z < WEST.z1;
const inStreet = p => !!p && inStreetAll(p.x, p.z);
const inKara = p => !!p && p.x < KARA.x1 && p.z >= KARA.z0 && p.z < KARA.z1;
// Vùng âm thanh: phòng họp, phòng karaoke, còn lại là quán. Giọng nói không đi qua tường giữa các vùng.
const az = p => inRoom(p) ? 'm' : inKara(p) ? 'k' : 'o';
const inGarden = p => !!p && p.x > GARDEN.x0 && p.x <= GARDEN.x1 && p.z > GARDEN.z0;
const inTL = p => !!p && p.x > TLR.x0 - .05 && p.z < TLR.z1 && p.z > TLR.z0 - 1;
const inPoker = p => !!p && p.x > PK.nx && (p.z < PK.z1 || (p.z < PK.nz && p.x < PK.nx2));
const mayEnter = p => p.role === 'owner' || roomPass.has(p.id);
const mayBed = p => p.role === 'owner' || bedPass.has(p.id);

const clamp = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 0));
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, '').trim().slice(0, max);
// Nhân vật: phong cách, dáng, tóc, màu tóc, mũ, phụ kiện, màu da (chỉ số nhỏ, kiểm tra từng ô).
const LOOK_MAX = { s: 5, b: 5, h: 6, hc: 6, t: 7, a: 7, k: 5 };   // t 6 = Santa hat
const look = l => { const o = {}; for (const [k, m] of Object.entries(LOOK_MAX)) { const v = l && l[k]; o[k] = Number.isInteger(v) && v >= 0 && v < m ? v : (k === 's' ? 2 : k === 'b' || k === 'h' || k === 'k' ? 1 : 0); } return o; };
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
let nextK = 0;   // short number per person (0-32767), so position packets don't repeat 20-character ids
const freeK = () => { const used = new Set([...players.values()].map(p => p.k)); do nextK = (nextK + 1) & 32767; while (used.has(nextK)); return nextK; };
const pub = p => ({ id: p.id, k: p.k, n: p.n, c: p.c, x: p.x, z: p.z, r: p.r, role: p.role, mic: !!p.mic, vm: !!p.vm, pa: !!p.pa, seat: p.seat || null, hold: p.hold || null, lk: p.lk, smk: !!p.smk, rm: inRoom(p), rp: p.role === 'owner' || roomPass.has(p.id), bp: mayBed(p) });
const isOwner = s => players.get(s.id)?.role === 'owner';
const isBartender = s => players.get(s.id)?.role === 'bartender';
const sys = text => io.emit('sys', text);
const poker = require('./poker')(io, { players, clean, inPoker });
const lucky = require('./lucky')(io, { players, clean, isOwner, isBartender });
let tour = null;
const tienlen = require('./tienlen')(io, { players, inTL });
const hen = require('./hen')(io, { players, clean, isOwner });
const fnb = require('./fnb')(io, { players, pub, clean, clamp, inRoom, inPoker, inGarden, inPool, inWest, inKara, inStreet, mayBed, tourSeat: (p, id) => !!tour && tour.seatAllowed(p, id), onSeat: () => { poker.sync(); tienlen.sync(); }, inTL });
tour = require('./tour')(io, { players, ev: poker._eval, inLounge: inPoker,
  unseat: id => { const p = players.get(id); if (p && p.seat && p.seat[0] === 'U') { fnb.leave(null, { seat: p.seat }); p.seat = null; io.emit('player', pub(p)); } } });

// Vị trí hợp lệ: trong quán, hoặc trong phòng họp nếu được phép. Người không được mời bị đưa ra trước cửa.
function place(p, x, z) {
  x = Number(x) || 0; z = Number(z) || 0;
  if (inStreetAll(x, z)) return streetClamp(x, z);
  z = clamp(z, BED.z0 + .3, POOL.z1);
  if (x > POOL.x0 && z > POOL.z0) return { x: Math.min(x, POOL.x1), z };
  if (x > GARDEN.x0 && z > GARDEN.z0) return { x: Math.min(x, GARDEN.x1), z: Math.min(z, GARDEN.z1) };
  if (inStreetAll(x, z)) return streetClamp(x, z);
  z = Math.min(z, BOUNDS.z1);
  if (x < KARA.x1 && z >= KARA.z0 && z < KARA.z1) return { x: Math.max(x, KARA.x0), z };
  if (x < WEST.x1 && z > WEST.z0 && z < WEST.z1) return { x: Math.max(x, WEST.x0), z };
  if (x > TLR.x0 - .05 && z < TLR.z1 && z > TLR.z0 - 1) return { x: clamp(x, TLR.x0, TLR.x1), z: clamp(z, TLR.z0, TLR.z1) };
  if (x > PK.x1 - .05 && z < PK.z1 && z > HALL.z0 - 1) return { x: clamp(x, HALL.x0, HALL.x1), z: clamp(z, HALL.z0, HALL.z1) };
  if (x > PK.nx && (z < PK.z1 || (z < PK.nz && x < PK.nx2))) return { x: clamp(x, PK.x0, PK.x1), z: Math.max(z, PK.z0) };
  if (z < ROOM.z1) {
    if (!mayEnter(p)) return { x: clamp(x, ROOM.d0 + .35, ROOM.d1 - .35), z: ROOM.z1 + .45, out: true };
    if (z < ROOM.z0) return mayBed(p) ? { x: clamp(x, BED.x0, BED.x1), z } : { x: clamp(x, ROOM.x0, ROOM.x1), z: ROOM.z0 + .3 };
    return { x: clamp(x, ROOM.x0, ROOM.x1), z };
  }
  return { x: clamp(x, BOUNDS.x0, BOUNDS.x1), z };
}
// Cách âm: ai đổi phía tường thì mọi kết nối giọng nói với người ở phía bên kia bị cắt ngay, ở cả hai đầu.
function zoneCheck(p, was) {
  if (az(p) === was) return;
  for (const q of players.values()) if (q.id !== p.id && az(q) !== az(p)) {
    io.to(q.id).emit('rtc', { from: p.id, data: { bye: 1 } });
    io.to(p.id).emit('rtc', { from: q.id, data: { bye: 1 } });
  }
  io.emit('player', pub(p));
}
const darts = { day: '', best: new Map() };
const dartsDay = () => { const d = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); if (d !== darts.day) { darts.day = d; darts.best.clear(); } };
const dartsTop = () => [...darts.best].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([n, s]) => ({ n, s }));
const vrSubs = new Map(), vrOn = new Set();   // listener -> speakers it hears through the server; speakers currently streaming
function vrNeed() {
  const need = new Set(); for (const set of vrSubs.values()) for (const id of set) need.add(id);
  for (const id of need) if (!vrOn.has(id)) { vrOn.add(id); io.to(id).emit('vr:need', true); }
  for (const id of [...vrOn]) if (!need.has(id)) { vrOn.delete(id); io.to(id).emit('vr:need', false); }
}
function bounce(p, pos) { p.x = pos.x; p.z = pos.z; io.to(p.id).emit('room:out', { x: p.x, z: p.z }); }

// ---------- DJ booth: one YouTube track playing in sync for the whole bar ----------
const music = { cur: null, queue: [], vol: 70 };   // cur: {vid,title,by,start,paused,pos,dur}
const canDJ = s => ['owner', 'dj'].includes(players.get(s.id)?.role);
const ytId = u => { const m = String(u || '').trim().match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/) || String(u || '').trim().match(/^([A-Za-z0-9_-]{11})$/); return m ? m[1] : null; };
async function ytTitle(vid) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${vid}`, { signal: AbortSignal.timeout(3500) });
    if (!r.ok) return null; const j = await r.json(); return clean(j.title, 90) || null;
  } catch { return null; }
}
const musicOut = () => ({ cur: music.cur && { vid: music.cur.vid, title: music.cur.title, by: music.cur.by, start: music.cur.start, paused: music.cur.paused, pos: music.cur.pos }, queue: music.queue.map(q => ({ title: q.title, by: q.by })), vol: music.vol, now: Date.now() });
const pushMusic = () => io.emit('music', musicOut());
function startTrack(t) { music.cur = t ? { ...t, start: Date.now() + 1500, paused: false, pos: 0, dur: 0 } : null; pushMusic(); }
const nextTrack = () => startTrack(music.queue.shift() || null);
const elapsed = () => music.cur ? (music.cur.paused ? music.cur.pos : (Date.now() - music.cur.start) / 1000) : 0;
// ICE servers for voice. Add a TURN relay later with TURN_URL / TURN_USER / TURN_PASS.
const kara = require('./kara')(io, { players, clean, inKara, ytId, ytTitle });
const tv = require('./tv')(io, { app, players, ytId, ytTitle });
setInterval(() => kara.tick(), 5000);
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
if (process.env.TURN_URL) ICE.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USER, credential: process.env.TURN_PASS });

io.on('connection', socket => {
  let lastChat = 0;
  fnb.connection(socket); poker.connection(socket); tienlen.connection(socket); hen.connection(socket); tour.connection(socket); lucky.connection(socket); kara.connection(socket); tv.connection(socket);
  socket.emit('init', { players: [...players.values()].map(pub), history, state, ice: ICE, music: musicOut() });
  dartsDay(); socket.emit('darts:top', dartsTop());

  socket.on('join', d => {
    if (players.has(socket.id)) return;
    let role = 'guest', n = clean(d?.n, 18) || 'Khách', sig = null;
    if (d?.ownerKey && safeEq(d.ownerKey, OWNER_KEY)) role = 'owner';
    else if (d?.staffCode) { const s = readCode(d.staffCode); if (s) { role = s.role; n = s.n; sig = s.sig; } else socket.emit('badcode'); }
    if (role === 'guest' && !state.open) return socket.emit('closed');
    if (role === 'guest' && players.size >= MAX_PLAYERS) return socket.emit('full');
    const tk = String(d?.tk || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 40);
    const p = { id: socket.id, k: freeK(), n, c: color(d?.c), lk: look(d?.lk), role, sig, tk: tk.length >= 16 ? tk : null,
      x: 0, z: 0, r: clamp(d?.r, -7, 7) };
    const pos = place(p, d?.x, d?.z); p.x = pos.x; p.z = pos.z;
    players.set(socket.id, p);
    tour.joined(p); lucky.joined(p);
    if (pos.out) socket.emit('room:out', { x: p.x, z: p.z });
    socket.emit('joined', { id: socket.id, role, n });
    fnb.track(d?.from);
    socket.broadcast.emit('player', pub(p));
    io.emit('count', players.size);
    fnb.push();
  });

  socket.on('move', d => {
    const p = players.get(socket.id); if (!p || !d) return;
    const wasZ = az(p), pos = place(p, d.x, d.z);
    p.x = pos.x; p.z = pos.z; p.r = clamp(d.r, -7, 7);
    if (pos.out) socket.emit('room:out', { x: p.x, z: p.z });
    dirty.add(socket.id); zoneCheck(p, wasZ);
    if (p.smk && !inGarden(p)) { p.smk = false; io.emit('player', pub(p)); }   // không hút thuốc trong quán
  });

  socket.on('look', d => {
    const p = players.get(socket.id); if (!p) return;
    if (p.role === 'guest' || p.role === 'owner') p.n = clean(d?.n, 18) || p.n;   // tên nhân viên cố định theo mã
    p.c = color(d?.c); if (d?.lk) p.lk = look(d.lk);
    io.emit('player', pub(p));
  });

  socket.on('chat', t => {
    const p = players.get(socket.id); if (!p) return;
    if (muted.has(socket.id)) return socket.emit('sys', 'Chủ quán đã tạm tắt chat của bạn.');
    const now = Date.now(); if (now - lastChat < CHAT_GAP_MS) return; lastChat = now;
    const text = clean(t, 120); if (!text) return;
    const msg = { id: p.id, n: p.n, c: p.c, role: p.role, t: text, ts: now };
    if (inRoom(p)) { msg.room = 1; for (const q of players.values()) if (inRoom(q)) io.to(q.id).emit('chat', msg); return; }   // lời trong phòng họp không ra ngoài, không lưu
    history.push(msg); if (history.length > HISTORY) history.shift();
    io.emit('chat', msg);
  });

  // Nhắn riêng: chỉ người gửi và người nhận thấy, không lưu lịch sử.
  socket.on('dm', d => {
    const p = players.get(socket.id); if (!p || !d) return;
    if (muted.has(socket.id)) return socket.emit('sys', 'Chủ quán đã tạm tắt chat của bạn.');
    const q = players.get(String(d.to || '')); if (!q || q.id === p.id) return socket.emit('sys', 'Người này đã rời quán.');
    const now = Date.now(); if (now - lastChat < CHAT_GAP_MS) return; lastChat = now;
    const text = clean(d.t, 120); if (!text) return;
    const msg = { from: p.id, n: p.n, c: p.c, role: p.role, to: q.id, toN: q.n, t: text, ts: now };
    io.to(q.id).emit('dm', msg); socket.emit('dm', msg);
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
    io.emit('player', pub(p)); fnb.push();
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
    if (d.ambVol !== undefined) state.ambVol = Math.round(clamp(d.ambVol, 0, 100));
    io.emit('state', state);
  });
  socket.on('own:room', ({ id, on } = {}) => {
    if (!isOwner(socket)) return;
    const p = players.get(id); if (!p || p.role === 'owner') return;
    if (on) { roomPass.add(id); bedPass.add(id); io.to(id).emit('room:pass', { on: true, by: 'owner', bed: true }); socket.emit('own:ok', 'Đã mời ' + p.n + ' vào phòng họp và phòng ngủ'); }
    else {
      roomPass.delete(id); bedPass.delete(id); io.to(id).emit('room:pass', { on: false });
      if (inRoom(p)) { if (p.seat) { fnb.leave(null, { seat: p.seat }); p.seat = null; } bounce(p, place(p, p.x, p.z)); zoneCheck(p, 'm'); dirty.add(id); }
      socket.emit('own:ok', 'Đã thu quyền vào phòng họp của ' + p.n);
    }
    io.emit('player', pub(p));
  });
  // Khách tự mở cửa phòng họp bằng mã. Sai quá 5 lần trong 1 phút thì phải chờ.
  socket.on('room:code', (c, ack) => {
    const p = players.get(socket.id); if (!p || typeof ack !== 'function') return;
    if (mayEnter(p)) return ack({ ok: true });
    const now = Date.now(), t = (codeTries.get(socket.id) || []).filter(x => now - x < 60000);
    if (t.length >= 5) return ack({ ok: false, wait: Math.ceil((60000 - (now - t[0])) / 1000) });
    if (!safeEq(String(c || '').trim().slice(0, 32), ROOM_CODE)) { t.push(now); codeTries.set(socket.id, t); return ack({ ok: false, left: 5 - t.length }); }
    codeTries.delete(socket.id); roomPass.add(socket.id);
    socket.emit('room:pass', { on: true, by: 'code' }); io.emit('player', pub(p)); ack({ ok: true });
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
    if (az(players.get(socket.id)) !== az(players.get(m.to))) return;   // tường phòng họp và phòng karaoke cách âm
    if (JSON.stringify(m.data || {}).length > 16000) return;
    io.to(m.to).emit('rtc', { from: socket.id, data: m.data });
  });
  // Voice relay through the server, for pairs whose direct link can't be made. Listener says whom it needs; speaker streams only then.
  socket.on('vr:sub', ids => {
    if (!players.has(socket.id) || !Array.isArray(ids)) return;
    const set = new Set(ids.slice(0, 16).filter(id => typeof id === 'string' && id !== socket.id && players.has(id)));
    if (set.size) vrSubs.set(socket.id, set); else vrSubs.delete(socket.id);
    vrNeed();
  });
  let vrBytes = 0, vrT = Date.now();
  socket.on('vr:a', b => {
    const p = players.get(socket.id); if (!p || !p.mic || p.vm || !Buffer.isBuffer(b) || b.length > 2000) return;
    const now = Date.now(); vrBytes = Math.max(0, vrBytes - (now - vrT) * 20) + b.length; vrT = now; if (vrBytes > 40000) return;   // ~20 KB/s ceiling
    for (const [lid, set] of vrSubs) {
      if (!set.has(socket.id)) continue; const q = players.get(lid);
      if (!q || az(q) !== az(p) || (!p.pa && az(p) !== 'k' && Math.hypot(q.x - p.x, q.z - p.z) > 9)) continue;
      io.to(lid).volatile.emit('vr:a', { from: socket.id, b });
    }
  });
  // Phi tiêu: mỗi lượt 3 phi tiêu, tối đa 180 điểm. Bảng vàng giữ điểm cao nhất của mỗi tên trong ngày.
  let lastDarts = 0;
  socket.on('darts:score', s => {
    const p = players.get(socket.id), now = Date.now(); if (!p || !inWest(p) || now - lastDarts < 5000) return; lastDarts = now;
    const score = Math.round(clamp(s, 0, 180)); dartsDay();
    const prev = darts.best.get(p.n) || 0; if (score > prev) darts.best.set(p.n, score);
    io.emit('darts:round', { id: p.id, n: p.n, s: score }); io.emit('darts:top', dartsTop());
  });
  socket.on('smoke', on => {
    const p = players.get(socket.id); if (!p) return;
    const v = !!on && inGarden(p); if (p.smk !== v) { p.smk = v; io.emit('player', pub(p)); }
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

  // ---------- DJ booth (owner or DJ role) ----------
  socket.on('dj:add', async (url, ack) => {
    if (!canDJ(socket)) return;
    const vid = ytId(url); const done = typeof ack === 'function' ? ack : () => {};
    if (!vid) return done({ error: 'Link YouTube không hợp lệ.' });
    if (music.queue.length >= 30) return done({ error: 'Hàng chờ đã đủ 30 bài.' });
    const t = { vid, title: (await ytTitle(vid)) || 'Bài hát trên YouTube', by: players.get(socket.id)?.n || 'DJ' };
    if (!music.cur) startTrack(t); else { music.queue.push(t); pushMusic(); }
    done({ ok: true, title: t.title });
  });
  socket.on('dj:play', () => { if (!canDJ(socket) || !music.cur || !music.cur.paused) return; music.cur.start = Date.now() - music.cur.pos * 1000; music.cur.paused = false; pushMusic(); });
  socket.on('dj:pause', () => { if (!canDJ(socket) || !music.cur || music.cur.paused) return; music.cur.pos = elapsed(); music.cur.paused = true; pushMusic(); });
  socket.on('dj:next', () => { if (canDJ(socket)) nextTrack(); });
  socket.on('dj:stop', () => { if (canDJ(socket)) { music.queue = []; startTrack(null); } });
  socket.on('dj:remove', i => { if (canDJ(socket) && Number.isInteger(i) && music.queue[i]) { music.queue.splice(i, 1); pushMusic(); } });
  socket.on('dj:vol', v => { if (canDJ(socket)) { music.vol = Math.round(clamp(v, 0, 100)); pushMusic(); } });
  // Every listener's player reports the track length, the end and embed errors; checked against the clock so nobody can skip songs early.
  socket.on('dj:dur', d => { if (music.cur && d?.vid === music.cur.vid && !music.cur.dur) music.cur.dur = clamp(d.dur, 0, 36000); });
  socket.on('dj:ended', d => { if (music.cur && d?.vid === music.cur.vid && !music.cur.paused && music.cur.dur && elapsed() >= music.cur.dur - 4) nextTrack(); });
  socket.on('dj:error', d => {
    if (!music.cur || d?.vid !== music.cur.vid || elapsed() > 20) return;
    sys(`Bài "${music.cur.title}" không cho phát trong game, chuyển bài tiếp theo.`); nextTrack();
  });

  socket.on('disconnect', () => {
    muted.delete(socket.id); dirty.delete(socket.id); roomPass.delete(socket.id); bedPass.delete(socket.id); codeTries.delete(socket.id);
    vrSubs.delete(socket.id); vrOn.delete(socket.id); for (const set of vrSubs.values()) set.delete(socket.id); vrNeed();
    fnb.leave(socket.id, players.get(socket.id));
    if (players.delete(socket.id)) { io.emit('left', socket.id); io.emit('count', players.size); fnb.push(); poker.sync(); tienlen.sync(); poker.leave(socket.id); tour.leave(socket.id); lucky.leave(socket.id); kara.leave(socket.id); }
  });
});

// Lưới an toàn: bài đã hết giờ mà không ai báo thì tự chuyển bài.
setInterval(() => { if (music.cur && !music.cur.paused && music.cur.dur && elapsed() > music.cur.dur + 5) nextTrack(); }, 2000);

// Gom vị trí của mọi người thành một gói nhị phân, 10 lần mỗi giây: 8 byte mỗi người (số ngắn, x, z, góc quay; đơn vị 1/100).
setInterval(() => {
  if (!dirty.size) return;
  const batch = new Int16Array(dirty.size * 4); let i = 0;
  for (const id of dirty) { const p = players.get(id); if (p) { batch[i++] = p.k; batch[i++] = Math.round(p.x * 100); batch[i++] = Math.round(p.z * 100); batch[i++] = Math.round(p.r * 100); } }
  dirty.clear();
  if (i) io.volatile.emit('p2', Buffer.from(batch.buffer, 0, i * 2));
}, TICK_MS);

server.listen(PORT, () => console.log(`419 Saigon 3D đang chạy: http://localhost:${PORT}`));
