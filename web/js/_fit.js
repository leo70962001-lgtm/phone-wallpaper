// 測試用（不發布）：把時鐘每個字的上下左右框擬合到參考圖量到的位置。
//   const F = await import('./js/_fit.js'); F.setup(refW, refH, targets); F.run(q0, steps, apply)
// targets 的 key = '字_索引'（clock.inner.children 的順序），值 = {l,r,t,b}（參考圖 px）
import * as THREE from 'three';

let TS = null;
const cw = 504, ch = 1090;           // 誤差用的畫面座標（跟解析度無關，只是單位）

export function setup(refW, refH, T) {
  const W = window.__wall, v = W.view, S = W.S;
  const u0 = S.WIN.cx - v.vwF / 2, v0 = S.WIN.cy - v.vhF / 2;
  const rx = (x) => (x * S.FW / refW - u0) * cw / v.vwF, ry = (y) => (y * S.FH / refH - v0) * ch / v.vhF;
  TS = {};
  for (const [k, o] of Object.entries(T)) { TS[k] = {}; for (const [e, val] of Object.entries(o)) TS[k][e] = (e === 'l' || e === 'r') ? rx(val) : ry(val); }
  return TS;
}

const p = new THREE.Vector3();
export function boxes() {
  const W = window.__wall;
  W.clock.updateMatrixWorld(true);
  return W.clock.inner.children.map((m) => {
    const pos = m.geometry.attributes.position; const b = { l: 1e9, r: -1e9, t: 1e9, b: -1e9 };
    for (let i = 0; i < pos.count; i += 3) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(W.camera);
      const x = (p.x + 1) / 2 * cw, y = (1 - p.y) / 2 * ch;
      b.l = Math.min(b.l, x); b.r = Math.max(b.r, x); b.t = Math.min(b.t, y); b.b = Math.max(b.b, y);
    }
    return b;
  });
}

export function err() {
  const bx = boxes(); let e = 0, n = 0; const det = {};
  for (const key of Object.keys(TS)) {
    const b = bx[+key.split('_')[1]]; if (!b) continue;
    for (const [k, val] of Object.entries(TS[key])) { const d = b[k] - val; e += d * d; n++; det[key + k] = Math.round(d); }
  }
  return { rms: Math.sqrt(e / Math.max(n, 1)), det };
}

export function run(q0, steps, apply, passes = 6) {
  let best = { ...q0 }; apply(best); let be = err().rms; const start = be;
  for (let it = 0; it < passes; it++) {
    for (const k of Object.keys(steps)) for (const s of [1, -1]) {
      let imp = true, g = 0;
      while (imp && g++ < 25) { imp = false; const q = { ...best, [k]: best[k] + s * steps[k] }; apply(q); const e = err().rms; if (e < be - 0.01) { be = e; best = q; imp = true; } }
    }
    for (const k in steps) steps[k] *= 0.5;
  }
  apply(best);
  const r = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => +(+x).toFixed(3)) : +(+v).toFixed(3)]));
  return { start: +start.toFixed(1), be: +be.toFixed(1), best: r(best), det: err().det };
}

// 直接給畫面座標（boxes() 的單位）的目標
export function setTargets(T) { TS = T; return TS; }

// 每個字的「字框四個角」投影到畫面（504×1090 單位）：左上、右上、右下、左下。冒號略過（回傳 null）
export function corners() {
  const W = window.__wall;
  W.clock.updateMatrixWorld(true);
  return W.clock.inner.children.map((m) => {
    if (m.userData.colon) return null;
    const g = m.geometry; g.boundingBox || g.computeBoundingBox();
    const b = g.boundingBox, z = (b.min.z + b.max.z) / 2;
    return [[b.min.x, b.max.y], [b.max.x, b.max.y], [b.max.x, b.min.y], [b.min.x, b.min.y]].map(([x, y]) => {
      p.set(x, y, z).applyMatrix4(m.matrixWorld).project(W.camera);
      return [(p.x + 1) / 2 * cw, (1 - p.y) / 2 * ch];
    });
  });
}

// 帶狀線（pass line）誤差：每個字框的上兩角在 top(x) 上、下兩角在 bot(x) 上；再加整排左右端點
export function bandErr(top, bot, L, R) {
  const cs = corners(); let e = 0, n = 0, mx = 0, lo = 1e9, hi = -1e9;
  for (const c of cs) {
    if (!c) continue;
    for (const [i, f] of [[0, top], [1, top], [2, bot], [3, bot]]) { const d = c[i][1] - f(c[i][0]); e += d * d; n++; mx = Math.max(mx, Math.abs(d)); }
    lo = Math.min(lo, c[0][0], c[3][0]); hi = Math.max(hi, c[1][0], c[2][0]);
  }
  if (L != null) { e += (lo - L) ** 2; n++; }
  if (R != null) { e += (hi - R) ** 2; n++; }
  return { rms: Math.sqrt(e / n), max: mx, lo, hi };
}

// 任意誤差函式的座標下降
export function runFn(q0, steps, apply, errFn, passes = 6) {
  let best = { ...q0 }; apply(best); let be = errFn(); const start = be;
  for (let it = 0; it < passes; it++) {
    for (const k of Object.keys(steps)) for (const s of [1, -1]) {
      let imp = true, g = 0;
      while (imp && g++ < 30) { imp = false; const q = { ...best, [k]: best[k] + s * steps[k] }; apply(q); const e = errFn(); if (e < be - 0.01) { be = e; best = q; imp = true; } }
    }
    for (const k in steps) steps[k] *= 0.5;
  }
  apply(best);
  return { start: +start.toFixed(2), be: +be.toFixed(2), best: Object.fromEntries(Object.entries(best).map(([k, v]) => [k, +(+v).toFixed(4)])) };
}
