// 玻璃立體時鐘：字型輪廓 → ExtrudeGeometry（倒角）→ MeshPhysicalMaterial transmission（折射後面的圖層）。
// 每個字一個 mesh，幾何快取起來，換分鐘時只重排。
import * as THREE from 'three';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';

// Antonio（OFL）— 細長的窄體數字，接近參考圖的鎖屏時鐘
const FONT_URL = 'https://cdn.jsdelivr.net/npm/@fontsource/antonio/files/antonio-latin-700-normal.woff';

export async function loadClockFont() {
  return new Font(await new TTFLoader().loadAsync(FONT_URL));
}

export class GlassClock extends THREE.Group {
  constructor(font) {
    super();
    this.font = font;
    this.cache = new Map();
    this.text = '';
    this.ramp = [0.8, 1.12];
    this.inner = new THREE.Group();
    this.add(this.inner);
    // 數字高度量成 1（em 單位換算）
    const z = font.generateShapes('0', 1);
    const g = new THREE.ShapeGeometry(z); g.computeBoundingBox();
    this.digitH = g.boundingBox.max.y - g.boundingBox.min.y;
    this.base = g.boundingBox.min.y;
    g.dispose();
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
  }

  glyph(ch) {
    if (this.cache.has(ch)) return this.cache.get(ch);
    const s = 1 / this.digitH;
    const shapes = this.font.generateShapes(ch, s);
    const geo = new THREE.ExtrudeGeometry(shapes, {
      depth: 0.018, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.014, bevelSegments: 5, curveSegments: 14,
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

  setText(text) {
    if (text === this.text) return;
    this.text = text;
    this.inner.clear();
    // 參考圖的鎖屏時鐘：字由左到右越來越大（風格化的透視），底線也跟著往右上
    const chars = [...text], n = chars.length;
    let x = 0;
    chars.forEach((ch, i) => {
      const { geo, adv } = this.glyph(ch);
      const f = n > 1 ? i / (n - 1) : 0.5;
      const sc = this.ramp[0] + (this.ramp[1] - this.ramp[0]) * f;
      const m = new THREE.Mesh(geo, this.mat);
      m.scale.setScalar(sc);
      m.position.set(x, -0.5 * sc, 0);
      this.inner.add(m);
      x += adv * sc * (ch === ':' ? 0.9 : 0.96);
    });
    this.width = x;
    // 置中：原點在整排字的中心（深度方向也置中）
    this.inner.position.set(-x / 2, 0, -0.025);
  }
}
