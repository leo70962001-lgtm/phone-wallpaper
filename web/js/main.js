// 泳池小獵犬 立體桌布 v2：七張圖層卡片（天空／雲／樹／房子／水／池邊地板／狗）＋ 玻璃立體時鐘。
// 一打開就用前鏡頭追臉（沒有相機：手機用陀螺儀、電腦用滑鼠），畫面上不顯示任何按鈕或狀態。
// 單位：公尺。螢幕玻璃在 z = 0（= 軸心，放在房子那一層），眼睛在 +z。狗、池邊、時鐘在玻璃前面（往反方向動），
// 樹、雲、天空在後面（跟著眼睛動）。每張卡片從「正中的眼睛」往後投影到自己的深度 → 正中看跟原圖一樣。
// 眼睛能偏多少：依每張卡片的實際範圍精算（eyeBounds），任何角度都不會看到卡片的邊。
import * as THREE from 'three';
import { FaceTracker } from './face.js';
import { GlassClock, loadClockFont } from './clock.js';
import { makeWater } from './water.js';

const $ = (id) => document.getElementById(id);
const geo = await (await fetch('assets/layers.json')).json();
const [FW, FH] = geo.size;
const WIN = { x: geo.window[0], y: geo.window[1], w: geo.window[2], h: geo.window[3] };
WIN.cx = WIN.x + WIN.w / 2; WIN.cy = WIN.y + WIN.h / 2;
const ASPECT0 = WIN.w / WIN.h;

// 參考鎖屏（640×1409 螢幕截圖）上量到的時鐘外框 → F 座標（透過照片框）
const REF = { w: 640, h: 1409, clock: [107, 195, 557, 630] };
const [PX, PY, PW, PH] = geo.photo;
const refToF = (u, v) => [PX + u / REF.w * PW, PY + v / REF.h * PH];

// 深度：視窗高度為單位（手機上 1 ≈ 13 cm），正 = 玻璃後面。軸心 = 房子
// 雲：三層的深度 = clouds × (1/sinθ 相對值)^cloudsPow（保留遠近順序，但差距壓小）
const DEPTH = { sky: 1.5, clouds: 0.66, cloudsPow: 0.5, cloudsMax: 1.2, trees: 0.12, house: 0, dog: -0.17, groundMin: -0.45 };
// 晃動幅度（2026-12-02 第二次，依使用者錄影＋網路參考；詳細見 notes/README.md）：
//   參考：iOS 26 Spatial Scenes ≈ 3 %、Apple MotionEffects 範例背景 ±25 pt 橫／±32 pt 直、Fire Phone ≈ 15–25 %、
//   のぞいて ≈ 30 % 畫面寬；Teather 2008 頭部視差放大 2–3 倍最受歡迎；Cicek 2018：上下點頭比左右轉頭不舒服；
//   水平視差顯示器／HUD 眼框：上下範圍約左右的 0.4–0.6。
//   舊版問題：每 cm 的靈敏度還好（大積雲 ≈ 11 %／頭偏 5 cm），但上限太大 → 手機一直晃到 ±3.5／±3 cm，
//   大積雲左右擺 ±22 % 畫面寬、上下 ±10 % 畫面高。
// 現在（頭偏 5 cm）：大積雲 ≈ 10 % 畫面寬、地平線小雲／天空 ≈ 15 %、狗反方向 ≈ 3 %、時鐘 ≈ 4.5°；
//   上下每 cm 只有左右的 0.6 倍（大積雲 ≈ 3 % 畫面高）；上限：大積雲左右最多 ±11 %、上下 ±3.3 %。
const MOTION = {
  gainX: 0.5, gainY: 0.3,                 // 頭（臉）移動 → 眼睛移動的倍率；上下 = 左右 × 0.6
  capX: 0.028, capY: 0.016, idle: 0.008,  // 眼睛的柔性上限（公尺）：上下約左右的一半多
  dead: 0.006,                            // 頭的微動（< 6 mm）幾乎不動，避免追蹤雜訊抖動
  faceHold: 400, faceBack: 1200,          // 看不到臉：先停 0.4 s，再以 1.2 s 時間常數回正中
  springFace: 18, spring: 8, vmax: 0.12,  // 彈簧角頻率（1/s）、眼睛最大速度（m/s）→ 不會一格跳很遠
};
// 系統開了「減少動態效果」→ 晃動只留 30 %
if (matchMedia('(prefers-reduced-motion: reduce)').matches) { MOTION.gainX *= 0.3; MOTION.gainY *= 0.3; MOTION.idle = 0; }
const CLOCK_NEAR = -0.08;                    // 時鐘最前面那一點：在玻璃前一點，但在狗後面
// 地面（水＋池邊）：池的遠端 = 0（房子腳下），狗腳那排 = 狗的深度，中間照透視 1/(v − 消失線)
const VH = geo.horizon, VP = geo.paw, VV = VH - 0.05 * WIN.h;
const tz = (v) => 1 / Math.max(v - VV, 1);
const groundDepth = (v) => v <= VH ? 0 : Math.max(DEPTH.groundMin, DEPTH.dog * (tz(v) - tz(VH)) / (tz(VP) - tz(VH)));

// ---------------------------------------------------------------- renderer / scene
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const BG0 = new THREE.Color(0x2f86d6), BG1 = new THREE.Color(0x0c1522);
scene.background = BG0.clone();
const camera = new THREE.PerspectiveCamera();
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x9fb4c0, 0.7));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-0.6, 1, 0.8);
scene.add(sun);

const loader = new THREE.TextureLoader();
const tex = (name) => new Promise((res, rej) => loader.load(`assets/${name}.webp`, (t) => {
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  res(t);
}, undefined, rej));

// ext = 卡片在 F 座標的範圍（天空是 3 倍大的漸層）；ground = 地面（依每一排算深度）
const LAYERS = [
  { name: 'sky', ext: [-FW, -FH, 2 * FW, 2 * FH], depth: () => DEPTH.sky },
  // 雲：依高度分三層（遠／中／近），各自照真實速度往右飄；越高的雲越近 → 視差越大（depthRel ∝ 1/sinθ）
  ...geo.cloudBands.map((c) => ({ name: c.name, ext: [-FW, 0, 2 * FW, FH], depth: () => Math.min(DEPTH.cloudsMax, DEPTH.clouds * c.depthRel ** DEPTH.cloudsPow), drift: c.speed })),
  { name: 'trees', depth: () => DEPTH.trees },
  { name: 'house', depth: () => DEPTH.house },
  { name: 'water', depth: (u, v) => groundDepth(v), seg: [2, 260], water: true },
  { name: 'deck', depth: (u, v) => groundDepth(v), seg: [2, 260] },
  { name: 'dog', depth: () => DEPTH.dog, front: true },
];
const [texs, font] = await Promise.all([Promise.all(LAYERS.map((L) => tex(L.name))), loadClockFont()]);

let water = null;
for (const [i, L] of LAYERS.entries()) {
  const seg = L.seg || [1, 1];
  const g = new THREE.PlaneGeometry(1, 1, seg[0], seg[1]);
  // 照片圖層都留在「不透明」那一輪（玻璃的折射緩衝看得到它們），但用一般的 alpha 混合、照 renderOrder 由後往前畫
  const m = new THREE.MeshBasicMaterial({ map: texs[i], toneMapped: false, depthWrite: false, depthTest: false });
  if (L.front) Object.assign(m, { transparent: true });                 // 狗：在玻璃時鐘前面，最後畫
  else if (i > 0) Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  if (L.water) water = makeWater(m, { FW, FH, horizon: VH, vanish: VV, cx: WIN.cx });
  if (L.drift != null) {
    // 雲層左右無縫循環（cloudPeriod px 一圈）；卡片橫跨 3 倍寬，取樣位置每格往左挪 → 雲往右飄
    const P = geo.cloudPeriod, [x0] = L.ext;
    texs[i].wrapS = THREE.RepeatWrapping;
    texs[i].repeat.set(3 * FW / P, 1); texs[i].offset.set(x0 / P, 0);
    L.uDrift = { value: 0 };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uDrift = L.uDrift;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uDrift;')
        .replace('#include <map_fragment>', 'vec4 sampledDiffuseColor = texture2D( map, vMapUv - vec2( uDrift, 0. ) );\ndiffuseColor *= sampledDiffuseColor;');
    };
    m.customProgramCacheKey = () => 'cloud-drift';
  }
  L.mesh = new THREE.Mesh(g, m);
  L.mesh.renderOrder = L.front ? 10 : i;
  L.mesh.frustumCulled = false;
  scene.add(L.mesh);
  // 拆開模式時看得到的卡片外框
  L.frame = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3)),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
  L.frame.renderOrder = 20; L.frame.frustumCulled = false;
  scene.add(L.frame);
}
// 玻璃的環境反射：天空漸層
const pmrem = new THREE.PMREMGenerator(renderer);
const envSrc = texs[0].clone(); envSrc.mapping = THREE.EquirectangularReflectionMapping; envSrc.needsUpdate = true;
scene.environment = pmrem.fromEquirectangular(envSrc).texture;

const clock = new GlassClock(font);
scene.add(clock);

// ---------------------------------------------------------------- layout
const view = {};
function mmPerPx(framed) {
  if (framed) return 0.26;                                  // 桌機螢幕
  const short = Math.min(screen.width, screen.height);
  const coarse = matchMedia('(pointer: coarse)').matches;
  return coarse && short <= 500 ? 0.163 : coarse ? 0.19 : 0.26;
}

function layout() {
  const vw = innerWidth, vh = innerHeight;
  const framed = vw / vh > 0.62;
  let w = vw, h = vh;
  if (framed) { h = Math.round(vh * 0.92); w = Math.round(h * 0.4615); }
  const phone = $('phone');
  phone.classList.toggle('framed', framed);
  phone.style.width = framed ? w + 'px' : '';
  phone.style.height = framed ? h + 'px' : '';
  phone.style.setProperty('--w', w + 'px');
  phone.style.setProperty('--h', h + 'px');
  renderer.setSize(w, h, false);
  const a = w / h;
  const vwF = a <= ASPECT0 ? WIN.h * a : WIN.w, vhF = vwF / a;     // 看得到的 F 範圍（cover）
  const mm = mmPerPx(framed);
  Object.assign(view, { w, h, framed, vwF, vhF, Wm: w * mm / 1000, Hm: h * mm / 1000 });
  view.s = view.Wm / vwF;                                          // 每個 F px 在螢幕上幾公尺
  view.D0 = framed ? 0.55 : 0.32;                                  // 平常看螢幕的距離
  view.Href = WIN.h * view.s;
  const sxF = w / vwF, y0F = WIN.cy - vhF / 2;
  const refY = (v) => (PY + v / REF.h * PH - y0F) * sxF;
  $('lock').style.top = (refY(141) - w * 0.031) + 'px';
  $('date').style.top = (refY(186) - w * 0.023) + 'px';
  $('lunar').style.top = (refY(222) - w * 0.023) + 'px';
  placeLayers();
  fitClock();
}

// F 影像座標 → 螢幕點 → 從正中的眼睛投影到深度 d（d < 0 = 玻璃前面）
function backProject(u, v, d) {
  const X = (u - WIN.cx) * view.s, Y = -(v - WIN.cy) * view.s;
  const k = (view.D0 + d) / view.D0;
  return [X * k, Y * k, -d];
}

let spread = 1;                     // 拆開模式：深度倍率（動畫）
function placeLayers() {
  for (const L of LAYERS) {
    const [x0, y0, x1, y1] = L.ext || [0, 0, FW, FH];
    const pos = L.mesh.geometry.attributes.position, uv = L.mesh.geometry.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const u = x0 + uv.getX(i) * (x1 - x0), v = y0 + (1 - uv.getY(i)) * (y1 - y0);
      pos.setXYZ(i, ...backProject(u, v, L.depth(u, v) * view.Href * spread));
    }
    pos.needsUpdate = true;
    L.mesh.geometry.computeBoundingSphere();
    const f = L.frame.geometry.attributes.position;
    [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([u, v], j) =>
      f.setXYZ(j, ...backProject(u, v, L.depth(u, Math.max(v, VH + 1)) * view.Href * spread)));
    f.needsUpdate = true;
  }
  placeClockDepth();
}

// ---------------------------------------------------------------- 不穿幫：眼睛的可移動範圍
// 卡片在深度 d、眼睛在 (ex, ey, ez)：視窗邊 xw 看到卡片上的 X = ex(1−k) + xw·k，k = (ez+d)/ez。
// 每個「有邊」的卡片要求視窗四邊看到的點都在卡片裡 → 對 ex、ey 各是一組線性不等式。
function constraints() {
  const H = view.Href * spread;
  return [
    { d: DEPTH.sky * H, u0: -FW, u1: 2 * FW, v0: -FH, v1: 2 * FH },
    { d: DEPTH.trees * H, u0: 0, u1: FW },
    { d: DEPTH.dog * H, u0: PX + 4 },                                  // 狗的身體在照片左邊被切掉
    { d: groundDepth(FH) * H, u0: 0, u1: FW, v1: FH },                 // 地面最近那排：左右、下緣
    { d: groundDepth((VH + FH) / 2) * H, u0: 0, u1: FW },
  ];
}
function eyeBounds(ez) {
  const s = view.s, D0 = view.D0, hw = view.Wm / 2, hh = view.Hm / 2;
  const b = { xlo: -Infinity, xhi: Infinity, ylo: -Infinity, yhi: Infinity };
  for (const c of constraints()) {
    const d = c.d; if (Math.abs(d) < 1e-6) continue;
    const k = (ez + d) / ez, m = 1 - k, sc = (D0 + d) / D0;
    const lim = (val, lower) => { if (m > 0) { if (lower) b.xlo = Math.max(b.xlo, val); else b.xhi = Math.min(b.xhi, val); } else { if (lower) b.xhi = Math.min(b.xhi, val); else b.xlo = Math.max(b.xlo, val); } };
    const limY = (val, lower) => { if (m > 0) { if (lower) b.ylo = Math.max(b.ylo, val); else b.yhi = Math.min(b.yhi, val); } else { if (lower) b.yhi = Math.min(b.yhi, val); else b.ylo = Math.max(b.ylo, val); } };
    if (c.u0 != null) lim(((c.u0 - WIN.cx) * s * sc + hw * k) / m, true);      // 左邊：ex·m − hw·k ≥ 卡片左緣
    if (c.u1 != null) lim(((c.u1 - WIN.cx) * s * sc - hw * k) / m, false);     // 右邊：ex·m + hw·k ≤ 卡片右緣
    if (c.v1 != null) limY((-(c.v1 - WIN.cy) * s * sc + hh * k) / m, true);    // 下緣
    if (c.v0 != null) limY((-(c.v0 - WIN.cy) * s * sc - hh * k) / m, false);   // 上緣
  }
  return b;
}
// 柔性夾住：中間原封不動，靠近邊界的那一段（knee）才慢慢收住，永遠不超過
function softRange(t, lo, hi) {
  if (!(hi > lo)) return (lo + hi) / 2 || 0;
  const pad = (hi - lo) * 0.02; lo += pad; hi -= pad;
  const m = Math.min((hi - lo) * 0.3, 0.03);                 // knee 寬度（最多 3 cm）
  if (t > hi - m) return hi - m + m * Math.tanh((t - (hi - m)) / m);
  if (t < lo + m) return lo + m - m * Math.tanh((lo + m - t) / m);
  return t;
}

// 晃動上限：上限的 55 % 以內原封不動，之後用 tanh 慢慢靠近上限（不會突然停住）
function softCap(t, c) {
  const k = 0.55 * c, m = c - k, a = Math.abs(t);
  return a <= k ? t : Math.sign(t) * (k + m * Math.tanh((a - k) / m));
}
// 頭的微動：x³/(x²+d²) → 幾 mm 的追蹤雜訊被壓掉，超過 2–3 cm 就幾乎是原值
const deadZone = (x) => x * x * x / (x * x + MOTION.dead * MOTION.dead);

// ---------------------------------------------------------------- clock fit (neutral eye)
const CLOCK_ROT = { y: -0.5, z: 0.045 };     // 右邊比較靠近（參考圖的透視）
let clockFit = null;
function fitClock() {
  clock.setText(frozenTime || timeText());
  clock.rotation.set(0, CLOCK_ROT.y, CLOCK_ROT.z);
  const [x0, y0] = refToF(REF.clock[0], REF.clock[1]);
  const [x1, y1] = refToF(REF.clock[2], REF.clock[3]);
  const tw = (x1 - x0) * view.s, th = (y1 - y0) * view.s;            // 目標：螢幕上的寬高（公尺）
  const tcx = ((x0 + x1) / 2 - WIN.cx) * view.s, tcy = -((y0 + y1) / 2 - WIN.cy) * view.s;
  const d = 0.1 * view.Href;
  const k = (view.D0 + d) / view.D0;
  clock.scale.set(th * k * 0.55, th * k * 0.9, th * k * 0.9);
  clock.position.set(tcx * k, tcy * k, -d);
  setCamera({ x: 0, y: 0, z: view.D0 });
  const box = new THREE.Box3(), v3 = new THREE.Vector3();
  for (let it = 0; it < 6; it++) {
    clock.updateMatrixWorld(true);
    let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9;
    clock.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 7) {
        v3.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).project(camera);
        const sx = v3.x * view.Wm / 2, sy = v3.y * view.Hm / 2;
        mnx = Math.min(mnx, sx); mxx = Math.max(mxx, sx); mny = Math.min(mny, sy); mxy = Math.max(mxy, sy);
      }
    });
    clock.scale.x *= tw / (mxx - mnx);
    clock.scale.y *= th / (mxy - mny);
    clock.scale.z = clock.scale.y;
    clock.position.x += (tcx - (mnx + mxx) / 2) * k;
    clock.position.y += (tcy - (mny + mxy) / 2) * k;
    // 最前面那一點放在 CLOCK_NEAR（沿著視線推，螢幕上的位置不變）
    box.setFromObject(clock, true);
    const want = -CLOCK_NEAR * view.Href, dz = want - box.max.z;
    const z1 = clock.position.z + dz, r = (view.D0 - z1) / (view.D0 - clock.position.z);
    clock.position.set(clock.position.x * r, clock.position.y * r, z1);
    clock.scale.multiplyScalar(r);
  }
  clockFit = { pos: clock.position.clone(), scale: clock.scale.clone(), d: -clock.position.z };
}
function placeClockDepth() {
  if (!clockFit) return;
  const d = clockFit.d * spread, k = (view.D0 + d) / (view.D0 + clockFit.d);
  clock.position.set(clockFit.pos.x * k, clockFit.pos.y * k, -d);
  clock.scale.copy(clockFit.scale).multiplyScalar(k);
}
const two = (n) => String(n).padStart(2, '0');
const timeText = (d = new Date()) => `${two(d.getHours())}:${two(d.getMinutes())}`;

// ---------------------------------------------------------------- date / lunar (live)
const LDAY = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十', '十一', '十二', '十三', '十四', '十五',
  '十六', '十七', '十八', '十九', '二十', '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];
const fmtLunar = new Intl.DateTimeFormat('zh-TW-u-ca-chinese', { month: 'long', day: 'numeric' });
const fmtWeek = new Intl.DateTimeFormat('zh-TW', { weekday: 'long' });
let lastMin = -1, frozenTime = null;
// 農曆：Chrome 給「十月」+「22」；iPhone Safari 的 day 不一定是阿拉伯數字（之前只顯示「十月」）→ 兩種都接
const fmtLunarDay = new Intl.DateTimeFormat('zh-TW-u-ca-chinese', { day: 'numeric' });
const fmtLunarMon = new Intl.DateTimeFormat('zh-TW-u-ca-chinese', { month: 'long' });
function lunarText(d) {
  let mon = '', dayRaw = '';
  try { const p = fmtLunar.formatToParts(d); mon = p.find((x) => x.type === 'month')?.value || ''; dayRaw = p.find((x) => x.type === 'day')?.value || ''; } catch (e) { /* ignore */ }
  if (!mon) mon = fmtLunarMon.format(d);
  if (!dayRaw) dayRaw = fmtLunarDay.format(d);
  const n = parseInt(String(dayRaw).replace(/[^0-9]/g, ''), 10);
  if (n >= 1 && n <= 30) return mon + LDAY[n - 1];
  const cn = String(dayRaw).match(/[初十廿卅一二三四五六七八九]+/);
  return mon + (cn ? cn[0] : '');
}
function tickDate() {
  const d = new Date();
  if (d.getMinutes() === lastMin) return;
  lastMin = d.getMinutes();
  $('date').textContent = `${d.getMonth() + 1}月${d.getDate()}日 ${fmtWeek.format(d)}`;
  $('lunar').textContent = lunarText(d);
  if (view.w && !frozenTime) clock.setText(timeText(d));
}

// ---------------------------------------------------------------- camera
function setCamera(e) {
  const n = 0.004, f = 60, k = n / e.z, hw = view.Wm / 2, hh = view.Hm / 2;
  camera.position.set(e.x, e.y, e.z);
  camera.quaternion.identity();
  camera.near = n; camera.far = f;
  camera.projectionMatrix.makePerspective((-hw - e.x) * k, (hw - e.x) * k, (hh - e.y) * k, (-hh - e.y) * k, n, f);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld(true);
}

// ---------------------------------------------------------------- 輸入：臉（自動開）／拖曳／滑鼠／陀螺儀 — 全部不顯示
const MOBILE = matchMedia('(pointer: coarse)').matches;
const tracker = new FaceTracker($('cam'));
let camState = 'unknown';
async function startFace() {
  if (tracker.running || camState === 'starting') return;
  camState = 'starting';
  try { await tracker.start(); camState = 'running'; }
  catch (err) {
    const n = err && err.name;
    camState = n === 'NotAllowedError' || n === 'SecurityError' ? 'tap' : 'nocam';
    if (camState === 'nocam') askGyro();
  }
}
const drag = { x: 0, y: 0, active: false, last: -1e9 };
let pressT = 0, pressTimer = 0, split = false;
canvas.addEventListener('pointerdown', (e) => {
  drag.active = true; drag.px = e.clientX; drag.py = e.clientY; drag.moved = 0; canvas.setPointerCapture(e.pointerId);
  const now = performance.now();
  if (now - pressT < 300 && tracker.running) tracker.recenter();      // 點兩下：重新置中
  pressT = now;
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => { if (drag.active && drag.moved < 12) setSplit(!split); }, 800);   // 長按：拆開／合起來
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag.active) return;
  const k = view.Wm / view.w * 1.6;
  drag.x += (e.clientX - drag.px) * k; drag.y -= (e.clientY - drag.py) * k;
  drag.moved += Math.abs(e.clientX - drag.px) + Math.abs(e.clientY - drag.py);
  drag.px = e.clientX; drag.py = e.clientY; drag.last = performance.now();
});
const up = () => { drag.active = false; clearTimeout(pressTimer); };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
addEventListener('pointerdown', function first() {
  askGyro();
  if (camState === 'tap') startFace();
  if (camState !== 'tap') removeEventListener('pointerdown', first);
});
function setSplit(v) { split = v; }

const mouse = { x: 0, y: 0, on: false };
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
  mouse.y = -(e.clientY - (r.top + r.height / 2)) / (r.height / 2);
  mouse.on = true;
});
document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) mouse.on = false; });

const gyro = { x: 0, y: 0, last: -1e9, base: null, t: 0, turn: 0 };
addEventListener('deviceorientation', (e) => {
  if (!MOBILE || e.beta == null || e.gamma == null) return;
  const now = performance.now(), dts = gyro.t ? Math.min((now - gyro.t) / 1000, 0.2) : 0;
  gyro.t = now;
  const turn = screen.orientation?.angle ?? window.orientation ?? 0;
  if (turn !== gyro.turn) { gyro.turn = turn; gyro.base = null; }
  let bx = e.gamma, by = e.beta;
  if (turn === 90) [bx, by] = [by, -bx];
  else if (turn === -90 || turn === 270) [bx, by] = [-by, bx];
  else if (turn === 180) [bx, by] = [-bx, -by];
  if (!gyro.base) gyro.base = { b: by, g: bx };
  const f = 1 - Math.exp(-dts * 0.35);
  gyro.base.b += (by - gyro.base.b) * f; gyro.base.g += (bx - gyro.base.g) * f;
  const D = view.D0 || 0.32, r = Math.PI / 180;
  gyro.x = D * Math.sin((bx - gyro.base.g) * r) * 1.4;
  gyro.y = D * Math.sin((by - gyro.base.b) * r) * 1.4;
  if (Math.abs(bx - gyro.base.g) + Math.abs(by - gyro.base.b) > 0.6) gyro.last = now;
});
function askGyro() {
  if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) DeviceOrientationEvent.requestPermission().catch(() => {});
}

// ---------------------------------------------------------------- loop
const clk = new THREE.Timer(); clk.connect(document);
const eye = new THREE.Vector3(0, 0, 0.32), eyeVel = new THREE.Vector3();
// 眼睛用「臨界阻尼彈簧 + 速度上限」追目標：小動作跟得很緊，突然的大跳變成 0.2–0.4 秒的滑動
function follow(tx, ty, tzv, dt, w) {
  const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n, T = [tx, ty, tzv], K = ['x', 'y', 'z'];
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < 3; i++) eyeVel[K[i]] += (w * w * (T[i] - eye[K[i]]) - 2 * w * eyeVel[K[i]]) * h;
    const sp = Math.hypot(eyeVel.x, eyeVel.y);
    if (sp > MOTION.vmax) { eyeVel.x *= MOTION.vmax / sp; eyeVel.y *= MOTION.vmax / sp; }
    eye.addScaledVector(eyeVel, h);
  }
}
let override = null, mode = 'idle', t = 0;
function frame() {
  clk.update(); const dt = Math.min(clk.getDelta(), 0.1); t += dt;
  const now = performance.now();
  tracker.tick(now);
  if (water) water.uTime.value = t;
  for (const L of LAYERS) if (L.uDrift) L.uDrift.value = (t * L.drift / geo.cloudPeriod) % 1;   // 真實速度（F px／秒）
  // 拆開動畫
  const target = split ? 2.6 : 1;
  if (Math.abs(spread - target) > 1e-3) { spread += (target - spread) * (1 - Math.exp(-dt * 3.5)); placeLayers(); }
  const sp = THREE.MathUtils.clamp((spread - 1) / 1.6, 0, 1);
  for (const L of LAYERS) L.frame.material.opacity = sp * 0.8;
  scene.background.copy(BG0).lerp(BG1, sp);

  const z0 = view.D0;
  let tx = 0, ty = 0, tzv = z0;
  const b0 = eyeBounds(z0);
  const lost = now - tracker.seen;
  if (override) { ({ x: tx, y: ty, z: tzv } = override); mode = 'test'; }
  else if (tracker.running && tracker.eye && lost < MOTION.faceHold + 4 * MOTION.faceBack) {
    // 看得到臉就跟著臉。暫時看不到（手機轉太多、背光、手遮到）→ 先停一下，再慢慢回正中；
    // 不馬上換成別的輸入，臉回來時也是滑過去 → 不會「停住 → 一格跳很遠」。
    const fade = lost < MOTION.faceHold ? 1 : Math.exp(-(lost - MOTION.faceHold) / MOTION.faceBack);
    tx = deadZone(tracker.eye.x) * MOTION.gainX * fade; ty = deadZone(tracker.eye.y) * MOTION.gainY * fade;
    tzv = z0 + (Math.max(0.15, tracker.eye.z) - z0) * fade; mode = fade === 1 ? 'face' : 'face-lost';
  } else if (drag.active || now - drag.last < 1500) {
    tx = drag.x * MOTION.gainX; ty = drag.y * MOTION.gainY; mode = 'drag';
  } else if (mouse.on) {
    // 游標在畫面邊緣 = 晃到上限，中間 = 正中
    tx = mouse.x * MOTION.capX; ty = mouse.y * MOTION.capY; mode = 'mouse';
  } else if (now - gyro.last < 2500) {
    tx = gyro.x * MOTION.gainX; ty = gyro.y * MOTION.gainY; mode = 'gyro';
  } else {
    // 放著不動：慢慢晃；放開拖曳後先彈回
    drag.x *= Math.exp(-dt * 2.5); drag.y *= Math.exp(-dt * 2.5);
    // 放著不動：在正中附近慢慢晃 ±2 cm（像手拿著手機的微動）
    const A = Math.min(MOTION.idle, 0.6 * Math.min(-b0.xlo, b0.xhi, -b0.ylo, b0.yhi));
    tx = drag.x * MOTION.gainX + A * Math.sin(t * 0.42); ty = drag.y * MOTION.gainY + A * 0.6 * Math.sin(t * 0.61 + 1.1); mode = 'idle';
  }
  if (!override && !split) { tx = softCap(tx, MOTION.capX); ty = softCap(ty, MOTION.capY); }
  if (!split) {
    const b = eyeBounds(tzv);
    tx = softRange(tx, b.xlo, b.xhi); ty = softRange(ty, b.ylo, b.yhi);
  }
  follow(tx, ty, tzv, dt, mode === 'face' ? MOTION.springFace : MOTION.spring);
  if (!split) {                                       // 平滑之後再保險一次
    const b = eyeBounds(eye.z);
    eye.x = Math.min(Math.max(eye.x, b.xlo), b.xhi); eye.y = Math.min(Math.max(eye.y, b.ylo), b.yhi);
  }
  setCamera(eye);
  renderer.render(scene, camera);
  tickDate();
  requestAnimationFrame(frame);
}

addEventListener('resize', layout);
layout();
tickDate();
requestAnimationFrame(frame);

if (/[?&]fakecam\b/.test(location.search)) (await import('./_fakecam.js')).installFakeCam();   // 測試：用照片假裝前鏡頭
(async () => {
  const md = navigator.mediaDevices;
  if (!isSecureContext || !md || !md.getUserMedia) { camState = 'nocam'; return; }
  let devs = [];
  try { devs = await md.enumerateDevices(); } catch (e) { /* ignore */ }
  if (MOBILE || devs.some((d) => d.kind === 'videoinput')) startFace();
  else camState = 'nocam';
})();

// ---------------------------------------------------------------- test hooks
window.__wall = {
  view, geo, eye, LAYERS, clock, camera, tracker, eyeBounds, water, refit: () => fitClock(),
  DEPTH, MOTION, relayout: () => { placeLayers(); fitClock(); },
  state: () => ({ camState, mode, faceEye: tracker.eye, spread }),
  advance: (sec) => { t += sec; for (const L of LAYERS) if (L.uDrift) L.uDrift.value = (t * L.drift / geo.cloudPeriod) % 1; if (water) water.uTime.value = t; return t; },
  // 測試：眼睛直接跳過去（一樣套用不穿幫的範圍），回傳實際用的位置
  setEye: (x, y, z) => {
    override = x == null ? null : { x, y, z: z ?? view.D0 };
    if (!override) return null;
    eye.set(x, y, override.z); eyeVel.set(0, 0, 0);
    if (!split) { const b = eyeBounds(eye.z); eye.x = softRange(eye.x, b.xlo, b.xhi); eye.y = softRange(eye.y, b.ylo, b.yhi); }
    override.x = eye.x; override.y = eye.y;
    setCamera(eye); renderer.render(scene, camera);
    return [eye.x, eye.y, eye.z];
  },
  setTime: (s) => { frozenTime = s; clock.setText(s || timeText()); },
  split: (v) => setSplit(v),
  snap: async (name) => {
    renderer.render(scene, camera);
    const url = canvas.toDataURL('image/png');
    return (await fetch('/__snap?name=' + encodeURIComponent(name), { method: 'POST', body: url })).text();
  },
};
if (/[?&]ref\b/.test(location.search)) {
  const img = new Image(); img.src = 'assets/_ref.jpg';
  img.style.cssText = 'position:absolute;pointer-events:none;opacity:.45;left:0;top:0;transform-origin:0 0';
  $('phone').appendChild(img);
  const place = () => {
    const sx = view.w / view.vwF, x0 = WIN.cx - view.vwF / 2, y0 = WIN.cy - view.vhF / 2;
    img.style.width = PW * sx + 'px'; img.style.height = PH * sx + 'px';
    img.style.left = (PX - x0) * sx + 'px'; img.style.top = (PY - y0) * sx + 'px';
  };
  img.onload = place; addEventListener('resize', place);
}
