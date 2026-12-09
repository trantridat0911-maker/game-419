// 419 Saigon 3D: phòng Tiến Lên miền Nam. 4 bàn, mỗi bàn 4 ghế (L11–L44). Server chia bài, giữ bài kín, xử luật.
// Lá bài là số 0..51 = hạng*4 + chất. Hạng 3 4 5 6 7 8 9 10 J Q K A 2 (0..12), chất ♠ ♣ ♦ ♥ (0..3): số càng lớn càng mạnh.
// Luật: đánh lẻ, đôi, sám, tứ quý, sảnh (≥3 lá liền, không có 2), đôi thông (≥3 đôi liền, không có 2).
// Chặt: 3 đôi thông chặt 1 heo; tứ quý chặt heo, đôi heo, 3 đôi thông; 4 đôi thông chặt heo, đôi heo, 3 đôi thông, tứ quý.
// Bỏ lượt là mất quyền đánh tới hết vòng. Ván đầu ai giữ lá nhỏ nhất đi trước và phải đánh lá đó; ván sau người nhất đi trước.
// Tới trắng khi chia: tứ quý heo, sảnh rồng (3→A), 6 đôi, 5 đôi thông.
const crypto = require('crypto');

const NT = 4, NS = 4, TURN_MS = +process.env.TL_TURN_MS || 25000, START_MS = +process.env.TL_START_MS || 6000, NEXT_MS = +process.env.TL_NEXT_MS || 9000, TICK = 500;
const R = '3456789TJQKA2', SU = ['♠', '♣', '♦', '♥'];
const rk = c => c >> 2;
const nameOf = c => (R[rk(c)] === 'T' ? '10' : R[rk(c)]) + SU[c & 3];
const TYPE_N = { single: 'lẻ', pair: 'đôi', triple: 'sám', quad: 'tứ quý', straight: 'sảnh', dbl: 'đôi thông' };

// Nhận dạng bộ bài; null nếu không hợp lệ.
function classify(cs) {
  const c = [...cs].sort((a, b) => a - b), n = c.length, r = c.map(rk), top = c[n - 1];
  if (!n || n > 13 || new Set(c).size !== n) return null;
  if (n === 1) return { type: 'single', n, top };
  if (r.every(x => x === r[0])) return n === 2 ? { type: 'pair', n, top } : n === 3 ? { type: 'triple', n, top } : n === 4 ? { type: 'quad', n, top } : null;
  const noTwo = r[n - 1] < 12;
  if (n >= 3 && noTwo && r.every((x, i) => !i || x === r[i - 1] + 1)) return { type: 'straight', n, top };
  if (n >= 6 && n % 2 === 0 && noTwo) {
    let ok = true; for (let i = 0; i < n; i += 2) if (r[i] !== r[i + 1] || (i && r[i] !== r[i - 2] + 1)) ok = false;
    if (ok) return { type: 'dbl', n, top };
  }
  return null;
}
// cur có chặn được prev không (prev null = đang cầm cái).
function beats(prev, cur) {
  if (!cur) return false; if (!prev) return true;
  if (prev.type === cur.type && prev.n === cur.n) return cur.top > prev.top;
  const heo = prev.type === 'single' && rk(prev.top) === 12, doiHeo = prev.type === 'pair' && rk(prev.top) === 12;
  const dt3 = prev.type === 'dbl' && prev.n === 6, quad = prev.type === 'quad';
  if (cur.type === 'dbl' && cur.n === 6) return heo;
  if (cur.type === 'quad') return heo || doiHeo || dt3;
  if (cur.type === 'dbl' && cur.n === 8) return heo || doiHeo || dt3 || quad;
  return false;
}
const isChop = (prev, cur) => !!prev && !(prev.type === cur.type && prev.n === cur.n);
const rn = r => R[r] === 'T' ? '10' : R[r];
function label(cb) { return cb.type === 'single' ? nameOf(cb.top) : cb.type === 'dbl' ? (cb.n / 2) + ' đôi thông' : cb.type === 'straight' ? 'sảnh ' + cb.n + ' lá tới ' + nameOf(cb.top)
  : TYPE_N[cb.type] + ' ' + rn(rk(cb.top)) }
// Tới trắng
function instant(h) {
  const cnt = Array(13).fill(0); for (const c of h) cnt[rk(c)]++;
  if (cnt[12] === 4) return 'Tứ quý heo';
  if (cnt.slice(0, 12).every(x => x >= 1)) return 'Sảnh rồng';
  if (cnt.reduce((s, x) => s + (x >= 2 ? Math.floor(x / 2) : 0), 0) >= 6) return '6 đôi';
  let run = 0; for (let i = 0; i < 12; i++) { run = cnt[i] >= 2 ? run + 1 : 0; if (run >= 5) return '5 đôi thông'; }
  return null;
}
const PTS = { 2: [1, -1], 3: [2, 0, -2], 4: [3, 1, -1, -3] };

module.exports = function tienlen(io, { players, inTL }) {
  const tables = [...Array(NT)].map((_, t) => ({ t, seats: Array(NS).fill(null), phase: 'idle', turn: -1, trick: null, deadline: 0, startAt: 0,
    nextAt: 0, game: 0, order: [], lastWin: null, need: null, act: null, seq: 0, result: null, score: new Map(), played: 0 }));

  // ---------- gửi trạng thái ----------
  function view(T) {
    return { t: T.t, phase: T.phase, turn: T.turn, game: T.game, need: T.need, act: T.act, result: T.result,
      deadline: T.phase === 'play' ? Math.max(0, T.deadline - Date.now()) : T.phase === 'wait' ? Math.max(0, T.startAt - Date.now()) : 0,
      trick: T.trick && { cards: T.trick.cards, by: T.trick.by, label: T.trick.label },
      seats: T.seats.map((s, i) => s && { i, id: s.id, n: s.n, left: s.hand.length, in: s.in, passed: s.passed, rank: s.rank, cong: !!s.cong,
        pts: (T.score.get(s.id) || {}).pts || 0, wins: (T.score.get(s.id) || {}).wins || 0 }) };
  }
  const pend = new Set(); let pt = null;
  const push = T => { pend.add(T); if (pt) return; pt = setTimeout(() => { pt = null; for (const x of pend) io.emit('tl:state', view(x)); pend.clear(); }, 30); };
  const say = (T, i, text) => { T.act = { i, text, seq: ++T.seq }; };
  const sendHand = (T, s) => s && io.to(s.id).emit('tl:hand', { t: T.t, game: T.game, cards: s.hand });

  // ---------- ghế đi theo người ngồi (L<bàn><ghế>) ----------
  function sync() {
    for (const T of tables) {
      for (let i = 0; i < NS; i++) {
        const s = T.seats[i]; if (!s) continue; const p = players.get(s.id);
        if (s.gone) continue;
        if (!p || p.seat !== 'L' + (T.t + 1) + (i + 1)) {   // đứng dậy giữa ván: xử thua, giữ chỗ tới hết ván
          if (T.phase === 'play' && s.in) { s.gone = true; if (s.rank == null) { say(T, i, 'Rời bàn'); forfeit(T, i); } }
          else T.seats[i] = null;
          push(T);
        }
      }
      for (const p of players.values()) {
        const m = /^L([1-4])([1-4])$/.exec(p.seat || ''); if (!m || +m[1] - 1 !== T.t) continue;
        const i = +m[2] - 1; if (T.seats[i]) continue;
        T.seats[i] = { id: p.id, n: p.n, hand: [], in: false, passed: false, rank: null, played: false }; push(T);
      }
      if (T.phase === 'play' && T.seats.filter(s => s && s.in && s.rank == null).length <= 1) finish(T);
      wake(T);
    }
  }
  const seated = T => T.seats.map((s, i) => s && !s.gone ? i : -1).filter(i => i >= 0);
  const sweep = T => { let k = 0; T.seats.forEach((s, i) => { if (s && s.gone) { T.seats[i] = null; k++; } }); return k; };
  function wake(T) {
    if (T.phase === 'play' || T.phase === 'wait') { if (T.phase === 'wait' && seated(T).length < 2) { T.phase = T.result ? 'done' : 'idle'; push(T); } return; }
    if (seated(T).length < 2) return;
    T.phase = 'wait'; T.startAt = Math.max(Date.now() + START_MS, T.nextAt); push(T);
  }

  // ---------- một ván ----------
  function deal(T) {
    sweep(T); const idx = seated(T); if (idx.length < 2) { T.phase = 'idle'; push(T); return; }
    T.game++; T.phase = 'play'; T.trick = null; T.order = []; T.result = null; T.need = null; T.played = 0;
    const deck = [...Array(52).keys()];
    for (let i = 51; i > 0; i--) { const j = crypto.randomInt(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    for (const s of T.seats) if (s) s.in = false;
    for (const i of idx) Object.assign(T.seats[i], { quit: false, hand: deck.splice(0, 13).sort((a, b) => a - b), in: true, passed: false, rank: null, played: false, cong: false });
    for (const i of idx) sendHand(T, T.seats[i]);
    // tới trắng
    for (const i of idx) { const w = instant(T.seats[i].hand); if (w) { say(T, i, 'Tới trắng · ' + w); T.order = [i]; return finish(T, w); } }
    const winner = T.lastWin && idx.find(i => T.seats[i].id === T.lastWin);
    if (winner != null) { T.turn = winner; T.need = null; say(T, -1, 'Ván ' + T.game + ' · ' + T.seats[winner].n + ' đi trước'); }
    else {   // lá nhỏ nhất trên bàn đi trước, và phải đánh kèm lá đó
      let lo = 99, who = idx[0]; for (const i of idx) if (T.seats[i].hand[0] < lo) { lo = T.seats[i].hand[0]; who = i; }
      T.turn = who; T.need = lo; say(T, -1, 'Ván ' + T.game + ' · ' + T.seats[who].n + ' giữ ' + nameOf(lo) + ', đi trước');
    }
    T.deadline = Date.now() + TURN_MS; push(T);
  }
  const active = T => T.seats.map((s, i) => s && s.in && s.rank == null ? i : -1).filter(i => i >= 0);
  function nextAfter(T, i, ok) { for (let k = 1; k <= NS; k++) { const j = (i + k) % NS; const s = T.seats[j]; if (s && s.in && s.rank == null && ok(s, j)) return j; } return -1; }
  function advance(T, from) {
    if (active(T).length <= 1) return finish(T);
    const tr = T.trick; let j = nextAfter(T, from, s => !s.passed);
    if (tr && (j === tr.by || j < 0)) {   // ai cũng bỏ: hết vòng, người đánh cuối cầm cái (đã về thì người kế bên phải)
      const lead = T.seats[tr.by] && T.seats[tr.by].rank == null && T.seats[tr.by].in ? tr.by : nextAfter(T, tr.by, () => true);
      T.trick = null; for (const s of T.seats) if (s) s.passed = false; j = lead; say(T, lead, 'Cầm cái');
    }
    T.turn = j; T.deadline = Date.now() + TURN_MS; push(T);
  }
  function play(T, i, cards) {
    const s = T.seats[i];
    if (!Array.isArray(cards) || cards.length < 1 || cards.length > 13 || !cards.every(c => Number.isInteger(c) && s.hand.includes(c))) return 'Bài không hợp lệ.';
    const cb = classify(cards); if (!cb) return 'Bộ này không đánh được (lẻ, đôi, sám, tứ quý, sảnh, đôi thông).';
    if (T.need != null && !cards.includes(T.need)) return 'Lượt đầu phải đánh kèm lá ' + nameOf(T.need) + '.';
    if (T.trick && !beats(T.trick, cb)) return T.trick.type === cb.type && T.trick.n === cb.n ? 'Phải lớn hơn ' + T.trick.label + '.' : 'Phải cùng kiểu và cùng số lá với ' + T.trick.label + '.';
    const chop = isChop(T.trick, cb);
    s.hand = s.hand.filter(c => !cards.includes(c)); s.played = true; T.need = null; T.played++;
    T.trick = { ...cb, cards: [...cards].sort((a, b) => a - b), by: i, label: label(cb) };
    say(T, i, (chop ? 'Chặt! ' : '') + T.trick.label);
    sendHand(T, s);
    if (!s.hand.length) {
      s.rank = T.order.length; T.order.push(i);
      if (s.rank === 0) { for (const x of T.seats) if (x && x.in && x.rank == null && !x.played) x.cong = true; say(T, i, 'Về nhất' + (chop ? ' · chặt' : '')); }
      else say(T, i, 'Về ' + ['nhất', 'nhì', 'ba', 'tư'][s.rank]);
    }
    advance(T, i); return null;
  }
  function pass(T, i) { if (!T.trick) return 'Đang cầm cái, phải đánh.'; T.seats[i].passed = true; say(T, i, 'Bỏ lượt'); advance(T, i); return null; }
  function forfeit(T, i) {
    const s = T.seats[i]; s.rank = 99; s.quit = true; s.hand = [];
    if (T.turn === i) advance(T, i); else if (active(T).length <= 1) finish(T);
  }
  function finish(T, white) {
    if (T.phase !== 'play') return;
    const idx = T.seats.map((s, i) => s && s.in ? i : -1).filter(i => i >= 0);
    const rest = idx.filter(i => !T.order.includes(i) && !T.seats[i].quit).sort((a, b) => T.seats[a].hand.length - T.seats[b].hand.length);
    const quit = idx.filter(i => T.seats[i].quit);
    const order = white ? [T.order[0], ...idx.filter(i => i !== T.order[0]).sort((a, b) => T.seats[a].hand.length - T.seats[b].hand.length)] : [...T.order, ...rest, ...quit];
    const pts = PTS[order.length] || PTS[4];
    const list = order.map((i, k) => { const s = T.seats[i]; let d = white && k ? -2 : pts[k]; if (s.cong && !white) d -= 2;
      const sc = T.score.get(s.id) || { pts: 0, wins: 0 }; sc.pts += d; if (!k) sc.wins++; T.score.set(s.id, sc); s.rank = k;
      return { i, n: s.n, place: k, d, cong: !!s.cong && !white, quit: !!s.quit, left: s.hand.length }; });
    T.result = { white: white || null, list }; T.lastWin = T.seats[order[0]].id;
    T.phase = 'done'; T.turn = -1; T.trick = null; T.need = null; T.nextAt = Date.now() + NEXT_MS;
    for (const i of idx) if (T.seats[i].hand.length) io.emit('tl:show', { t: T.t, game: T.game, i, cards: T.seats[i].hand });   // lật bài còn lại
    push(T); setTimeout(() => { if (T.phase === 'done' && sweep(T)) sync(); wake(T); }, NEXT_MS - START_MS + 50);
  }

  // ---------- đồng hồ ----------
  setInterval(() => {
    const now = Date.now();
    for (const T of tables) {
      if (T.phase === 'wait' && now >= T.startAt) deal(T);
      else if (T.phase === 'play' && now >= T.deadline) {
        const i = T.turn, s = T.seats[i]; if (!s) { advance(T, i); continue; }
        if (T.trick) pass(T, i); else play(T, i, [T.need != null ? T.need : s.hand[0]]);   // hết giờ: bỏ lượt, hoặc đánh lá nhỏ nhất
      }
    }
  }, TICK).unref?.();

  function mine(sock) { const p = players.get(sock.id), m = p && /^L([1-4])([1-4])$/.exec(p.seat || ''); if (!m) return null; const T = tables[+m[1] - 1], i = +m[2] - 1; return T.seats[i] && T.seats[i].id === sock.id ? { T, i } : null; }
  function connection(socket) {
    setTimeout(() => { for (const T of tables) socket.emit('tl:state', view(T)); }, 90);
    socket.on('tl:play', (d, cb) => { cb = typeof cb === 'function' ? cb : () => {}; const m = mine(socket); if (!m) return cb({ error: 'Bạn chưa ngồi bàn.' });
      const { T, i } = m; if (T.phase !== 'play' || T.turn !== i) return cb({ error: 'Chưa tới lượt bạn.' });
      const e = play(T, i, d && d.c); cb(e ? { error: e } : { ok: true }); });
    socket.on('tl:pass', (_, cb) => { cb = typeof cb === 'function' ? cb : () => {}; const m = mine(socket); if (!m) return cb({ error: 'Bạn chưa ngồi bàn.' });
      const { T, i } = m; if (T.phase !== 'play' || T.turn !== i) return cb({ error: 'Chưa tới lượt bạn.' });
      const e = pass(T, i); cb(e ? { error: e } : { ok: true }); });
    socket.on('tl:mine', () => { const m = mine(socket); if (m && m.T.phase === 'play') sendHand(m.T, m.T.seats[m.i]); });
  }
  return { connection, sync, _: { classify, beats, instant, tables } };
};
