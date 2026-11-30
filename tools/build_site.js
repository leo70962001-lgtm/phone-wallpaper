// web/ → docs/（GitHub Pages 從 main 分支的 /docs 提供）
//   node tools/build_site.js
// 只複製網頁需要的檔案；分享預覽圖 docs/assets/og.jpg 用 renders/og.png（沒有就用海報）
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const OUT = path.join(ROOT, 'docs');

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(WEB, OUT, { recursive: true, filter: (src) => !/[\\/]_/.test(path.relative(WEB, src)) });
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
const og = path.join(ROOT, 'renders', 'og.jpg');   // 分享預覽圖（本機產生，不進 repo 的 renders/）
if (fs.existsSync(og)) fs.copyFileSync(og, path.join(OUT, 'assets', 'og.jpg'));
let total = 0;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else total += fs.statSync(p).size; });
walk(OUT);
console.log('built docs/', Math.round(total / 1024), 'KB');
