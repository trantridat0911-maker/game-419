// TV 419: màn hình treo trên tường sau bàn DJ, quay về quầy bar. Chủ quán và nhân viên:
//  - dán link YouTube (video hoặc live): cả quán xem cùng một giây, tiếng TV mỗi khách tự bật;
//  - hoặc tải ảnh quán thật lên: TV chiếu lần lượt (8 giây/ảnh), cả quán thấy cùng một ảnh.
// Ảnh giữ trong bộ nhớ máy chủ (tối đa 20), mất khi máy chủ khởi động lại.
const crypto = require('crypto');
const express = require('express');

module.exports = (io, { app, players, ytId, ytTitle }) => {
  let TV = null;   // {mode:'yt',vid,title,by,start} | {mode:'photo',photos:[id],by,start,every}
  const PH = new Map(), tokens = new Map(), MAX = 20;
  const out = () => TV && { ...TV, now: Date.now() };
  const may = p => p && p.role && p.role !== 'guest';
  const push = () => io.emit('tv', out());

  // ảnh tải lên bằng HTTP (socket để nhỏ), kèm vé dùng một lần mà socket của nhân viên vừa xin
  app.post('/tv/photo', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '2mb' }), (req, res) => {
    const t = tokens.get(String(req.get('x-419-ticket') || ''));
    if (!t || t.exp < Date.now()) return res.status(403).json({ error: 'Hết hạn, thử lại.' });
    const b = req.body; if (!Buffer.isBuffer(b) || b.length < 100) return res.status(400).json({ error: 'Ảnh không hợp lệ.' });
    const type = b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b.slice(8, 12).toString() === 'WEBP' ? 'image/webp' : null;
    if (!type) return res.status(400).json({ error: 'Chỉ nhận ảnh JPG, PNG, WebP.' });
    const id = crypto.randomBytes(6).toString('hex');
    PH.set(id, { buf: b, type });
    const list = TV && TV.mode === 'photo' ? TV.photos.filter(x => PH.has(x)) : [];
    list.push(id); while (list.length > MAX) PH.delete(list.shift());
    TV = { mode: 'photo', photos: list, by: t.by, start: TV && TV.mode === 'photo' ? TV.start : Date.now(), every: 8 };
    push(); res.json({ ok: true, n: list.length });
  });
  app.get('/tv/p/:id', (req, res) => {
    const p = PH.get(req.params.id); if (!p) return res.status(404).end();
    res.set({ 'content-type': p.type, 'cache-control': 'public, max-age=86400, immutable' }).send(p.buf);
  });

  return {
    connection(socket) {
      socket.emit('tv', out());
      socket.on('tv:set', async (d = {}, ack) => {
        const done = typeof ack === 'function' ? ack : () => {}; const p = players.get(socket.id);
        if (!may(p)) return done({ error: 'Chỉ chủ quán và nhân viên đổi kênh TV.' });
        const vid = ytId(d.url); if (!vid) return done({ error: 'Link YouTube không hợp lệ.' });
        const title = (await ytTitle(vid)) || 'YouTube';
        TV = { mode: 'yt', vid, title, by: p.n, start: Date.now() + 1500 };
        push(); done({ ok: true, title });
      });
      socket.on('tv:ticket', ack => {
        const p = players.get(socket.id); if (typeof ack !== 'function') return;
        if (!may(p)) return ack({ error: 'Chỉ chủ quán và nhân viên chiếu ảnh lên TV.' });
        const k = crypto.randomBytes(12).toString('hex'); tokens.set(k, { by: p.n, exp: Date.now() + 120000 });
        for (const [x, v] of tokens) if (v.exp < Date.now()) tokens.delete(x);
        ack({ ticket: k });
      });
      socket.on('tv:clearPhotos', () => { if (!may(players.get(socket.id))) return; if (TV && TV.mode === 'photo') { for (const id of TV.photos) PH.delete(id); TV = null; push(); } });
      socket.on('tv:off', () => { if (may(players.get(socket.id))) { TV = null; push(); } });
    },
  };
};
