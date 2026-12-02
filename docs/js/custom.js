// 上傳自己的照片 → 一張新的立體桌布（全部在手機上做，照片不會上傳到任何地方）
//   1. 照片裁成手機比例（左右上下各留一點給視差）
//   2. 主體：MediaPipe DeepLab v3 先找最大的主體（人、貓、狗、車…）→ MagicTouch 在那一點細切；點一下照片可以換主體
//   3. 背景補洞：主體挖掉的地方用 push-pull（金字塔往下平均再往上補）補成周圍的顏色
//   4. 深度：背景上遠下近（0.5 → 0.18 視窗高）、主體在玻璃前面（−0.04），時鐘在兩者之間、預設放在主體頭頂後面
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

// DeepLab：最大、最靠中間的非背景區塊 → 它的中心當成點選位置（0..1）
function autoPoint(canvas) {
  const r = deeplab.segment(canvas);
  const m = r.categoryMask, w = m.width, h = m.height, a = m.getAsUint8Array();
  const cnt = new Map();
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const c = a[y * w + x]; if (!c) continue;
    const wgt = 1 - 0.6 * Math.hypot(x / w - 0.5, y / h - 0.55);   // 偏好畫面中間
    const e = cnt.get(c) || { n: 0, sx: 0, sy: 0 };
    e.n += wgt; e.sx += x * wgt; e.sy += y * wgt; cnt.set(c, e);
  }
  r.close?.();
  let best = null;
  for (const e of cnt.values()) if (!best || e.n > best.n) best = e;
  if (!best || best.n < w * h * 0.0008) return null;               // 沒認出來 → 交給 bestCut 多點試
  return { x: best.sx / best.n / w, y: best.sy / best.n / h };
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
      const cx = Math.min(c.w - 1, x >> 1), cy = Math.min(c.h - 1, y >> 1), j = cy * c.w + cx, ca = Math.max(c.A[j], 1e-6);
      for (let ch = 0; ch < 3; ch++) f.C[k * 3 + ch] = f.C[k * 3 + ch] + (1 - a) * c.C[j * 3 + ch] / ca;
      f.A[k] = 1;
    }
  }
  const out = new Uint8ClampedArray(rgba.length), L0 = lv[0];
  for (let i = 0; i < W * H; i++) { const a = Math.max(L0.A[i], 1e-6); out[i * 4] = L0.C[i * 3] / a; out[i * 4 + 1] = L0.C[i * 3 + 1] / a; out[i * 4 + 2] = L0.C[i * 3 + 2] / a; out[i * 4 + 3] = 255; }
  return out;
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
      <div class="edhint">藍色的是主體（會在時間前面）。點一下照片可以換主體</div>
      <div class="edrow"><button data-font="thin">細字</button><button data-font="rounded">圓字</button><button data-mode="line">一行</button><button data-mode="stack">兩行</button></div>
      <label class="edrow">時間高低 <input id="edpos" type="range" min="0" max="100" value="50"></label>
      <div class="edrow"><button id="edCancel">取消</button><button id="edOk" class="pri">完成</button></div>
    </div>
    <div id="edbusy">處理中…</div>`;
  root.appendChild(d);
  ui = { root: d, c: d.querySelector('#edc'), busy: d.querySelector('#edbusy'), pos: d.querySelector('#edpos') };
  return ui;
}

// 主體的頂端 → 預設的時間位置（數字下緣蓋到主體頭頂往下一點）
function clockFor(state) {
  const { W, H, win, mask, font, mode, pos } = state;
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
    const state = { W, H, img, font: 'thin', mode: 'line', pos: 50 };
    const cut = (p) => { pt = p; state.mask = keepComponent(resample(cutAt(img, p), W, H), W, H, p); state.win = winFor(p.x); };
    cut(pt);
    ui.busy.classList.remove('on');
    drawPreview(state);
    return await new Promise((resolve) => {
      const done = (v) => { ui.c.onpointerdown = null; ui.root.onclick = null; ui.pos.oninput = null; resolve(v); };
      ui.c.onpointerdown = (e) => {
        const r = ui.c.getBoundingClientRect();
        // canvas 是 object-fit: contain → 換算到實際畫面
        const k = Math.min(r.width / ui.c.width, r.height / ui.c.height), ox = r.left + (r.width - ui.c.width * k) / 2, oy = r.top + (r.height - ui.c.height * k) / 2;
        const fx = (e.clientX - ox) / k, fy = (e.clientY - oy) / k;
        if (fx < 0 || fy < 0 || fx > ui.c.width || fy > ui.c.height) return;
        const p = { x: (state.win[0] + fx) / W, y: (state.win[1] + fy) / H };
        cut(p); state.win = winFor(pt.x); drawPreview(state);
      };
      ui.pos.value = 50; ui.pos.oninput = () => { state.pos = +ui.pos.value; drawPreview(state); };
      ui.root.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.font) { state.font = b.dataset.font; drawPreview(state); }
        else if (b.dataset.mode) { state.mode = b.dataset.mode; drawPreview(state); }
        else if (b.id === 'edCancel') { ui.root.classList.remove('open'); done(null); }
        else if (b.id === 'edOk') {
          ui.busy.textContent = '做成立體桌布…'; ui.busy.classList.add('on');
          await new Promise((r) => setTimeout(r, 30));
          const rec = await build(state, count);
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
  if (lum > 165) Object.assign(clock, { tint: 0x6e6658, glass: { transmission: 0.86, roughness: 0.2, thickness: 0.55 } });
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

// 測試用
export const _test = { pushPull, dilate, resample,
  async classes(canvas) { await models(); const r = deeplab.segment(canvas); const m = r.categoryMask; const a = m.getAsUint8Array(); const n = {}; for (const v of a) n[v] = (n[v] || 0) + 1; const out = { w: m.width, h: m.height, n, pt: null }; r.close?.(); out.pt = autoPoint(canvas); return out; } };
