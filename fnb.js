// 419 Saigon 3D: F&B. Orders from the real menu, bartender / runner / bar back loop,
// stock, the Lamie kitchen, auto staff when nobody is on shift, seats and cheers.
const fs = require('fs');
const path = require('path');

module.exports = function fnb(io, { players, pub, clean, clamp, inRoom, inPoker, inGarden, inPool, inWest, inKara, inStreet, mayBed, tourSeat, onSeat, inTL }) {
  const MENU = JSON.parse(fs.readFileSync(path.join(__dirname, 'public/menu.json'), 'utf8'));
  const ITEMS = new Map();
  for (const [type, secs] of [['drink', MENU.drinks], ['food', MENU.food]])
    for (const s of secs) for (const it of s.items) ITEMS.set(it.k, { ...it, type, sec: s.sec });

  // What each drink uses from the back bar. Food comes from the Lamie kitchen and uses none.
  const STOCK_MAX = 20;
  const stock = { ice: STOCK_MAX, glass: STOCK_MAX, spirit: STOCK_MAX, fresh: STOCK_MAX };
  const needs = it => it.type !== 'drink' ? [] :
    it.sec === 'Signature' ? ['ice', 'glass', 'spirit', 'fresh'] :
    it.sec === 'Beer' ? ['glass'] :
    it.sec === 'Bottle' ? ['ice', 'glass'] : ['ice', 'glass', 'fresh'];
  const STORE = { x: 3.6, z: 10.4 };                     // the stock corner behind the bar, near the entrance
  const inStaffArea = p => p.x > 2.3 && p.z > -2.4;       // inside the L of the bar
  const nearBar = p => p.x > -0.6 && p.z > -4.8;          // anywhere along the bar, either side
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const SEAT_RE = /^(0[1-9]|1[0-3]|1[4-6]-[12]|1[78]-[1-4]|P(1[0-8]|[1-9])|K[1-9]|G(1[0-4]|[1-9])|W[1-8]|V[1-3]|R(1[0-2]|[1-9])|C(1[0-9]|2[0-4]|[1-9])|S[1-5]|U[1-6][1-6]|L[1-4][1-4])$/;   // S1–S5: phòng ngủ riêng   // C1–C9: cà phê vỉa hè ngoài hẻm   // R1–R12: phòng karaoke   // P1–P9: phòng họp · K1–K9: bàn poker

  const stats = { since: Date.now(), orders: 0, served: 0, value: 0, items: {}, sources: {}, visits: 0 };   // in-game F&B since the server started
  const orders = new Map();
  const seats = new Map();     // seat id -> socket id
  let seq = 0;
  const roleOnline = r => { for (const p of players.values()) if (p.role === r) return true; return false; };
  const can = (p, role) => p && (p.role === 'owner' || p.role === role);
  const out = o => ({ id: o.id, by: o.by, byName: o.byName, place: o.place, type: o.type, items: o.items, status: o.status,
    maker: o.makerName || null, runner: o.runnerName || null, makerId: o.maker || null, runnerId: o.runner || null, ts: o.ts, auto: !!o.auto, vip: !!o.vip });
  const push = () => io.emit('orders', { list: [...orders.values()].map(out), stock, max: STOCK_MAX,
    npc: { bar: !roleOnline('bartender'), run: !roleOnline('server'), back: !roleOnline('barback') } });
  const need = o => { const n = {}; for (const li of o.items) for (const k of needs(ITEMS.get(li.k))) n[k] = (n[k] || 0) + li.q; return n; };
  const short = o => Object.entries(need(o)).filter(([k, v]) => stock[k] < v).map(([k]) => k);
  const consume = o => { for (const [k, v] of Object.entries(need(o))) stock[k] = Math.max(0, stock[k] - v); };
  const to = (id, ev, d) => io.to(id).emit(ev, d);

  function serve(o, runnerName) {
    o.status = 'served'; o.doneAt = Date.now(); if (runnerName) o.runnerName = runnerName;
    const g = players.get(o.by); if (!g) return;
    stats.served++; for (const li of o.items) stats.value += li.p * li.q;
    if (o.type === 'drink') { g.hold = o.items[o.items.length - 1].k; io.emit('player', pub(g)); }
    to(o.by, 'served', { id: o.id, type: o.type, items: o.items, runner: o.runnerName || '419' });
  }

  // Auto staff: when nobody holds a role, the bar keeps running on its own.
  setInterval(() => {
    const now = Date.now(); let ch = false;
    const noBar = !roleOnline('bartender'), noRun = !roleOnline('server'), noBack = !roleOnline('barback');
    for (const o of orders.values()) {
      if (o.status === 'new' && o.type === 'drink' && noBar && now - o.ts > 12000) {
        if (short(o).length) { if (noBack) for (const k in stock) stock[k] = STOCK_MAX; else continue; }
        consume(o); o.status = 'ready'; o.readyAt = now; o.auto = true; o.makerName = 'Bartender 419'; ch = true; to(o.by, 'ready', { id: o.id, type: o.type });
      }
      if (o.status === 'new' && o.type === 'food' && now - o.ts > o.cook) {
        o.status = 'ready'; o.readyAt = now; o.makerName = 'Bếp Lamie'; ch = true; to(o.by, 'ready', { id: o.id, type: o.type });
      }
      if (o.status === 'ready' && o.vip && now - o.readyAt > 6000) { o.auto = true; serve(o, 'Quản gia 419'); ch = true; }   // phòng họp: quản gia mang vào, nhân viên khác không vào
      else if (o.status === 'ready' && noRun && now - o.readyAt > 7000) { o.auto = true; serve(o, 'Phục vụ 419'); ch = true; }
      if (o.status === 'making' && now - o.claimAt > 120000) { o.status = 'new'; o.maker = o.makerName = null; ch = true; }
      if (o.status === 'carrying' && now - o.pickAt > 180000) { o.status = 'ready'; o.runner = o.runnerName = null; o.readyAt = now; ch = true; }
      if (o.status === 'served' && now - o.doneAt > 45000) { orders.delete(o.id); ch = true; }
    }
    if (noBack) for (const k in stock) if (stock[k] < STOCK_MAX && Math.random() < .25) { stock[k]++; ch = true; }
    if (ch) push();
  }, 1000);

  function connection(socket) {
    let lastOrder = 0, lastRefill = 0, lastEmote = 0;
    const me = () => players.get(socket.id);
    const ack = f => typeof f === 'function' ? f : () => {};
    setTimeout(push, 50);

    socket.on('order:place', (d, cb) => {
      cb = ack(cb); const p = me(); if (!p) return cb({ error: 'Bạn chưa vào quán.' });
      const now = Date.now(); if (now - lastOrder < 2500) return cb({ error: 'Chờ chút rồi gọi tiếp nhé.' });
      const lines = Array.isArray(d?.items) ? d.items.slice(0, 12) : [];
      const items = []; for (const li of lines) { const it = ITEMS.get(li?.k); const q = Math.round(clamp(li?.q, 0, 5)); if (it && q > 0) items.push({ k: it.k, n: it.n, p: it.p, q, type: it.type, color: it.color || null, glass: it.glass || null }); }
      if (!items.length) return cb({ error: 'Chưa chọn món nào.' });
      const open = [...orders.values()].filter(o => o.by === socket.id && o.status !== 'served').length;
      if (open >= 4) return cb({ error: 'Bạn đang có 4 phiếu chờ. Đợi món lên rồi gọi thêm nhé.' });
      lastOrder = now;
      const vip = !!inRoom?.(p), place = vip ? 'Phòng họp' : (clean(d?.place, 24) || 'Gần quầy');
      const made = [];
      for (const type of ['drink', 'food']) {
        const its = items.filter(i => i.type === type); if (!its.length) continue;
        const o = { id: ++seq, by: socket.id, byName: p.n, place, type, items: its.map(({ type, ...r }) => r), status: 'new', ts: now, cook: 20000 + Math.random() * 15000, vip };
        orders.set(o.id, o); made.push(o.id); stats.orders++;
        for (const li of o.items) stats.items[li.k] = (stats.items[li.k] || 0) + li.q;
      }
      push(); cb({ ok: true, ids: made });
    });
    socket.on('order:cancel', id => { const o = orders.get(id); if (o && o.by === socket.id && o.status === 'new') { orders.delete(id); push(); } });

    socket.on('order:claim', (id, cb) => {
      cb = ack(cb); const p = me(), o = orders.get(id);
      if (!can(p, 'bartender') || !o || o.type !== 'drink' || o.status !== 'new') return cb({ error: 'Phiếu này đã có người nhận.' });
      if (!inStaffArea(p)) return cb({ error: 'Vào sau quầy bar để pha.' });
      const s = short(o); if (s.length) return cb({ error: 'short', short: s });
      o.status = 'making'; o.maker = socket.id; o.makerName = p.n; o.claimAt = Date.now(); push(); cb({ ok: true });
    });
    socket.on('order:made', (id, cb) => {
      cb = ack(cb); const p = me(), o = orders.get(id);
      if (!o || o.maker !== socket.id || o.status !== 'making' || Date.now() - o.claimAt < 2500) return cb({ error: 'Không hoàn tất được phiếu này.' });
      const s = short(o); if (s.length) return cb({ error: 'short', short: s });
      consume(o); o.status = 'ready'; o.readyAt = Date.now(); push(); to(o.by, 'ready', { id: o.id, type: o.type }); cb({ ok: true });
    });
    socket.on('order:drop', id => { const o = orders.get(id); if (o && o.maker === socket.id && o.status === 'making') { o.status = 'new'; o.maker = o.makerName = null; push(); } });
    socket.on('order:pickup', (id, cb) => {
      cb = ack(cb); const p = me(), o = orders.get(id);
      if (!can(p, 'server') || !o || o.status !== 'ready') return cb({ error: 'Phiếu này đã có người mang.' });
      if (o.vip) return cb({ error: 'Món của phòng họp do quản gia 419 mang vào.' });
      if (!nearBar(p)) return cb({ error: 'Lại gần quầy bar để lấy món.' });
      o.status = 'carrying'; o.runner = socket.id; o.runnerName = p.n; o.pickAt = Date.now(); push(); cb({ ok: true });
    });
    socket.on('order:serve', (id, cb) => {
      cb = ack(cb); const p = me(), o = orders.get(id);
      if (!p || !o || o.runner !== socket.id || o.status !== 'carrying') return cb({ error: 'Không giao được phiếu này.' });
      const g = players.get(o.by); if (!g) { orders.delete(id); push(); return cb({ error: 'Khách đã rời quán.' }); }
      if (dist(p, g) > 2.6) return cb({ error: 'Lại gần ' + o.byName + ' hơn để giao.' });
      serve(o); push(); cb({ ok: true });
    });
    socket.on('stock:refill', (k, cb) => {
      cb = ack(cb); const p = me();
      if (!can(p, 'barback') || !(k in stock)) return cb({ error: 'Chỉ bar back được bổ sung kho.' });
      if (dist(p, STORE) > 1.9) return cb({ error: 'Đi tới góc kho sau quầy (gần cửa ra vào).' });
      const now = Date.now(); if (now - lastRefill < 900) return cb({ error: 'wait' }); lastRefill = now;
      stock[k] = Math.min(STOCK_MAX, stock[k] + 4); push(); cb({ ok: true, v: stock[k] });
    });

    socket.on('seat:take', (id, cb) => {
      cb = ack(cb); const p = me(); if (!p || !SEAT_RE.test(String(id))) return cb({ error: 'Ghế không hợp lệ.' });
      if (String(id)[0] === 'P' && !inRoom?.(p)) return cb({ error: 'Ghế này ở trong phòng họp.' });
      if (String(id)[0] === 'S' && !(inRoom?.(p) && (!mayBed || mayBed(p)))) return cb({ error: 'Chỗ này ở phòng ngủ riêng.' });
      if (String(id)[0] === 'K' && !inPoker?.(p)) return cb({ error: 'Ghế này ở bàn poker.' });
      if (String(id)[0] === 'U' && !tourSeat?.(p, id)) return cb({ error: 'Ghế tour do ban tổ chức xếp. Đăng ký ở phòng poker.' });
      if (String(id)[0] === 'L' && !inTL?.(p)) return cb({ error: 'Ghế này ở phòng Tiến Lên.' });
      if (String(id)[0] === 'G' && !inGarden?.(p)) return cb({ error: 'Ghế này ở khu vườn.' });
      if (String(id)[0] === 'V' && !inWest?.(p)) return cb({ error: 'Ghế này ở phòng game.' });
      if (String(id)[0] === 'R' && !inKara?.(p)) return cb({ error: 'Ghế này ở phòng karaoke.' });
      if (String(id)[0] === 'C' && !inStreet?.(p)) return cb({ error: 'Ghế này ở quán cà phê ngoài hẻm.' });
      if (String(id)[0] === 'W' && !inPool?.(p)) return cb({ error: 'Ghế này ở hồ bơi.' });
      const who = seats.get(id); if (who && who !== socket.id && players.has(who)) return cb({ error: 'Ghế này có người ngồi rồi.' });
      if (p.seat) seats.delete(p.seat); seats.set(id, socket.id); p.seat = id; io.emit('player', pub(p)); cb({ ok: true }); onSeat?.();
    });
    socket.on('seat:leave', () => { const p = me(); if (p?.seat) { seats.delete(p.seat); p.seat = null; io.emit('player', pub(p)); onSeat?.(); } });
    // Emotes. Hug and lean-in need a partner standing close by, on the same side of the meeting-room wall.
    const EMOTES = ['cheers', 'wave', 'dance', 'jump', 'happy', 'laugh', 'clap', 'bow', 'heart', 'sad', 'hug', 'lean'], PAIRED = ['hug', 'lean'];
    socket.on('emote', d => {
      const p = me(), now = Date.now(); const k = typeof d === 'string' ? d : d?.k;
      if (!p || now - lastEmote < 1200 || !EMOTES.includes(k)) return;
      let to = null;
      if (PAIRED.includes(k)) { const q = players.get(d?.to); if (!q || q.id === p.id || dist(p, q) > 2.2 || !!inRoom?.(p) !== !!inRoom?.(q)) return; to = q.id; }
      lastEmote = now;
      if (inRoom?.(p)) { for (const q of players.values()) if (inRoom(q)) io.to(q.id).emit('emote', { id: socket.id, k, to }); }   // what happens in the meeting room stays there
      else io.emit('emote', { id: socket.id, k, to });
    });
    socket.on('own:stats', cb => {
      if (me()?.role !== 'owner' || typeof cb !== 'function') return;
      const top = Object.entries(stats.items).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, q]) => ({ n: ITEMS.get(k)?.n || k, q, type: ITEMS.get(k)?.type }));
      cb({ visits: stats.visits, sources: stats.sources, since: stats.since, orders: stats.orders, served: stats.served, value: stats.value, top, stock });
    });
    socket.on('hold:drop', () => { const p = me(); if (p?.hold) { p.hold = null; io.emit('player', pub(p)); } });
  }

  function leave(id, p) {
    if (p?.seat) seats.delete(p.seat);
    let ch = false;
    for (const o of orders.values()) {
      if (o.by === id && o.status !== 'served') { orders.delete(o.id); ch = true; continue; }
      if (o.maker === id && o.status === 'making') { o.status = 'new'; o.maker = o.makerName = null; ch = true; }
      if (o.runner === id && o.status === 'carrying') { o.status = 'ready'; o.runner = o.runnerName = null; o.readyAt = Date.now(); ch = true; }
    }
    if (ch) push();
  }
  const track = src => { const k = String(src || 'truc-tiep').replace(/[^a-z0-9_-]/g, '').slice(0, 20) || 'truc-tiep'; stats.visits++; if (Object.keys(stats.sources).length < 40 || stats.sources[k]) stats.sources[k] = (stats.sources[k] || 0) + 1; };
  return { connection, leave, push, track };
};
