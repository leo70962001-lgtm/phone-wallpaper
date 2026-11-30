// 本機預覽：web/ 當網站根目錄。  node tools/serve.js [port]
// POST /__snap?name=x.png（body = dataURL）→ work/snaps/x.png（測試時存 canvas 截圖用）
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', 'web');
const SNAP = path.join(__dirname, '..', 'work', 'snaps');
const PORT = +process.argv[2] || 5250;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/__snap') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const name = (url.searchParams.get('name') || 'snap.png').replace(/[^\w.-]/g, '_');
      fs.mkdirSync(SNAP, { recursive: true });
      const b64 = body.replace(/^data:image\/\w+;base64,/, '');
      fs.writeFileSync(path.join(SNAP, name), Buffer.from(b64, 'base64'));
      res.end('ok ' + name);
    });
    return;
  }
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('not found'); }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.end(data);
  });
}).listen(PORT, () => console.log('phone-wallpaper on http://localhost:' + PORT));
