// 測試用（不發布）：數字裡面的顏色跟參考圖比，自動搜尋玻璃設定。
//   const G = await import('./js/_glassfit.js'); await G.setup('assets/_ref_bike.png', 554, 1212); G.search(q0, steps, lim)
import * as THREE from 'three';

const K = 6;                    // 縮小 6 倍再比（只比色調，不比細節：背景重畫過、細節本來就不一樣）
let REF = null, idx = null, wg = null, sw = 0, sh = 0;

const loadImg = (u) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = u + '?t=' + Date.now(); });

export async function setup(refUrl, refW, refH) {
  const W = window.__wall, v = W.view, S = W.S, cv = document.getElementById('c');
  sw = Math.round(cv.width / K); sh = Math.round(cv.height / K);
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
  // 參考圖 → 我們的畫面座標
  const im = await loadImg(refUrl);
  const u0 = S.WIN.cx - v.vwF / 2, v0 = S.WIN.cy - v.vhF / 2;
  const g = mk(sw, sh); g.imageSmoothingQuality = 'high';
  g.drawImage(im, u0 * refW / S.FW, v0 * refH / S.FH, v.vwF * refW / S.FW, v.vhF * refH / S.FH, 0, 0, sw, sh);
  REF = g.getImageData(0, 0, sw, sh).data;
  // 時鐘遮罩：只畫時鐘（白色、不透明），其他都藏起來
  const L = W.LAYERS, vis = L.map((l) => l.mesh.visible), scn = W.clock.parent, bg = scn.background.clone();
  L.forEach((l) => { l.mesh.visible = false; }); scn.background.set(0);
  const basic = new THREE.MeshBasicMaterial({ color: 0xffffff }), mats = W.clock.inner.children.map((m) => [m, m.material]);
  mats.forEach(([m]) => { m.material = basic; });
  W.setEye(0, 0);
  const gm = mk(sw, sh); gm.drawImage(cv, 0, 0, sw, sh); const M = gm.getImageData(0, 0, sw, sh).data;
  mats.forEach(([m, mt]) => { m.material = mt; }); L.forEach((l, i) => { l.mesh.visible = vis[i]; }); scn.background.copy(bg); W.setEye(0, 0);
  idx = []; for (let i = 0; i < M.length; i += 4) if (M[i] > 235) idx.push(i);
  wg = mk(sw, sh);
  return { n: idx.length, sw, sh };
}

export function score() {
  const W = window.__wall, cv = document.getElementById('c');
  W.setEye(0, 0); wg.clearRect(0, 0, sw, sh); wg.drawImage(cv, 0, 0, sw, sh);
  const d = wg.getImageData(0, 0, sw, sh).data; let e = 0;
  for (const i of idx) e += Math.abs(d[i] - REF[i]) + Math.abs(d[i + 1] - REF[i + 1]) + Math.abs(d[i + 2] - REF[i + 2]);
  return e / idx.length / 3;
}

// q: tr ro th en（玻璃）、a*（attenuation 顏色）、t*（漸層上，乘）、b*（漸層下，乘）、p*（漸層下，加）
export function apply(q) {
  const C = window.__wall.clock, m = C.mat;
  m.transmission = q.tr; m.roughness = q.ro; m.thickness = q.th; m.envMapIntensity = q.en;
  m.attenuationColor.setRGB(q.ar, q.ag, q.ab);
  C.grad.top.value.setRGB(q.topR ?? 1, q.topG ?? 1, q.topB ?? 1);
  C.grad.bot.value.setRGB(q.botR ?? 1, q.botG ?? 1, q.botB ?? 1);
  C.grad.addBot.value.setRGB(q.addR ?? 0, q.addG ?? 0, q.addB ?? 0);
}

export function search(q0, steps, lim, passes = 5) {
  let best = { ...q0 }; apply(best); let be = score(); const start = be; let evals = 0;
  for (let it = 0; it < passes; it++) {
    for (const k of Object.keys(steps)) for (const s of [1, -1]) {
      let imp = true, g = 0;
      while (imp && g++ < 8) {
        imp = false; const q = { ...best }; q[k] = Math.min(lim[k][1], Math.max(lim[k][0], q[k] + s * steps[k]));
        apply(q); const e = score(); evals++;
        if (e < be - 0.03) { be = e; best = q; imp = true; }
      }
    }
    for (const k in steps) steps[k] *= 0.6;
  }
  apply(best);
  return { start: +start.toFixed(2), be: +be.toFixed(2), evals, best: Object.fromEntries(Object.entries(best).map(([k, v]) => [k, +v.toFixed(3)])) };
}
