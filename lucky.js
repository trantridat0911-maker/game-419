// Vòng quay may mắn có nhà tài trợ, nhiều lượt quay trong một đêm.
// Chủ quán hoặc bartender thêm từng giải vào hàng chờ (nhà tài trợ, giải, giờ quay, số lượt, số người trúng). Lượt gần nhất được đếm ngược cho cả quán;
// quay xong thì lượt kế tự lên. Khách bấm "đủ 18 tuổi, tham gia" một lần là có mặt trong mọi lượt còn lại của đêm, miễn còn online lúc quay.
// Máy chủ chọn ngẫu nhiên bằng crypto, người trúng nhận mã riêng; lượt nào đặt "đã trúng thì nhường" sẽ bỏ qua người đã trúng trong đêm.
// Bartender không đụng được vào lượt chủ quán đã đặt; biên bản có mã trúng nên chỉ chủ quán tải được.
// Bản demo: chỉ người tạo thấy, mọi người đang online được đưa vào vòng để xem thử, không ai được báo trúng.
const crypto = require('crypto');

module.exports = (io, { players, clean, isOwner, isBartender }) => {
  const LOGOS = { titos: '/titos-logo.jpg', eastwest: '/eastwest.png', none: '' };
  const SPIN_MS = +process.env.LK_SPIN_MS || 7500;
  const HOLD_MS = +process.env.LK_HOLD_MS || 25000;   // giữ kết quả trên màn hình trước khi đếm ngược lượt kế
  const NEXT_MS = Math.round(HOLD_MS * .16);          // giữa hai người trúng của cùng một giải (4 giây)
  const LEAD_MS = 30000;                              // lượt đã tới giờ trong lúc chờ vẫn được đếm ngược một chút
  const NIGHT_MS = 6 * 36e5;                          // im lặng lâu hơn mức này thì lượt mới là một đêm mới
  const MAX_Q = 30;
  let D = null, timer = null, holdT = null, sendT = null, doneN = 0, lastAct = 0;
  const Q = [];              // các lượt đang chờ, sớm nhất trước
  const ENT = new Set();     // những máy đã bấm tham gia đêm nay
  const WON = new Map();     // máy -> các giải đã trúng đêm nay
  const LOGS = [];
  const canRun = s => isOwner(s) || isBartender(s);
  const live = () => !!D && !D.demo && D.status !== 'done';
  const reply = (ack, error) => { if (typeof ack === 'function') ack(error ? { error } : { ok: true }); };
  // 'HH:MM' giờ Việt Nam (UTC+7, không đổi giờ mùa) -> mốc thời gian kế tiếp: hôm nay, hoặc ngày mai nếu giờ đó đã qua
  const nextAt = t => {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(t || '')); if (!m) return 0;
    const DAY = 864e5, VN = 7 * 36e5, now = Date.now(), at = Math.floor((now + VN) / DAY) * DAY - VN + (m[1] * 60 + +m[2]) * 6e4;
    return at > now ? at : at + DAY;
  };
  // Khách được nhận ra bằng mã máy (tk), không phải bằng kết nối: khóa màn hình, rớt 4G rồi vào lại vẫn giữ lượt và mã trúng.
  const keyOf = p => p.tk || 'id:' + p.id;
  // những người đang online được vào lượt hiện tại; mỗi máy một lượt, dù mở nhiều tab
  const eligible = () => {
    const m = new Map();
    for (const p of players.values()) { const k = keyOf(p); if (ENT.has(k) && !(D.once && WON.has(k))) m.set(k, p); }
    return [...m.values()];
  };

  const out = () => D && {
    id: D.id, sponsor: D.sponsor, prize: D.prize, logo: D.logo, at: D.at, status: D.status, demo: D.demo, once: D.once, byOwner: D.byOwner,
    now: Date.now(), wi: D.wi ?? -1, n: D.entrants ? D.entrants.length : D.demo ? players.size : eligible().length, names: D.names || null, winner: D.winner ? { n: D.winner.n } : null, spinAt: D.spinAt || 0, spinMs: D.spinMs || SPIN_MS, winN: D.winN, wins: (D.wins || []).map(w => w.n),
    no: D.demo ? 1 : doneN + (D.status === 'done' ? 0 : 1), of: D.demo ? 1 : doneN + (D.status === 'done' ? 0 : 1) + Q.length,
    q: D.demo ? [] : Q.map(r => ({ id: r.id, prize: r.prize, sponsor: r.sponsor, at: r.at, winN: r.winN, byOwner: r.byOwner })),
  };
  const send = () => {
    clearTimeout(sendT); sendT = null; if (!D) return;
    if (D.demo) io.to(D.owner).emit('lk:state', out()); else io.emit('lk:state', out());
  };
  // số người tham gia đổi liên tục khi cả quán cùng bấm: gộp lại, không gửi cho mọi người từng lần
  const sendSoon = () => { if (!sendT) sendT = setTimeout(send, 120); };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  const byTime = () => Q.sort((a, b) => a.at - b.at);
  // đưa lượt sớm nhất lên đếm ngược
  function promote(lead = LEAD_MS) {
    clearTimeout(timer); clearTimeout(holdT);
    if (live()) { if (D.status !== 'scheduled') return; Q.push(D); }
    byTime(); D = Q.shift() || null;
    if (!D) return io.emit('lk:state', null);
    D.at = Math.max(D.at, Date.now() + lead);
    timer = setTimeout(draw, D.at - Date.now()); send();
  }

  function draw() {
    if (!D || D.status !== 'scheduled') return;
    clearTimeout(timer);
    const pool = D.demo ? [...players.values()] : eligible();
    D.entrants = pool.map(p => p.n); D.wins = [];
    D.drawnAt = Date.now();
    if (!D.demo) lastAct = D.drawnAt;
    spin();
  }

  // mỗi người trúng là một vòng quay; quay tới khi đủ số người hoặc hết người tham gia
  function spin() {
    const d = D, had = new Set(d.wins.map(w => w.key)), pool = (d.demo ? [...players.values()] : eligible()).filter(p => !had.has(keyOf(p)));
    if (!pool.length || d.wins.length >= d.winN) return finish();
    const w = pool[crypto.randomInt(pool.length)], win = { key: keyOf(w), n: w.n, code: crypto.randomBytes(3).toString('hex').toUpperCase() };
    // the wheel shows up to 16 names, always including the winner
    const shown = shuffle([w, ...shuffle(pool.filter(p => p.id !== w.id)).slice(0, 15)]);
    d.winner = win; d.names = shown.map(p => p.n); d.wi = shown.indexOf(w);   // vị trí người trúng, để hai người trùng tên không bị nhầm
    d.status = 'spinning'; d.spinAt = Date.now(); d.spinMs = d.wins.length ? Math.round(SPIN_MS * .6) : SPIN_MS;   // từ người thứ hai quay ngắn hơn
    send();
    setTimeout(() => {
      if (D !== d) return;
      const won = { code: win.code, prize: d.prize, sponsor: d.sponsor, demo: d.demo, who: win.n, round: d.id };
      d.wins.push(win);
      if (!d.demo) WON.set(win.key, [...(WON.get(win.key) || []), won]);
      if (d.wins.length < d.winN && pool.length > 1) { send(); setTimeout(() => { if (D === d) spin(); }, NEXT_MS); } else finish();
      if (d.demo) return io.to(d.owner).emit('lk:won', won);
      for (const p of players.values()) if (keyOf(p) === win.key) io.to(p.id).emit('lk:won', won);
    }, d.spinMs + 400);
  }

  function finish() {
    D.status = 'done'; D.doneAt = Date.now(); if (!D.demo) doneN++;
    log(); send();
    if (!D.demo && Q.length) holdT = setTimeout(promote, HOLD_MS);
  }

  function log() {
    LOGS.unshift({
      demo: D.demo, by: D.by, sponsor: D.sponsor, prize: D.prize, scheduledFor: new Date(D.at).toISOString(), drawnAt: new Date(D.drawnAt).toISOString(),
      entrants: D.entrants, winners: D.wins.map(w => ({ n: w.n, code: w.code })),
    });
    LOGS.length = Math.min(LOGS.length, 60);
  }

  return {
    connection(socket) {
      if (D && !D.demo) socket.emit('lk:state', out());
      socket.on('lk:optin', () => {
        if (!D || D.demo || !players.has(socket.id) || (D.status !== 'scheduled' && !Q.length)) return;
        ENT.add(keyOf(players.get(socket.id))); socket.emit('lk:in', true); sendSoon();
      });
      // thêm một hoặc nhiều lượt cùng giải vào hàng chờ
      socket.on('lk:schedule', (d, ack) => {
        d = d || {};
        if (!canRun(socket)) return reply(ack, 'Bạn không có quyền tạo vòng quay');
        const demo = !!d.demo, count = demo ? 1 : Math.max(1, Math.min(20, Math.round(+d.count) || 1)), gap = Math.max(1, Math.min(240, +d.gap || 10)) * 6e4;
        if (demo && (live() || Q.length)) return reply(ack, 'Đang có vòng quay thật, hãy đợi quay xong rồi chạy demo');
        // trang cũ chưa tải lại vẫn gửi số phút (mins)
        const at = demo ? Date.now() + 6e4 : d.time !== undefined ? nextAt(d.time) : Date.now() + Math.max(1, Math.min(24 * 60, +d.mins || 120)) * 6e4;
        if (!at) return reply(ack, 'Hãy chọn giờ quay');
        if (Q.length + count > MAX_Q) return reply(ack, `Hàng chờ tối đa ${MAX_Q} lượt`);
        const mk = i => ({
          id: crypto.randomBytes(4).toString('hex'), sponsor: clean(d.sponsor, 40) || 'Nhà tài trợ', prize: clean(d.prize, 60) || 'Phần quà',
          logo: LOGOS[d.logo] ?? '', at: at + i * gap, status: 'scheduled', demo, once: d.once !== false, winN: Math.max(1, Math.min(20, Math.round(+d.winN) || 1)), owner: socket.id, by: players.get(socket.id).n, byOwner: isOwner(socket),
        });
        if (D && D.demo) { clearTimeout(timer); io.to(D.owner).emit('lk:state', null); D = null; }
        if (demo) { D = mk(0); timer = setTimeout(draw, at - Date.now()); send(); return reply(ack); }
        if (!live() && !Q.length && Date.now() - lastAct > NIGHT_MS) { ENT.clear(); WON.clear(); doneN = 0; io.emit('lk:in', false, true); }
        lastAct = Date.now();
        for (let i = 0; i < count; i++) Q.push(mk(i));
        byTime();
        if (D && D.status === 'done' && Date.now() - D.doneAt < HOLD_MS) { clearTimeout(holdT); holdT = setTimeout(promote, HOLD_MS - (Date.now() - D.doneAt)); send(); }   // kết quả vừa xong còn đang hiện
        else if (D && (D.status === 'spinning' || (D.status === 'scheduled' && D.at <= Q[0].at))) send();
        else promote(0);
        reply(ack);
      });
      // quay ngay lượt gần nhất; nếu vừa quay xong thì quay lượt kế
      socket.on('lk:now', ack => {
        if (!canRun(socket)) return reply(ack, 'Bạn không có quyền điều khiển vòng quay');
        const next = D && D.status === 'done' && !D.demo ? Q[0] : D;
        if (!next || (next.demo && next.owner !== socket.id)) return reply(ack, 'Chưa có lượt quay nào');
        if (next.status === 'spinning') return reply(ack, 'Đang quay rồi');
        if (next.status === 'done') return reply(ack, 'Lượt này đã quay rồi');
        if (next.byOwner && !isOwner(socket)) return reply(ack, 'Lượt này do chủ quán đặt, chỉ chủ quán quay ngay được');
        if (next !== D) {
          if (Date.now() - D.doneAt < HOLD_MS / 3) return reply(ack, 'Vừa có kết quả, đợi vài giây rồi quay lượt kế');
          promote(0);
        }
        draw(); reply(ack);
      });
      // bỏ một lượt chưa quay; không ghi id thì bỏ lượt đang đếm ngược
      socket.on('lk:cancel', (id, ack) => {
        if (typeof id === 'function') { ack = id; id = null; }
        if (!canRun(socket)) return reply(ack, 'Bạn không có quyền điều khiển vòng quay');
        const i = id ? Q.findIndex(r => r.id === id) : -1, r = i >= 0 ? Q[i] : D && (!id || D.id === id) ? D : null;
        if (!r || (r.demo && r.owner !== socket.id)) return reply(ack, 'Không còn lượt quay này');
        if (r.byOwner && !isOwner(socket)) return reply(ack, 'Lượt này do chủ quán đặt, chỉ chủ quán bỏ được');
        if (i >= 0) { Q.splice(i, 1); if (!Q.length) clearTimeout(holdT); send(); return reply(ack); }
        if (r.status !== 'scheduled') return reply(ack, r.status === 'spinning' ? 'Đang quay, không bỏ được' : 'Lượt này đã quay rồi');
        clearTimeout(timer); D = null;
        if (r.demo) io.to(r.owner).emit('lk:state', null); else promote();
        reply(ack);
      });
      socket.on('lk:log', ack => { if (isOwner(socket) && typeof ack === 'function') ack(LOGS); });
    },
    // vào lại quán: báo cho máy khách biết còn trong vòng quay hay không, và gửi lại các mã đã trúng
    joined(p) {
      const inn = ENT.has(keyOf(p));
      if (D && !D.demo) { io.to(p.id).emit('lk:in', inn, true); if (inn) sendSoon(); }
      for (const won of WON.get(keyOf(p)) || []) io.to(p.id).emit('lk:won', { ...won, again: true });
    },
    leave(id) { if (D && !D.demo && D.status === 'scheduled') sendSoon(); if (D && D.owner === id && D.demo) { clearTimeout(timer); D = null; } },
  };
};
