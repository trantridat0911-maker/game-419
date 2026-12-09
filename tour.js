// 419 Poker Tour: a free 30-player sit-and-go, twice a day.
// Registration opens at 10:00 and 20:00 (Vietnam time) in the card room; at 30 players a 2-minute countdown starts
// the tour. If 30 aren't in by 12:00 / 22:00 that round is cancelled. Five 6-max qualifier tables are broken down
// as players bust (24 → 4 tables, 18 → 3, 12 → 2) and the last 6 meet at the final table. 10,000 chips each,
// 10-minute levels with a big-blind ante from level 4, a 5-minute break after level 6: about two hours.
// Rules follow the Poker TDA where they translate online: big blind ante (big blind first), balancing between hands,
// players busting in the same hand ranked by their chips at the start of it, absent players keep being dealt in.
// No buy-in, no rebuys; chips are worth nothing. The winner gets a claim code for the prize at 419.
const crypto = require('crypto');

const CAP = +process.env.TOUR_CAP || 30, PER = 6, QUAL = 5, FINAL = 5;          // table index 5 is the final table
const CLOCK = +process.env.TOUR_CLOCK || 1;                                     // >1 runs the clock faster (tests only)
const LEVEL_MS = 10 * 60e3 / CLOCK, BREAK_MS = 5 * 60e3 / CLOCK, COUNTDOWN_MS = 120e3 / CLOCK, REG_MS = 2 * 3600e3;
const TURN_MS = 20000 / Math.min(CLOCK, 20), BANK_MS = 60000 / Math.min(CLOCK, 20), NEXT_MS = 4000 / Math.min(CLOCK, 20), SHOW_MS = 6000 / Math.min(CLOCK, 20);
const AWAY_MS = 3000 / Math.min(CLOCK, 20);
const START_CHIPS = 10000, HOURS = [10, 20], TZ_H = 7;
const PRIZE = String(process.env.TOUR_PRIZE || '1 chai rượu tại 419');
// [small blind, big blind, big-blind ante]; 'B' is the break
const LEVELS = [[50, 100, 0], [75, 150, 0], [100, 200, 0], [150, 300, 300], [200, 400, 400], [300, 600, 600], 'B',
  [400, 800, 800], [600, 1200, 1200], [800, 1600, 1600], [1000, 2000, 2000], [1500, 3000, 3000], [2000, 4000, 4000],
  [3000, 6000, 6000], [4000, 8000, 8000], [6000, 12000, 12000], [8000, 16000, 16000], [10000, 20000, 20000], [15000, 30000, 30000]];

module.exports = function tour(io, { players, ev, inLounge, unseat, seatOK }) {
  const { best7, handName, cmp } = ev;
  const fmt = n => Number(n).toLocaleString('vi-VN');
  const S = { status: 'closed', reg: [], round: '', closesAt: 0, startAt: 0, t0: 0, E: [], tables: [], final: false, gather: false,
    results: [], last: null, note: '', doneAt: 0, codes: [] };

  // ---------- the clock ----------
  const vnNow = () => new Date(Date.now() + TZ_H * 3600e3);
  function nextOpen() {
    const v = vnNow(), base = Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()) - TZ_H * 3600e3;
    for (let d = 0; d < 2; d++) for (const h of HOURS) { const t = base + d * 86400e3 + h * 3600e3; if (t > Date.now()) return t; }
    return base + 86400e3 + HOURS[0] * 3600e3;
  }
  function windowNow() {   // the registration window we're in, if any: key + when it closes
    const v = vnNow(), h = v.getUTCHours(), base = Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()) - TZ_H * 3600e3;
    for (const H of HOURS) if (h >= H && h < H + 2) return { key: v.toISOString().slice(0, 10) + '@' + H, closes: base + (H + 2) * 3600e3, label: H + ':00' };
    return null;
  }
  function levelAt(now) {   // which level (or break) the tour is in, and when it ends
    let t = S.t0, li = 0;
    for (let i = 0; i < LEVELS.length; i++) {
      const len = LEVELS[i] === 'B' ? BREAK_MS : LEVEL_MS;
      if (now < t + len || i === LEVELS.length - 1) { const L = LEVELS[i]; if (L !== 'B') li++;
        const nxt = LEVELS.slice(i + 1).find(x => x !== 'B');
        return { brk: L === 'B', no: L === 'B' ? li : li, sb: L === 'B' ? 0 : L[0], bb: L === 'B' ? 0 : L[1], ante: L === 'B' ? 0 : L[2], ends: t + len, next: nxt || null, nextBreak: LEVELS[i + 1] === 'B' }; }
      if (LEVELS[i] !== 'B') li++;
      t += len;
    }
  }
  let blinds = { sb: 50, bb: 100, ante: 0 };

  // ---------- who's who: entrants are keyed by a token kept in the browser, so a reload keeps your seat ----------
  const byTk = tk => S.E.find(e => e.tk === tk);
  const entrantOf = id => { const p = players.get(id); return p && p.tk ? byTk(p.tk) : null; };
  const online = e => { const p = players.get(e.id); return !!p && p.tk === e.tk; };
  const seatId = e => 'U' + (e.t + 1) + (e.s + 1);
  const alive = () => S.E.filter(e => !e.out);

  // ---------- broadcast ----------
  let infoT = null;
  const info = () => { if (infoT) return; infoT = setTimeout(() => { infoT = null; io.emit('tt:info', infoView()); }, 250); };
  function infoView() {
    const now = Date.now(), L = S.status === 'running' ? levelAt(now) : null, a = alive();
    const chips = a.map(e => e.chips), tot = chips.reduce((x, y) => x + y, 0);
    return { status: S.status, cap: CAP, prize: PRIZE, hours: HOURS, regN: S.reg.length, reg: S.reg.map(r => r.n).slice(0, 40), round: S.round,
      closesIn: S.closesAt ? S.closesAt - now : 0, startIn: S.startAt ? S.startAt - now : 0, nextOpenIn: nextOpen() - now, note: S.note,
      level: L && { brk: L.brk, no: L.no, sb: L.sb, bb: L.bb, ante: L.ante, endsIn: L.ends - now, next: L.next, nextBreak: L.nextBreak },
      left: a.length, total: S.E.length, avg: a.length ? Math.round(tot / a.length) : 0, final: S.final,
      top: [...a].sort((x, y) => y.chips - x.chips).slice(0, 8).map(e => ({ n: e.n, c: e.chips, t: e.t })),
      tables: S.tables.map(T => T.seats.filter(Boolean).length),
      last: S.last && { n: S.last.n, at: S.last.at, total: S.last.total, top: S.last.top } };
  }
  function meView(id) {
    const p = players.get(id), e = p && p.tk ? byTk(p.tk) : null, r = p && p.tk ? S.reg.find(x => x.tk === p.tk) : null;
    return { reg: !!r, in: !!e, out: !!(e && e.out), place: e ? e.place : 0, seat: e && !e.out && e.t >= 0 ? seatId(e) : null, chips: e ? e.chips : 0 };
  }
  const me = id => io.to(id).emit('tt:me', meView(id));
  function view(T) {
    const showdown = T.phase === 'done' && T.winners && T.winners.showdown;
    return { t: T.i, final: T.i === FINAL, phase: T.phase, board: T.board, dealer: T.dealer, toAct: T.toAct, curBet: T.curBet, minRaise: T.minRaise,
      sb: T.sb, bb: T.bb, ante: T.ante, deadline: T.deadline ? T.deadline - Date.now() : 0, hand: T.hand, act: T.act, winners: T.winners,
      pot: T.seats.reduce((s, x) => s + (x ? x.total : 0), 0) + T.dead,
      seats: T.seats.map((x, i) => x && { i, id: x.id, n: x.n, chips: x.chips, bet: x.bet, folded: x.folded, allin: x.allin, in: x.inHand, away: !online(x),
        cards: x.inHand && x.cards.length ? (showdown && !x.folded ? x.cards : 2) : 0, best: showdown && !x.folded ? x.best : null }) };
  }
  const pushT = new Map();
  const push = T => { if (pushT.get(T.i)) return; pushT.set(T.i, setTimeout(() => { pushT.set(T.i, null); io.to('tt' + T.i).emit('tt:state', view(T)); }, 40)); };
  const say = (T, i, text) => { T.act = { i, text, seq: ++T.actSeq }; };

  // ---------- registration ----------
  function openReg(round, closes) {
    S.status = 'reg'; S.reg = []; S.round = round; S.closesAt = closes; S.startAt = 0; S.note = '';
    io.emit('tt:note', 'Tour 419 lượt ' + round + ' đã mở đăng ký ở phòng poker. Đủ ' + CAP + ' người là bắt đầu.'); info();
  }
  function cancel(why) {
    for (const r of S.reg) { const p = players.get(r.id); if (p) io.to(r.id).emit('tt:note', why); }
    S.status = 'closed'; S.reg = []; S.closesAt = S.startAt = 0; S.note = why; info();
    for (const p of players.values()) me(p.id);
  }
  function register(socket, cb) {
    const p = players.get(socket.id);
    if (!p) return cb({ error: 'Bạn chưa vào quán.' });
    if (!p.tk) return cb({ error: 'Tải lại trang rồi đăng ký lại giúp mình.' });
    if (S.status !== 'reg' && S.status !== 'countdown') return cb({ error: S.status === 'running' ? 'Tour đang diễn ra. Lượt sau mở lúc ' + nextLabel() + '.' : 'Chưa mở đăng ký. Lượt sau mở lúc ' + nextLabel() + '.' });
    if (!inLounge(p)) return cb({ error: 'Đăng ký ở phòng poker giúp mình.' });
    if (S.reg.some(r => r.tk === p.tk)) return cb({ ok: true });
    if (S.reg.length >= CAP) return cb({ error: 'Đã đủ ' + CAP + ' người.' });
    S.reg.push({ tk: p.tk, id: p.id, n: p.n, at: Date.now(), gone: 0 });
    if (S.reg.length >= CAP && S.status === 'reg') { S.status = 'countdown'; S.startAt = Date.now() + COUNTDOWN_MS; io.emit('tt:note', 'Tour 419 đã đủ ' + CAP + ' người · bắt đầu sau ' + Math.round(COUNTDOWN_MS / 1000) + ' giây.'); }
    info(); me(p.id); cb({ ok: true });
  }
  function unregister(socket, cb) {
    const p = players.get(socket.id); if (!p) return cb({ error: 'x' });
    const i = S.reg.findIndex(r => r.tk === p.tk); if (i < 0) return cb({ ok: true });
    if (S.status === 'running') return cb({ error: 'Tour đã bắt đầu.' });
    S.reg.splice(i, 1); if (S.status === 'countdown' && S.reg.length < CAP) { S.status = 'reg'; S.startAt = 0; }
    info(); me(p.id); cb({ ok: true });
  }
  const nextLabel = () => { const h = new Date(nextOpen() + TZ_H * 3600e3).getUTCHours(); return h + ':00'; };

  // ---------- start: draw for seats ----------
  function start() {
    const list = S.reg.slice(0, CAP);
    for (let i = list.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
    S.E = list.map(r => ({ tk: r.tk, id: r.id, n: r.n, chips: START_CHIPS, t: -1, s: -1, out: false, place: 0, bank: BANK_MS,
      bet: 0, total: 0, folded: false, allin: false, inHand: false, cards: [], acted: false, best: null, score: null, startChips: START_CHIPS }));
    S.tables = [...Array(QUAL + 1)].map((_, i) => ({ i, seats: Array(PER).fill(null), phase: 'idle', board: [], deck: [], dealer: -1, toAct: -1, curBet: 0, minRaise: 100,
      deadline: 0, turnAt: 0, hand: 0, nextAt: 0, winners: null, act: null, actSeq: 0, runout: 0, dead: 0, sb: 50, bb: 100, ante: 0, breaking: false }));
    const nT = Math.min(QUAL, Math.ceil(S.E.length / PER));
    S.E.forEach((e, k) => { const t = k % nT, s = Math.floor(k / nT); seat(e, t, s); });
    for (let t = 0; t < nT; t++) S.tables[t].dealer = crypto.randomInt(PER);
    S.status = 'running'; S.t0 = Date.now(); S.final = false; S.gather = false; S.reg = []; S.startAt = 0; S.closesAt = 0;
    io.emit('tt:note', 'Tour 419 bắt đầu! ' + S.E.length + ' người · 10.000 chip mỗi người · chúc may mắn.');
    for (const T of S.tables) { T.nextAt = Date.now() + 3000; push(T); }
    info();
  }
  function seat(e, t, s) {
    if (e.t >= 0 && S.tables[e.t].seats[e.s] === e) S.tables[e.t].seats[e.s] = null;
    const sock = io.sockets.sockets.get(e.id); if (sock) for (let k = 0; k <= QUAL; k++) sock.leave('tt' + k);
    e.t = t; e.s = s; S.tables[t].seats[s] = e;
    Object.assign(e, { bet: 0, total: 0, folded: false, allin: false, inHand: false, cards: [], acted: false, best: null });
    if (sock) { sock.join('tt' + t); }
    if (online(e)) { io.to(e.id).emit('tt:seat', { id: seatId(e), t, final: t === FINAL }); me(e.id); }
    push(S.tables[t]);
  }

  // ---------- a hand at one table ----------
  const N = PER;
  const occupied = T => T.seats.map((s, i) => s && !s.out ? i : -1).filter(i => i >= 0);
  const nextFrom = (T, i, ok) => { for (let k = 1; k <= N; k++) { const j = (i + k + N) % N; if (T.seats[j] && ok(T.seats[j], j)) return j; } return -1; };
  const canAct = s => s.inHand && !s.folded && !s.allin;
  const live = T => T.seats.filter(s => s && s.inHand && !s.folded);
  const betting = T => ['preflop', 'flop', 'turn', 'river'].includes(T.phase);
  function mayDeal(T) {
    if (S.status !== 'running' || S.gather || T.breaking) return false;
    const L = levelAt(Date.now()); if (L.brk) return false;
    if (T.i === FINAL ? !S.final : S.final) return false;
    return occupied(T).length >= 2;
  }
  function startHand(T) {
    const L = levelAt(Date.now()); T.sb = L.sb; T.bb = L.bb; T.ante = L.ante;
    T.hand++; T.phase = 'preflop'; T.board = []; T.winners = null; T.dead = 0;
    T.deck = []; for (const r of '23456789TJQKA') for (const s of 'shdc') T.deck.push(r + s);
    for (let i = T.deck.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [T.deck[i], T.deck[j]] = [T.deck[j], T.deck[i]]; }
    for (const s of T.seats) if (s) Object.assign(s, { bet: 0, total: 0, folded: false, allin: false, inHand: !s.out, cards: [], acted: false, best: null, score: null, startChips: s.chips });
    T.dealer = nextFrom(T, T.dealer < 0 ? N - 1 : T.dealer, s => s.inHand);
    const n = occupied(T).length;
    const sbI = n === 2 ? T.dealer : nextFrom(T, T.dealer, s => s.inHand), bbI = nextFrom(T, sbI, s => s.inHand);
    post(T, bbI, T.bb); post(T, sbI, T.sb);
    if (T.ante) { const s = T.seats[bbI], a = Math.min(T.ante, s.chips); s.chips -= a; T.dead += a; if (!s.chips) s.allin = true; }   // big blind first, then the ante
    T.curBet = T.bb; T.minRaise = T.bb;
    for (const s of T.seats) if (s && s.inHand) { s.cards = [T.deck.pop(), T.deck.pop()]; if (online(s)) io.to(s.id).emit('tt:hole', { t: T.i, hand: T.hand, cards: s.cards }); }
    say(T, -1, 'Ván ' + T.hand + ' · blind ' + fmt(T.sb) + '/' + fmt(T.bb) + (T.ante ? ' · ante ' + fmt(T.ante) : ''));
    T.toAct = nextFrom(T, bbI, canAct);
    if (T.toAct < 0 || !needsAction(T)) return endRound(T);
    turn(T);
  }
  function turn(T) { const s = T.seats[T.toAct]; T.turnAt = Date.now(); T.deadline = T.turnAt + TURN_MS + (s ? s.bank : 0); push(T); }
  function spendBank(T) { const s = T.seats[T.toAct]; if (!s) return; const over = Date.now() - T.turnAt - TURN_MS; if (over > 0) s.bank = Math.max(0, s.bank - over); }
  function post(T, i, amt) { const s = T.seats[i]; const a = Math.min(amt, s.chips); s.chips -= a; s.bet += a; s.total += a; if (!s.chips) s.allin = true; }
  function needsAction(T) {
    const actors = T.seats.filter(s => s && canAct(s));
    if (actors.some(s => s.bet < T.curBet)) return true;
    return actors.length >= 2 && actors.some(s => !s.acted);
  }
  function act(socket, d) {
    const e = entrantOf(socket.id); if (!e || e.out || e.t < 0) return;
    const T = S.tables[e.t]; if (!betting(T) || T.runout) return;
    const i = T.toAct, s = T.seats[i]; if (s !== e) return;
    const a = d?.a, owe = T.curBet - s.bet;
    if (a === 'fold') { s.folded = true; say(T, i, 'Bỏ bài'); }
    else if (a === 'check') { if (owe > 0) return; say(T, i, 'Xem bài'); }
    else if (a === 'call') { if (owe <= 0) return; const c = Math.min(owe, s.chips); s.chips -= c; s.bet += c; s.total += c; if (!s.chips) s.allin = true; say(T, i, s.allin ? 'All-in ' + fmt(s.bet) : 'Theo ' + fmt(c)); }
    else if (a === 'raise') {
      const max = s.bet + s.chips; let to = Math.floor(Number(d?.to) || 0); if (to > max) to = max;
      const full = T.curBet + T.minRaise;
      if (to < full && to < max) return;
      if (to <= T.curBet) return;
      const c = to - s.bet; s.chips -= c; s.bet = to; s.total += c; if (!s.chips) s.allin = true;
      if (to - T.curBet >= T.minRaise) T.minRaise = to - T.curBet;
      const wasBet = T.curBet === 0; T.curBet = to;
      for (const o of T.seats) if (o && o !== s) o.acted = false;
      say(T, i, s.allin ? 'All-in ' + fmt(to) : (wasBet ? 'Cược ' : 'Tố lên ') + fmt(to));
    } else return;
    spendBank(T); s.acted = true; advance(T);
  }
  function advance(T) {
    if (live(T).length === 1) return finish(T);
    if (!needsAction(T)) return endRound(T);
    const j = nextFrom(T, T.toAct, o => canAct(o) && (!o.acted || o.bet < T.curBet));
    if (j < 0) return endRound(T);
    T.toAct = j; turn(T);
  }
  function endRound(T) {
    for (const s of T.seats) if (s) { s.bet = 0; s.acted = false; }
    T.curBet = 0; T.minRaise = T.bb; T.toAct = -1;
    if (live(T).length === 1) return finish(T);
    if (T.phase === 'river') return showdown(T);
    T.phase = T.phase === 'preflop' ? 'flop' : T.phase === 'flop' ? 'turn' : 'river';
    T.deck.pop(); T.board.push(...(T.phase === 'flop' ? [T.deck.pop(), T.deck.pop(), T.deck.pop()] : [T.deck.pop()]));
    if (T.seats.filter(s => s && canAct(s)).length < 2) { T.runout = 1; T.deadline = 0; push(T); setTimeout(() => { T.runout = 0; endRound(T); }, 1400 / Math.min(CLOCK, 20)); return; }
    T.toAct = nextFrom(T, T.dealer, canAct); turn(T);
  }
  function finish(T) {
    const w = live(T)[0], wi = T.seats.indexOf(w), pot = T.seats.reduce((s, x) => s + (x ? x.total : 0), 0) + T.dead;
    w.chips += pot; for (const s of T.seats) if (s) { s.total = 0; s.bet = 0; } T.dead = 0;
    T.winners = { showdown: false, list: [{ i: wi, n: w.n, amount: pot, hand: null }] };
    say(T, wi, 'Ăn ' + fmt(pot)); done(T, NEXT_MS);
  }
  function showdown(T) {
    const contenders = live(T);
    for (const s of contenders) s.best = handName(s.score = best7([...s.cards, ...T.board]));
    const levels = [...new Set(T.seats.filter(s => s && s.total > 0).map(s => s.total))].sort((a, b) => a - b);
    const won = new Map(); let prev = 0, dead = T.dead;
    for (const lv of levels) {
      let amount = dead; dead = 0;                                   // the ante is dead money in the main pot
      for (const s of T.seats) if (s) amount += Math.max(0, Math.min(s.total, lv) - prev);
      const elig = contenders.filter(s => s.total >= lv); prev = lv;
      if (!amount) continue;
      if (!elig.length) { const back = T.seats.find(s => s && s.total >= lv); if (back) won.set(back, (won.get(back) || 0) + amount); continue; }
      let best = null; for (const s of elig) if (!best || cmp(s.score, best) > 0) best = s.score;
      const winners = elig.filter(s => cmp(s.score, best) === 0).sort((a, b) => ((T.seats.indexOf(a) - T.dealer + N) % N) - ((T.seats.indexOf(b) - T.dealer + N) % N));
      const share = Math.floor(amount / winners.length); let rest = amount - share * winners.length;
      for (const w of winners) { won.set(w, (won.get(w) || 0) + share + (rest > 0 ? 1 : 0)); rest--; }
    }
    if (dead) { const w = contenders[0]; won.set(w, (won.get(w) || 0) + dead); }   // nobody put in more than the ante
    const list = [];
    for (const [s, amt] of won) { s.chips += amt; list.push({ i: T.seats.indexOf(s), n: s.n, amount: amt, hand: s.best }); }
    for (const s of T.seats) if (s) { s.total = 0; s.bet = 0; } T.dead = 0;
    list.sort((a, b) => b.amount - a.amount);
    T.winners = { showdown: true, list };
    if (list[0]) say(T, list[0].i, 'Ăn ' + fmt(list[0].amount) + (list[0].hand ? ' · ' + list[0].hand : ''));
    done(T, SHOW_MS);
  }
  function done(T, ms) { T.phase = 'done'; T.toAct = -1; T.deadline = 0; T.nextAt = Date.now() + ms; T.settled = false; push(T); }

  // ---------- between hands: bust-outs, breaking and balancing tables, the final table ----------
  function settle(T) {
    if (T.settled) return; T.settled = true;
    const busted = T.seats.filter(s => s && !s.out && s.chips <= 0).sort((a, b) => b.startChips - a.startChips);
    const before = alive().length;
    busted.forEach((e, k) => {
      e.out = true; e.place = before - busted.length + 1 + k;   // a bigger stack at the start of the hand finishes higher (TDA)
      T.seats[e.s] = null; unseat(e.id);
      io.to(e.id).emit('tt:out', { place: e.place, of: S.E.length });
      const sock = io.sockets.sockets.get(e.id); if (sock) sock.leave('tt' + T.i);
      io.emit('tt:note', e.n + ' dừng bước ở hạng ' + e.place + '/' + S.E.length + '.');
      me(e.id);
    });
    if (alive().length <= 1) return finishTour();
    director();
  }
  function idle(T) { return T.phase === 'idle' || (T.phase === 'done' && T.settled); }
  function director() {
    if (S.status !== 'running') return;
    const a = alive();
    if (!S.final && a.length <= PER) {                                 // the last six: gather at the final table
      S.gather = true;
      if (!S.tables.slice(0, QUAL).every(idle)) return;
      const list = [...a]; for (let i = list.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
      for (const T of S.tables.slice(0, QUAL)) { T.seats = Array(PER).fill(null); T.phase = 'idle'; push(T); }
      list.forEach((e, k) => { e.t = -1; seat(e, FINAL, k); });
      S.tables[FINAL].dealer = crypto.randomInt(PER); S.final = true; S.gather = false; S.tables[FINAL].nextAt = Date.now() + 5000;
      io.emit('tt:note', 'FINAL TABLE · ' + list.length + ' người cuối cùng: ' + list.map(e => e.n).join(', ') + '.');
      info(); return;
    }
    if (S.final) return;
    const act = S.tables.slice(0, QUAL).filter(T => occupied(T).length > 0);
    const target = Math.ceil(a.length / PER);
    if (act.length > target) {                                         // break the shortest table once it's between hands
      const T = [...act].sort((x, y) => occupied(x).length - occupied(y).length || y.i - x.i)[0];
      T.breaking = true;
      if (!idle(T)) return;
      for (const e of T.seats.filter(Boolean)) {
        const dest = act.filter(D => D !== T).sort((x, y) => occupied(x).length - occupied(y).length)[0];
        const s = dest.seats.findIndex(x => !x); if (s < 0) continue;
        seat(e, dest.i, s); io.to(e.id).emit('tt:note', 'Bàn ' + (T.i + 1) + ' giải tán · bạn chuyển sang bàn ' + (dest.i + 1) + '.');
      }
      T.seats = Array(PER).fill(null); T.breaking = false; T.phase = 'idle'; push(T); info();
      io.emit('tt:note', 'Còn ' + a.length + ' người · gộp còn ' + target + ' bàn.');
      return;
    }
    // balance: no table more than one player bigger than another; move from the big table when it's between hands
    for (let guard = 0; guard < 6; guard++) {
      const live2 = S.tables.slice(0, QUAL).filter(T => occupied(T).length > 0).sort((x, y) => occupied(y).length - occupied(x).length);
      if (live2.length < 2) break;
      const big = live2[0], small = live2[live2.length - 1];
      if (occupied(big).length - occupied(small).length < 2 || !idle(big)) break;
      const cand = big.seats.filter(Boolean); const e = cand[crypto.randomInt(cand.length)];
      const s = small.seats.findIndex(x => !x); if (s < 0) break;
      seat(e, small.i, s); io.to(e.id).emit('tt:note', 'Cân bàn · bạn chuyển sang bàn ' + (small.i + 1) + '.');
    }
  }
  function finishTour() {
    const a = alive(); const w = a[0];
    if (w) { w.place = 1; w.out = false; }
    const code = w ? [...Array(6)].map(() => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join('') : null;
    const res = { at: Date.now(), round: S.round, total: S.E.length, n: w ? w.n : '', code,
      top: [...S.E].sort((x, y) => x.place - y.place).slice(0, 6).map(e => ({ n: e.n, place: e.place })) };
    S.last = res; S.results.unshift(res); S.results = S.results.slice(0, 20);
    if (w) { if (online(w)) io.to(w.id).emit('tt:win', { code, prize: PRIZE, total: S.E.length }); io.emit('tt:note', '🏆 ' + w.n + ' vô địch Tour 419 lượt ' + S.round + '!'); console.log('[tour] winner', w.n, 'code', code, 'chips', w.chips, 'of', S.E.length * START_CHIPS); }
    for (const T of S.tables) { for (const e of T.seats) if (e) { unseat(e.id); const sock = io.sockets.sockets.get(e.id); if (sock) sock.leave('tt' + T.i); } T.seats = Array(PER).fill(null); T.phase = 'idle'; push(T); }
    S.status = 'done'; S.doneAt = Date.now(); S.final = false; info();
    for (const e of S.E) if (online(e)) me(e.id);
  }

  // ---------- timers ----------
  setInterval(() => {
    const now = Date.now();
    // registration windows
    const W = windowNow();
    if ((S.status === 'closed' || (S.status === 'done' && now - S.doneAt > 60e3)) && W && S.roundKey !== W.key) { S.roundKey = W.key; openReg(W.label, W.closes); }
    if (S.status === 'reg' && S.closesAt && now > S.closesAt) cancel('Lượt ' + S.round + ' đã hủy vì chưa đủ ' + CAP + ' người. Hẹn lượt sau lúc ' + nextLabel() + '.');
    if (S.status === 'countdown' && now >= S.startAt) start();
    if (S.status === 'done' && now - S.doneAt > 10 * 60e3) { S.status = 'closed'; S.E = []; S.tables = []; info(); }
    if (S.status !== 'running') return;
    const L = levelAt(now);
    if (L.no !== blinds.no || L.brk !== blinds.brk) { blinds = L; io.emit('tt:note', L.brk ? 'Nghỉ giải lao 5 phút · các bàn dừng sau ván đang chơi.' : 'Level ' + L.no + ' · blind ' + fmt(L.sb) + '/' + fmt(L.bb) + (L.ante ? ' · ante ' + fmt(L.ante) : '') + ' (áp dụng từ ván sau).'); info(); }
    for (const T of S.tables) {
      if (betting(T) && !T.runout && T.toAct >= 0) {
        const s = T.seats[T.toAct];
        const away = s && (!online(s) || (players.get(s.id) || {}).seat !== seatId(s));
        if (!s || now > T.deadline || (away && now > T.turnAt + AWAY_MS)) {
          if (s) { spendBank(T); if (T.curBet - s.bet <= 0) say(T, T.toAct, 'Xem bài (hết giờ)'); else { s.folded = true; say(T, T.toAct, 'Bỏ bài (hết giờ)'); } s.acted = true; }
          advance(T);
        }
      }
      if (T.phase === 'done' && now >= T.nextAt) settle(T);
      if (idle(T) && now >= T.nextAt) { if (mayDeal(T)) startHand(T); else if (T.phase === 'done') { T.phase = 'idle'; T.winners = null; T.board = []; push(T); } }
    }
    director();
    if (now % 1000 < 500) info();
  }, 500);

  // ---------- sockets ----------
  function connection(socket) {
    setTimeout(() => { socket.emit('tt:info', infoView()); }, 120);
    socket.on('tt:reg', (_, cb) => register(socket, typeof cb === 'function' ? cb : () => {}));
    socket.on('tt:unreg', (_, cb) => unregister(socket, typeof cb === 'function' ? cb : () => {}));
    socket.on('tt:act', d => act(socket, d));
    socket.on('tt:mine', () => {
      const e = entrantOf(socket.id); if (!e || e.out || e.t < 0) return;
      const T = S.tables[e.t]; socket.emit('tt:state', view(T));
      if (e.inHand && e.cards.length) socket.emit('tt:hole', { t: T.i, hand: T.hand, cards: e.cards });
    });
    // the owner can open a round by hand (events, tests) or call one off
    socket.on('tt:own', (d, cb) => {
      cb = typeof cb === 'function' ? cb : () => {};
      const p = players.get(socket.id); if (!p || p.role !== 'owner') return cb({ error: 'Chỉ chủ quán.' });
      if (d?.a === 'open') { if (S.status !== 'closed' && S.status !== 'done') return cb({ error: 'Đang có lượt khác.' }); openReg('đặc biệt', Date.now() + REG_MS); return cb({ ok: true }); }
      if (d?.a === 'cancel') { if (S.status === 'running') return cb({ error: 'Tour đang chạy, không hủy giữa chừng.' }); cancel('Chủ quán đã hủy lượt này.'); return cb({ ok: true }); }
      if (d?.a === 'results') return cb({ ok: true, results: S.results });
      cb({ error: 'x' });
    });
  }
  // someone (re)joins: if they hold a seat or a registration under their token, it follows them to the new socket
  function joined(p) {
    if (!p.tk) return;
    const r = S.reg.find(x => x.tk === p.tk); if (r) { r.id = p.id; r.gone = 0; }
    const e = byTk(p.tk);
    if (e) { const old = e.id; e.id = p.id;
      if (!e.out && e.t >= 0) { const sock = io.sockets.sockets.get(p.id); if (sock) sock.join('tt' + e.t); setTimeout(() => { io.to(p.id).emit('tt:seat', { id: seatId(e), t: e.t, final: e.t === FINAL }); me(p.id); }, 600); }
      void old; }
    setTimeout(() => me(p.id), 300);
  }
  function leave(id) {
    const r = S.reg.find(x => x.id === id); if (!r) return;
    r.gone = Date.now();
    setTimeout(() => {     // 90 s to come back (a reload); otherwise the place goes to the next person
      const i = S.reg.indexOf(r); if (i < 0 || !r.gone || players.has(r.id)) return;
      if (S.status !== 'reg' && S.status !== 'countdown') return;
      S.reg.splice(i, 1); if (S.status === 'countdown' && S.reg.length < CAP) { S.status = 'reg'; S.startAt = 0; io.emit('tt:note', 'Có người rời đi · tour chờ thêm người.'); }
      info();
    }, 90e3);
  }
  const seatAllowed = (p, id) => { const e = p && p.tk ? byTk(p.tk) : null; return !!(e && !e.out && e.t >= 0 && seatId(e) === id && S.status === 'running'); };
  return { connection, joined, leave, seatAllowed, _S: S, _levels: LEVELS };
};
