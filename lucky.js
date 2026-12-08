// Vòng quay may mắn có nhà tài trợ.
// Chủ quán đặt lịch (nhà tài trợ, giải, giờ quay). Bản thật: cả quán thấy đếm ngược, ai bấm "đủ 18 tuổi, tham gia"
// và còn online lúc quay thì vào vòng; máy chủ chọn ngẫu nhiên bằng crypto, người trúng nhận mã riêng để nhận giải tại quán.
// Bản demo: chỉ chủ quán thấy, mọi người đang online được đưa vào vòng để xem thử, không ai được báo trúng.
const crypto = require('crypto');

module.exports = (io, { players, clean, isOwner }) => {
  const LOGOS = { titos: '/titos-logo.jpg', eastwest: '/eastwest.png', none: '' };
  const SPIN_MS = 7500;
  let D = null, timer = null;
  const LOGS = [];

  const out = () => D && {
    id: D.id, sponsor: D.sponsor, prize: D.prize, logo: D.logo, at: D.at, status: D.status, demo: D.demo,
    n: D.demo ? players.size : D.optin.size, names: D.names || null, winner: D.winner ? { n: D.winner.n } : null, spinAt: D.spinAt || 0, spinMs: SPIN_MS,
  };
  const send = () => {
    if (!D) return;
    if (D.demo) io.to(D.owner).emit('lk:state', out()); else io.emit('lk:state', out());
  };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function draw() {
    if (!D || D.status !== 'scheduled') return;
    clearTimeout(timer);
    const live = [...players.values()];
    const pool = D.demo ? live : live.filter(p => D.optin.has(p.id));
    D.entrants = pool.map(p => ({ id: p.id, n: p.n }));
    D.drawnAt = Date.now();
    if (!pool.length) { D.status = 'done'; D.winner = null; log(); send(); return; }
    const w = pool[crypto.randomInt(pool.length)];
    D.winner = { id: w.id, n: w.n };
    D.code = crypto.randomBytes(3).toString('hex').toUpperCase();
    // the wheel shows up to 16 names, always including the winner
    const others = shuffle(pool.filter(p => p.id !== w.id)).slice(0, 15).map(p => p.n);
    D.names = shuffle([w.n, ...others]);
    D.status = 'spinning'; D.spinAt = Date.now();
    send();
    const d = D;
    setTimeout(() => {
      if (D !== d) return;
      d.status = 'done'; send(); log();
      const won = { code: d.code, prize: d.prize, sponsor: d.sponsor, demo: d.demo, who: d.winner.n };
      io.to(d.demo ? d.owner : d.winner.id).emit('lk:won', won);
    }, SPIN_MS + 400);
  }

  function log() {
    LOGS.unshift({
      demo: D.demo, sponsor: D.sponsor, prize: D.prize, scheduledFor: new Date(D.at).toISOString(), drawnAt: new Date(D.drawnAt).toISOString(),
      entrants: D.entrants.map(e => e.n), winner: D.winner ? D.winner.n : null, code: D.code || null,
    });
    LOGS.length = Math.min(LOGS.length, 30);
  }

  return {
    connection(socket) {
      if (D && !D.demo) socket.emit('lk:state', out());
      socket.on('lk:optin', () => {
        if (!D || D.demo || D.status !== 'scheduled' || !players.has(socket.id)) return;
        D.optin.add(socket.id); socket.emit('lk:in', true); send();
      });
      socket.on('lk:schedule', (d = {}, ack) => {
        if (!isOwner(socket)) return;
        const demo = !!d.demo;
        const mins = demo ? Math.max(.2, Math.min(10, +d.mins || 1)) : Math.max(1, Math.min(24 * 60, +d.mins || 120));
        if (D && !D.demo) io.emit('lk:state', null);
        clearTimeout(timer);
        D = {
          id: crypto.randomBytes(4).toString('hex'), sponsor: clean(d.sponsor, 40) || 'Nhà tài trợ', prize: clean(d.prize, 60) || 'Phần quà',
          logo: LOGOS[d.logo] ?? '', at: Date.now() + mins * 60000, status: 'scheduled', demo, owner: socket.id, optin: new Set(),
        };
        timer = setTimeout(draw, mins * 60000);
        send();
        if (typeof ack === 'function') ack({ ok: true });
      });
      socket.on('lk:now', () => { if (isOwner(socket) && D && D.status === 'scheduled') draw(); });
      socket.on('lk:cancel', () => {
        if (!isOwner(socket) || !D) return;
        clearTimeout(timer);
        if (D.demo) io.to(D.owner).emit('lk:state', null); else io.emit('lk:state', null);
        D = null;
      });
      socket.on('lk:log', ack => { if (isOwner(socket) && typeof ack === 'function') ack(LOGS); });
    },
    leave(id) { if (D && D.optin) D.optin.delete(id); if (D && D.owner === id && D.demo) { clearTimeout(timer); D = null; } },
  };
};
