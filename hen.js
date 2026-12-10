// 419 Saigon 3D: Bảng Hẹn trước cửa quán. Khách để lại lời hẹn (giờ, chỗ, lời nhắn), người khác bấm "Tôi vào".
// Người được nhận ra bằng mã máy (tk, lưu trong trình duyệt), nên tắt máy mở lại vẫn là mình.
// Lưu vào file JSON (DATA_DIR, mặc định ./data). Render gói miễn phí xóa file khi khởi động lại: gắn ổ đĩa rồi đặt DATA_DIR để giữ lâu dài.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const PLACES = ['Quầy bar', 'Khu DJ', 'Ngoài hẻm', 'Đường Nguyễn Công Trứ', 'Phòng poker', 'Phòng Tiến Lên', 'Karaoke', 'Khu vườn', 'Hồ bơi', 'Phòng game'];
const MAX = 40, PER = 3, KEEP_MS = 2 * 3600e3, AHEAD_MS = 7 * 864e5, REMIND_MS = 10 * 60e3;

module.exports = function hen(io, { players, clean, isOwner }) {
  const dir = process.env.DATA_DIR || path.join(__dirname, 'data'), file = path.join(dir, 'hen.json');
  let list = [];
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')).filter(h => h && h.id && h.t); } catch (e) {}
  let saveT = null;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(list)); fs.renameSync(file + '.tmp', file); } catch (e) { console.warn('[hen] save', e.message); } }, 400); };

  const me = s => players.get(s.id);
  const who = p => p && (p.tk || 'id:' + p.id);
  // what everyone sees: no device tokens, only names and whether "you" are in it
  const view = (h, k) => ({ id: h.id, t: h.t, place: h.place, note: h.note, by: h.by, n: h.going.length, names: h.going.slice(0, 8).map(g => g.n),
    mine: !!k && h.owner === k, in: !!k && h.going.some(g => g.k === k) });
  const prune = () => { const now = Date.now(), n = list.length; list = list.filter(h => h.t + KEEP_MS > now); if (list.length !== n) save(); };
  const sorted = () => { prune(); return list.sort((a, b) => a.t - b.t); };
  function sendTo(sock) { const k = who(me(sock)); sock.emit('hen:list', { now: Date.now(), places: PLACES, list: sorted().map(h => view(h, k)) }); }
  let bt = null;
  const broadcast = () => { clearTimeout(bt); bt = setTimeout(() => { for (const [id, s] of io.of('/').sockets) if (players.has(id)) sendTo(s); }, 60); };

  // reminders: 10 minutes before to whoever joined and is online; at the time, to everyone online
  setInterval(() => {
    const now = Date.now(); let changed = false;
    for (const h of list) {
      if (!h.r1 && h.t - REMIND_MS <= now && h.t > now) { h.r1 = 1; changed = true;
        for (const p of players.values()) if (h.going.some(g => g.k === who(p))) io.to(p.id).emit('hen:ping', { kind: 'soon', ...view(h, who(p)) }); }
      if (!h.r2 && h.t <= now && h.t + 30 * 60e3 > now) { h.r2 = 1; changed = true;
        for (const p of players.values()) io.to(p.id).emit('hen:ping', { kind: 'now', ...view(h, who(p)) }); }
    }
    if (changed) save();
    const n = list.length; prune(); if (list.length !== n) broadcast();
  }, 15e3).unref?.();

  function connection(socket) {
    setTimeout(() => sendTo(socket), 120);
    socket.on('hen:list', () => sendTo(socket));
    socket.on('hen:add', (d, cb) => {
      cb = typeof cb === 'function' ? cb : () => {};
      const p = me(socket); if (!p) return cb({ error: 'Bạn chưa vào quán.' });
      const k = who(p), t = Math.round(+d?.t / 60e3) * 60e3, place = PLACES.includes(d?.place) ? d.place : null, note = clean(d?.note, 80);
      if (!place) return cb({ error: 'Chọn chỗ hẹn.' });
      if (!Number.isFinite(t) || t < Date.now() - 5 * 60e3 || t > Date.now() + AHEAD_MS) return cb({ error: 'Giờ hẹn phải trong 7 ngày tới.' });
      prune();
      if (list.filter(h => h.owner === k).length >= PER) return cb({ error: 'Mỗi người giữ tối đa ' + PER + ' lời hẹn. Gỡ bớt cái cũ nhé.' });
      if (list.length >= MAX) return cb({ error: 'Bảng đã kín, thử lại sau.' });
      const h = { id: crypto.randomBytes(5).toString('hex'), t, place, note, by: p.n, owner: k, going: [{ k, n: p.n }], at: Date.now() };
      list.push(h); save(); broadcast(); cb({ ok: true, id: h.id });
      io.emit('hen:new', { by: p.n, place, t });
    });
    socket.on('hen:go', (id, cb) => {
      cb = typeof cb === 'function' ? cb : () => {};
      const p = me(socket), h = list.find(x => x.id === id); if (!p || !h) return cb({ error: 'Lời hẹn không còn.' });
      const k = who(p), i = h.going.findIndex(g => g.k === k);
      if (i >= 0) { if (h.owner === k) return cb({ error: 'Bạn là người hẹn.' }); h.going.splice(i, 1); }
      else { if (h.going.length >= 50) return cb({ error: 'Đã đủ người.' }); h.going.push({ k, n: p.n }); }
      save(); broadcast(); cb({ ok: true, in: i < 0 });
    });
    socket.on('hen:del', (id, cb) => {
      cb = typeof cb === 'function' ? cb : () => {};
      const p = me(socket), h = list.find(x => x.id === id); if (!p || !h) return cb({ error: 'Lời hẹn không còn.' });
      if (h.owner !== who(p) && !isOwner(socket)) return cb({ error: 'Chỉ người hẹn hoặc chủ quán gỡ được.' });
      list = list.filter(x => x !== h); save(); broadcast(); cb({ ok: true });
    });
  }
  return { connection, refresh: broadcast };
};
