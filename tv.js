// TV 419: màn hình treo trên tường sau bàn DJ, quay về quầy bar. Chủ quán và nhân viên dán link YouTube (video hoặc live),
// cả quán xem cùng một giây. Khách thấy hình trên TV trong game; tiếng TV mặc định tắt, ai muốn nghe thì tự bật.
module.exports = (io, { players, ytId, ytTitle }) => {
  let TV = null;   // {vid,title,by,start}
  const out = () => TV && { ...TV, now: Date.now() };
  const may = p => p && p.role && p.role !== 'guest';
  return {
    connection(socket) {
      socket.emit('tv', out());
      socket.on('tv:set', async (d = {}, ack) => {
        const done = typeof ack === 'function' ? ack : () => {}; const p = players.get(socket.id);
        if (!may(p)) return done({ error: 'Chỉ chủ quán và nhân viên đổi kênh TV.' });
        const vid = ytId(d.url); if (!vid) return done({ error: 'Link YouTube không hợp lệ.' });
        const title = (await ytTitle(vid)) || 'YouTube';
        TV = { vid, title, by: p.n, start: Date.now() + 1500 };
        io.emit('tv', out()); done({ ok: true, title });
      });
      socket.on('tv:off', () => { if (may(players.get(socket.id))) { TV = null; io.emit('tv', null); } });
    },
  };
};
