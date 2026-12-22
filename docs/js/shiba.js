// Dock 圓環裡的柴犬（2026-12-14「把之前算的柴犬做到這裡 icon 裡面隨機撥動作」「上網搜尋相關的做法跟功能，把它復現」）。
// 圓環和互動頁共用一批去背影格，tools/build_pack.py 一併輸出兩種尺寸。
// 查到的做法 → 這裡怎麼用：
//  ・桌面寵物的狀態機：待機為底，隔一段隨機時間插一個動作，用權重抽、不連續重複；打哈欠後面比較會接伸懶腰、躺下
//  ・VS Code 的聊天寵物：點一下馬上給一個反應（不跟上一個重複）、沒人理就睡著冒 zzz、碰一下會醒
//  ・華為互動主題：圓環（小藝星環）就是互動的入口；動作跟著時間走（早上伸懶腰、深夜打哈欠跟打瞌睡）
//  ・圓形頭像的「探出框」：身體裁在環裡、畫在環下面；頭跟尾巴再畫一次在環上面，只露出上緣那一段
// 每一段的第一格＝最後一格＝同一個站姿，所以段跟段之間直接接得起來；中途被點到才用 140 ms 疊化。
import { bedtime, nightRest, signature } from './petidle.js?v=mxy19ahn';
const BASE = './assets/shiba/', V = new URL(import.meta.url).search;      // 發佈時 shiba.js?v=… 的版本號也帶給圖集
const IDLE = { idle1: 3, idle2: 2 };
//        平常  早上  深夜   下一個比較會接的
const ACT = {
  beg:     [3,   3,   1],   // 坐起來舉雙爪
  howl:    [2,   1,   2],   // 仰頭長嚎
  joy2:    [3,   3,   1],   // 開心踏步、跳一下
  fun1:    [3,   3,   1],   // 坐下揮手
  fun2:    [3,   6,   1.5], // 伸懶腰、甩頭
  anger1:  [1.6, 1,   1],   // 低頭齜牙
  anger2:  [2,   1.5, 1],   // 鬧脾氣
  sorrow1: [1.6, 1,   5],   // 趴下（會睡著）
  sorrow2: [1.6, 1,   1.5], // 垂耳朵
  meh1:    [2,   1.5, 2],   // 站穩回頭看
  meh2:    [2,   3,   5],   // 沒精神地走、大哈欠
};
const AFTER = { meh2: { fun2: 3, sorrow1: 3 }, sorrow1: { fun2: 3, joy2: 2 }, sorrow2: { joy2: 2.5, fun1: 2.5 }, anger1: { anger2: 0.2, sorrow2: 2 }, anger2: { anger1: 0.2, meh1: 2.5 }, meh1: { anger2: 2 } };
const POKE = { joy2: 4, fun1: 4, fun2: 1.5, anger2: 1.5, sorrow2: 0.8 };
const NAP = { clip: 'sorrow1', from: 0.5, to: 0.64 };       // 趴著不動的那一段：來回播＝呼吸
const FADE = 0.14, SPEED = 1;
const pick = (w) => { const e = Object.entries(w).filter((x) => x[1] > 0); let r = Math.random() * e.reduce((s, x) => s + x[1], 0); for (const [k, v] of e) if ((r -= v) <= 0) return k; return e[e.length - 1][0]; };

export class RingDog {
  constructor(btn, ringSvg) {
    this.btn = btn; btn.classList.add('dog'); btn.setAttribute('aria-label', '開啟柴犬互動頁');
    btn.innerHTML = `<span class="dIn"><canvas></canvas></span>${ringSvg}<span class="dZ" aria-hidden="true"><i>z</i><i>z</i><i>z</i></span>`;
    this.cv = [...btn.querySelectorAll('canvas')]; this.cx = this.cv.map((c) => c.getContext('2d'));
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.sheets = new Map(); this.recent = []; this.pokes = []; this.cur = null; this.next = null; this.prev = null; this.touched = 0; this.frame = '';
  }
  // 第一次看到桌面才下載；先待機，其他的要播之前才抓
  start() {
    if (this.boot) return; this.boot = (async () => {
      const m = this.man = await (await fetch(BASE + 'manifest.json' + V)).json();
      for (const c of Object.values(m.clips)) { c.t = []; let t = 0; for (const h of c.hold) { c.t.push(t); t += +h / m.fps; } c.len = t; }
      for (const c of this.cv) { c.width = m.cell[0]; c.height = m.cell[1]; }
      this.touched = performance.now();
      const first = this.still ? 'idle1' : bedtime() ? 'sorrow1' : 'fun1';                                     // 進桌面先揮個手
      await this.load(first); this.play(first); this.btn.classList.add('ready');
    })().catch((e) => { console.warn('shiba', e); });                                   // 抓不到：就是原來的圓環
  }
  async load(k) {
    let s = this.sheets.get(k); if (s) return s;
    s = (async () => {
      const b = await (await fetch(BASE + k + '.webp' + V)).blob();
      if (self.createImageBitmap) { try { return await createImageBitmap(b); } catch (e) { /* 舊瀏覽器 */ } }
      const im = new Image(); im.src = URL.createObjectURL(b); await im.decode(); return im;
    })();
    this.sheets.set(k, s); s.then((im) => { s.im = im; }, () => this.sheets.delete(k)); return s;
  }
  // 解開的圖集很大（一張十幾 MB）→ 只留正在播的跟下一個
  trim() { for (const [k, s] of this.sheets) if (![this.cur?.k, this.next, this.prev?.k].includes(k) && s.im) { s.im.close?.(); this.sheets.delete(k); } }

  play(k, o = {}) {
    if (this.cur && o.fade) this.prev = { ...this.cur, at: 0 }; else this.prev = null;
    this.cur = { k, t: o.t || 0, sp: o.sp || SPEED, nap: 0, dir: 1 };
    if (!(k in IDLE)) { this.recent.push(k); if (this.recent.length > 3) this.recent.shift(); }
    this.plan();
  }
  // 接下來播什麼
  plan() {
    const k = this.cur.k, last = this.recent[this.recent.length - 1];
    const now=new Date();
    const action=signature('dog',this.recent,now,Math.random);
    if (this.still) this.next = 'idle1';
    else if(action)this.next=action;
    else if(bedtime(now))this.next=k==='sorrow1'?'idle1':k==='meh2'?'sorrow1':'meh2';
    else if (!(k in IDLE) && Math.random() < 0.5) this.next = pick(IDLE);              // 動作之後一半的機會先喘口氣（每段頭尾本來就站著不動一下）
    else if (k in IDLE && !this.twice && Math.random() < 0.15) { this.next = pick({ ...IDLE, [k]: 0 }); this.twice = true; }   // 偶爾多待機一輪
    else {
      const h = new Date().getHours(), col = h >= 5 && h < 10 ? 1 : h >= 22 || h < 5 ? 2 : 0, w = {};
      for (const a in ACT) w[a] = this.recent.includes(a) ? 0 : ACT[a][col] * (AFTER[last]?.[a] ?? 1);
      this.next = pick(w);
    }
    if (!(k in IDLE)) this.twice = false;
    this.trim(); this.load(this.next).catch(() => { this.next = k; });
  }
  // 點一下：馬上反應；睡著的話先醒；一直戳會生氣
  async poke() {
    if (!this.cur) return; const now = performance.now(); this.touched = now;
    this.btn.classList.remove('pop'); void this.btn.offsetWidth; this.btn.classList.add('pop');
    if (this.cur.nap) { this.cur.nap = 0; this.cur.woke = true; this.cur.sp = 1.5; this.cur.dir = 1; this.btn.classList.remove('nap'); return; }
    this.pokes = this.pokes.filter((t) => now - t < 4000); this.pokes.push(now);
    let k;
    if (this.pokes.length >= 5) { k = 'anger1'; this.pokes = []; }
    else { const w = { ...POKE }; delete w[this.lastPoke]; delete w[this.cur.k]; k = pick(w); }
    // 載入中仍要記住第 5 下，避免較慢的圖集讓連點反應消失。
    if (this.busy) { if (k === 'anger1') this.pendingAnger = true; return; }
    this.busy = true;
    try {
      do {
        this.pendingAnger = false;
        try {
          await this.load(k);
          if (!this.pendingAnger) { this.lastPoke = k; this.play(k, { fade: true }); }
        } catch (e) { /* 沒網路 */ }
        k = 'anger1';
      } while (this.pendingAnger);
    } finally { this.busy = false; }
  }
  // 每一格：dt 秒；see = 看得到嗎；ex, ey = 眼睛的位置（-1…1）→ 狗跟環錯開一點點
  tick(dt, see, ex = 0, ey = 0) {
    if (!see) return; this.start(); const c = this.cur; if (!c) return;
    const C = this.man.clips[c.k], im = this.sheets.get(c.k)?.im; if (!im) return;
    if (!this.still || this.prev || !(c.k in IDLE)) c.t += Math.min(dt, 0.1) * c.sp * c.dir;
    if (c.k === NAP.clip && !c.woke) {                                                  // 趴下之後有時候會睡著；久沒人碰、深夜更容易
      const a = NAP.from * C.len, b = NAP.to * C.len;
      if (!c.nap && c.dir > 0 && c.t >= b) {
        const h = new Date().getHours(), idle = performance.now() - this.touched;
        if (Math.random() < (idle > 60000 || h >= 22 || h < 5 ? 1 : 0.45)) { c.nap = nightRest() || 9 + Math.random() * 12; c.sp = 0.45; this.btn.classList.add('nap'); } else c.woke = true;
      }
      if (c.nap) {
        c.nap -= dt; if (c.t >= b) { c.t = b; c.dir = -1; } else if (c.t <= a) { c.t = a; c.dir = 1; }
        if (c.nap <= 0) { c.nap = 0; c.woke = true; c.dir = 1; c.sp = SPEED; this.btn.classList.remove('nap'); }
      }
    }
    if (c.t >= C.len) {
      const n = this.sheets.get(this.next);
      if (n && n.im) { const t = c.t - C.len; this.play(this.next, { t: Math.min(t, 0.05) }); return this.tick(0, see, ex, ey); }
      c.t = C.len - 1e-3;                                                               // 下一段還沒下載完：停在站姿
    }
    if (this.prev && (this.prev.at += dt / FADE) >= 1) this.prev = null;
    const ox = (-ex * 1.4).toFixed(2), oy = (ey * 1.1).toFixed(2), sh = ox + ',' + oy;
    if (sh !== this.sh) { this.sh = sh; for (const v of this.cv) v.style.transform = `translate(${ox}%, ${oy}%)`; }
    this.draw();
  }
  at(c) { const t = this.man.clips[c.k].t; let a = 0, b = t.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (t[m] <= c.t) a = m; else b = m - 1; } return a; }
  draw() {
    const c = this.cur, p = this.prev, i = this.at(c), key = c.k + i + (p ? p.at.toFixed(2) : ''); if (key === this.frame) return; this.frame = key;
    const [w, h] = this.man.cell, n = this.man.cols, put = (g, q, j) => { const im = this.sheets.get(q.k)?.im; if (im) g.drawImage(im, (j % n) * w, ((j / n) | 0) * h, w, h, 0, 0, w, h); };
    for (const g of this.cx) {
      g.globalCompositeOperation = 'copy'; g.globalAlpha = p ? p.at : 1; put(g, c, i);
      if (p) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - p.at; put(g, p, this.at(p)); }
    }
  }
}
