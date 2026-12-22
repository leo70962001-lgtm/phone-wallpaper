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
fs.cpSync(WEB, OUT, { recursive: true, filter: (src) => src !== path.join(WEB, 'scenes', 'calico') && !/[\\/]_/.test(path.relative(WEB, src)) });
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
// 版本戳：GitHub Pages 會快取 JS 10 分鐘 → 新的 HTML 配到舊的 JS 會壞。所有本地 import 跟 main.js 都加 ?v=版本
const VER = Date.now().toString(36);
const stamp = (f, re) => { const p = path.join(OUT, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(re, (m, a) => m.replace(a, a + '?v=' + VER))); };
stamp('index.html', /src="(js\/main\.js)"/g);
stamp('index.html', /href="(style\.css)"/g);
for (const f of fs.readdirSync(path.join(OUT, 'js'))) if (f.endsWith('.js')) stamp('js/' + f, /from '(\.\/[\w-]+\.js)'/g);
console.log('version', VER);
const og = path.join(ROOT, 'renders', 'og.jpg');   // 分享預覽圖（本機產生，不進 repo 的 renders/）
if (fs.existsSync(og)) fs.copyFileSync(og, path.join(OUT, 'assets', 'og.jpg'));
let total = 0;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else total += fs.statSync(p).size; });
walk(OUT);
console.log('built docs/', Math.round(total / 1024), 'KB');
