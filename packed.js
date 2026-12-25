// Serves a few big text files from memory, already compressed (brotli and gzip), with ETag so repeat visits get a 304.
const fs = require('fs'), zlib = require('zlib'), crypto = require('crypto');

module.exports = list => {
  const files = new Map();
  for (const [url, file, type, cache] of list) {
    const raw = fs.readFileSync(file), f = { raw, type, cache, etag: '"' + crypto.createHash('sha1').update(raw).digest('base64url').slice(0, 20) + '"' };
    files.set(url, f);
    // compressed in the background (off the main thread); until it is ready the request falls through to the normal route
    zlib.gzip(raw, { level: 9 }, (e, b) => { if (!e) f.gzip = b; });
    zlib.brotliCompress(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }, (e, b) => { if (!e) f.br = b; });
  }
  return (req, res, next) => {
    const f = (req.method === 'GET' || req.method === 'HEAD') && files.get(req.path); if (!f) return next();
    const enc = f.br && req.acceptsEncodings('br') ? 'br' : f.gzip && req.acceptsEncodings('gzip') ? 'gzip' : null;
    if (!enc && !(f.gzip || req.path.endsWith('socket.io.min.js'))) return next();
    res.set({ 'Content-Type': f.type, 'Cache-Control': f.cache, ETag: f.etag, Vary: 'Accept-Encoding' });
    if (req.fresh) return res.status(304).end();
    if (enc) res.set('Content-Encoding', enc);
    res.end(enc ? f[enc] : f.raw);
  };
};
