// 玻璃立體時鐘：字型輪廓 → ExtrudeGeometry（倒角）→ MeshPhysicalMaterial transmission（折射後面的圖層）。
// 每個字一個 mesh，幾何快取起來，換分鐘時只重排。
// 編排（參考華為 HarmonyOS「3D 空間壁紙」的數字分析，見 notes/README.md）：
//   line  一行 HH:MM（可選左小右大的 ramp，小獵犬那張用）
//   stack 兩行錯開：HH 在左上、MM 在右下（主體可以從兩行中間穿過，像飛機那張）
// 字型：ref（Antonio 400，小獵犬參考鎖屏的字，全部桌布預設）、thin（Antonio 300）、antonio（700）、rounded（Nunito 800，圓頭）
import * as THREE from 'three';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';

const FONTS = {   // 都是 OFL（@fontsource）
  antonio: 'https://cdn.jsdelivr.net/npm/@fontsource/antonio/files/antonio-latin-700-normal.woff',
  thin: 'https://cdn.jsdelivr.net/npm/@fontsource/antonio/files/antonio-latin-300-normal.woff',   // 華為那種細長的高字
  // 小獵犬參考鎖屏的字（使用者：「狗這張的時間的 font」「以圖為主」）：跟原圖比對 700／500／400／300 → 400 最像
  //（6 的圈約字寬的 1/5、字腔大而長）；冒號換成圓點
  ref: 'https://cdn.jsdelivr.net/npm/@fontsource/antonio/files/antonio-latin-400-normal.woff',
  rounded: 'https://cdn.jsdelivr.net/npm/@fontsource/nunito/files/nunito-latin-800-normal.woff',
};
const fontCache = new Map();
export async function loadClockFont(name = 'antonio') {
  if (!fontCache.has(name)) fontCache.set(name, new TTFLoader().loadAsync(FONTS[name] || FONTS.antonio).then((d) => new Font(d)));
  return fontCache.get(name);
}

export class GlassClock extends THREE.Group {
  constructor(font) {
    super();
    this.cache = new Map();
    this.text = '';
    this.ramp = [0.8, 1.12];
    this.layout = { mode: 'line' };
    this.inner = new THREE.Group();
    this.add(this.inner);
    this.setFont(font, 'antonio');
    this.mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0,
      roughness: 0.32,          // 霧面：透射取樣會糊一點，像磨砂玻璃（參考圖的字是乳白透光）
      transmission: 0.55,       // 留一半白色本體：參考圖的字是乳白的
      thickness: 0.3,           // 本地單位（字高 = 1）
      ior: 1.48,
      dispersion: 2.5,          // 邊緣一點彩虹（參考圖左下有粉紅色散）
      attenuationColor: new THREE.Color(0xe4f4ff),
      attenuationDistance: 0.05,
      specularIntensity: 1,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      iridescence: 0.5,        // 邊緣淡淡的粉紅／青色
      iridescenceIOR: 1.3,
      envMapIntensity: 1.7,
    });
    // 漸層玻璃（草地那張：上白下萊姆綠；單車那張：銀灰）：每個字由下往上，乘上一個顏色、再加一點亮
    this.grad = { top: { value: new THREE.Color(1, 1, 1) }, bot: { value: new THREE.Color(1, 1, 1) },
      addTop: { value: new THREE.Color(0, 0, 0) }, addBot: { value: new THREE.Color(0, 0, 0) } };
    this.mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uGT: this.grad.top, uGB: this.grad.bot, uAT: this.grad.addTop, uAB: this.grad.addBot });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
varying float vGy;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vGy = position.y;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying float vGy;
uniform vec3 uGT, uGB, uAT, uAB;`)
        .replace('#include <opaque_fragment>', `{ float gy = clamp(vGy, 0., 1.);
  outgoingLight = outgoingLight * mix(uGB, uGT, gy) + mix(uAB, uAT, gy); }
#include <opaque_fragment>`);
    };
    this.mat.customProgramCacheKey = () => 'glass-grad-v1';
  }

  // { top, bottom: 顏色（乘）, addTop, addBottom: 顏色（加） }；null = 沒有漸層
  setGrad(g) {
    // 顏色可以是 hex，也可以是 [r, g, b]（線性，可以大於 1：比原本更亮）
    const put = (col, v, d) => { if (v == null) col.set(d); else if (Array.isArray(v)) col.setRGB(v[0], v[1], v[2]); else col.set(v); };
    put(this.grad.top.value, g?.top, 0xffffff); put(this.grad.bot.value, g?.bottom, 0xffffff);
    put(this.grad.addTop.value, g?.addTop, 0x000000); put(this.grad.addBot.value, g?.addBottom, 0x000000);
  }

  setFont(font, name) {
    if (this.fontName === name) return;
    for (const { geo } of this.cache.values()) geo.dispose();
    this.cache.clear();
    this.font = font; this.fontName = name;
    // 數字高度量成 1（em 單位換算）
    const g = new THREE.ShapeGeometry(font.generateShapes('0', 1)); g.computeBoundingBox();
    this.digitH = g.boundingBox.max.y - g.boundingBox.min.y;
    this.base = g.boundingBox.min.y;
    g.dispose();
    this.text = '';
  }

  // 玻璃的厚度（擠出）跟倒角：玻璃設定的「厚度」「倒角」滑桿（字高 = 1）。null = 依字型的預設
  setShape(opt) {
    const key = JSON.stringify(opt || null);
    if (key === this.shapeKey) return;
    this.shapeKey = key; this.shapeOpt = opt || null;
    for (const { geo } of this.cache.values()) geo.dispose();
    this.cache.clear(); this.text = '';
  }

  // { mode: 'line' | 'stack', stagger: 第二行往右挪（字寬的倍數）, gap: 行距（字高的倍數）, track: 字距 }
  setLayout(layout) { this.layout = { mode: 'line', ...layout }; this.text = ''; }

  glyph(ch) {
    if (this.cache.has(ch)) return this.cache.get(ch);
    const s = 1 / this.digitH;
    let shapes = this.font.generateShapes(ch, s);
    if (ch === ':') {
      // 冒號：參考鎖屏是兩個圓點（Antonio 是方的）→ 每個點換成同中心、同大小的圓
      shapes = shapes.map((sh) => {
        const pts = sh.getPoints(8); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
        const c = new THREE.Shape(); c.absarc((x0 + x1) / 2, (y0 + y1) / 2, Math.max(x1 - x0, y1 - y0) / 2 * 1.05, 0, Math.PI * 2, false);
        return c;
      });
    }
    const round = this.fontName === 'rounded', thin = this.fontName === 'thin' || this.fontName === 'ref';
    const o = this.shapeOpt || {};
    const depth = o.depth ?? (round ? 0.03 : thin ? 0.05 : 0.018);
    const bevel = o.bevel ?? (round ? 0.03 : thin ? 0.03 : 0.016);          // 倒角高（往前凸）
    const bevelSize = Math.min(bevel * 0.5, thin ? 0.016 : 0.022);           // 倒角寬：細字筆畫細，不能太寬
    const geo = new THREE.ExtrudeGeometry(shapes, {
      depth: Math.max(0.001, depth), bevelEnabled: bevel > 0.0005, bevelThickness: bevel, bevelSize,
      bevelSegments: 6, curveSegments: 16,
    });
    geo.translate(0, -this.base * s, 0);
    geo.computeVertexNormals();
    const data = this.font.data;
    const gl = data.glyphs[ch] || data.glyphs['0'];
    const adv = gl.ha / data.resolution * s;
    const item = { geo, adv };
    this.cache.set(ch, item);
    return item;
  }

  // 一排字：回傳寬度；sc(i, n) = 第 i 個字的大小
  row(chars, y, sc, track) {
    let x = 0; const meshes = [];
    const cond = this.layout.cond ?? 1;               // 橫向壓窄（參考鎖屏的字比 Antonio 窄）
    chars.forEach((ch, i) => {
      const { geo, adv } = this.glyph(ch);
      const s = sc(i, chars.length);
      const m = new THREE.Mesh(geo, this.mat);
      m.userData.colon = ch === ':';
      m.scale.set(s * (ch === ':' ? 1 : cond), s, s);
      m.position.set(x, y - 0.5 * s - (ch === ':' ? (this.layout.colonDrop || 0) * s : 0), 0);   // 冒號往下挪（單車那張的冒號比較低）
      this.inner.add(m); meshes.push(m);
      x += adv * s * (ch === ':' ? 0.9 : track * cond);
    });
    return { w: x, meshes };
  }

  setText(text) {
    if (text === this.text) return;
    this.text = text;
    this.inner.clear();
    const L = this.layout, track = L.track ?? (this.fontName === 'rounded' ? 0.92 : 0.96);
    if (L.mode === 'stack') {
      // 兩行錯開：HH 左上、MM 右下（華為飛機那張的編排）
      const [hh, mm] = text.split(':');
      const gap = L.gap ?? -0.06, st = L.stagger ?? 0.45;
      const a = this.row([...hh], 0.5 + gap / 2, () => 1, track);
      const b = this.row([...mm], -0.5 - gap / 2, () => 1, track);
      const shift = a.w * st;
      for (const m of b.meshes) m.position.x += shift;
      if (L.baseSlope) {
        // 每一排各自斜（使用者畫的線：每排的上下緣都往右下）：以那一排的中心為軸
        for (const [row, cx] of [[a.meshes, a.w / 2], [b.meshes, shift + b.w / 2]]) for (const m of row) {
          m.geometry.boundingBox || m.geometry.computeBoundingBox();
          const xc = m.position.x + m.geometry.boundingBox.max.x * m.scale.x / 2;
          m.position.y += L.baseSlope * (xc - cx);
        }
      }
      const w = Math.max(a.w, b.w + shift);
      this.width = w;
      this.inner.position.set(-w / 2, 0, -0.025);
      return;
    }
    // 一行：參考圖的鎖屏時鐘字由左到右越來越大（ramp），底線也跟著往右上
    const r = this.ramp;
    const { w, meshes } = this.row([...text], 0, (i, n) => r[0] + (r[1] - r[0]) * (n > 1 ? i / (n - 1) : 0.5), track);
    if (L.baseSlope) {
      // 斜的底線（海邊：數字站在斜斜的浪花前緣上）：每個字保持直立，只是底部落在斜線上
      meshes.forEach((m) => {
        const xc = m.position.x + (m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox)).max.x * m.scale.x / 2;
        m.position.y = -0.5 + L.baseSlope * (xc - w / 2) - (m.userData.colon ? (L.colonDrop || 0) : 0);
      });
    }
    this.width = w;
    // 置中：原點在整排字的中心（深度方向也置中）
    this.inner.position.set(-w / 2, 0, -0.025);
  }
}
