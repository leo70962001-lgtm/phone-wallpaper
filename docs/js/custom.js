// 上傳自己的照片 → 一張新的立體桌布（全部在手機上做，照片不會上傳到任何地方）
//   1. 照片裁成手機比例（左右上下各留一點給視差）
//   2. 主體：MediaPipe DeepLab v3 先找最大的主體（人、貓、狗、車…）→ MagicTouch 在那一點細切；點一下照片可以換主體
//   3. 背景補洞：主體挖掉的地方用 push-pull（金字塔往下平均再往上補）補成周圍的顏色
//   4. 深度（「把整體的圖再拆得更細」）：在手機上跑 Depth Anything V2 small（transformers.js，Apache-2.0）估遠近 →
//      背景拆成 遠／中／近 三層（1-D k-means 分三群），每層有自己的深度起伏（格子），被前面那層擋住的地方用 push-pull 補；
//      近的那層（電線桿、近的牆…）跟主體一樣在時間前面。模型載不到就退回「背景一層＋主體」。
//   4b. 主體可以點很多個（「電線桿要在時間前面」）：點一下加入、再點一次取消
//   5. 存在 IndexedDB（只在這支手機），桌布選單裡會多一張，可以刪掉
const VER = '0.10.14';
const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const DEEPLAB = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite';
const MAGIC = 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite';
const ASPECT = 0.4615;           // 手機畫面 寬／高
const MARGIN = 0.88;             // 視窗只用照片的 88 %（四周留給視差）
const MAXSIDE = 1600;

// ------------------------------------------------------------------ models
let vision = null, deeplab = null, magic = null;
async function models() {
  if (magic) return;
  const { FilesetResolver, ImageSegmenter, InteractiveSegmenter } = await import(`${BASE}/vision_bundle.mjs`);
  vision = vision || await FilesetResolver.forVisionTasks(`${BASE}/wasm`);
  const make = async (Cls, path, extra) => {
    try { return await Cls.createFromOptions(vision, { baseOptions: { modelAssetPath: path, delegate: 'GPU' }, ...extra }); }
    catch (e) { return Cls.createFromOptions(vision, { baseOptions: { modelAssetPath: path, delegate: 'CPU' }, ...extra }); }
  };
  [deeplab, magic] = await Promise.all([
    make(ImageSegmenter, DEEPLAB, { runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false }),
    make(InteractiveSegmenter, MAGIC, { outputCategoryMask: false, outputConfidenceMasks: true }),
  ]);
}

// ------------------------------------------------------------------ depth (transformers.js, Depth Anything V2 small)
const TF = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';
let depthPipe = null;
async function depthModel() {
  if (depthPipe) return depthPipe;
  const { pipeline, env } = await import(TF);
  env.allowLocalModels = false;
  const id = 'onnx-community/depth-anything-v2-small';
  try { depthPipe = navigator.gpu ? await pipeline('depth-estimation', id, { device: 'webgpu', dtype: 'fp16' }) : null; } catch (e) { depthPipe = null; }
  if (!depthPipe) depthPipe = await pipeline('depth-estimation', id, { device: 'wasm', dtype: 'q8' });
  return depthPipe;
}
// 回傳 {w, h, a: Float32（0 遠 … 1 近）}
async function estimateDepth(img) {
  const pipe = await depthModel();
  const k = Math.min(1, 640 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const url = URL.createObjectURL(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)));
  try {
    const out = await pipe(url);
    const d = out.depth, n = d.width * d.height, a = new Float32Array(n), ch = d.channels || 1;
    for (let i = 0; i < n; i++) a[i] = d.data[i * ch] / 255;
    return { w: d.width, h: d.height, a };
  } finally { URL.revokeObjectURL(url); }
}
// 細長的東西（電線桿、樹幹）：從點的地方沿著深度圖往上下追——每一排找「比兩邊近」的那一小段，太寬（接到牆、地面）或沒有對比就停
// 回傳 Float32 遮罩（W×H），太短（< 12 % 高）回傳 null
function traceThin(D, W, H, p) {
  const w = D.w, h = D.h, a = D.a, at = (x, y) => a[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  let cx = Math.round(p.x * (w - 1)); const y0 = Math.round(p.y * (h - 1));
  { let bx = cx; for (let dx = -6; dx <= 6; dx++) if (at(cx + dx, y0) > at(bx, y0)) bx = cx + dx; cx = bx; }
  const maxW = Math.max(4, Math.round(w * 0.06)), side = Math.max(6, Math.round(w * 0.025));
  const runs = new Map();
  const tol = Math.max(6, Math.round(h * 0.06));      // 橫擔、變壓器、背後剛好是牆（沒對比）的地方：先當作電線桿照直線接下去
  const walk = (dir) => {
    let x = cx, half = null, miss = 0, gap = [];
    for (let y = y0; y >= 0 && y < h; y += dir) {
      let bx = x; for (let dx = -3; dx <= 3; dx++) if (at(x + dx, y) > at(bx, y)) bx = x + dx;
      const ref = at(bx, y), bg = Math.min(at(bx - side, y), at(bx + side, y));
      let ok = ref - bg >= 0.012, l = bx, r = bx;
      if (ok) {
        const th = (ref + bg) / 2;
        while (l > 0 && at(l - 1, y) > th && bx - l < maxW) l--;
        while (r < w - 1 && at(r + 1, y) > th && r - bx < maxW) r++;
        if (r - l + 1 >= maxW) ok = false;
      }
      if (ok) {
        for (const gy of gap) runs.set(gy, [Math.round(x - half), Math.round(x + half)]);
        gap = []; runs.set(y, [l, r]); half = Math.max(1, (r - l) / 2); x = bx; miss = 0;
      } else {
        if (half == null || ++miss > tol) break;
        gap.push(y);
      }
    }
  };
  walk(-1); walk(1);
  if (runs.size < h * 0.12) return null;
  const m = new Float32Array(W * H);
  for (const [y, [l, r]] of runs) {
    const Y0 = Math.floor(y / h * H), Y1 = Math.ceil((y + 1) / h * H), X0 = Math.floor((l - 0.5) / w * W), X1 = Math.ceil((r + 1.5) / w * W);
    for (let Y = Y0; Y < Math.min(H, Y1); Y++) for (let X = Math.max(0, X0); X < Math.min(W, X1); X++) m[Y * W + X] = 1;
  }
  m.thin = true;
  return m;
}

// ------------------------------------------------------------------ 自動判定 主體／近／中／遠（「做一個自動判定的主體 近 中 遠，去網上搜尋參考」）
// 參考（notes/README.md 有連結）：Kopf 2020 One Shot 3D Photography（在深度跳躍的地方切開、連通區塊當圖層、小塊併掉）、
// Google Cinematic Photos、3D Ken Burns（站著的東西用腳底的深度）、P3Depth（反深度在影像座標上是平面 → 地面用 RANSAC 擬合平面）、
// GaRe（Depth Anything 的 disparity < 0.1 當天空）、SLIDE／Immersity（前景邊緣擴一點、柔邊）。
// 不用「把深度切成幾片」（k-means）：連續的地面、牆會被切成一條一條。
// D0：{w, h, a}（Depth Anything V2，0 遠 … 1 近）；subj：Uint8（同解析度，主體 = 1）
// 回傳 { lab: Uint8（0 遠、1 中、2 近、3 主體）, D: 修正後的 0..1 深度（天空 0、地面＝平面）, tF, tN, info }
// 照片縮到深度圖大小的 RGBA（電線桿用顏色找、往下追）
const rgbCache = new WeakMap();
function rgbFor(img, D) {
  const key = D.w + 'x' + D.h, c0 = rgbCache.get(img); if (c0 && c0.key === key) return c0.data;
  const c = document.createElement('canvas'); c.width = D.w; c.height = D.h; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, D.w, D.h); const data = g.getImageData(0, 0, D.w, D.h).data;
  rgbCache.set(img, { key, data }); return data;
}
function autoLayers(D0, subj, rgb) {
  const w = D0.w, h = D0.h, N = w * h;
  // 1. 正規化（2–98 %）
  const s = Float32Array.from(D0.a).sort(), lo = s[Math.floor(N * 0.02)], hi = s[Math.floor(N * 0.98)];
  const D = Float32Array.from(D0.a, (v) => Math.min(1, Math.max(0, (v - lo) / Math.max(hi - lo, 1e-3)))), D0n = D.slice();
  // 2. 深度跳躍：門檻跟我們的晃動量綁在一起（最遠跟最近之間 ≈ 16 % 畫面寬的視差 → 跳 2 px 以上才算）
  const A = 0.16 * w, tau = Math.max(0.03, 2 / A);
  const at = (x, y) => D[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  const cutR = new Uint8Array(N), cutD = new Uint8Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x < w - 1 && Math.abs(D[i + 1] - D[i]) > tau * 0.4 && Math.abs(at(x + 2, y) - at(x - 1, y)) > tau) cutR[i] = 1;
    if (y < h - 1 && Math.abs(D[i + w] - D[i]) > tau * 0.4 && Math.abs(at(x, y + 2) - at(x, y - 1)) > tau) cutD[i] = 1;
  }
  // 3. 天空：從上緣開始、很遠（< 0.1）而且平順的地方
  const sky = new Uint8Array(N), st = [];
  for (let x = 0; x < w; x++) if (D[x] < 0.12 && !subj[x]) { sky[x] = 1; st.push(x); }
  const cdx = (p, q) => Math.abs(rgb[p * 4] - rgb[q * 4]) + Math.abs(rgb[p * 4 + 1] - rgb[q * 4 + 1]) + Math.abs(rgb[p * 4 + 2] - rgb[q * 4 + 2]);
  while (st.length) {
    const i = st.pop(), x = i % w, y = (i - x) / w;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx;
      if (sky[j] || subj[j] || D[j] >= 0.12 || Math.abs(D[j] - D[i]) > 0.02) continue;
      // 照片上有明顯的邊（屋頂的輪廓）就不要淹過去：深度圖常把巷底遠處的房子也估成跟天空一樣遠
      if (!rgb || cdx(i, j) <= 30) { sky[j] = 1; st.push(j); continue; }
      // 細線（電線、細的桿子）：2–4 px 外又是同樣的天空 → 跳過去（線本身不算天空）
      for (let k2 = 2; k2 <= 4; k2++) {
        const x2 = x + dx * k2, y2 = y + dy * k2; if (x2 < 0 || y2 < 0 || x2 >= w || y2 >= h) break;
        const j2 = y2 * w + x2;
        if (!sky[j2] && !subj[j2] && D[j2] < 0.12 && cdx(i, j2) <= 30) { sky[j2] = 1; st.push(j2); break; }
      }
    }
  }
  // 4. 連通區塊（跳躍的地方切開；天空、主體不算）
  const par = new Int32Array(N); for (let i = 0; i < N; i++) par[i] = i;
  const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const free = (i) => !sky[i] && !subj[i];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!free(i)) continue;
    if (x < w - 1 && !cutR[i] && free(i + 1)) join(i, i + 1);
    if (y < h - 1 && !cutD[i] && free(i + w)) join(i, i + w);
  }
  const comp = new Int32Array(N).fill(-1), size = new Map();
  for (let i = 0; i < N; i++) if (free(i)) { const r = find(i); comp[i] = r; size.set(r, (size.get(r) || 0) + 1); }
  // 小塊（< 0.15 % 畫面）併到接觸最多的鄰居（Kopf：< 20 px 併掉）
  const minA = Math.max(20, N * 0.0015);
  for (let pass = 0; pass < 3; pass++) {
    const touch = new Map();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, a = comp[i]; if (a < 0 || size.get(a) >= minA) continue;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j < 0) continue; const b = comp[j]; if (b < 0 || b === a || size.get(b) < minA) continue;
        const m = touch.get(a) || new Map(); m.set(b, (m.get(b) || 0) + 1); touch.set(a, m);
      }
    }
    if (!touch.size) break;
    const to = new Map(); for (const [a, m] of touch) { let bb = -1, bn = 0; for (const [b, n] of m) if (n > bn) { bn = n; bb = b; } to.set(a, bb); }
    for (let i = 0; i < N; i++) { const t = to.get(comp[i]); if (t != null && t >= 0) comp[i] = t; }
    size.clear(); for (let i = 0; i < N; i++) if (comp[i] >= 0) size.set(comp[i], (size.get(comp[i]) || 0) + 1);
  }
  // 5. 地面：下半部用 RANSAC 擬合 disparity = a·x + b·y + c（反深度在影像上是平面）
  const cand = []; for (let y = Math.floor(h * 0.5); y < h; y += 3) for (let x = 0; x < w; x += 3) { const i = y * w + x; if (free(i)) cand.push(i); }
  let plane = null, bestIn = 0;
  if (cand.length > 50) {
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let it = 0; it < 250; it++) {
      const p = [0, 1, 2].map(() => cand[Math.floor(rnd() * cand.length)]).map((i) => [i % w / w, Math.floor(i / w) / h, D[i]]);
      // 解 3×3：[x y 1]·[a b c] = d
      const [[x1, y1, d1], [x2, y2, d2], [x3, y3, d3]] = p;
      const det = x1 * (y2 - y3) - y1 * (x2 - x3) + (x2 * y3 - x3 * y2); if (Math.abs(det) < 1e-4) continue;
      const a = (d1 * (y2 - y3) - y1 * (d2 - d3) + (d2 * y3 - d3 * y2)) / det;
      const b = (x1 * (d2 - d3) - d1 * (x2 - x3) + (x2 * d3 - x3 * d2)) / det;
      const c = (x1 * (y2 * d3 - y3 * d2) - y1 * (x2 * d3 - x3 * d2) + d1 * (x2 * y3 - x3 * y2)) / det;
      if (b <= 0) continue;                                            // 往下越近
      let n = 0; for (const i of cand) if (Math.abs(a * (i % w) / w + b * Math.floor(i / w) / h + c - D[i]) < 0.02) n++;
      if (n > bestIn) { bestIn = n; plane = [a, b, c]; }
    }
    if (bestIn < cand.length * 0.4) plane = null;
  }
  const ground = new Uint8Array(N);
  if (plane) {
    const [a, b, c] = plane, inl = new Map();
    for (let i = 0; i < N; i++) if (comp[i] >= 0 && Math.abs(a * (i % w) / w + b * Math.floor(i / w) / h + c - D[i]) < 0.025) inl.set(comp[i], (inl.get(comp[i]) || 0) + 1);
    for (let i = 0; i < N; i++) { const k = comp[i]; if (k >= 0 && (inl.get(k) || 0) > size.get(k) * 0.55 && i > N * 0.35) ground[i] = 1; }
    for (let i = 0; i < N; i++) if (ground[i]) D[i] = Math.min(1, Math.max(0, a * (i % w) / w + b * Math.floor(i / w) / h + c));
  }
  for (let i = 0; i < N; i++) if (sky[i]) D[i] = 0;
  // 6. 分界：用「跳躍兩邊的深度」挑兩個門檻——分開最多跳躍邊的 t（不看所有像素 → 連續的面不會被切）
  const hist = new Float32Array(101);
  for (let i = 0; i < N; i++) {
    for (const [c, j] of [[cutR[i], i + 1], [cutD[i], i + w]]) {
      if (!c || j >= N || sky[i] || sky[j]) continue;
      const f = Math.max(D[i], D[j]), b = Math.min(D[i], D[j]);
      for (let t = Math.ceil(b * 100); t <= Math.floor(f * 100); t++) hist[t]++;
    }
  }
  //    起點：視差平均分三段（MPI 的平面在反深度上等距 → 每一層晃的量差不多），再吸到 ±0.12 內「跨過的跳躍邊最多」的地方
  let hmax = 0; for (const v of hist) hmax = Math.max(hmax, v);
  const snap = (c) => { let bt = c, bv = hmax * 0.3; for (let t = Math.round(c * 100) - 12; t <= Math.round(c * 100) + 12; t++) if (t >= 5 && t <= 95 && hist[t] > bv) { bv = hist[t]; bt = t / 100; } return bt; };
  let tF = snap(1 / 3), tN = snap(2 / 3);
  if (tN - tF < 0.15) { tF = 1 / 3; tN = 2 / 3; }
  // 7. 每一塊：深度範圍小（p10–p90 ≤ 0.2：牆、樹、貓）→ 整塊用中位數，東西不會被切開；
  //    範圍大（地面、往遠處延伸的街、河岸）→ 逐點照分界切，標 cont：同一個連續的面，補洞時那裡用原圖（接縫看不出來）
  const vals = new Map(); for (let i = 0; i < N; i++) if (comp[i] >= 0) { const k = comp[i]; (vals.get(k) || vals.set(k, []).get(k)).push(D[i]); }
  const med = new Map(), spread = new Map();
  for (const [k, v] of vals) { v.sort((a, b) => a - b); med.set(k, v[v.length >> 1]); spread.set(k, v[Math.floor(v.length * 0.9)] - v[Math.floor(v.length * 0.1)]); }
  const band = (v) => (v >= tN ? 2 : v >= tF ? 1 : 0);
  const lab = new Uint8Array(N), cont = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (subj[i]) lab[i] = 3; else if (sky[i]) lab[i] = 0;
    else { const k = comp[i]; if (spread.get(k) > 0.2) { lab[i] = band(D[i]); cont[i] = 1; } else lab[i] = band(med.get(k)); }
  }
  // 7b. 主體旁邊的小碎塊（籃子裡的花、沒切到的一段單車）：碰到主體、< 1.5 % 畫面、不是連續面、深度跟主體差不多 → 併進主體
  let merged = 0;
  {
    const sd = []; for (let i = 0; i < N; i += 2) if (subj[i]) sd.push(D[i]);
    if (sd.length > 20) {
      sd.sort((a, b) => a - b); const sm = sd[sd.length >> 1];
      // 每一塊的外框：碰到主體的比例（> 45 % → 被主體包住）
      const bTot = new Map(), bSub = new Map();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, k = comp[i]; if (k < 0 || size.get(k) >= N * 0.015) continue;
        let edge = false, touch = false;
        for (const [xx, yy] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) { edge = true; continue; }
          const j = yy * w + xx; if (comp[j] !== k) { edge = true; if (subj[j]) touch = true; }
        }
        if (edge) { bTot.set(k, (bTot.get(k) || 0) + 1); if (touch) bSub.set(k, (bSub.get(k) || 0) + 1); }
      }
      const add = new Set(); for (const [k, n] of bTot) if ((bSub.get(k) || 0) > n * 0.45 && spread.get(k) <= 0.2 && Math.abs(med.get(k) - sm) < 0.1) add.add(k);
      for (let i = 0; i < N; i++) if (add.has(comp[i])) { lab[i] = 3; merged++; }
    }
  }
  // 8. 細長的東西（電線桿）：水平 top-hat（比左右兩邊近）＋細長 → 近
  const k = Math.max(5, Math.round(w * 0.04)) | 1, r = k >> 1;
  const ero = new Float32Array(N), opn = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 1; for (let d = -r; d <= r; d++) m = Math.min(m, at(x + d, y)); ero[y * w + x] = m; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let d = -r; d <= r; d++) { const xx = Math.min(w - 1, Math.max(0, x + d)); m = Math.max(m, ero[y * w + xx]); } opn[y * w + x] = m; }
  const thin = new Uint8Array(N); for (let i = 0; i < N; i++) if (!sky[i] && !subj[i] && D[i] - opn[i] > tau) thin[i] = 1;
  // 「像天空」：天空，或很遠（< 0.12）又不是連續面的一部分（雲的邊比較硬，天空擴散不一定進得去）
  const skyish = new Uint8Array(N); for (let i = 0; i < N; i++) skyish[i] = sky[i] || (D0n[i] < 0.12 && !cont[i] && !subj[i]) ? 1 : 0;
  // 8b. 天空裡的細桿子：深度圖常把遠一點的電線桿抹進天空（深度跟天空一樣）→ 用顏色找：跟左右兩邊（2–4 px 外）都不一樣、左右兩邊彼此很像。
  //     電線也會被找到 → 只留「上下連成直直一串」的（斜的電線一排一排錯開，連不起來）
  const cdif = (p, q) => Math.abs(rgb[p] - rgb[q]) + Math.abs(rgb[p + 1] - rgb[q + 1]) + Math.abs(rgb[p + 2] - rgb[q + 2]);
  if (rgb) {
    const ct = new Uint8Array(N);
    for (let y = 0; y < h; y++) for (let x = 4; x < w - 4; x++) {
      const i = y * w + x; if (subj[i]) continue;
      for (const kk of [2, 3, 4]) { if (!skyish[i - kk] || !skyish[i + kk]) continue; const c = i * 4, l = (i - kk) * 4, rr = (i + kk) * 4; if (cdif(c, l) > 60 && cdif(c, rr) > 60 && cdif(l, rr) < 40) { ct[i] = 1; break; } }
    }
    const up = new Uint16Array(N), dn = new Uint16Array(N);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!ct[i]) continue; let m = 0; if (y > 0) for (let d = -1; d <= 1; d++) if (x + d >= 0 && x + d < w) m = Math.max(m, up[i - w + d]); up[i] = m + 1; }
    for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) { const i = y * w + x; if (!ct[i]) continue; let m = 0; if (y < h - 1) for (let d = -1; d <= 1; d++) if (x + d >= 0 && x + d < w) m = Math.max(m, dn[i + w + d]); dn[i] = m + 1; }
    const minRun = Math.max(6, Math.round(h * 0.012));
    for (let i = 0; i < N; i++) if (ct[i] && up[i] + dn[i] - 1 >= minRun) thin[i] = 1;
  }
  // 只留直立的部分：左右放寬 1 px 後，同一欄連續 ≥ 2 % 高才算（斜的電線一欄只有兩三格）→ 接在桿子上的電線不會把整塊帶歪
  const vthin = new Uint8Array(N);
  {
    const hd = new Uint8Array(N); for (let i = 0; i < N; i++) if (thin[i]) { hd[i] = 1; const x = i % w; if (x > 0) hd[i - 1] = 1; if (x < w - 1) hd[i + 1] = 1; }
    const L = Math.max(10, Math.round(h * 0.02));
    for (let x = 0; x < w; x++) for (let y = 0; y < h;) {
      if (!hd[y * w + x]) { y++; continue; }
      let e = y; while (e < h && hd[e * w + x]) e++;
      if (e - y >= L) for (let yy = y; yy < e; yy++) if (thin[yy * w + x]) vthin[yy * w + x] = 1;
      y = e;
    }
  }
  const seen = new Uint8Array(N); let poles = 0; const dbg = [], pieces = [];
  for (let i0 = 0; i0 < N; i0++) {
    if (!vthin[i0] || seen[i0]) continue;
    const q = [i0], pix = []; seen[i0] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (q.length) {
      const i = q.pop(), x = i % w, y = (i - x) / w; pix.push(i); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (vthin[j] && !seen[j]) { seen[j] = 1; q.push(j); } }
    }
    const hh = y1 - y0 + 1, ww = pix.length / hh;                     // 平均寬度
    if (pix.length > 40) dbg.push([hh, +ww.toFixed(1), x1 - x0 + 1]);
    if (ww <= w * 0.045 && hh >= 4 && x1 - x0 + 1 <= 3 * ww + 0.15 * hh + 2) pieces.push({ x0, x1, y0, y1, pix, ww });
  }
  const pole = new Uint8Array(N);
  // 橫擔、變壓器會把電線桿切成好幾段 → 上下對齊（x 重疊）、間隔 < 6 % 高的段接成一條，整條夠高又夠細才算
  pieces.sort((a, b) => a.y0 - b.y0);
  const pp = pieces.map((_, i) => i), pf = (i) => { while (pp[i] !== i) { pp[i] = pp[pp[i]]; i = pp[i]; } return i; };
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const A = pieces[i], B = pieces[j];
    if (B.y0 - A.y1 > h * 0.06) continue;
    if (Math.min(A.x1, B.x1) + 2 >= Math.max(A.x0, B.x0)) pp[pf(j)] = pf(i);
  }
  const chains = new Map(); pieces.forEach((P, i) => { const r0 = pf(i); (chains.get(r0) || chains.set(r0, []).get(r0)).push(P); });
  // 8c. 沿著桿子從頂端一路走到地面：中心沿著擬合的直線（去掉橫擔那幾排再擬合一次），每一排只要有一種證據就算桿子：
  //     A 這排有深度／顏色找到的碎段；B 顏色跟上面接得上、至少一邊有對比；C 跟左右兩邊都不一樣、自己是均勻的一條（桿子底下漆白的那段、前面有屋簷）。
  //     下半截背後是房子、樹（深度差不多 → 深度上看不出來）所以要靠照片；連續斷掉超過 3 % 高就停（走到馬路上）
  const walkPole = (pix) => {
    const rows = new Map();
    for (const i of pix) { const x = i % w, y = (i - x) / w, rr = rows.get(y); if (!rr) rows.set(y, [x, x]); else { rr[0] = Math.min(rr[0], x); rr[1] = Math.max(rr[1], x); } }
    const ys = [...rows.keys()].sort((p2, q2) => p2 - q2), wid = ys.map((y) => rows.get(y)[1] - rows.get(y)[0]).sort((p2, q2) => p2 - q2), mw = wid[wid.length >> 1];
    let keep = ys.filter((y) => rows.get(y)[1] - rows.get(y)[0] <= mw * 2.5 + 1), a = 0, b = 0;
    const fit = () => {
      let sy = 0, sx = 0, syy = 0, sxy = 0; for (const y of keep) { const [l, rr] = rows.get(y), c = (l + rr) / 2; sy += y; sx += c; syy += y * y; sxy += y * c; }
      const n = keep.length; b = n > 2 ? (n * sxy - sy * sx) / Math.max(1e-6, n * syy - sy * sy) : 0; a = (sx - b * sy) / Math.max(1, n);
    };
    fit();
    let hw = Math.max(1, Math.round(mw / 2));
    keep = keep.filter((y) => Math.abs((rows.get(y)[0] + rows.get(y)[1]) / 2 - (a + b * y)) <= hw + 2); if (keep.length > 3) fit();
    if (!rgb || Math.abs(b) > 0.25 || !keep.length) return null;
    // 桿子真正的寬度：在天空那段量「跟兩邊天空顏色不一樣」的那一截（深度的邊是糊的，量出來會寬一倍）
    {
      const px3 = (x, y) => { const q = (y * w + Math.min(w - 1, Math.max(0, x))) * 4; return [rgb[q], rgb[q + 1], rgb[q + 2]]; };
      const d3 = (P, Q) => Math.abs(P[0] - Q[0]) + Math.abs(P[1] - Q[1]) + Math.abs(P[2] - Q[2]);
      // 每一排找左右兩個最強的顏色邊（桿子的兩邊），兩個邊的距離＝寬度；取中位數
      const ws = [];
      for (const y of keep) {
        const xc = Math.round(a + b * y); let le = -1, lv = 0, re = -1, rv = 0;
        for (let x = xc - hw - 2; x < xc; x++) { const v = d3(px3(x, y), px3(x + 1, y)); if (v > lv) { lv = v; le = x + 1; } }
        for (let x = xc; x <= xc + hw + 1; x++) { const v = d3(px3(x, y), px3(x + 1, y)); if (v > rv) { rv = v; re = x; } }
        if (lv > 40 && rv > 40 && re >= le) ws.push(re - le + 1);
      }
      if (ws.length >= 5) { ws.sort((p2, q2) => p2 - q2); hw = Math.max(1, Math.round((ws[ws.length >> 1] - 1) / 2 + 0.5)); }
    }
    const inner = Math.max(0, hw - 1);
    const band = (xc, y, rad) => { let R = 0, G = 0, B = 0, k2 = 0; for (let x = xc - rad; x <= xc + rad; x++) { const q = (y * w + Math.min(w - 1, Math.max(0, x))) * 4; R += rgb[q]; G += rgb[q + 1]; B += rgb[q + 2]; k2++; } return [R / k2, G / k2, B / k2]; };
    const lumRange = (xc, y, rad) => { let mn = 1e9, mx = -1e9; for (let x = xc - rad; x <= xc + rad; x++) { const q = (y * w + Math.min(w - 1, Math.max(0, x))) * 4, v = rgb[q] * 0.3 + rgb[q + 1] * 0.59 + rgb[q + 2] * 0.11; mn = Math.min(mn, v); mx = Math.max(mx, v); } return mx - mn; };
    const cd = (P, Q) => Math.abs(P[0] - Q[0]) + Math.abs(P[1] - Q[1]) + Math.abs(P[2] - Q[2]);
    const onLine = new Set(keep);
    let ref = [0, 0, 0], nr = 0;
    for (const y of keep.slice(0, 8)) { const C = band(Math.round(a + b * y), y, inner); ref = ref.map((v, c) => v + C[c]); nr++; }
    ref = ref.map((v) => v / nr);
    const out = []; let off = 0, miss = 0, gap = [], strongLast = -1;
    const yTop = keep[0], yChain = ys[ys.length - 1], tol = Math.max(4, Math.round(h * 0.03));
    for (let y = yTop; y < h; y++) {
      // 左右各試 1 px：有證據的裡面挑顏色最接近的
      const xp = Math.round(a + b * y) + off; let bx = xp, bd = 1e9, bC = null, ev = false, sL = 0, sR = 0, lr = 0, green = false;
      for (let dx = -1; dx <= 1; dx++) {
        const x = xp + dx, C0 = band(x, y, inner), d = cd(C0, ref), l0 = cd(C0, band(x - hw - 3, y, 1)), r0 = cd(C0, band(x + hw + 3, y, 1)), u = lumRange(x, y, Math.max(0, hw - 2));
        const g0 = C0[1] > C0[0] + 12 && C0[1] > C0[2] + 8;                                   // 電線桿不會是綠的（往下追進樹叢就停）
        const e = !g0 && ((onLine.has(y) && d < 120) || (d < 60 && Math.max(l0, r0) > 30)         // A 有碎段／B 顏色接得上
          || (Math.max(l0, r0) > 40 && Math.min(l0, r0) > 25 && u < 45) || (Math.min(l0, r0) > 60 && u < 60));   // C 跟兩邊都不一樣的一條（底下漆白、前面有屋簷）
        if ((e && (!ev || d < bd)) || (!ev && !e && d < bd)) { ev = e; bd = d; bx = x; bC = C0; sL = l0; sR = r0; lr = u; green = g0; }
      }
      if (ev && (onLine.has(y) || Math.max(sL, sR) > 50 || (Math.min(sL, sR) > 25 && lr < 45))) strongLast = y;
      if (ev && !subj[y * w + Math.min(w - 1, Math.max(0, bx))]) {
        for (const gy of gap) out.push([gy, Math.round(a + b * gy) + off]); gap = [];
        out.push([y, bx]); ref = ref.map((v, c) => v * 0.8 + bC[c] * 0.2); off = Math.max(-2, Math.min(2, bx - Math.round(a + b * y))); miss = 0;   // 桿子是直的：最多偏 2 px（不然會沿著旁邊房子的邊走掉）
      } else { if (++miss > tol && y > yChain - tol) break; gap.push(y); }
    }
    // 最後只算到「證據夠強」的那一排（走到馬路上，路面被當成顏色接得上的會多走幾排）
    while (out.length && out[out.length - 1][0] > strongLast + 2) out.pop();
    return { out, hw, a, b };
  };
  const markPole = (i) => { lab[i] = 2; pole[i] = 1; cont[i] = 0; };
  const structure = (x, y) => {                       // 跟 6 px 外的天空顏色差很多 → 是東西，不是天空
    if (!rgb) return false;
    // 跟「每一個」6 px 外的天空點都差很多才算（白雲旁邊是藍天 → 雲跟其中一個很像 → 不算）
    const q = (y * w + x) * 4; let n0 = 0;
    for (const [xx, yy] of [[x - 6, y], [x + 6, y], [x, y - 6], [x, y + 6]]) {
      if (xx < 0 || yy < 0 || xx >= w || yy >= h || !skyish[yy * w + xx]) continue;
      const o = (yy * w + xx) * 4; if (Math.abs(rgb[q] - rgb[o]) + Math.abs(rgb[q + 1] - rgb[o + 1]) + Math.abs(rgb[q + 2] - rgb[o + 2]) <= 25) return false; n0++;
    }
    return n0 > 0;
  };
  for (const ch of chains.values()) {
    const y0 = Math.min(...ch.map((P) => P.y0)), y1 = Math.max(...ch.map((P) => P.y1)), hh = y1 - y0 + 1;
    const npx = ch.reduce((a, P) => a + P.pix.length, 0), cover = ch.reduce((a, P) => a + P.y1 - P.y0 + 1, 0), ww = npx / Math.max(cover, 1);
    if (hh < h * 0.08 || hh / Math.max(ww, 1) < 8) continue;
    // 電線桿的上段是插在天空裡的：兩邊（桿子外 6–10 px）都像天空、平順又亮（不是遠方的街景、斑馬線、房子的邊），至少 15 % 的高度
    if (rgb) {
      const rows = new Map(); for (const P of ch) for (const i of P.pix) { const x = i % w, y = (i - x) / w, rr = rows.get(y); if (!rr) rows.set(y, [x, x]); else { rr[0] = Math.min(rr[0], x); rr[1] = Math.max(rr[1], x); } }
      const lum = (x, y) => { const q = (y * w + x) * 4; return rgb[q] * 0.3 + rgb[q + 1] * 0.59 + rgb[q + 2] * 0.11; };
      const smoothSky = (xa, xb, y) => {
        if (xa < 0 || xb >= w) return false; let mn = 1e9, mx = -1e9;
        for (let x = xa; x <= xb; x++) { if (!skyish[y * w + x]) return false; const v = lum(x, y); mn = Math.min(mn, v); mx = Math.max(mx, v); }
        return mx - mn < 30 && (mn + mx) / 2 > 100;
      };
      let sA = 0; for (const [y, [l, rr]] of rows) if (smoothSky(l - 10, l - 6, y) && smoothSky(rr + 6, rr + 10, y)) sA++;
      if (sA < Math.max(h * 0.03, hh * 0.15)) continue;
    }
    const pix = ch.flatMap((P) => P.pix), T = walkPole(pix);
    if (!T || !T.out.length) continue;
    const yEnd = T.out[T.out.length - 1][0];
    if (yEnd - T.out[0][0] + 1 < h * 0.15) continue;
    // 桿子會往下穿過天空、立在地上；橫擔下面吊著的電纜在半空中就結束（兩邊到最後都還是天空）→ 不算
    let ySky = -1;
    for (const [y, xc] of T.out) { const l = xc - T.hw - 8, r2 = xc + T.hw + 8; if (l >= 0 && r2 < w && skyish[y * w + l] && skyish[y * w + r2]) ySky = y; }
    if (yEnd < ySky + h * 0.02) continue;
    poles++;
    for (const i of pix) { const x = i % w, y = (i - x) / w; if (y <= yEnd && Math.abs(x - (T.a + T.b * y)) <= T.hw + 1) markPole(i); }
    for (const [y, xc] of T.out) for (let x = xc - T.hw; x <= xc + T.hw; x++) if (x >= 0 && x < w && !subj[y * w + x]) markPole(y * w + x);
    // 8d. 橫擔、變壓器、路燈的臂：從桿子往旁邊長（顏色跟附近的天空不一樣、不是連續的面、離桿子 ≤ 6 % 寬）→ 跟桿子一起動，不會留在後面。
    //     深度的糊邊（桿子旁邊一圈天空色）不算 → 桿子不會變胖
    const R = Math.max(4, Math.round(w * 0.06)), st = [], lim = pix.length * 3; let grown = 0, gx0 = w, gx1 = 0, gy0 = h, gy1 = 0;
    // 只在「桿子兩邊像天空」、而且真的看到桿子的那段高度往旁邊長（下面是房子、遠處的屋頂，會一路長進去）
    const yG = Math.min(ySky, y1);
    for (const [y, xc] of T.out) for (let x = xc - T.hw; x <= xc + T.hw; x++) if (x >= 0 && x < w && pole[y * w + x]) st.push(y * w + x);
    while (st.length && grown < lim) {
      const i = st.pop(), x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx; if (pole[j] || subj[j] || (cont[j] && D0n[j] >= 0.15) || Math.abs(xx - (T.a + T.b * yy)) > R || yy > yG || !structure(xx, yy)) continue;
        markPole(j); st.push(j); grown++; gx0 = Math.min(gx0, xx); gx1 = Math.max(gx1, xx); gy0 = Math.min(gy0, yy); gy1 = Math.max(gy1, yy);
      }
    }
    // 被框起來的洞（變壓器的身體跟白雲顏色很像，只長到外框）→ 填滿：從框的外緣淹進來淹不到的就是裡面
    if (grown && gx1 > gx0 && gy1 > gy0) {
      const bw = gx1 - gx0 + 3, bh = gy1 - gy0 + 3, out2 = new Uint8Array(bw * bh), q2 = [];
      const P = (x, y) => { const X = x + gx0 - 1, Y = y + gy0 - 1; return X < 0 || Y < 0 || X >= w || Y >= h ? 0 : pole[Y * w + X]; };
      for (let x = 0; x < bw; x++) for (const y of [0, bh - 1]) { out2[y * bw + x] = 1; q2.push(y * bw + x); }
      for (let y = 0; y < bh; y++) for (const x of [0, bw - 1]) { out2[y * bw + x] = 1; q2.push(y * bw + x); }
      while (q2.length) {
        const k = q2.pop(), x = k % bw, y = (k - x) / bw;
        for (const [xx, yy] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (xx >= 0 && yy >= 0 && xx < bw && yy < bh && !out2[yy * bw + xx] && !P(xx, yy)) { out2[yy * bw + xx] = 1; q2.push(yy * bw + xx); }
      }
      for (let y = 1; y < bh - 1; y++) for (let x = 1; x < bw - 1; x++) if (!out2[y * bw + x] && !P(x, y)) { const X = x + gx0 - 1, Y = y + gy0 - 1; if (!subj[Y * w + X]) markPole(Y * w + X); }
    }
  }
  return { lab, cont, pole, D, tF, tN, info: { tau: +tau.toFixed(3), tF, tN, merged: merged / N, near: lab.reduce((a, v) => a + (v === 2), 0) / N, mid: lab.reduce((a, v) => a + (v === 1), 0) / N, sky: sky.reduce((a, b) => a + b, 0) / N, ground: plane ? ground.reduce((a, b) => a + b, 0) / N : 0, plane, comps: size.size, poles, thinPx: thin.reduce((a, b) => a + b, 0), thinComps: dbg.sort((a, b) => b[0] - a[0]).slice(0, 5), w, h } };
}

// 主體遮罩（照片大小）→ 深度圖解析度的 Uint8
function subjAt(mask, W, H, D) {
  const o = new Uint8Array(D.w * D.h);
  for (let y = 0; y < D.h; y++) for (let x = 0; x < D.w; x++) o[y * D.w + x] = mask[Math.min(H - 1, Math.round((y + 0.5) / D.h * H)) * W + Math.min(W - 1, Math.round((x + 0.5) / D.w * W))] > 0.5 ? 1 : 0;
  return o;
}

// DeepLab：最大、最靠中間的非背景區塊 → 它的中心當成點選位置（0..1）
let lastSeg = null;                                  // DeepLab 類別遮罩（最近一次 autoPoint）
// 主體＋碰到它的其他東西（人騎的單車、坐的椅子、牽的狗…）：DeepLab 認得、跟主體有重疊／相鄰的類別區塊都加進來
function withTouching(mask, W, H) {
  if (!lastSeg) return mask;
  const { w, h, a } = lastSeg, sm = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sm[y * w + x] = mask[Math.min(H - 1, Math.round((y + 0.5) / h * H)) * W + Math.min(W - 1, Math.round((x + 0.5) / w * W))] > 0.5 ? 1 : 0;
  const grow = dilate(Float32Array.from(sm), w, h, Math.max(2, Math.round(w * 0.015)));
  const touch = new Set(); for (let i = 0; i < w * h; i++) if (grow[i] && a[i]) touch.add(a[i]);
  if (!touch.size) return mask;
  // 那些類別裡、跟主體連在一起的區塊
  const keep = new Uint8Array(w * h), st = [];
  for (let i = 0; i < w * h; i++) if (grow[i] && touch.has(a[i])) { keep[i] = 1; st.push(i); }
  while (st.length) { const i = st.pop(), x = i % w, y = (i - x) / w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !keep[j] && touch.has(a[j])) { keep[j] = 1; st.push(j); } }
  const add = resample({ w, h, a: Float32Array.from(keep) }, W, H), out = new Float32Array(mask);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], add[i] > 0.5 ? Math.min(1, add[i] * 1.2) : 0);
  return out;
}
function autoPoint(canvas) {
  const r = deeplab.segment(canvas);
  const m = r.categoryMask, w = m.width, h = m.height, a = Uint8Array.from(m.getAsUint8Array());
  r.close?.();
  lastSeg = { w, h, a };
  // DeepLab（PASCAL VOC）類別：人、動物優先（單車女孩那張之前選到花籃）
  const PRI = { 15: 3, 3: 2.5, 8: 2.5, 10: 2.5, 12: 2.5, 13: 2.5, 17: 2.5 };
  const cnt = new Map();
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const c = a[y * w + x]; if (!c) continue;
    const wgt = 1 - 0.6 * Math.hypot(x / w - 0.5, y / h - 0.55);   // 偏好畫面中間
    const e = cnt.get(c) || { c, n: 0, raw: 0, sx: 0, sy: 0 };
    e.n += wgt; e.raw++; e.sx += x * wgt; e.sy += y * wgt; cnt.set(c, e);
  }
  let best = null;
  for (const e of cnt.values()) { e.score = e.n * (PRI[e.c] || 1); if (e.raw > (w * h / 4) * 0.004 && (!best || e.score > best.score)) best = e; }
  if (!best) return null;                                          // 沒認出來 → 交給 bestCut 多點試
  // 點在「那個類別真的有的像素」上、離重心最近的一點（人騎在單車上，重心可能落在單車）
  const gx = best.sx / best.n, gy = best.sy / best.n; let bx = gx, by = gy, bd = 1e18;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (a[y * w + x] === best.c) { const d = (x - gx) ** 2 + (y - gy) ** 2; if (d < bd) { bd = d; bx = x; by = y; } }
  return { x: bx / w, y: by / h, cls: best.c };
}

// DeepLab 沒認出來（飛機、物件…）：在幾個點各切一次，挑最像「主體」的：面積 2–45 %、碰到邊的少、輪廓緊實
function bestCut(canvas) {
  const pts = [[0.5, 0.42], [0.5, 0.58], [0.34, 0.5], [0.66, 0.5], [0.5, 0.72], [0.34, 0.32], [0.66, 0.32]];
  let best = null;
  for (const [x, y] of pts) {
    const m = cutAt(canvas, { x, y }), { w, h, a } = m;
    let n = 0, edge = 0, sx = 0, sy = 0;
    for (let yy = 0; yy < h; yy += 2) for (let xx = 0; xx < w; xx += 2) { if (a[yy * w + xx] > 0.5) { n++; sx += xx; sy += yy; if (xx < 4 || yy < 4 || xx > w - 5 || yy > h - 5) edge++; } }
    const area = n / (w * h / 4);
    if (area < 0.02 || area > 0.45) continue;
    const score = Math.min(area, 0.2) * 5 - edge / Math.max(n, 1) * 40 - Math.hypot(sx / n / w - 0.5, sy / n / h - 0.5);
    if (!best || score > best.score) best = { score, p: { x: sx / n / w, y: sy / n / h } };
  }
  return best ? best.p : { x: 0.5, y: 0.55 };
}

// MagicTouch 在 (x,y) 那一點切出主體 → Float32 信心度遮罩（跟 canvas 同大小）
function cutAt(canvas, pt) {
  const r = magic.segment(canvas, { keypoint: { x: pt.x, y: pt.y } });
  const masks = r.confidenceMasks;
  // 哪一張是前景：在點選位置信心度比較高的那張
  let best = masks[0];
  if (masks.length > 1) {
    const at = (m) => { const a = m.getAsFloat32Array(); return a[Math.min(m.height - 1, Math.round(pt.y * m.height)) * m.width + Math.min(m.width - 1, Math.round(pt.x * m.width))]; };
    best = at(masks[1]) > at(masks[0]) ? masks[1] : masks[0];
  }
  const out = { w: best.width, h: best.height, a: new Float32Array(best.getAsFloat32Array()) };
  r.close?.();
  return out;
}

// ------------------------------------------------------------------ image helpers
function resample(mask, W, H) {       // 遮罩放到照片大小（雙線性）
  const { w, h, a } = mask, out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const fy = Math.min(h - 1, (y + 0.5) * h / H - 0.5), y0 = Math.max(0, Math.floor(fy)), y1 = Math.min(h - 1, y0 + 1), ty = Math.max(0, fy - y0);
    for (let x = 0; x < W; x++) {
      const fx = Math.min(w - 1, (x + 0.5) * w / W - 0.5), x0 = Math.max(0, Math.floor(fx)), x1 = Math.min(w - 1, x0 + 1), tx = Math.max(0, fx - x0);
      out[y * W + x] = (a[y0 * w + x0] * (1 - tx) + a[y0 * w + x1] * tx) * (1 - ty) + (a[y1 * w + x0] * (1 - tx) + a[y1 * w + x1] * tx) * ty;
    }
  }
  return out;
}
// 只留跟點選位置連在一起的那一塊（雜點、遠處別的東西不要）
function keepComponent(m, W, H, pt) {
  const on = new Uint8Array(W * H); for (let i = 0; i < m.length; i++) on[i] = m[i] > 0.5 ? 1 : 0;
  let sx = Math.round(pt.x * (W - 1)), sy = Math.round(pt.y * (H - 1));
  if (!on[sy * W + sx]) {                                     // 點到邊上：找附近最近的前景
    let found = false;
    for (let r = 1; r < 60 && !found; r++) for (let dy = -r; dy <= r && !found; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = sx + dx, y = sy + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (on[y * W + x]) { sx = x; sy = y; found = true; break; }
    }
    if (!found) return m;
  }
  const keep = new Uint8Array(W * H), st = [sy * W + sx]; keep[st[0]] = 1;
  while (st.length) {
    const i = st.pop(), x = i % W, y = (i - x) / W;
    if (x > 0 && on[i - 1] && !keep[i - 1]) { keep[i - 1] = 1; st.push(i - 1); }
    if (x < W - 1 && on[i + 1] && !keep[i + 1]) { keep[i + 1] = 1; st.push(i + 1); }
    if (y > 0 && on[i - W] && !keep[i - W]) { keep[i - W] = 1; st.push(i - W); }
    if (y < H - 1 && on[i + W] && !keep[i + W]) { keep[i + W] = 1; st.push(i + W); }
  }
  // 邊緣保留柔和的信心度（0.5 附近的過渡），內部是 1
  const out = new Float32Array(W * H);
  for (let i = 0; i < out.length; i++) {
    if (keep[i]) out[i] = 1;
    else { const x = i % W, y = (i - x) / W; const nb = (x > 0 && keep[i - 1]) || (x < W - 1 && keep[i + 1]) || (y > 0 && keep[i - W]) || (y < H - 1 && keep[i + W]); out[i] = nb ? m[i] : 0; }
  }
  return out;
}
function dilate(m, W, H, r) {        // 二值膨脹（分開做水平、垂直）
  const t = new Uint8Array(W * H), o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { let last = -1e9; for (let x = 0; x < W; x++) { if (m[y * W + x] > 0.3) last = x; t[y * W + x] = x - last <= r ? 1 : 0; } last = 1e9; for (let x = W - 1; x >= 0; x--) { if (m[y * W + x] > 0.3) last = x; if (last - x <= r) t[y * W + x] = 1; } }
  for (let x = 0; x < W; x++) { let last = -1e9; for (let y = 0; y < H; y++) { if (t[y * W + x]) last = y; o[y * W + x] = y - last <= r ? 1 : 0; } last = 1e9; for (let y = H - 1; y >= 0; y--) { if (t[y * W + x]) last = y; if (last - y <= r) o[y * W + x] = 1; } }
  return o;
}
// push-pull 補洞：hole = 1 的地方用周圍的顏色補
function pushPull(rgba, hole, W, H) {
  const lv = [];
  let w = W, h = H;
  let C = new Float32Array(w * h * 3), A = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { const a = hole[i] ? 0 : 1; A[i] = a; C[i * 3] = rgba[i * 4] * a; C[i * 3 + 1] = rgba[i * 4 + 1] * a; C[i * 3 + 2] = rgba[i * 4 + 2] * a; }
  lv.push({ w, h, C, A });
  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), nC = new Float32Array(nw * nh * 3), nA = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let s = 0, r = 0, g = 0, b = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const xx = Math.min(w - 1, x * 2 + dx), yy = Math.min(h - 1, y * 2 + dy), j = yy * w + xx;
        s += A[j]; r += C[j * 3]; g += C[j * 3 + 1]; b += C[j * 3 + 2];
      }
      const k = y * nw + x; nA[k] = s / 4; nC[k * 3] = r / 4; nC[k * 3 + 1] = g / 4; nC[k * 3 + 2] = b / 4;
    }
    w = nw; h = nh; C = nC; A = nA; lv.push({ w, h, C, A });
  }
  // 往上：每一層把不足的權重用上一層（已補滿）的顏色補上
  for (let l = lv.length - 2; l >= 0; l--) {
    const f = lv[l], c = lv[l + 1];
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const k = y * f.w + x, a = f.A[k];
      if (a >= 0.999) continue;
      // 上一層用雙線性取（之前取最近的一格 → 補出來是一塊一塊的方格）
      const fx = Math.min(c.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), fy = Math.min(c.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(c.w - 1, x0 + 1), y1 = Math.min(c.h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      const wts = [[y0 * c.w + x0, (1 - tx) * (1 - ty)], [y0 * c.w + x1, tx * (1 - ty)], [y1 * c.w + x0, (1 - tx) * ty], [y1 * c.w + x1, tx * ty]];
      for (let ch = 0; ch < 3; ch++) {
        let v = 0; for (const [j, wgt] of wts) v += wgt * c.C[j * 3 + ch] / Math.max(c.A[j], 1e-6);
        f.C[k * 3 + ch] = f.C[k * 3 + ch] + (1 - a) * v;
      }
      f.A[k] = 1;
    }
  }
  const out = new Uint8ClampedArray(rgba.length), L0 = lv[0];
  for (let i = 0; i < W * H; i++) { const a = Math.max(L0.A[i], 1e-6); out[i * 4] = L0.C[i * 3] / a; out[i * 4 + 1] = L0.C[i * 3 + 1] / a; out[i * 4 + 2] = L0.C[i * 3 + 2] / a; out[i * 4 + 3] = 255; }
  return out;
}

// 細的洞（電線桿、手臂、單車的管子後面）：同一排（或同一欄）兩邊的顏色直接內插 → 雲的邊、屋簷、地上的線會接起來
// （push-pull 只會糊成一片；頭一動，桿子後面就露出一條白白的帶子）。兩個方向取「洞比較窄」的那個，太寬的還是用 push-pull
function thinFill(px, hole, W, H, maxRun) {
  const best = new Uint16Array(W * H).fill(65535), val = new Float32Array(W * H * 3);
  const run = (n, at) => {                          // at(k) → 像素 index（沿著這一排／欄）
    let k = 0;
    while (k < n) {
      if (!hole[at(k)]) { k++; continue; }
      let e = k; while (e < n && hole[at(e)]) e++;
      const len = e - k;
      if (k > 0 && e < n && len <= maxRun) {
        // 兩邊各取外面 6 格的中位數（電線這種 1–2 px 的細線不會被拉成一整條橫紋；橫擔那種寬的照樣接過去）
        const side = (from, dir) => { const v = [[], [], []]; for (let q = from, m = 0; q >= 0 && q < n && m < 6 && !hole[at(q)]; q += dir, m++) for (let c = 0; c < 3; c++) v[c].push(px[at(q) * 4 + c]); return v.map((a) => a.sort((x, y) => x - y)[a.length >> 1]); };
        const A = side(k - 1, -1), B = side(e, 1);
        for (let q = k; q < e; q++) {
          const i = at(q); if (len >= best[i]) continue;
          const t = (q - k + 1) / (len + 1); best[i] = len;
          for (let c = 0; c < 3; c++) val[i * 3 + c] = A[c] * (1 - t) + B[c] * t;
        }
      }
      k = e;
    }
  };
  for (let y = 0; y < H; y++) run(W, (k) => y * W + k);
  for (let x = 0; x < W; x++) run(H, (k) => k * W + x);
  for (let i = 0; i < W * H; i++) if (best[i] !== 65535) for (let c = 0; c < 3; c++) px[i * 4 + c] = val[i * 3 + c];
  // 洞裡面上下抹勻一點（每一排各自內插 → 會有一格一格的橫紋；用內插的跟 push-pull 的排交界也會有方塊）
  const tmp = new Float32Array(3), R = 3;
  for (let x = 0; x < W; x++) {
    const col = new Float32Array(H * 3); for (let y = 0; y < H; y++) for (let c = 0; c < 3; c++) col[y * 3 + c] = px[(y * W + x) * 4 + c];
    for (let y = 0; y < H; y++) {
      if (!hole[y * W + x]) continue;
      tmp.fill(0); let n = 0;
      for (let d = -R; d <= R; d++) { const yy = y + d; if (yy < 0 || yy >= H || !hole[yy * W + x]) continue; for (let c = 0; c < 3; c++) tmp[c] += col[yy * 3 + c]; n++; }
      for (let c = 0; c < 3; c++) px[(y * W + x) * 4 + c] = tmp[c] / n;
    }
  }
  return px;
}

// ------------------------------------------------------------------ storage (IndexedDB)
const DBN = 'phone-wallpaper-user', STORE = 'scenes';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DBN, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const tx = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction(STORE, mode); const st = t.objectStore(STORE); const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
export async function loadUserScenes() { try { return (await tx('readonly', (s) => s.getAll())) || []; } catch (e) { return []; } }
export const saveUserScene = (rec) => tx('readwrite', (s) => s.put(rec));
export const deleteUserScene = (id) => tx('readwrite', (s) => s.delete(id));

// 存的紀錄 → scenes.js 的設定
export function sceneFromRecord(rec) {
  if (rec.far) {
    // 新的：遠／中／近＋主體（深度格子在 geo 裡）
    const urls = { far: URL.createObjectURL(rec.far), mid: URL.createObjectURL(rec.mid), near: URL.createObjectURL(rec.near), subject: URL.createObjectURL(rec.subject) };
    return {
      id: rec.id, title: rec.title, sub: '自己的照片', user: true, geoData: rec.geo, urls, thumb: URL.createObjectURL(rec.thumb),
      layers: { far: {}, mid: {}, near: { front: rec.geo.nearFront !== false }, subject: { front: true } },        // 主體也照遠近（電線桿在中景、狗在近景）
      clock: rec.clock, uiShadow: 'rgba(0, 0, 0, .35)', bg: [0x6a6a6a, 0x101010],
    };
  }
  const urls = { bg: URL.createObjectURL(rec.bg), subject: URL.createObjectURL(rec.subject) };
  const [, H] = rec.geo.size;
  return {
    id: rec.id, title: rec.title, sub: '自己的照片', user: true, geoData: rec.geo, urls, thumb: URL.createObjectURL(rec.thumb),
    layers: {
      bg: { lin: [0, 0.5, H, 0.18] },                 // 上遠下近
      subject: { depth: -0.04, front: true },
    },
    clock: rec.clock, uiShadow: 'rgba(0, 0, 0, .35)', bg: [0x6a6a6a, 0x101010],
  };
}

// ------------------------------------------------------------------ editor UI
const css = `
#editor { position: absolute; inset: 0; z-index: 6; background: #0b0d10; display: none; flex-direction: column; color: #fff;
  font: 500 calc(var(--w) * .036) / 1.4 "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif; }
#editor.open { display: flex; }
#edc { flex: 1; min-height: 0; width: 100%; object-fit: contain; touch-action: none; cursor: crosshair; }
.edbar { padding: 3% 4% 5%; display: grid; gap: .6em; background: rgba(255,255,255,.06); }
.edhint { opacity: .75; text-align: center; font-size: .92em; }
.edrow { display: flex; gap: .5em; justify-content: center; align-items: center; }
.edrow button { flex: 1; padding: .55em .4em; border: 0; border-radius: 999px; background: rgba(255,255,255,.14); color: #fff; font: inherit; cursor: pointer; }
.edrow button.on { background: #fff; color: #1d6fd0; }
.edrow button.pri { background: #1d6fd0; color: #fff; font-weight: 700; }
.edrow input { flex: 1; }
#edbusy { position: absolute; inset: 0; display: none; place-items: center; background: rgba(0,0,0,.55); font-weight: 700; text-align: center; padding: 10%; }
#edbusy.on { display: grid; }
`;
let ui = null;
function buildUI(root) {
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const d = document.createElement('div'); d.id = 'editor';
  d.innerHTML = `<canvas id="edc"></canvas>
    <div class="edbar">
      <div class="edhint" id="edhint">藍色＝在時間前面。點一下加入（例如電線桿、樹），再點一次取消</div>
      <div class="edrow"><button data-font="ref">細字</button><button data-font="rounded">圓字</button><button data-mode="line">一行</button><button data-mode="stack">兩行</button></div>
      <label class="edrow">時間高低 <input id="edpos" type="range" min="0" max="100" value="50"></label>
      <div class="edrow"><button id="edReset">重選主體</button><button id="edCancel">取消</button><button id="edOk" class="pri">完成</button></div>
    </div>
    <div id="edbusy">處理中…</div>`;
  root.appendChild(d);
  ui = { root: d, c: d.querySelector('#edc'), busy: d.querySelector('#edbusy'), pos: d.querySelector('#edpos'), hint: d.querySelector('#edhint') };
  return ui;
}

// 主體的頂端 → 預設的時間位置（數字下緣蓋到主體頭頂往下一點）
function clockFor(state) {
  const { W, H, win, font, mode, pos } = state, mask = state.clockMask || state.mask;   // 時間的位置跟著第一個主體（加電線桿不會讓時間跳走）
  let top = 1;
  for (let y = 0; y < H && top === 1; y += 2) for (let x = Math.round(win[0]); x < win[0] + win[2]; x += 3) if (mask[y * W + x] > 0.5) { top = (y - win[1]) / win[3]; break; }
  const hgt = mode === 'stack' ? 0.36 : 0.27;
  let y1 = Math.min(0.62, Math.max(0.32, top + (mode === 'stack' ? 0.1 : 0.07)));
  y1 += (pos - 50) / 50 * 0.18;                      // 滑桿：上下 ±18 %
  y1 = Math.min(0.88, Math.max(0.13 + hgt, y1));
  const y0 = y1 - hgt;
  return { rect: [0.1, y0, 0.9, y1], rot: { x: -0.05, y: -0.15 }, ramp: [1, 1], near: 0.06, font, layout: mode === 'stack' ? { mode: 'stack', stagger: 0.45, gap: -0.04 } : { mode: 'line' } };
}

function drawPreview(state) {
  const { W, H, win, img, mask } = state, c = ui.c;
  c.width = Math.round(win[2]); c.height = Math.round(win[3]);
  const g = c.getContext('2d');
  g.drawImage(img, win[0], win[1], win[2], win[3], 0, 0, c.width, c.height);
  // 背景壓暗、主體保持亮
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const m = mask[Math.min(H - 1, Math.round(y + win[1])) * W + Math.min(W - 1, Math.round(x + win[0]))];
    const k = 0.3 + 0.7 * m, i = (y * c.width + x) * 4;
    d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
    if (m > 0.5) { d[i] = d[i] * 0.8; d[i + 1] = d[i + 1] * 0.85 + 30; d[i + 2] = d[i + 2] * 0.8 + 60; }   // 主體淡淡的藍
    else if (state.AL) {                                                                                   // 近的那層：淡淡的綠（也在時間前面）
      const D = state.D, dx = Math.min(D.w - 1, Math.floor((x + win[0]) / W * D.w)), dy = Math.min(D.h - 1, Math.floor((y + win[1]) / H * D.h));
      const l = state.AL.lab[dy * D.w + dx];
      if (l === 2) { d[i] = d[i] * 0.75 + 20; d[i + 1] = d[i + 1] * 0.8 + 60; d[i + 2] = d[i + 2] * 0.75 + 10; }
      else if (l === 1) { d[i] = d[i] * 0.8 + 45; d[i + 1] = d[i + 1] * 0.8 + 32; d[i + 2] = d[i + 2] * 0.7; }   // 中：淡淡的黃；遠：只壓暗
    }
  }
  g.putImageData(id, 0, 0);
  // 時間放哪裡（框）
  const ck = clockFor(state).rect;
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.setLineDash([10, 8]); g.lineWidth = Math.max(2, c.width / 200);
  g.strokeRect(ck[0] * c.width, ck[1] * c.height, (ck[2] - ck[0]) * c.width, (ck[3] - ck[1]) * c.height);
  g.setLineDash([]); g.fillStyle = 'rgba(255,255,255,.95)'; g.font = `700 ${Math.round(c.width * 0.06)}px sans-serif`; g.textAlign = 'center';
  g.fillText(state.mode === 'stack' ? '12 / 34' : '12:34', (ck[0] + ck[2]) / 2 * c.width, (ck[1] + ck[3]) / 2 * c.height + c.width * 0.02);
  ui.root.querySelectorAll('[data-font]').forEach((b) => b.classList.toggle('on', b.dataset.font === state.font));
  ui.root.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === state.mode));
}

const toBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob(res, type, q));

// 打開編輯器：file = 使用者選的照片（File／Blob）。完成 → resolve(紀錄)；取消 → resolve(null)
export async function editPhoto(file, root, count) {
  if (!ui) buildUI(root);
  ui.root.classList.add('open'); ui.busy.classList.add('on'); ui.busy.textContent = '讀取照片、載入切主體的模型…';
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const s = Math.min(1, MAXSIDE / Math.max(bmp.width, bmp.height));
    const W = Math.round(bmp.width * s), H = Math.round(bmp.height * s);
    const img = document.createElement('canvas'); img.width = W; img.height = H;
    img.getContext('2d').drawImage(bmp, 0, 0, W, H);
    await models();
    ui.busy.textContent = '找主體…';
    await new Promise((r) => setTimeout(r, 30));
    let pt = autoPoint(img) || bestCut(img);
    // 視窗：照片裡最大的手機比例框（×0.88），水平方向對準主體
    let ww = Math.min(W, H * ASPECT), wh = ww / ASPECT; ww *= MARGIN; wh *= MARGIN;
    const winFor = (px) => [Math.min(W - ww - (W - ww) * 0.0, Math.max(0, px * W - ww / 2)), (H - wh) / 2, ww, wh];
    const state = { W, H, img, font: 'ref', mode: 'line', pos: 50 };
    const comp = (p) => keepComponent(resample(cutAt(img, p), W, H), W, H, p);
    state.mask = withTouching(comp(pt), W, H); state.win = winFor(pt.x);
    const autoMask = state.mask.slice(); state.clockMask = autoMask;
    // 點一下：沒選到的地方 → 加進前景；已經是前景 → 把那一塊拿掉
    const area = (c) => { let n = 0; for (let k = 0; k < c.length; k += 7) if (c[k] > 0.5) n++; return n / (c.length / 7); };
    const toggle = (p) => {
      const i = Math.min(H - 1, Math.round(p.y * (H - 1))) * W + Math.min(W - 1, Math.round(p.x * (W - 1)));
      const m = state.mask;
      let c = null;
      if (m[i] <= 0.5 && state.D) c = traceThin(state.D, W, H, p);         // 先試「細長的東西」（電線桿）
      if (!c) c = comp(p);
      // 細的東西（電線桿、電線）點不準：切出來的是一大片天空／地面 → 在附近左右找，挑切出來最小、但不是空的那一塊
      if (m[i] <= 0.5 && !c.thin && area(c) > 0.12) {
        let best = c, ba = area(c);
        for (const dx of [-14, -10, -7, -4, 4, 7, 10, 14]) {
          const q = { x: p.x + dx / W, y: p.y }, cc = comp(q), a = area(cc);
          if (a > 0.0006 && a < ba) { best = cc; ba = a; }
        }
        c = best;
      }
      if (m[i] > 0.5) { for (let k = 0; k < m.length; k++) if (c[k] > 0.5) m[k] = 0; }
      else for (let k = 0; k < m.length; k++) m[k] = Math.max(m[k], c[k]);
    };
    window.__edToggle = toggle;                       // 測試用
    ui.busy.classList.remove('on');
    drawPreview(state);
    // 遠近（背景裡先跑）：好了就把「近的那層」畫成綠色
    ui.hint.textContent = '估計遠近中…（第一次要下載約 27 MB 的模型）';
    state.depthP = estimateDepth(img).then((D) => {
      state.D = D;
      state.AL = autoLayers(D, subjAt(state.mask, W, H, D), rgbFor(img, D));
      ui.hint.textContent = '自動判定：藍＝主體、綠＝近（都在時間前面）、黃＝中、暗＝遠。點一下加入（例如電線桿），再點一次取消';
      if (ui.root.classList.contains('open')) drawPreview(state);
      return D;
    }).catch((err) => { console.warn('depth', err); ui.hint.textContent = '遠近估不出來（沒網路？）→ 用一般的拆法。藍色＝在時間前面，點一下加入／取消'; return null; });
    return await new Promise((resolve) => {
      const done = (v) => { ui.c.onpointerdown = null; ui.root.onclick = null; ui.pos.oninput = null; resolve(v); };
      ui.c.onpointerdown = (e) => {
        const r = ui.c.getBoundingClientRect();
        // canvas 是 object-fit: contain → 換算到實際畫面
        const k = Math.min(r.width / ui.c.width, r.height / ui.c.height), ox = r.left + (r.width - ui.c.width * k) / 2, oy = r.top + (r.height - ui.c.height * k) / 2;
        const fx = (e.clientX - ox) / k, fy = (e.clientY - oy) / k;
        if (fx < 0 || fy < 0 || fx > ui.c.width || fy > ui.c.height) return;
        const p = { x: (state.win[0] + fx) / W, y: (state.win[1] + fy) / H };
        toggle(p); if (state.D) state.AL = autoLayers(state.D, subjAt(state.mask, W, H, state.D), rgbFor(img, state.D)); drawPreview(state);
      };
      ui.pos.value = 50; ui.pos.oninput = () => { state.pos = +ui.pos.value; drawPreview(state); };
      ui.root.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.font) { state.font = b.dataset.font; drawPreview(state); }
        else if (b.dataset.mode) { state.mode = b.dataset.mode; drawPreview(state); }
        else if (b.id === 'edReset') { state.mask = autoMask.slice(); if (state.D) state.AL = autoLayers(state.D, subjAt(state.mask, W, H, state.D), rgbFor(img, state.D)); drawPreview(state); }
        else if (b.id === 'edCancel') { ui.root.classList.remove('open'); done(null); }
        else if (b.id === 'edOk') {
          ui.busy.textContent = '估計遠近、拆圖層…'; ui.busy.classList.add('on');
          await state.depthP;
          await new Promise((r) => setTimeout(r, 30));
          const rec = state.D ? await buildLayered(state, count) : await build(state, count);
          ui.busy.classList.remove('on'); ui.root.classList.remove('open');
          done(rec);
        }
      };
    });
  } catch (err) {
    console.error(err);
    ui.busy.textContent = '這張照片處理不了（' + (err && err.message || err) + '）'; ui.busy.classList.add('on');
    await new Promise((r) => setTimeout(r, 2500));
    ui.busy.classList.remove('on'); ui.root.classList.remove('open');
    return null;
  }
}

async function build(state, count) {
  const { W, H, img, mask, win } = state;
  const src = img.getContext('2d').getImageData(0, 0, W, H);
  // 主體：照片 × 遮罩
  const sub = document.createElement('canvas'); sub.width = W; sub.height = H;
  const sd = new ImageData(new Uint8ClampedArray(src.data), W, H);
  let edges = '';
  for (let i = 0; i < W * H; i++) sd.data[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (mask[i] - 0.25) / 0.5)));
  const touches = (pred) => { for (let i = 0; i < W * H; i++) if (sd.data[i * 4 + 3] > 80 && pred(i % W, (i - i % W) / W)) return true; return false; };
  if (touches((x) => x < 2)) edges += 'l'; if (touches((x) => x > W - 3)) edges += 'r';
  if (touches((x, y) => y < 2)) edges += 't'; if (touches((x, y) => y > H - 3)) edges += 'b';
  sub.getContext('2d').putImageData(sd, 0, 0);
  // 背景：主體（往外擴一點）挖掉 → push-pull 補（半解析度算，再放大貼回洞裡）
  const hs = 0.5, w2 = Math.round(W * hs), h2 = Math.round(H * hs);
  const small = document.createElement('canvas'); small.width = w2; small.height = h2;
  small.getContext('2d').drawImage(img, 0, 0, w2, h2);
  const m2 = resample({ w: W, h: H, a: mask }, w2, h2);
  const hole = dilate(m2, w2, h2, Math.round(w2 * 0.025));
  const filled = pushPull(small.getContext('2d').getImageData(0, 0, w2, h2).data, hole, w2, h2);
  const fc = document.createElement('canvas'); fc.width = w2; fc.height = h2;
  fc.getContext('2d').putImageData(new ImageData(filled, w2, h2), 0, 0);
  const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
  const bgc = bg.getContext('2d');
  bgc.drawImage(img, 0, 0);
  // 洞：補好的顏色模糊一點（不要看到方塊），用遮罩柔和地蓋上
  const hb = document.createElement('canvas'); hb.width = W; hb.height = H;
  const hbc = hb.getContext('2d'); hbc.filter = 'blur(6px)'; hbc.drawImage(fc, 0, 0, W, H); hbc.filter = 'none';
  const hm = document.createElement('canvas'); hm.width = w2; hm.height = h2;
  const hmd = new ImageData(w2, h2); for (let i = 0; i < w2 * h2; i++) hmd.data[i * 4 + 3] = hole[i] ? 255 : 0;
  hm.getContext('2d').putImageData(hmd, 0, 0);
  hbc.globalCompositeOperation = 'destination-in'; hbc.filter = 'blur(4px)'; hbc.drawImage(hm, 0, 0, W, H); hbc.filter = 'none';
  bgc.drawImage(hb, 0, 0);
  // 時間的玻璃：背景在時間那塊很亮 → 用帶色的玻璃（白玻璃看不清）
  const clock = clockFor(state);
  const [cx0, cy0, cx1, cy1] = clock.rect;
  const bd = bgc.getImageData(win[0] + cx0 * win[2], win[1] + cy0 * win[3], Math.max(1, (cx1 - cx0) * win[2]), Math.max(1, (cy1 - cy0) * win[3])).data;
  let lum = 0; for (let i = 0; i < bd.length; i += 16) lum += (bd[i] + bd[i + 1] + bd[i + 2]) / 3; lum /= bd.length / 16;
  Object.assign(clock, { tint: lum > 165 ? 0xf2e8d8 : 0xe4f4ff });   // 玻璃質感照小獵犬那張；亮的背景給一點暖色
  // 縮圖
  const th = document.createElement('canvas'); th.width = 240; th.height = Math.round(240 / ASPECT);
  const tc = th.getContext('2d'); tc.drawImage(bg, win[0], win[1], win[2], win[3], 0, 0, th.width, th.height); tc.drawImage(sub, win[0], win[1], win[2], win[3], 0, 0, th.width, th.height);
  const id = 'u' + Date.now().toString(36);
  return {
    id, title: '我的照片 ' + (count + 1), created: Date.now(),
    bg: await toBlob(bg, 'image/jpeg', 0.9), subject: await toBlob(sub, 'image/png'), thumb: await toBlob(th, 'image/jpeg', 0.85),
    geo: { size: [W, H], window: win.map((v) => Math.round(v)), layers: [{ name: 'bg', edges: 'lrtb' }, { name: 'subject', edges }] },
    clock,
  };
}

// ------------------------------------------------------------------ 遠／中／近＋主體
function maskCanvas(a, w, h) {                       // Float32 0..1 → 只有 alpha 的 canvas
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const id = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) id.data[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, a[i])));
  c.getContext('2d').putImageData(id, 0, 0); return c;
}
function withAlpha(colorCanvas, aHalf, w2, h2, blur = 2) {   // 全尺寸顏色 × 半尺寸 alpha（放大、柔一點）
  const W = colorCanvas.width, H = colorCanvas.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.drawImage(colorCanvas, 0, 0);
  g.globalCompositeOperation = 'destination-in'; g.filter = 'blur(' + blur + 'px)'; g.drawImage(maskCanvas(aHalf, w2, h2), 0, 0, W, H); g.filter = 'none';
  return c;
}
// 洞（半尺寸）用 push-pull 補，貼回全尺寸。paste：只貼這一塊（比洞小）——洞擴大是為了「從邊緣外面取色」（邊上混到前景顏色的像素不拿），
// 但擴出去那圈本來就看得到，貼上補的顏色會變成一圈糊的 → 那圈留原圖
function filledCopy(img, holeHalf, w2, h2, paste = holeHalf) {
  const W = img.width, H = img.height;
  const small = document.createElement('canvas'); small.width = w2; small.height = h2; small.getContext('2d').drawImage(img, 0, 0, w2, h2);
  const filled = thinFill(pushPull(small.getContext('2d').getImageData(0, 0, w2, h2).data, holeHalf, w2, h2), holeHalf, w2, h2, Math.round(w2 * 0.2));
  const fc = document.createElement('canvas'); fc.width = w2; fc.height = h2; fc.getContext('2d').putImageData(new ImageData(filled, w2, h2), 0, 0);
  const out = document.createElement('canvas'); out.width = W; out.height = H; const og = out.getContext('2d'); og.drawImage(img, 0, 0);
  const hb = document.createElement('canvas'); hb.width = W; hb.height = H;
  const hbc = hb.getContext('2d'); hbc.filter = 'blur(2px)'; hbc.drawImage(fc, 0, 0, W, H); hbc.filter = 'none';
  hbc.globalCompositeOperation = 'destination-in'; hbc.filter = 'blur(3px)';
  hbc.drawImage(maskCanvas(Float32Array.from(paste), w2, h2), 0, 0, W, H); hbc.filter = 'none';
  og.drawImage(hb, 0, 0);
  return out;
}
function padMirror(c, px, py) {                       // 四周鏡射補邊（頭動很多也不會露邊）
  const W = c.width, H = c.height, o = document.createElement('canvas'); o.width = W + 2 * px; o.height = H + 2 * py;
  const g = o.getContext('2d');
  for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) {
    g.save();
    // 中間：原圖；左右上下：鏡射（貼齊原圖的邊）
    g.translate(px + (sx === 0 ? 0 : sx < 0 ? 0 : 2 * W), py + (sy === 0 ? 0 : sy < 0 ? 0 : 2 * H));
    g.scale(sx === 0 ? 1 : -1, sy === 0 ? 1 : -1);
    g.drawImage(c, 0, 0);
    g.restore();
  }
  return o;
}
// 每一層在自己的深度區間裡照 D 排遠近 → 深度格子（頂點在格線上；沒內容的格子用旁邊補）
function depthGrid(D, alpha, w2, h2, f, nx = 24, ny = 48) {
  const g = [], have = [];
  for (let j = 0; j <= ny; j++) {
    g.push([]); have.push([]);
    for (let i = 0; i <= nx; i++) {
      const x0 = Math.max(0, Math.floor((i - 0.5) / nx * w2)), x1 = Math.min(w2, Math.ceil((i + 0.5) / nx * w2));
      const y0 = Math.max(0, Math.floor((j - 0.5) / ny * h2)), y1 = Math.min(h2, Math.ceil((j + 0.5) / ny * h2));
      let sum = 0, n = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const k = y * w2 + x; if (alpha[k] > 0.5) { sum += D[k]; n++; } }
      if (n) { g[j].push(f(sum / n)); have[j].push(1); }
      else { g[j].push(0); have[j].push(0); }
    }
  }
  for (let it = 0; it < 80; it++) {                   // 空的格子：一圈一圈用旁邊的平均補
    let left = 0; const add = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) if (!have[j][i]) {
      let sum = 0, n = 0;
      for (const [dj, di] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const a = j + dj, b = i + di; if (a >= 0 && a <= ny && b >= 0 && b <= nx && have[a][b]) { sum += g[a][b]; n++; } }
      if (n) add.push([j, i, sum / n]); else left++;
    }
    for (const [j, i, v] of add) { g[j][i] = v; have[j][i] = 1; }
    if (!left) break;
  }
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) if (!have[j][i]) g[j][i] = f(0.5);
  return { nx, ny, d: g.map((r) => r.map((v) => +v.toFixed(4))) };
}
function edgesOf(a, w, h) {
  let e = '';
  const t = (f) => { for (let k = 0; k < w * h; k++) { const x = k % w, y = (k - x) / w; if (a[k] > 0.3 && f(x, y)) return true; } return false; };
  if (t((x) => x < 1)) e += 'l'; if (t((x) => x > w - 2)) e += 'r'; if (t((x, y) => y < 1)) e += 't'; if (t((x, y) => y > h - 2)) e += 'b';
  return e;
}

async function buildLayered(state, count) {
  const { W, H, img, win, D: DD } = state;
  const w2 = Math.round(W * 0.5), h2 = Math.round(H * 0.5);
  // 自動判定（深度跳躍切區塊、天空、地面平面、電線桿）→ 標籤放大到半尺寸（雙線性 → 邊是柔的）
  const sLow = subjAt(state.mask, W, H, DD), AL = autoLayers(DD, sLow, rgbFor(img, DD)), { tF, tN } = AL;
  if (window.__dbg) Object.assign(window.__dbg, { AL, DD });          // 測試用
  // 併進主體的碎塊 → 主體遮罩也加上（照片大小）
  const xs = resample({ w: DD.w, h: DD.h, a: Float32Array.from(AL.lab, (l, i) => (l === 3 && !sLow[i] ? 1 : 0)) }, W, H);
  const mask = Float32Array.from(state.mask, (v, i) => Math.max(v, Math.min(1, xs[i] * 1.5)));
  const up = (fn) => resample({ w: DD.w, h: DD.h, a: Float32Array.from(AL.lab, fn) }, w2, h2);
  const contH = resample({ w: DD.w, h: DD.h, a: Float32Array.from(AL.cont) }, w2, h2);
  const D = resample({ w: DD.w, h: DD.h, a: AL.D }, w2, h2), S = resample({ w: W, h: H, a: mask }, w2, h2);
  const n2 = w2 * h2, subj = new Float32Array(n2);
  const aMidRaw = up((l) => (l === 1 || l === 2 ? 1 : 0)), aNearRaw = up((l) => (l === 2 ? 1 : 0));
  const aMid = new Float32Array(n2), aNear = new Float32Array(n2);
  for (let i = 0; i < n2; i++) { subj[i] = S[i] > 0.3 ? 1 : 0; aMid[i] = Math.min(1, aMidRaw[i] * 1.6); aNear[i] = Math.min(1, aNearRaw[i] * 1.6) * (1 - subj[i]); }
  // 電線桿：深度圖裡畫得比實際細（邊上的像素留在後面那層 → 一晃就一條灰灰的殘影）→ 近景裡往外擴 1 %，整根一起動
  const poleH = resample({ w: DD.w, h: DD.h, a: Float32Array.from(AL.pole) }, w2, h2);
  const poleM = dilate(poleH, w2, h2, Math.max(2, Math.round(w2 * 0.01)));
  for (let i = 0; i < n2; i++) if (poleM[i] && !subj[i]) { aNear[i] = 1; aMid[i] = 1; }
  // 遠：洞＝中／近／主體；中：洞＝近／主體；近：洞＝主體。洞往外擴一點（邊上半透明的像素不要留在後面那層，不然一動就看到殘影），
  // 但擴出去的那圈是看得到的（主體旁邊的背景會被換成補的顏色）：
  //   主體的遮罩很準 → 只擴 0.5 %（只蓋住半透明的邊；之前 3.5 %：單車輻條之間、座墊、狗旁邊的柏油都變成一圈糊的）
  //   → 取色用大的洞（3 %），貼回去只貼「前景＋一點點邊」（主體 0.5 %、深度切的邊比較粗 1 %）
  const rs = Math.max(2, Math.round(w2 * 0.005)), rm = Math.max(2, Math.round(w2 * 0.01)), r = Math.max(3, Math.round(w2 * 0.03));
  const or = (a, b) => { for (let i = 0; i < a.length; i++) a[i] = a[i] | b[i]; return a; };
  const M = Float32Array.from(aMid, (v, i) => (subj[i] ? 0 : v)), sR = dilate(subj, w2, h2, r), sS = dilate(subj, w2, h2, rs);
  const holeNear = sR, pasteNear = sS;
  const holeFar = or(dilate(M, w2, h2, r), sR), pasteFar = or(dilate(M, w2, h2, rm), sS);
  const holeMid = or(dilate(aNear, w2, h2, r), sR), pasteMid = or(dilate(aNear, w2, h2, rm), sS);
  // 電線桿後面整圈都換成補的（細的洞 → 左右內插，雲跟天空接得起來，看不出補過）
  const poleR = dilate(poleH, w2, h2, r); or(pasteFar, poleR); or(pasteMid, poleR);
  // 連續的面（地面、街）在分界上切開的地方：後面那層就用原圖接下去（同一個面，頭動也不會露出什麼）→ 不會有一條補過的糊帶
  //   只在「接縫旁邊」：附近真的有同一個連續面的後面那段（草地的圍欄上緣接的是樹＝真的跳躍 → 照樣挖掉補，不然圍欄一動，後面留一份圍欄）
  const contLab = (l) => resample({ w: DD.w, h: DD.h, a: Float32Array.from(AL.lab, (v, i) => (v === l && AL.cont[i] ? 1 : 0)) }, w2, h2);
  const seamF = dilate(contLab(0), w2, h2, 2 * r), seamM = dilate(contLab(1), w2, h2, 2 * r);
  for (let i = 0; i < n2; i++) if (contH[i] > 0.5 && !subj[i] && !poleR[i]) {
    if (seamF[i] && D[i] < tF + 0.08) holeFar[i] = pasteFar[i] = 0;
    if (seamM[i] && D[i] < tN + 0.08) holeMid[i] = pasteMid[i] = 0;
  }
  const farC = filledCopy(img, holeFar, w2, h2, pasteFar);
  // 中：自己的範圍＋「被近／主體擋住、後面本來是中景」的地方（補過的顏色）→ 近的東西一動，後面有東西。
  //     擋住天空的電線桿後面不放（那裡是遠景那層補的；放在中景的深度會跟著錯動，看得到一條）
  const R2 = Math.max(6, Math.round(w2 * 0.08));
  const midOnly = Float32Array.from(aMidRaw, (v, i) => Math.min(1, Math.max(0, (v - aNearRaw[i]) * 1.6)) * (1 - subj[i]));
  const midBand = dilate(midOnly, w2, h2, R2);
  const midAlpha = Float32Array.from(midOnly, (v, i) => Math.max(v, midBand[i] && (aNear[i] > 0.5 || subj[i]) ? 1 : 0));
  const midC = withAlpha(filledCopy(img, holeMid, w2, h2, pasteMid), midAlpha, w2, h2);
  // 近：自己的範圍＋主體後面、挨著近景的地方（主體腳下的地面）
  const nearBand = dilate(aNear, w2, h2, R2);
  const nearAlpha = Float32Array.from(aNear, (v, i) => Math.max(v, nearBand[i] && subj[i] ? 1 : 0));
  const nearC = withAlpha(filledCopy(img, holeNear, w2, h2, pasteNear), nearAlpha, w2, h2, 1.5);
  const sub = document.createElement('canvas'); sub.width = W; sub.height = H;
  const src = img.getContext('2d').getImageData(0, 0, W, H), sd = new ImageData(new Uint8ClampedArray(src.data), W, H);
  for (let i = 0; i < W * H; i++) sd.data[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (mask[i] - 0.25) / 0.5)));
  sub.getContext('2d').putImageData(sd, 0, 0);
  // 深度（視窗高為單位）：遠 1.0 → 0.5、中 0.5 → 0.15、近 0.15 → −0.02
  const farA = Float32Array.from(aMid, (v, i) => (v < 0.5 && !subj[i] ? 1 : 0));
  const midA = Float32Array.from(midOnly, (v) => (v > 0.5 ? 1 : 0));
  // 一條共用的「遠近 → 深度」：遠的那群 1.0 → 0.5、中 0.5 → 0.15、近 0.15 → −0.02（層跟層接得起來，電線桿切在哪一層都不會斷開）
  const dmin = 0, dmax = 1;                            // AL.D 已經正規化（天空 0）
  const lerp = (v, a, b, A, B) => A + (B - A) * Math.min(1, Math.max(0, (v - a) / Math.max(b - a, 1e-3)));
  const f = (v) => (v <= tF ? lerp(v, dmin, tF, 1.0, 0.5) : v <= tN ? lerp(v, tF, tN, 0.5, 0.15) : lerp(v, tN, dmax, 0.15, -0.02));
  // 鏡射補邊（左右 15 %、上下 8 %）
  const px = Math.round(W * 0.15), py = Math.round(H * 0.08), ext = [-px, -py, W + px, H + py];
  // 主體也鏡射補邊：被照片邊切掉的主體（河邊那台單車）不補的話，左右完全不能晃（一晃就看到切口）
  const farP = padMirror(farC, px, py), midP = padMirror(midC, px, py), nearP = padMirror(nearC, px, py), subP = padMirror(sub, px, py);
  const clock = clockFor(state);
  const [cx0, cy0, cx1, cy1] = clock.rect;
  const bd = farC.getContext('2d').getImageData(win[0] + cx0 * win[2], win[1] + cy0 * win[3], Math.max(1, (cx1 - cx0) * win[2]), Math.max(1, (cy1 - cy0) * win[3])).data;
  let lum = 0; for (let i = 0; i < bd.length; i += 16) lum += (bd[i] + bd[i + 1] + bd[i + 2]) / 3; lum /= bd.length / 16;
  Object.assign(clock, { tint: lum > 165 ? 0xf2e8d8 : 0xe4f4ff });
  // 近的那層蓋住時間框超過 30 % → 不放在時間前面（跟 iPhone 景深效果一樣：前景擋太多就當背景）
  let cover = 0, tot = 0;
  for (let y = Math.floor((win[1] + cy0 * win[3]) * 0.5); y < Math.min(h2, (win[1] + cy1 * win[3]) * 0.5); y += 2)
    for (let x = Math.floor((win[0] + cx0 * win[2]) * 0.5); x < Math.min(w2, (win[0] + cx1 * win[2]) * 0.5); x += 2) { tot++; if (aNear[y * w2 + x] > 0.5) cover++; }
  const nearFront = cover / Math.max(1, tot) <= 0.3;
  // 時間要在「蓋住它的前景」後面：時間框裡的主體＋（在前面的）近的那層，取 70 % 分位的深度，時間放在它後面一點
  {
    const fd = [];
    for (let y = Math.floor((win[1] + cy0 * win[3]) * 0.5); y < Math.min(h2, (win[1] + cy1 * win[3]) * 0.5); y += 2)
      for (let x = Math.floor((win[0] + cx0 * win[2]) * 0.5); x < Math.min(w2, (win[0] + cx1 * win[2]) * 0.5); x += 2) {
        const k = y * w2 + x; if (subj[k] || (nearFront && aNear[k] > 0.5)) fd.push(f(D[k]));
      }
    fd.sort((a, b) => a - b);
    if (fd.length > 20) clock.near = Math.max(clock.near, fd[Math.floor(fd.length * 0.7)] + 0.03);
  }
  // 時間最遠到 0.4（電線桿其實很遠：不要把時間推到遠景後面，不然中景的房子比時間近、卻被時間蓋住，一動就怪）；
  // 在時間前面的東西（主體、近景裡的物件／電線桿）深度一定比時間近 → 前後跟遮擋一致。連續的地面不動（不然接縫會錯開）
  clock.near = Math.min(clock.near, 0.4);
  const cn = clock.near, id1 = (v) => v;
  const Ff = Float32Array.from(D, (v) => f(v)), Fn = Float32Array.from(D, (v, i) => (nearFront && contH[i] < 0.5 ? Math.min(f(v), cn - 0.02) : f(v)));
  const Fs = Float32Array.from(D, (v) => Math.min(f(v), cn - 0.02));
  const gFar = depthGrid(Ff, farA, w2, h2, id1), gMid = depthGrid(Ff, midA, w2, h2, id1), gNear = depthGrid(Fn, aNear, w2, h2, id1);
  const gSub = depthGrid(Fs, subj, w2, h2, id1, 16, 32);
  const th = document.createElement('canvas'); th.width = 240; th.height = Math.round(240 / ASPECT);
  const tc = th.getContext('2d');
  for (const c of [farC, midC, nearC, sub]) tc.drawImage(c, win[0], win[1], win[2], win[3], 0, 0, th.width, th.height);
  const id = 'u' + Date.now().toString(36);
  return {
    id, title: '我的照片 ' + (count + 1), created: Date.now(),
    far: await toBlob(farP, 'image/jpeg', 0.9), mid: await toBlob(midP, 'image/png'), near: await toBlob(nearP, 'image/png'),
    subject: await toBlob(subP, 'image/png'), thumb: await toBlob(th, 'image/jpeg', 0.85),
    geo: {
      size: [W, H], window: win.map((v) => Math.round(v)), cuts: [tF, tN], nearFront, auto: AL.info,
      layers: [{ name: 'far', ext, edges: 'lrtb', grid: gFar }, { name: 'mid', ext, edges: edgesOf(midAlpha, w2, h2), grid: gMid },
        { name: 'near', ext, edges: edgesOf(nearAlpha, w2, h2), grid: gNear }, { name: 'subject', ext, edges: edgesOf(S, w2, h2), grid: gSub }],
    },
    clock,
  };
}

// 測試用：不經過編輯畫面，整條流程（自動主體 → 遠近 → 拆層）跑一張圖，回傳紀錄＋各層遮罩的預覽
export async function autoRecord(blob, count = 0) {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, MAXSIDE / Math.max(bmp.width, bmp.height)), W = Math.round(bmp.width * s), H = Math.round(bmp.height * s);
  const img = document.createElement('canvas'); img.width = W; img.height = H; img.getContext('2d').drawImage(bmp, 0, 0, W, H);
  await models();
  const pt = autoPoint(img) || bestCut(img);
  let ww = Math.min(W, H * ASPECT), wh = ww / ASPECT; ww *= MARGIN; wh *= MARGIN;
  const state = { W, H, img, font: 'ref', mode: 'line', pos: 50 };
  state.mask = withTouching(keepComponent(resample(cutAt(img, pt), W, H), W, H, pt), W, H); state.clockMask = state.mask;
  state.win = [Math.max(0, Math.min(W - ww, pt.x * W - ww / 2)), (H - wh) / 2, ww, wh];
  state.D = await estimateDepth(img);
  return await buildLayered(state, count);
}

// 測試用
export const _test = { pushPull, dilate, resample,
  // 遠近除錯：深度（灰）｜標籤（藍遠、綠中、橘近、白主體）
  async depthDebug(canvas, mask) {
    const D = await estimateDepth(canvas), W = canvas.width, H = canvas.height;
    const AL = autoLayers(D, mask ? subjAt(mask, W, H, D) : new Uint8Array(D.w * D.h), rgbFor(canvas, D));
    const o = document.createElement('canvas'); o.width = D.w * 2 + 6; o.height = D.h; const g = o.getContext('2d');
    const id = g.createImageData(o.width, o.height), d = id.data, C = [[40, 80, 200], [60, 170, 60], [240, 140, 30], [255, 255, 255]];
    for (let y = 0; y < D.h; y++) for (let x = 0; x < D.w; x++) {
      const i = y * D.w + x, v = Math.round(255 * AL.D[i]), p = (y * o.width + x) * 4, q = (y * o.width + x + D.w + 6) * 4, c = C[AL.lab[i]];
      d[p] = d[p + 1] = d[p + 2] = v; d[p + 3] = 255; d[q] = c[0]; d[q + 1] = c[1]; d[q + 2] = c[2]; d[q + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    return { url: o.toDataURL('image/png'), info: AL.info };
  },
  // 主體切法除錯：紅＝DeepLab 類別、藍＝MagicTouch、綠＝最後的主體
  subjectDebug(canvas, pt) {
    const W = canvas.width, H = canvas.height, mt = keepComponent(resample(cutAt(canvas, pt), W, H), W, H, pt), fin = withTouching(mt, W, H);
    const o = document.createElement('canvas'); o.width = W; o.height = H; const g = o.getContext('2d'); g.drawImage(canvas, 0, 0);
    const id = g.getImageData(0, 0, W, H), d = id.data, L = lastSeg;
    for (let i = 0; i < W * H; i++) {
      const x = i % W, y = (i - x) / W, cl = L.a[Math.min(L.h - 1, Math.floor(y / H * L.h)) * L.w + Math.min(L.w - 1, Math.floor(x / W * L.w))];
      d[i * 4] = d[i * 4] * 0.5 + (cl ? 120 : 0); d[i * 4 + 2] = d[i * 4 + 2] * 0.5 + (mt[i] > 0.5 ? 120 : 0); d[i * 4 + 1] = d[i * 4 + 1] * 0.5 + (fin[i] > 0.5 ? 100 : 0);
    }
    g.putImageData(id, 0, 0); g.fillStyle = '#ff0'; g.beginPath(); g.arc(pt.x * W, pt.y * H, 8, 0, 7); g.fill();
    return o.toDataURL('image/jpeg', 0.8);
  },
  async classes(canvas) { await models(); const r = deeplab.segment(canvas); const m = r.categoryMask; const a = m.getAsUint8Array(); const n = {}; for (const v of a) n[v] = (n[v] || 0) + 1; const out = { w: m.width, h: m.height, n, pt: null }; r.close?.(); out.pt = autoPoint(canvas); return out; } };
