// 419 Saigon 3D: the card room. Texas Hold'em No-Limit for up to 9 players, dealt by the server.
// Play chips only: everyone sits down with 10,000 chips that are worth nothing outside the game.
const crypto = require('crypto');

const N = 9, SB = 50, BB = 100, BUYIN = 10000, TURN_MS = 30000, NEXT_MS = 5000, SHOW_MS = 8000;
const RANKS = '23456789TJQKA', SUITS = 'shdc';
const HAND_NAMES = ['Mậu thầu', 'Một đôi', 'Thú', 'Sám cô', 'Sảnh', 'Thùng', 'Cù lũ', 'Tứ quý', 'Thùng phá sảnh'];

// ---------- hand evaluation: best 5 of 7, compared as arrays ----------
function eval5(cs) {
  const r = cs.map(c => RANKS.indexOf(c[0]) + 2).sort((a, b) => b - a), s = cs.map(c => c[1]);
  const flush = s.every(x => x === s[0]);
  const cnt = {}; for (const x of r) cnt[x] = (cnt[x] || 0) + 1;
  const groups = Object.entries(cnt).map(([v, c]) => [c, +v]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const uniq = [...new Set(r)];
  let straight = 0;
  if (uniq.length === 5) { if (uniq[0] - uniq[4] === 4) straight = uniq[0]; else if (uniq.join() === '14,5,4,3,2') straight = 5; }
  if (straight && flush) return [8, straight];
  if (groups[0][0] === 4) return [7, groups[0][1], groups[1][1]];
  if (groups[0][0] === 3 && groups[1][0] === 2) return [6, groups[0][1], groups[1][1]];
  if (flush) return [5, ...r];
  if (straight) return [4, straight];
  if (groups[0][0] === 3) return [3, groups[0][1], ...groups.slice(1).map(g => g[1])];
  if (groups[0][0] === 2 && groups[1][0] === 2) return [2, groups[0][1], groups[1][1], groups[2][1]];
  if (groups[0][0] === 2) return [1, groups[0][1], ...groups.slice(1).map(g => g[1])];
  return [0, ...r];
}
const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
function best7(cards) {
  let best = null;
  for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
    const five = cards.filter((_, i) => i !== a && i !== b), sc = eval5(five);
    if (!best || cmp(sc, best) > 0) best = sc;
  }
  return best;
}
const handName = sc => sc[0] === 8 && sc[1] === 14 ? 'Thùng phá sảnh lớn' : HAND_NAMES[sc[0]];

module.exports = function poker(io, { players, clean, inPoker }) {
  const bank = new Map();                // socket id -> chips kept while away from the table
  const T = { seats: Array(N).fill(null), phase: 'idle', board: [], deck: [], dealer: -1, toAct: -1, curBet: 0, minRaise: BB,
    deadline: 0, hand: 0, nextAt: 0, winners: null, act: null, actSeq: 0, runout: 0 };
  const fmt = n => n.toLocaleString('vi-VN');

  // ---------- broadcast ----------
  function view() {
    const showdown = T.phase === 'done' && T.winners && T.winners.showdown;
    return {
      phase: T.phase, board: T.board, dealer: T.dealer, toAct: T.toAct, curBet: T.curBet, minRaise: T.minRaise, bb: BB, sb: SB,
      deadline: T.deadline ? T.deadline - Date.now() : 0, hand: T.hand, act: T.act, winners: T.winners,
      pot: T.seats.reduce((s, x) => s + (x ? x.total : 0), 0) + (T.potCarry || 0),
      seats: T.seats.map((x, i) => x && { i, id: x.id, n: x.n, chips: x.chips, bet: x.bet, folded: x.folded, allin: x.allin, in: x.inHand,
        cards: x.inHand && x.cards.length ? (showdown && !x.folded ? x.cards : 2) : 0, best: showdown && !x.folded ? x.best : null }),
    };
  }
  let pushT = null;
  const push = () => { if (pushT) return; pushT = setTimeout(() => { pushT = null; io.emit('pk:state', view()); }, 30); };
  const say = (i, text) => { T.act = { i, text, seq: ++T.actSeq }; };

  // ---------- seats follow the chairs people sit on (K1–K9) ----------
  function sync() {
    for (let i = 0; i < N; i++) {
      const s = T.seats[i]; if (!s) continue;
      const p = players.get(s.id);
      if (!p || p.seat !== 'K' + (i + 1)) {                  // stood up or left: folds, keeps what's left for next time
        if (s.inHand && !s.folded) { s.folded = true; say(i, 'Rời bàn'); }
        bank.set(s.id, s.chips);
        if (s.inHand && T.phase !== 'idle' && T.phase !== 'done') { s.gone = true; if (T.toAct === i) advance(); }
        else T.seats[i] = null;
      }
    }
    addSeated(); push(); maybeStart();
  }
  function addSeated() {
    for (const p of players.values()) {
      const m = /^K([1-9])$/.exec(p.seat || ''); if (!m) continue;
      const i = +m[1] - 1; if (T.seats[i]) continue;          // taken, or still holding a folded player's chips until the hand ends
      const chips = bank.has(p.id) ? bank.get(p.id) : BUYIN; bank.delete(p.id);
      T.seats[i] = { id: p.id, n: p.n, chips, bet: 0, total: 0, folded: false, allin: false, inHand: false, cards: [], acted: false };
    }
  }
  const occupied = () => T.seats.map((s, i) => s && !s.gone ? i : -1).filter(i => i >= 0);
  const nextFrom = (i, ok) => { for (let k = 1; k <= N; k++) { const j = (i + k) % N; if (T.seats[j] && ok(T.seats[j], j)) return j; } return -1; };
  const canAct = s => s.inHand && !s.folded && !s.allin && !s.gone;

  // ---------- a hand ----------
  function maybeStart() {
    if ((T.phase !== 'idle' && T.phase !== 'done') || Date.now() < T.nextAt) return;
    for (let i = 0; i < N; i++) if (T.seats[i] && T.seats[i].gone) T.seats[i] = null;
    addSeated();
    const ready = occupied().filter(i => { const s = T.seats[i]; if (s.chips < BB) { s.chips = BUYIN; say(i, 'Nạp lại ' + fmt(BUYIN) + ' chip'); } return true; });
    if (ready.length < 2) { if (T.phase === 'done') { T.phase = 'idle'; T.winners = null; T.board = []; for (const s of T.seats) if (s) { s.inHand = false; s.cards = []; s.total = s.bet = 0; } push(); } return; }
    startHand();
  }
  function startHand() {
    T.hand++; T.phase = 'preflop'; T.board = []; T.winners = null; T.potCarry = 0;
    T.deck = []; for (const r of RANKS) for (const s of SUITS) T.deck.push(r + s);
    for (let i = T.deck.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [T.deck[i], T.deck[j]] = [T.deck[j], T.deck[i]]; }
    for (const s of T.seats) if (s) Object.assign(s, { bet: 0, total: 0, folded: false, allin: false, inHand: !s.gone, cards: [], acted: false, best: null });
    T.dealer = nextFrom(T.dealer < 0 ? N - 1 : T.dealer, s => s.inHand);
    const n = occupied().length;
    const sbI = n === 2 ? T.dealer : nextFrom(T.dealer, s => s.inHand), bbI = nextFrom(sbI, s => s.inHand);
    post(sbI, SB); post(bbI, BB);
    T.curBet = BB; T.minRaise = BB;
    for (const s of T.seats) if (s && s.inHand) { s.cards = [T.deck.pop(), T.deck.pop()]; io.to(s.id).emit('pk:hole', { hand: T.hand, cards: s.cards }); }
    T.toAct = nextFrom(bbI, canAct); say(-1, 'Ván ' + T.hand + ' · chia bài');
    if (T.toAct < 0 || !needsAction()) return endRound();
    T.deadline = Date.now() + TURN_MS; push();
  }
  function post(i, amt) { const s = T.seats[i]; const a = Math.min(amt, s.chips); s.chips -= a; s.bet += a; s.total += a; if (!s.chips) s.allin = true; }
  const live = () => T.seats.filter(s => s && s.inHand && !s.folded);
  function needsAction() {
    const actors = T.seats.filter(s => s && canAct(s));
    if (actors.some(s => s.bet < T.curBet)) return true;              // someone still has to call or fold
    return actors.length >= 2 && actors.some(s => !s.acted);          // or hasn't had their say yet (big blind's option included)
  }

  function act(sock, d) {
    if (!['preflop', 'flop', 'turn', 'river'].includes(T.phase) || T.runout) return;
    const i = T.toAct, s = T.seats[i]; if (!s || s.id !== sock.id) return;
    const a = d?.a, owe = T.curBet - s.bet;
    if (a === 'fold') { s.folded = true; say(i, 'Bỏ bài'); }
    else if (a === 'check') { if (owe > 0) return; say(i, 'Xem bài'); }
    else if (a === 'call') { if (owe <= 0) return; const c = Math.min(owe, s.chips); s.chips -= c; s.bet += c; s.total += c; if (!s.chips) s.allin = true; say(i, s.allin ? 'All-in ' + fmt(s.bet) : 'Theo ' + fmt(c)); }
    else if (a === 'raise') {
      const max = s.bet + s.chips; let to = Math.floor(Number(d?.to) || 0); if (to > max) to = max;
      const full = T.curBet + T.minRaise;
      if (to < full && to < max) return;                      // too small, unless it's everything
      if (to <= T.curBet) return;
      const c = to - s.bet; s.chips -= c; s.bet = to; s.total += c; if (!s.chips) s.allin = true;
      if (to - T.curBet >= T.minRaise) T.minRaise = to - T.curBet;
      const wasBet = T.curBet === 0; T.curBet = to;
      for (const o of T.seats) if (o && o !== s) o.acted = false;
      say(i, s.allin ? 'All-in ' + fmt(to) : (wasBet ? 'Cược ' : 'Tố lên ') + fmt(to));
    } else return;
    s.acted = true; advance();
  }
  function advance() {
    if (live().length === 1) return finish();
    if (!needsAction()) return endRound();
    const j = nextFrom(T.toAct, o => canAct(o) && (!o.acted || o.bet < T.curBet));
    if (j < 0) return endRound();
    T.toAct = j; T.deadline = Date.now() + TURN_MS; push();
  }
  function endRound() {
    for (const s of T.seats) if (s) { s.bet = 0; s.acted = false; }
    T.curBet = 0; T.minRaise = BB; T.toAct = -1;
    if (live().length === 1) return finish();
    if (T.phase === 'river') return showdown();
    T.phase = T.phase === 'preflop' ? 'flop' : T.phase === 'flop' ? 'turn' : 'river';
    T.deck.pop(); T.board.push(...(T.phase === 'flop' ? [T.deck.pop(), T.deck.pop(), T.deck.pop()] : [T.deck.pop()]));
    const actors = T.seats.filter(s => s && canAct(s)).length;
    if (actors < 2) { T.runout = 1; T.deadline = 0; push(); setTimeout(() => { T.runout = 0; endRound(); }, 1400); return; }   // everyone's all-in: run the board out
    T.toAct = nextFrom(T.dealer, canAct); T.deadline = Date.now() + TURN_MS; push();
  }
  function finish() {   // everyone else folded
    const w = live()[0], wi = T.seats.indexOf(w), pot = T.seats.reduce((s, x) => s + (x ? x.total : 0), 0);
    w.chips += pot; for (const s of T.seats) if (s) { s.total = 0; s.bet = 0; }
    T.winners = { showdown: false, list: [{ i: wi, n: w.n, amount: pot, hand: null }] };
    say(wi, 'Ăn ' + fmt(pot)); done(NEXT_MS);
  }
  function showdown() {
    const contenders = live();
    for (const s of contenders) { s.best = handName(s.score = best7([...s.cards, ...T.board])); }
    const levels = [...new Set(T.seats.filter(s => s && s.total > 0).map(s => s.total))].sort((a, b) => a - b);
    const won = new Map(); let prev = 0;
    for (const lv of levels) {
      let amount = 0; for (const s of T.seats) if (s) amount += Math.max(0, Math.min(s.total, lv) - prev);
      const elig = contenders.filter(s => s.total >= lv); prev = lv;
      if (!amount) continue;
      if (!elig.length) { const back = T.seats.find(s => s && s.total >= lv); if (back) won.set(back, (won.get(back) || 0) + amount); continue; }   // uncalled chips go back
      let best = null; for (const s of elig) if (!best || cmp(s.score, best) > 0) best = s.score;
      const winners = elig.filter(s => cmp(s.score, best) === 0).sort((a, b) => ((T.seats.indexOf(a) - T.dealer + N) % N) - ((T.seats.indexOf(b) - T.dealer + N) % N));
      const share = Math.floor(amount / winners.length); let rest = amount - share * winners.length;
      for (const w of winners) { won.set(w, (won.get(w) || 0) + share + (rest > 0 ? 1 : 0)); rest--; }
    }
    const list = [];
    for (const [s, amt] of won) { s.chips += amt; list.push({ i: T.seats.indexOf(s), n: s.n, amount: amt, hand: s.best }); }
    for (const s of T.seats) if (s) { s.total = 0; s.bet = 0; }
    list.sort((a, b) => b.amount - a.amount);
    T.winners = { showdown: true, list };
    if (list[0]) say(list[0].i, 'Ăn ' + fmt(list[0].amount) + (list[0].hand ? ' · ' + list[0].hand : ''));
    done(SHOW_MS);
  }
  function done(ms) { T.phase = 'done'; T.toAct = -1; T.deadline = 0; T.nextAt = Date.now() + ms; push(); }

  // timers: a slow player checks if they can, otherwise folds; the next hand starts by itself
  setInterval(() => {
    const now = Date.now();
    if (['preflop', 'flop', 'turn', 'river'].includes(T.phase) && !T.runout && T.toAct >= 0) {
      const s = T.seats[T.toAct];
      if (!s || s.gone || !players.has(s.id) || now > T.deadline) {
        if (s) { if (T.curBet - s.bet <= 0 && !s.gone) say(T.toAct, 'Xem bài (hết giờ)'); else { s.folded = true; say(T.toAct, 'Bỏ bài (hết giờ)'); } s.acted = true; }
        advance();
      }
    }
    if ((T.phase === 'done' || T.phase === 'idle') && now >= T.nextAt) maybeStart();
  }, 500);

  function connection(socket) {
    setTimeout(() => socket.emit('pk:state', view()), 80);
    socket.on('pk:act', d => act(socket, d));
    socket.on('pk:mine', () => { const s = T.seats.find(x => x && x.id === socket.id); if (s && s.inHand && s.cards.length) socket.emit('pk:hole', { hand: T.hand, cards: s.cards }); });
  }
  function leave(id) { bank.delete(id); }
  return { connection, sync, leave, _t: T, _eval: { best7, handName, cmp } };
};
