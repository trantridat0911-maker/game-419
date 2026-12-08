// Karaoke 419: một hàng chờ bài hát YouTube, phát đồng bộ cho những ai đang ở trong phòng karaoke.
// Ai trong phòng cũng chọn được bài (tối đa 2 bài mỗi người trong hàng chờ). Người hát, chủ quán, nhân viên bỏ qua được bài đang hát.
module.exports = (io, { players, clean, inKara, ytId, ytTitle }) => {
  const K = { cur: null, queue: [] };   // cur: {vid,title,by,byId,start,dur}
  const out = () => ({ cur: K.cur && { vid: K.cur.vid, title: K.cur.title, by: K.cur.by, byId: K.cur.byId, start: K.cur.start, dur: K.cur.dur }, queue: K.queue.map(q => ({ title: q.title, by: q.by, byId: q.byId })), now: Date.now() });
  const push = () => io.emit('kr', out());
  const start = t => { K.cur = t ? { ...t, start: Date.now() + 2000, dur: 0 } : null; push(); };
  const next = () => start(K.queue.shift() || null);
  const elapsed = () => K.cur ? (Date.now() - K.cur.start) / 1000 : 0;
  const cache = new Map();

  // Search YouTube's results page (no API key): first ~8 videos for "<query> karaoke".
  async function search(q) {
    const key = q.toLowerCase(); if (cache.has(key)) return cache.get(key);
    const r = await fetch('https://www.youtube.com/results?hl=vi&gl=VN&search_query=' + encodeURIComponent(q + ' karaoke'), {
      headers: { 'accept-language': 'vi-VN,vi;q=0.9,en;q=0.6', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36' },
      signal: AbortSignal.timeout(6000),
    });
    const html = await r.text();
    const m = html.match(/var ytInitialData\s*=\s*(\{.*?\});\s*<\/script>/s) || html.match(/ytInitialData"\]\s*=\s*(\{.*?\});/s);
    if (!m) return [];
    const items = [], seen = new Set();
    (function walk(o) {
      if (!o || typeof o !== 'object' || items.length >= 8) return;
      if (o.videoRenderer && o.videoRenderer.videoId) {
        const v = o.videoRenderer, id = v.videoId;
        if (!seen.has(id)) { seen.add(id); items.push({ vid: id, title: clean(v.title?.runs?.map(x => x.text).join('') || v.title?.simpleText || 'Bài hát', 90), len: v.lengthText?.simpleText || '' }); }
        return;
      }
      for (const k in o) walk(o[k]);
    })(JSON.parse(m[1]));
    cache.set(key, items); if (cache.size > 200) cache.delete(cache.keys().next().value);
    return items;
  }

  return {
    connection(socket) {
      socket.emit('kr', out());
      const me = () => players.get(socket.id);
      const may = p => p && (p.role === 'owner' || p.role !== 'guest');
      let lastSearch = 0;
      socket.on('kr:search', async (q, ack) => {
        if (typeof ack !== 'function') return; const p = me(); if (!p || !inKara(p)) return ack({ error: 'Vào phòng karaoke để chọn bài.' });
        const now = Date.now(); if (now - lastSearch < 1500) return ack({ error: 'Chậm lại chút nhé.' }); lastSearch = now;
        const text = clean(q, 80); if (!text) return ack({ items: [] });
        try { ack({ items: await search(text) }); } catch { ack({ error: 'Không tìm được lúc này. Dán link YouTube bài karaoke vào ô tìm cũng được.' }); }
      });
      socket.on('kr:add', async (d = {}, ack) => {
        const done = typeof ack === 'function' ? ack : () => {}; const p = me();
        if (!p || !inKara(p)) return done({ error: 'Vào phòng karaoke để chọn bài.' });
        const vid = ytId(d.vid || d.url); if (!vid) return done({ error: 'Link YouTube không hợp lệ.' });
        if (K.queue.filter(q => q.byId === p.id).length >= 2) return done({ error: 'Bạn đã có 2 bài trong hàng chờ.' });
        if (K.queue.length >= 30) return done({ error: 'Hàng chờ đã đủ 30 bài.' });
        const title = clean(d.title, 90) || (await ytTitle(vid)) || 'Bài hát trên YouTube';
        const t = { vid, title, by: p.n, byId: p.id };
        if (!K.cur) start(t); else { K.queue.push(t); push(); }
        done({ ok: true, title });
      });
      socket.on('kr:skip', () => { const p = me(); if (K.cur && p && (K.cur.byId === p.id || may(p))) next(); });
      socket.on('kr:remove', i => { const p = me(); const q = K.queue[i]; if (q && p && (q.byId === p.id || may(p))) { K.queue.splice(i, 1); push(); } });
      socket.on('kr:dur', d => { if (K.cur && d?.vid === K.cur.vid && !K.cur.dur) { K.cur.dur = Math.max(0, Math.min(3600, +d.dur || 0)); push(); } });
      socket.on('kr:ended', d => { if (K.cur && d?.vid === K.cur.vid && K.cur.dur && elapsed() >= K.cur.dur - 4) next(); });
      socket.on('kr:error', d => { if (K.cur && d?.vid === K.cur.vid && elapsed() < 25) { io.emit('announceK', `Bài "${K.cur.title}" không cho phát trong game, chuyển bài tiếp.`); next(); } });
    },
    leave(id) { const n = K.queue.length; K.queue = K.queue.filter(q => q.byId !== id); if (K.queue.length !== n) push(); },
    // a song that never reports its length (nobody in the room) is cleared after 10 minutes
    tick() { if (K.cur && ((K.cur.dur && elapsed() > K.cur.dur + 8) || (!K.cur.dur && elapsed() > 600))) next(); },
  };
};
