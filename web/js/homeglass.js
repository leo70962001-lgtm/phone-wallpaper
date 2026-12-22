// 桌面那一頁的玻璃（Dock、資料夾、步數卡、兩個時鐘的數字）：畫在同一張 WebGL 畫布上，後面就是會動的 3D 桌布。
// 參考：使用者給的 HarmonyOS 桌面截圖（927×2000，量測見 notes/README.md 第 8 輪）。單位 u = 截圖的 1 px = 畫面寬 / 927。
//   面板：背景模糊（σ ≈ 9 u）＋淡淡提亮，靠邊 26 u 的一圈像倒角的凸透鏡，把裡面的背景往邊上折；最外面一條 1.5 u 的亮邊。
//   數字：圓管形的霧面玻璃 — 比面板清楚一點的模糊、提亮約 1/3，越靠邊越亮，左上白色亮邊、右下一點暖色（色散）。
// 做法：整個場景另外用 256 px 寬畫一次（很便宜，時鐘不畫）→ 高斯模糊兩輪 → 每塊玻璃一個四邊形取樣它。
//   不用 CSS backdrop-filter：折射做不到，而且手機上蓋在 WebGL 上很慢。
import * as THREE from 'three';

const RTW = 256;                              // 小圖寬：1 texel ≈ 3.6 u
const FONT = ['home-digits', 'https://cdn.jsdelivr.net/npm/@fontsource/hanken-grotesk/files/hanken-grotesk-latin-800-normal.woff2'];   // OFL
// 字圖（有號距離場）：一格 CW×CH u、每 u 兩點；字高 77 u（參考圖量的）、字寬壓到 0.69
const CW = 84, CH = 108, Q = 2, FAT = 1.4, CAP = 77 - 2 * FAT, GLYPHS = '0123456789:';

const VERT = `
  uniform vec4 uRect;   // 中心 x, y、半寬、半高（CSS px，左上原點）
  uniform vec2 uRes;
  varying vec2 vP, vS;  // 離中心幾 px；螢幕 uv（y 往下）
  void main() {
    vP = position.xy * 2. * uRect.zw * vec2(1., -1.);
    vS = (uRect.xy + vP) / uRes;
    gl_Position = vec4(vS.x * 2. - 1., 1. - vS.y * 2., 0., 1.);
  }`;
const COMMON = `
  uniform sampler2D tS, tB;      // 小圖、模糊後的小圖（線性色）
  uniform vec2 uRes, uEye;
  uniform float uK, uA;          // 1 u 幾 px；整體透明度
  varying vec2 vP, vS;
  vec3 back(vec2 px, float blur) { vec2 uv = clamp(px / uRes, 0.002, .998); uv.y = 1. - uv.y; return mix(texture2D(tS, uv).rgb, texture2D(tB, uv).rgb, blur); }
  vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }`;

const PANEL_FRAG = `${COMMON}
  uniform vec2 uHalf; uniform float uR, uWhite, uBend, uRim; uniform vec3 uInk;
  // 圓角用 2.5 次方的角（連續曲率，像系統圖示的方圓形）
  float sd(vec2 p) { vec2 q = abs(p) - uHalf + uR, m = max(q, 0.); return min(max(q.x, q.y), 0.) + pow(pow(m.x, 2.5) + pow(m.y, 2.5) + 1e-6, .4) - uR; }
  void main() {
    vec2 p = vP / uK;                                             // u
    float d = sd(p);
    vec2 n = normalize(vec2(sd(p + vec2(.5, 0.)) - sd(p - vec2(.5, 0.)), sd(p + vec2(0., .5)) - sd(p - vec2(0., .5))) + 1e-5);
    float aa = .75 / uK, inside = 1. - smoothstep(-aa, aa, d);
    float t = clamp(1. + d / 26., 0., 1.), bevel = 1. - sqrt(max(1. - t * t, 0.));
    vec2 off = -n * bevel * uBend * uK;                           // 靠邊往裡面折
    vec2 px = vS * uRes + off;
    vec3 c = toSRGB(back(px, 1.));
    float l = dot(c, vec3(.3, .59, .11));
    c = mix(vec3(l), c, 1.12);
    c = mix(c, uInk, uWhite + .10 * t * t * t);
    // 亮邊：光從左上來、右下也有一道（玻璃的另一面），頭一動亮的地方跟著轉
    vec2 L = normalize(vec2(-.55, -.85) + uEye * vec2(-9., 9.));
    float k = dot(n, L), lit = .42 + .58 * pow(abs(k), 1.6) * (k > 0. ? 1. : .72);
    float line = smoothstep(-3.4, -1.2, d) * inside;
    c = mix(c, vec3(1.), line * lit * uRim * .46);
    c += .045 * smoothstep(-10., -2., d) * lit * uRim;
    float sh = .13 * exp(-max(sd(p - vec2(0., 5.)), 0.) / 13.) * (1. - inside);   // 淡淡的影子
    gl_FragColor = vec4(mix(vec3(0.), c, inside), (inside + sh) * uA);
  }`;

const DIGIT_VERT = `
  attribute vec2 aUv;
  uniform vec4 uRect; uniform vec2 uRes;
  varying vec2 vP, vS, vUv2;
  void main() {
    vUv2 = aUv;
    vP = position.xy * uRect.z;                                   // position：離時鐘中心幾 u（y 往下）
    vS = (uRect.xy + vP) / uRes;
    gl_Position = vec4(vS.x * 2. - 1., 1. - vS.y * 2., 0., 1.);
  }`;
const DIGIT_FRAG = `${COMMON}
  uniform sampler2D tSdf; uniform vec2 uTu; uniform float uLift, uBend, uRim; uniform vec3 uInk;
  varying vec2 vUv2;
  float sd(vec2 o) { return texture2D(tSdf, vUv2 + o * uTu).r; }  // 字裡面是正的（u）
  void main() {
    float e = sd(vec2(0.)), aa = .7 / uK, inside = smoothstep(-aa, aa, e);
    vec2 g = vec2(sd(vec2(1.6, 0.)) - sd(vec2(-1.6, 0.)), sd(vec2(0., 1.6)) - sd(vec2(0., -1.6))) / 3.2;   // 往筆畫中心
    float s = clamp(1. - e / 10.5, 0., 1.), b = s * s;
    vec2 at = vS * uRes, o = g * b * uBend * uK;
    vec3 c = vec3(back(at + o * 1.18, .72).r, back(at + o, .72).g, back(at + o * .82, .72).b);
    c = toSRGB(c);
    c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.22) * 1.08;             // 顏色透得出來（參考圖紅球後面的 8 是粉紅色，不是灰的）
    float lum = dot(back(vS * uRes, 1.), vec3(.3, .59, .11)), hi = smoothstep(.36, .8, lum);   // 後面很亮（白雲、白牆）
    c = mix(c, uInk, uLift + .07 * b);
    c *= 1. - hi * (.05 + .30 * s * s);                           // 亮背景：靠邊改成暗的（厚玻璃的邊），不然白字看不見
    vec3 N = normalize(vec3(-g * s * 1.5, 1.));                   // 圓管的法線（y 往下）
    vec3 L1 = normalize(vec3(vec2(-.5, -.95) + uEye * vec2(-9., 9.), .75)), L2 = normalize(vec3(vec2(.6, .8) + uEye * vec2(-9., 9.), .7));
    c += (vec3(1.) - c) * uRim * (.34 * pow(max(dot(N, L1), 0.), 12.));
    c += vec3(1., .74, .5) * (1. - c) * uRim * .2 * pow(max(dot(N, L2), 0.), 18.);
    float line = smoothstep(2.2, .5, e) * inside, k = dot(-g, normalize(vec2(-.5, -.85)));
    c = mix(c, vec3(1.), line * uRim * (.10 + .34 * max(k, 0.) + .2 * max(-k, 0.)));
    c *= 1. - .06 * smoothstep(1., 0., abs(s - .35) * 3.) * max(-g.y, 0.);
    float sh = (.10 + .17 * hi) * exp(min(e, 0.) / 5.) * smoothstep(-14., -5., e) * (1. - inside);   // 在方格邊之前淡到 0
    gl_FragColor = vec4(mix(vec3(0.), c, inside), (inside + sh) * uA);
  }`;

const QUAD_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy * 2., 0., 1.); }';

// ------------------------------------------------------------------ 有號距離場（TinySDF 的做法：平方距離變換，邊緣用灰階補次像素）
function edt1(f, o, st, n, d, v, z) {
  v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 0; q < n; q++) d[q] = f[o + q * st];
  for (let q = 1, k = 0, s = 0; q < n; q++) {
    do { const r = v[k]; s = (d[q] - d[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  for (let q = 0, k = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k]; f[o + q * st] = d[r] + (q - r) * (q - r); }
}
function edt(g, w, h) {
  const n = Math.max(w, h), d = new Float64Array(n), v = new Uint16Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) edt1(g, x, w, h, d, v, z);
  for (let y = 0; y < h; y++) edt1(g, y * w, 1, w, d, v, z);
}

export class HomeGlass {
  constructor(renderer) {
    this.r = renderer;
    this.scene = new THREE.Scene();
    this.cam = new THREE.Camera();
    const rt = () => new THREE.WebGLRenderTarget(RTW, 512, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
    this.S = rt(); this.T = rt(); this.B = rt();
    this.shared = { tS: { value: this.S.texture }, tB: { value: this.B.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uEye: { value: new THREE.Vector2() },
      uK: { value: 1 }, uA: { value: 1 }, uInk: { value: new THREE.Color(1, 1, 1) } };
    this.set = { blur: 1, white: 1, bend: 1, rim: 1, lift: 1 };                     // 「桌面玻璃」滑桿（1 = 照參考圖）
    this.quad = new THREE.PlaneGeometry(1, 1);
    this.panels = new Map(); this.clocks = [];
    this.blurMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: QUAD_VERT,
      uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } },
      fragmentShader: `uniform sampler2D t; uniform vec2 d; varying vec2 vUv;
        void main() { vec4 c = texture2D(t, vUv) * .1964; 
          c += (texture2D(t, vUv + d * 1.41) + texture2D(t, vUv - d * 1.41)) * .2969;
          c += (texture2D(t, vUv + d * 3.29) + texture2D(t, vUv - d * 3.29)) * .0945;
          c += (texture2D(t, vUv + d * 5.18) + texture2D(t, vUv - d * 5.18)) * .0104; gl_FragColor = c; }` });
    this.fs = new THREE.Scene(); this.fs.add(Object.assign(new THREE.Mesh(this.quad, this.blurMat), { frustumCulled: false }));
    // 換桌布的淡入淡出：切換前把整個畫面留一份，新的載好後慢慢淡掉
    this.prevMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, vertexShader: QUAD_VERT,
      uniforms: { t: { value: null }, a: { value: 0 }, x: { value: 0 }, lin: { value: 0 } },
      fragmentShader: `uniform sampler2D t; uniform float a, x, lin; varying vec2 vUv;
        vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
        void main() { vec3 c = texture2D(t, vUv + vec2(x, 0.)).rgb; gl_FragColor = vec4(lin > .5 ? c : toSRGB(c), a); }` });
    this.ps = new THREE.Scene(); this.ps.add(Object.assign(new THREE.Mesh(this.quad, this.prevMat), { frustumCulled: false }));
    this.prev = null;
  }

  async loadDigits() {
    try { const f = new FontFace(FONT[0], `url(${FONT[1]})`, { weight: '800' }); await f.load(); document.fonts.add(f); } catch (e) { console.warn('桌面時鐘字型', e); }
    const w = CW * Q, h = CH * Q, n = GLYPHS.length, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }), all = new Uint16Array(w * n * h);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = `800 200px "${FONT[0]}", system-ui, sans-serif`;
    const m = g.measureText('0'), fs = 200 * CAP * Q / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
    const sx = Math.min(1.1, (53 - 2 * FAT) / (CAP * (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)));
    const base = (h + CAP * Q) / 2 - m.actualBoundingBoxDescent * fs / 200;
    for (let i = 0; i < n; i++) {
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
      if (GLYPHS[i] === ':') { for (const y of [-20.5, 20.5]) { g.beginPath(); g.arc(w / 2, h / 2 + y * Q, (10 - FAT) * Q, 0, 7); g.fill(); } }
      else { g.setTransform(sx, 0, 0, 1, w / 2, 0); g.font = `800 ${fs}px "${FONT[0]}", system-ui, sans-serif`; g.fillText(GLYPHS[i], 0, base); }
      const px = g.getImageData(0, 0, w, h).data, o = new Float64Array(w * h), k = new Float64Array(w * h);
      for (let j = 0; j < w * h; j++) {
        const a = px[j * 4 + 3] / 255;
        if (a <= 0) { o[j] = 1e20; k[j] = 0; } else if (a >= 1) { o[j] = 0; k[j] = 1e20; }
        else { const d = 0.5 - a; o[j] = d > 0 ? d * d : 0; k[j] = d < 0 ? d * d : 0; }
      }
      edt(o, w, h); edt(k, w, h);                                                       // ＋FAT：筆畫加粗（參考圖的豎劃 18 u），字本身先縮小同樣的量
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) all[y * w * n + i * w + x] = THREE.DataUtils.toHalfFloat((Math.sqrt(k[y * w + x]) - Math.sqrt(o[y * w + x])) / Q + FAT);
    }
    const t = new THREE.DataTexture(all, w * n, h, THREE.RedFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    this.sdf = t; this.tu = new THREE.Vector2(1 / (CW * n), 1 / CH);
  }

  // 面板：white 提亮多少、rim 亮邊
  panel(name, { white, rim = 1, bend = 34 }) {
    const u = { ...this.shared, uRect: { value: new THREE.Vector4() }, uHalf: { value: new THREE.Vector2() }, uR: { value: 60 }, uWhite: { value: white }, uBend: { value: bend }, uRim: { value: rim } };
    const m = new THREE.Mesh(this.quad, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: u, vertexShader: VERT, fragmentShader: PANEL_FRAG }));
    m.frustumCulled = false; m.renderOrder = this.panels.size; this.scene.add(m);
    this.panels.set(name, { m, u, white, rim, bend, r: null });
  }
  // rect：x, y, w, h（CSS px）、radius（u）
  place(name, x, y, w, h, radius) { this.panels.get(name).r = { cx: x + w / 2, cy: y + h / 2, w, h, radius }; }

  clock(i) {
    const u = { ...this.shared, uRect: { value: new THREE.Vector4() }, tSdf: { value: this.sdf }, uTu: { value: this.tu }, uLift: { value: 0.43 }, uBend: { value: 15 }, uRim: { value: 1 } };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(5 * 12), 3)); g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(5 * 8), 2));
    g.setIndex([0, 1, 2, 3, 4].flatMap((q) => [0, 1, 2, 2, 1, 3].map((v) => v + q * 4)));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: u, vertexShader: DIGIT_VERT, fragmentShader: DIGIT_FRAG }));
    m.frustumCulled = false; m.renderOrder = 10 + i; this.scene.add(m);
    this.clocks[i] = { m, u, text: '', cx: 0, cy: 0 };
  }
  setText(i, text) {
    const c = this.clocks[i]; if (c.text === text) return; c.text = text;
    const X = [-111.5, -48.5, 0, 48.5, 111.5], P = c.m.geometry.attributes.position, U = c.m.geometry.attributes.aUv, n = GLYPHS.length;
    [...text].forEach((ch, q) => {
      const gi = GLYPHS.indexOf(ch), hw = ch === ':' ? 16 : 34;                       // 冒號那格切窄，不蓋到旁邊的字
      [[-hw, -CH / 2], [hw, -CH / 2], [-hw, CH / 2], [hw, CH / 2]].forEach(([x, y], v) => {
        P.setXYZ(q * 4 + v, X[q] + x, y, 0); U.setXY(q * 4 + v, (gi + 0.5 + x / CW) / n, 0.5 + y / CH);
      });
    });
    P.needsUpdate = U.needsUpdate = true;
  }
  placeClock(i, cx, cy) { Object.assign(this.clocks[i], { cx, cy }); }

  resize(w, h, k) {
    this.shared.uRes.value.set(w, h); this.shared.uK.value = k; this.k = k; this.w = w; this.h = h;
    const H = Math.round(RTW * h / w); for (const t of [this.S, this.T, this.B]) t.setSize(RTW, H);
  }

  // 切換桌布之前留一張（線性色、全解析度的 3/4 就夠）
  capture(scene, camera) {
    const r = this.r, s = r.getPixelRatio() * 0.75, w = Math.round(this.w * s), h = Math.round(this.h * s);
    this.dropPrev(); this.prev = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.MirroredRepeatWrapping });
    r.setRenderTarget(this.prev); r.render(scene, camera); r.setRenderTarget(null);
    this.prevMat.uniforms.t.value = this.prev.texture; this.prevMat.uniforms.a.value = 1; this.prevMat.uniforms.x.value = 0;
  }
  fadePrev(a, x) { this.prevMat.uniforms.a.value = a; this.prevMat.uniforms.x.value = x; if (a <= 0) this.dropPrev(); }
  dropPrev() { this.prev?.dispose(); this.prev = null; }

  // 主畫面已經畫好 → 小圖 → 模糊 → 玻璃。a 透明度、s 整體縮放（以畫面中心）
  render(scene, camera, eye, a, s) {
    const r = this.r, auto = r.autoClear, px = this.shared, pu = this.prevMat.uniforms;
    r.setRenderTarget(this.S); r.render(scene, camera);
    if (this.prev) { r.autoClear = false; pu.lin.value = 1; r.render(this.ps, this.cam); r.autoClear = auto; }
    const H = this.S.height, b = this.set.blur, bu = this.blurMat.uniforms;
    let src = this.S;
    for (const q of [0.6, 1]) {
      bu.t.value = src.texture; bu.d.value.set(q * b / RTW, 0); r.setRenderTarget(this.T); r.render(this.fs, this.cam);
      bu.t.value = this.T.texture; bu.d.value.set(0, q * b / H); r.setRenderTarget(this.B); r.render(this.fs, this.cam);
      if (src === this.S) src = this.B;
    }
    r.setRenderTarget(null); r.autoClear = false;
    if (this.prev) { pu.lin.value = 0; r.render(this.ps, this.cam); }
    px.uA.value = a; px.uEye.value.set(eye.x, eye.y); px.uK.value = this.k * s;
    const cx = this.w / 2, cy = this.h / 2, X = (x) => cx + (x - cx) * s, Y = (y) => cy + (y - cy) * s;
    for (const p of this.panels.values()) {
      if (!p.r) { p.m.visible = false; continue; }
      p.m.visible = true;
      const pad = 34 * this.k * s;
      p.u.uRect.value.set(X(p.r.cx), Y(p.r.cy), p.r.w * s / 2 + pad, p.r.h * s / 2 + pad);
      p.u.uHalf.value.set(p.r.w / 2 / this.k, p.r.h / 2 / this.k); p.u.uR.value = p.r.radius;
      p.u.uWhite.value = Math.min(0.95, p.white * this.set.white); p.u.uBend.value = p.bend * this.set.bend; p.u.uRim.value = p.rim * this.set.rim;
    }
    for (const c of this.clocks) {
      c.u.uRect.value.set(X(c.cx), Y(c.cy), this.k * s, 0);
      c.u.uLift.value = Math.min(0.95, 0.43 * this.set.lift); c.u.uBend.value = 15 * this.set.bend; c.u.uRim.value = this.set.rim;
    }
    r.render(this.scene, this.cam);
    r.autoClear = auto;
  }
}
