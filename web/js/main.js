// 泳池小獵犬 立體桌布：五張圖層卡片（天空／樹／房子／泳池／狗）＋ 玻璃立體時鐘，前鏡頭追臉 → off-axis 視角。
// 單位：公尺（螢幕玻璃在 z = 0，眼睛在 +z）。每張卡片從「正中的眼睛」往後投影到自己的深度，
// 所以眼睛在正中時畫面跟原圖一模一樣；眼睛一動，越深的層移得越多 → 立體感。
import * as THREE from 'three';
import { FaceTracker } from './face.js';
import { GlassClock, loadClockFont } from './clock.js';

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

// 深度：以「視窗高度」為單位（手機上 1 ≈ 14 cm）
const DEPTH = { dog: 0, clock: 0.17, house: 0.36, trees: 0.48, sky: 1.6, poolEdge: 0.33, poolMin: -0.12 };
const SKY_MAG = 1.32;                       // 天空卡放大：最深的一層需要最多的邊
// 泳池地面：從池邊（地平線）到狗腳是一片往遠處退的地面，深度照透視 1/(v - 消失線)
const VH = geo.horizon, VP = geo.paw, VV = VH - 0.09 * WIN.h;
const tz = (v) => 1 / Math.max(v - VV, 1);
const poolDepth = (v) => v <= VH ? DEPTH.poolEdge
  : Math.max(DEPTH.poolMin, DEPTH.poolEdge * (tz(v) - tz(VP)) / (tz(VH) - tz(VP)));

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

const LAYERS = [
  { name: 'sky', seg: [1, 1], depth: () => DEPTH.sky, mag: SKY_MAG, opaque: true },
  { name: 'trees', seg: [1, 1], depth: () => DEPTH.trees },
  { name: 'house', seg: [1, 1], depth: () => DEPTH.house },
  { name: 'pool', seg: [2, 220], depth: (u, v) => poolDepth(v) },
  { name: 'dog', seg: [1, 1], depth: () => DEPTH.dog, blend: true },
];
const [texs, font] = await Promise.all([Promise.all(LAYERS.map((L) => tex(L.name))), loadClockFont()]);

for (const [i, L] of LAYERS.entries()) {
  const g = new THREE.PlaneGeometry(1, 1, L.seg[0], L.seg[1]);
  const m = new THREE.MeshBasicMaterial({ map: texs[i], toneMapped: false });
  if (L.blend) Object.assign(m, { transparent: true, depthWrite: false });
  else if (!L.opaque) Object.assign(m, { alphaTest: 0.5, alphaToCoverage: true });   // 剪影：進得了玻璃的折射緩衝
  L.mesh = new THREE.Mesh(g, m);
  L.mesh.renderOrder = L.blend ? 10 : i;
  L.mesh.frustumCulled = false;
  scene.add(L.mesh);
  // 拆開模式時看得到的卡片外框
  L.frame = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3)),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  L.frame.renderOrder = 20; L.frame.frustumCulled = false;
  scene.add(L.frame);
}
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
  view.marginM = Math.min(WIN.cx - vwF / 2, FW - WIN.cx - vwF / 2) * view.s;
  // UI 位置（參考鎖屏量的比例）
  // 參考鎖屏上的位置（照片框的比例）→ 這個螢幕的 CSS px
  const sxF = w / vwF, y0F = WIN.cy - vhF / 2;
  const refY = (v) => (PY + v / REF.h * PH - y0F) * sxF;
  $('lock').style.top = (refY(141) - w * 0.031) + 'px';
  $('date').style.top = (refY(186) - w * 0.023) + 'px';
  $('lunar').style.top = (refY(222) - w * 0.023) + 'px';
  placeLayers();
  fitClock();
}

// 卡片頂點：F 影像座標 → 螢幕點 → 從正中的眼睛往後投影到該點的深度
function backProject(u, v, d, mag = 1) {
  const X = (u - WIN.cx) * view.s * mag, Y = -(v - WIN.cy) * view.s * mag;
  const k = (view.D0 + d) / view.D0;
  return [X * k, Y * k, -d];
}

let spread = 1;                     // 拆開模式：深度倍率（動畫）
function placeLayers() {
  for (const L of LAYERS) {
    const pos = L.mesh.geometry.attributes.position, uv = L.mesh.geometry.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i) * FW, v = (1 - uv.getY(i)) * FH;
      const d = L.depth(u, v) * view.Href * spread;
      pos.setXYZ(i, ...backProject(u, v, d, L.mag || 1));
    }
    pos.needsUpdate = true;
    L.mesh.geometry.computeBoundingSphere();
    // 外框：卡片四角（泳池取上下兩邊的深度）
    const f = L.frame.geometry.attributes.position;
    const c = [[0, 0], [FW, 0], [FW, FH], [0, FH]];
    c.forEach(([u, v], j) => f.setXYZ(j, ...backProject(u, v, L.depth(u, Math.max(v, VH + 1)) * view.Href * spread, L.mag || 1)));
    f.needsUpdate = true;
  }
  placeClockDepth();
}

// ---------------------------------------------------------------- clock fit (neutral eye)
const CLOCK_ROT = { y: -0.5, z: 0.045 };     // 右邊比較靠近（參考圖的透視）
const CLOCK_NEAR = 0.07;                     // 時鐘最前面離螢幕玻璃（視窗高度單位）：永遠在狗後面
let clockFit = null;
function neutralCamera() {
  setCamera({ x: 0, y: 0, z: view.D0 });
}
function fitClock() {
  clock.setText(frozenTime || timeText());
  clock.rotation.set(0, CLOCK_ROT.y, CLOCK_ROT.z);
  const [x0, y0] = refToF(REF.clock[0], REF.clock[1]);
  const [x1, y1] = refToF(REF.clock[2], REF.clock[3]);
  const tw = (x1 - x0) * view.s, th = (y1 - y0) * view.s;            // 目標：螢幕上的寬高（公尺）
  const tcx = ((x0 + x1) / 2 - WIN.cx) * view.s, tcy = -((y0 + y1) / 2 - WIN.cy) * view.s;
  const d = DEPTH.clock * view.Href;
  const k = (view.D0 + d) / view.D0;
  clock.scale.set(th * k * 0.55, th * k * 0.9, th * k * 0.9);
  clock.position.set(tcx * k, tcy * k, -d);
  neutralCamera();
  const box = new THREE.Box3(), pts = [];
  for (let it = 0; it < 6; it++) {
    clock.updateMatrixWorld(true);
    box.setFromObject(clock, true);
    pts.length = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
    // 投影到螢幕（公尺）
    let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9;
    clock.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i += 7) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).project(camera);
        const sx = v.x * view.Wm / 2, sy = v.y * view.Hm / 2;
        mnx = Math.min(mnx, sx); mxx = Math.max(mxx, sx); mny = Math.min(mny, sy); mxy = Math.max(mxy, sy);
      }
    });
    clock.scale.x *= tw / (mxx - mnx);
    clock.scale.y *= th / (mxy - mny);
    clock.scale.z = clock.scale.y;
    clock.position.x += (tcx - (mnx + mxx) / 2) * k;
    clock.position.y += (tcy - (mny + mxy) / 2) * k;
    // 最前面那一點放在 CLOCK_NEAR 的深度（沿著視線往後推，螢幕上的位置不變）
    box.setFromObject(clock, true);
    const want = -CLOCK_NEAR * view.Href, dz = want - box.max.z;
    const z1 = clock.position.z + dz, r = (view.D0 - z1) / (view.D0 - clock.position.z);
    clock.position.set(clock.position.x * r, clock.position.y * r, z1);
    clock.scale.multiplyScalar(r);
  }
  clockFit = { pos: clock.position.clone(), d: -clock.position.z, k };
}
function placeClockDepth() {
  if (!clockFit) return;
  // 拆開模式：沿著「眼睛→時鐘」的線往後推，正中看起來位置不變
  const d = clockFit.d * spread, k = (view.D0 + d) / (view.D0 + clockFit.d);
  clock.position.set(clockFit.pos.x * k, clockFit.pos.y * k, -d);
}
const two = (n) => String(n).padStart(2, '0');
const timeText = (d = new Date()) => `${two(d.getHours())}:${two(d.getMinutes())}`;

// ---------------------------------------------------------------- date / lunar (live)
const LDAY = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十', '十一', '十二', '十三', '十四', '十五',
  '十六', '十七', '十八', '十九', '二十', '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];
const fmtLunar = new Intl.DateTimeFormat('zh-TW-u-ca-chinese', { month: 'long', day: 'numeric' });
const fmtWeek = new Intl.DateTimeFormat('zh-TW', { weekday: 'long' });
let lastMin = -1, frozenTime = null;
function tickDate() {
  const d = new Date();
  if (d.getMinutes() === lastMin) return;
  lastMin = d.getMinutes();
  $('date').textContent = `${d.getMonth() + 1}月${d.getDate()}日 ${fmtWeek.format(d)}`;
  const p = fmtLunar.formatToParts(d);
  const mon = p.find((x) => x.type === 'month')?.value || '';
  const day = +(p.find((x) => x.type === 'day')?.value || 1);
  $('lunar').textContent = mon + (LDAY[day - 1] || '');
  if (view.w && !frozenTime) clock.setText(timeText(d));
}

// ---------------------------------------------------------------- eye: face / drag / idle sway
const tracker = new FaceTracker($('cam'));
const eye = new THREE.Vector3(0, 0, 0.32);
const drag = { x: 0, y: 0, active: false, last: 0 };
let override = null;                 // 測試用：固定眼睛
let mode = 'idle';

function setCamera(e) {
  const n = 0.005, f = 60, k = n / e.z, hw = view.Wm / 2, hh = view.Hm / 2;
  camera.position.set(e.x, e.y, e.z);
  camera.quaternion.identity();
  camera.near = n; camera.far = f;
  camera.projectionMatrix.makePerspective((-hw - e.x) * k, (hw - e.x) * k, (hh - e.y) * k, (-hh - e.y) * k, n, f);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld(true);
}

// 眼睛能偏多少：最深、又有邊界的那層（樹）不能露出圖外
function eyeLimit(z) {
  const dT = DEPTH.trees * view.Href * spread;
  const ex = view.marginM * 0.92 * (z + dT) / dT;
  return { x: ex, y: ex * 1.5 };
}
const soft = (v, m) => m * Math.tanh(v / m);

canvas.addEventListener('pointerdown', (e) => {
  drag.active = true; drag.px = e.clientX; drag.py = e.clientY; canvas.setPointerCapture(e.pointerId);
  const now = performance.now();
  if (now - (drag.tap || 0) < 300 && tracker.running) { tracker.recenter(); toast('已重新置中'); }
  drag.tap = now;
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag.active) return;
  const k = view.Wm / view.w * 1.6;               // 手指 1 px → 眼睛幾公尺
  drag.x += (e.clientX - drag.px) * k; drag.y -= (e.clientY - drag.py) * k;
  drag.px = e.clientX; drag.py = e.clientY; drag.last = performance.now();
});
const up = () => { drag.active = false; drag.last = performance.now(); };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

// ---------------------------------------------------------------- buttons
let toastT = 0;
function toast(msg, ms = 2200) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
$('faceBtn').onclick = async () => {
  const b = $('faceBtn');
  if (tracker.running) { tracker.stop(); b.classList.remove('on'); toast('臉部追蹤關閉'); return; }
  b.classList.add('on'); toast('開啟前鏡頭…（影像只在手機裡運算）', 4000);
  try { await tracker.start(); toast('臉部追蹤中：移動頭部看看，點兩下畫面可重新置中', 3500); }
  catch (err) { b.classList.remove('on'); toast('無法使用相機：' + (err.message || err.name), 4000); }
};
let split = false;
$('splitBtn').onclick = () => {
  split = !split; $('splitBtn').classList.toggle('on', split);
  toast(split ? '拆開圖層：天空／樹／房子／泳池／時鐘／狗' : '合起來');
};

// ---------------------------------------------------------------- loop
const clk = new THREE.Timer(); clk.connect(document);
let t = 0;
function frame() {
  clk.update(); const dt = Math.min(clk.getDelta(), 0.1); t += dt;
  tracker.tick(performance.now());
  // 拆開動畫
  const target = split ? 4 : 1;
  if (Math.abs(spread - target) > 1e-3) { spread += (target - spread) * (1 - Math.exp(-dt * 3.5)); placeLayers(); }
  const sp = THREE.MathUtils.clamp((spread - 1) / 2.4, 0, 1);
  for (const L of LAYERS) L.frame.material.opacity = sp * 0.8;
  scene.background.copy(BG0).lerp(BG1, sp);           // 拆開時背景變暗，卡片邊緣看得清楚

  const z0 = view.D0 * (1 + (spread - 1) * 0.12);
  let tx = 0, ty = 0, tzv = z0;
  const now = performance.now();
  if (override) { ({ x: tx, y: ty, z: tzv } = override); mode = 'test'; }
  else if (tracker.running && tracker.eye && now - tracker.seen < 600) {
    tx = tracker.eye.x; ty = tracker.eye.y; tzv = Math.max(0.15, tracker.eye.z); mode = 'face';
  } else if (drag.active || now - drag.last < 1500) {
    tx = drag.x; ty = drag.y; mode = 'drag';
  } else {
    // 放著不動：慢慢晃（像手拿著手機）；放開拖曳後先彈回
    drag.x *= Math.exp(-dt * 2.5); drag.y *= Math.exp(-dt * 2.5);
    const A = split ? 0.07 : 0.55 * eyeLimit(z0).x;
    tx = drag.x + A * Math.sin(t * 0.42); ty = drag.y + A * 0.55 * Math.sin(t * 0.61 + 1.1); mode = 'idle';
  }
  const lim = eyeLimit(tzv);
  if (!split) { tx = soft(tx, lim.x); ty = soft(ty, lim.y); }
  const a = 1 - Math.exp(-dt * (mode === 'face' ? 20 : 10));
  eye.x += (tx - eye.x) * a; eye.y += (ty - eye.y) * a; eye.z += (tzv - eye.z) * a;
  setCamera(eye);
  renderer.render(scene, camera);
  tickDate();
  requestAnimationFrame(frame);
}

addEventListener('resize', layout);
layout();
tickDate();
requestAnimationFrame(frame);

// ---------------------------------------------------------------- test hooks
window.__wall = {
  view, geo, eye, LAYERS, clock, camera, refit: () => fitClock(),
  setEye: (x, y, z) => { override = x == null ? null : { x, y, z: z ?? view.D0 }; },
  setTime: (s) => { frozenTime = s; clock.setText(s || timeText()); },
  split: (v) => { split = v; $('splitBtn').classList.toggle('on', v); },
  snap: async (name) => {
    renderer.render(scene, camera);
    const url = canvas.toDataURL('image/png');
    return (await fetch('/__snap?name=' + encodeURIComponent(name), { method: 'POST', body: url })).text();
  },
};
if (/[?&]ref\b/.test(location.search)) {
  // 對照用：把參考鎖屏疊在上面（只在 ?ref 時）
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
