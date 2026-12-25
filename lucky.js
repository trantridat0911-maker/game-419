// Vòng quay may mắn có nhà tài trợ.
// Chủ quán hoặc bartender đặt lịch (nhà tài trợ, giải, giờ quay). Bản thật: cả quán thấy đếm ngược, ai bấm "đủ 18 tuổi, tham gia"
// và còn online lúc quay thì vào vòng; máy chủ chọn ngẫu nhiên bằng crypto, người trúng nhận mã riêng để nhận giải tại quán.
// Bartender không đụng được vào vòng quay chủ quán đã đặt; biên bản có mã trúng nên chỉ chủ quán tải được.
// Bản demo: chỉ người tạo thấy, mọi người đang online được đưa vào vòng để xem thử, không ai được báo trúng.
const crypto = require('crypto');

module.exports = (io, { players, clean, isOwner, isBartender }) => {
  const LOGOS = { titos: '/titos-logo.jpg', eastwest: '/eastwest.png', none: '' };
  const SPIN_MS = 7500;
  let D = null, timer = null;
  const canRun = s => isOwner(s) || isBartender(s);
  const live = () => !!D && !D.demo && D.status !== 'done';   // vòng quay thật đang chờ hoặc đang quay
  // 'HH:MM' giờ Việt Nam (UTC+7, không đổi giờ mùa) -> mốc thời gian kế tiếp: hôm nay, hoặc ngày mai nếu giờ đó đã qua
  const nextAt = t => {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(t || '')); if (!m) return 0;
    const DAY = 864e5, VN = 7 * 36e5, now = Date.now(), at = Math.floor((now + VN) / DAY) * DAY - VN + (m[1] * 60 + +m[2]) * 6e4;
    return at > now ? at : at + DAY;
  };
  const reply = (ack, error) => { if (typeof ack === 'function') ack(error ? { error } : { ok: true }); };
  // lý do người này không được quay ngay hoặc hủy vòng hiện tại, hoặc '' nếu được
  const blocked = s => {
    if (!canRun(s)) return 'Bạn không có quyền điều khiển vòng quay';
    if (!D || (D.demo && D.owner !== s.id)) return 'Chưa có vòng quay nào';
    if (D.byOwner && !isOwner(s)) return 'Vòng quay này do chủ quán đặt, chỉ chủ quán đổi được';
    return '';
  };
  const LOGS = [];
  // Khách được nhận ra bằng mã máy (tk), không phải bằng kết nối: khóa màn hình, rớt 4G rồi vào lại vẫn giữ lượt và mã trúng.
  const keyOf = p => p.tk || 'id:' + p.id;
  const WON = new Map();   // key -> giải gần nhất đã trúng
  const onlineIn = () => { const m = new Map(); for (const p of players.values()) if (D.optin.has(keyOf(p))) m.set(keyOf(p), p); return [...m.values()]; };   // mỗi máy một lượt, dù mở nhiều tab

  const out = () => D && {
    id: D.id, sponsor: D.sponsor, prize: D.prize, logo: D.logo, at: D.at, status: D.status, demo: D.demo,
    now: Date.now(), wi: D.wi ?? -1, n: D.demo ? players.size : onlineIn().length, names: D.names || null, winner: D.winner ? { n: D.winner.n } : null, spinAt: D.spinAt || 0, spinMs: SPIN_MS,
  };
  const send = () => {
    if (!D) return;
    if (D.demo) io.to(D.owner).emit('lk:state', out()); else io.emit('lk:state', out());
  };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function draw() {
    if (!D || D.status !== 'scheduled') return;
    clearTimeout(timer);
    const pool = D.demo ? [...players.values()] : onlineIn();
    D.entrants = pool.map(p => ({ id: p.id, n: p.n }));
    D.drawnAt = Date.now();
    if (!pool.length) { D.status = 'done'; D.winner = null; log(); send(); return; }
    const w = pool[crypto.randomInt(pool.length)];
    D.winner = { id: w.id, key: keyOf(w), n: w.n };
    D.code = crypto.randomBytes(3).toString('hex').toUpperCase();
    // the wheel shows up to 16 names, always including the winner
    const shown = shuffle([w, ...shuffle(pool.filter(p => p.id !== w.id)).slice(0, 15)]);
    D.names = shown.map(p => p.n); D.wi = shown.indexOf(w);   // vị trí người trúng, để hai người trùng tên không bị nhầm
    D.status = 'spinning'; D.spinAt = Date.now();
    send();
    const d = D;
    setTimeout(() => {
      if (D !== d) return;
      d.status = 'done'; send(); log();
      const won = { code: d.code, prize: d.prize, sponsor: d.sponsor, demo: d.demo, who: d.winner.n };
      if (d.demo) return io.to(d.owner).emit('lk:won', won);
      WON.set(d.winner.key, won);
      for (const p of players.values()) if (keyOf(p) === d.winner.key) io.to(p.id).emit('lk:won', won);
    }, SPIN_MS + 400);
  }

  function log() {
    LOGS.unshift({
      demo: D.demo, by: D.by, sponsor: D.sponsor, prize: D.prize, scheduledFor: new Date(D.at).toISOString(), drawnAt: new Date(D.drawnAt).toISOString(),
      entrants: D.entrants.map(e => e.n), winner: D.winner ? D.winner.n : null, code: D.code || null,
    });
    LOGS.length = Math.min(LOGS.length, 30);
  }

  return {
    connection(socket) {
      if (D && !D.demo) socket.emit('lk:state', out());
      socket.on('lk:optin', () => {
        if (!D || D.demo || D.status !== 'scheduled' || !players.has(socket.id)) return;
        D.optin.add(keyOf(players.get(socket.id))); socket.emit('lk:in', true); send();
      });
      socket.on('lk:schedule', (d = {}, ack) => {
        if (!canRun(socket)) return reply(ack, 'Bạn không có quyền tạo vòng quay');
        const demo = !!d.demo;
        if (live() && demo) return reply(ack, 'Đang có vòng quay thật, hãy đợi quay xong rồi chạy demo');
        if (live() && !isOwner(socket)) return reply(ack, 'Đang có vòng quay khác, hãy hủy hoặc đợi quay xong');
        // trang cũ chưa tải lại vẫn gửi số phút (mins)
        const at = demo ? Date.now() + 6e4 : d.time !== undefined ? nextAt(d.time) : Date.now() + Math.max(1, Math.min(24 * 60, +d.mins || 120)) * 6e4;
        if (!at) return reply(ack, 'Hãy chọn giờ quay');
        if (D && !D.demo) io.emit('lk:state', null);
        clearTimeout(timer);
        D = {
          id: crypto.randomBytes(4).toString('hex'), sponsor: clean(d.sponsor, 40) || 'Nhà tài trợ', prize: clean(d.prize, 60) || 'Phần quà',
          logo: LOGOS[d.logo] ?? '', at, status: 'scheduled', demo, owner: socket.id, by: players.get(socket.id).n, byOwner: isOwner(socket), optin: new Set(),
        };
        timer = setTimeout(draw, at - Date.now());
        send();
        reply(ack);
      });
      socket.on('lk:now', ack => {
        const no = blocked(socket) || (D.status !== 'scheduled' && 'Vòng quay này đã quay rồi');
        if (!no) draw();
        reply(ack, no);
      });
      socket.on('lk:cancel', ack => {
        const no = blocked(socket); if (no) return reply(ack, no);
        clearTimeout(timer);
        if (D.demo) io.to(D.owner).emit('lk:state', null); else io.emit('lk:state', null);
        D = null; reply(ack);
      });
      socket.on('lk:log', ack => { if (isOwner(socket) && typeof ack === 'function') ack(LOGS); });
    },
    // vào lại quán: báo cho máy khách biết còn trong vòng quay hay không, và gửi lại mã nếu đã trúng
    joined(p) {
      if (D && !D.demo) { io.to(p.id).emit('lk:in', D.optin.has(keyOf(p)), true); if (D.optin.has(keyOf(p))) send(); }
      const won = WON.get(keyOf(p)); if (won) io.to(p.id).emit('lk:won', { ...won, again: true });
    },
    leave(id) { if (D && !D.demo && D.status === 'scheduled') send(); if (D && D.owner === id && D.demo) { clearTimeout(timer); D = null; } },
  };
};
