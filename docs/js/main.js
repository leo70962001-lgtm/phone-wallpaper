// 立體桌布 v3：好幾張「拆成圖層的照片」＋ 玻璃立體時鐘，左右滑（或長按選）換桌布。
// 一打開就用前鏡頭追臉（沒有相機：手機用陀螺儀、電腦用滑鼠），平常畫面上不顯示任何按鈕或狀態。
// 單位：公尺。螢幕玻璃在 z = 0（= 軸心），眼睛在 +z。前景／時鐘在玻璃前面（往反方向動），
// 遠景在後面（跟著眼睛動）。每張卡片從「正中的眼睛」往後投影到自己的深度 → 正中看跟原圖一樣。
// 眼睛能偏多少：依每張卡片的實際範圍精算（eyeBounds），任何角度都不會看到卡片的邊。
// 每張桌布的圖層／深度／時鐘位置在 scenes.js。
import * as THREE from 'three';
import { FaceTracker } from './face.js?v=mxy19ahn';
import { GlassClock, loadClockFont } from './clock.js?v=mxy19ahn';
import { makeWater } from './water.js?v=mxy19ahn';
import { makePetals } from './petals.js?v=mxy19ahn';
import { makeClockShadow } from './clockshadow.js?v=mxy19ahn';
import { SCENES, setupScene, GLASS_SHAPE } from './scenes.js?v=mxy19ahn';
import { CLOCK_STYLES, styleButtons, markStyle } from './glasspresets.js?v=mxy19ahn';
import { createDogRoom } from './dogroom.js?v=mxy19ahn';
import { setupFullscreen } from './fullscreen.js?v=mxy19ahn';
import { setupPetPicker } from './petpicker.js?v=mxy19ahn';
import { Home } from './home.js?v=mxy19ahn';
import { editPhoto, loadUserScenes, saveUserScene, deleteUserScene, sceneFromRecord } from './custom.js?v=mxy19ahn';

const $ = (id) => document.getElementById(id);
// 發布版本（tools/build_site.js 蓋上 ?v=）：圖層／scene.json 也帶同一個版本 → 更新後不會拿到快取裡的舊圖
const VER = new URL(import.meta.url).searchParams.get('v');
const vurl = (u) => VER && !u.startsWith('blob:') ? u + (u.includes('?') ? '&' : '?') + 'v=' + VER : u;

// 晃動幅度（2026-12-02 第二次，依使用者錄影＋網路參考；詳細見 notes/README.md）：
//   參考：iOS 26 Spatial Scenes ≈ 3 %、Apple MotionEffects 範例背景 ±25 pt 橫／±32 pt 直、Fire Phone ≈ 15–25 %、
//   のぞいて ≈ 30 % 畫面寬；Teather 2008 頭部視差放大 2–3 倍最受歡迎；Cicek 2018：上下點頭比左右轉頭不舒服；
//   水平視差顯示器／HUD 眼框：上下範圍約左右的 0.4–0.6。
//   舊版問題：每 cm 的靈敏度還好（大積雲 ≈ 11 %／頭偏 5 cm），但上限太大 → 手機一直晃到 ±3.5／±3 cm，
//   大積雲左右擺 ±22 % 畫面寬、上下 ±10 % 畫面高。
// 現在（頭偏 5 cm）：大積雲 ≈ 10 % 畫面寬、地平線小雲／天空 ≈ 15 %、狗反方向 ≈ 3 %、時鐘 ≈ 4.5°；
//   上下每 cm 只有左右的 0.6 倍（大積雲 ≈ 3 % 畫面高）；上限：大積雲左右最多 ±11 %、上下 ±3.3 %。
// 2026-12-02 第三次（使用者：「轉動幅度可以再大 1.2 左右，再滑順」）：倍率與上限都 ×1.2，
//   追臉的彈簧放軟（18 → 11 /s，約 0.1 s 的時間常數 → 雜訊被濾掉、動作像滑過去），速度上限跟著放大。
const MOTION = {
  gainX: 0.6, gainY: 0.36,                    // 頭（臉）移動 → 眼睛移動的倍率；上下 = 左右 × 0.6
  capX: 0.0336, capY: 0.0192, idle: 0.0096,   // 眼睛的柔性上限（公尺）：上下約左右的一半多
  dead: 0.006,                                // 頭的微動（< 6 mm）幾乎不動，避免追蹤雜訊抖動
  faceHold: 400, faceBack: 1200,              // 看不到臉：先停 0.4 s，再以 1.2 s 時間常數回正中
  springFace: 11, spring: 7, vmax: 0.15,      // 彈簧角頻率（1/s）、眼睛最大速度（m/s）→ 不會一格跳很遠
};
// 系統開了「減少動態效果」→ 晃動只留 30 %
if (matchMedia('(prefers-reduced-motion: reduce)').matches) { MOTION.gainX *= 0.3; MOTION.gainY *= 0.3; MOTION.idle = 0; }

// ---------------------------------------------------------------- renderer / scene
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: /[?&]snap\b/.test(location.search) });
// 解析度：最多 2 倍；手機一直掉格就自動降一級（adaptDpr）。
// 玻璃時鐘後面的折射用半解析度畫：霧面玻璃本來就是糊的，看不出差別，但這一輪是每格最貴的（2026-12-03「有點卡」）
const DPR_MAX = Math.min(devicePixelRatio, 2);
let dpr = DPR_MAX;
renderer.setPixelRatio(dpr);
renderer.transmissionResolutionScale = 0.5;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const BG0 = new THREE.Color(), BG1 = new THREE.Color();
scene.background = new THREE.Color();
const camera = new THREE.PerspectiveCamera();
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x9fb4c0, 0.7));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-0.6, 1, 0.8);
scene.add(sun);
const pmrem = new THREE.PMREMGenerator(renderer);

const loader = new THREE.TextureLoader();
const tex = (url) => new Promise((res, rej) => loader.load(vurl(url), (t) => {
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());   // 照片幾乎正對著看，16 倍只是浪費頻寬
  // 先在背景解碼 WebP（img.decode），換桌布時畫面那條執行緒比較不會頓一下
  //（分頁在背景時 decode() 會一直等 → 最多等 0.6 秒）
  const d = t.image && t.image.decode ? Promise.race([t.image.decode().catch(() => {}), new Promise((r) => setTimeout(r, 600))]) : Promise.resolve();
  d.then(() => res(t));
}, undefined, rej));

const font = await loadClockFont();
const clock = new GlassClock(font);
scene.add(clock);
const CLOCK_MAT0 = { att: clock.mat.attenuationColor.clone(), ramp: clock.ramp.slice(),
  glass: { transmission: clock.mat.transmission, roughness: clock.mat.roughness, thickness: clock.mat.thickness, attenuationDistance: clock.mat.attenuationDistance,
    dispersion: clock.mat.dispersion, iridescence: clock.mat.iridescence, envMapIntensity: clock.mat.envMapIntensity } };

// ---------------------------------------------------------------- 目前的桌布
let S = null, LAYERS = [], water = null, petals = null, cshadow = null, envRT = null, studioRT = null, sceneIdx = 0;
let glassBase = null, glassUser = {};

// 攝影棚環境（equirect canvas → PMREM）：天空色的亮頂、四條直立的柔光燈條、地平線以下深灰地板
function makeStudioEnv(sky) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const top = sky.clone().lerp(new THREE.Color(0xffffff), 0.35), hz = sky.clone().lerp(new THREE.Color(0xffffff), 0.75);
  const css = (col, k = 1) => `rgb(${Math.round(col.r * 255 * k)},${Math.round(col.g * 255 * k)},${Math.round(col.b * 255 * k)})`;
  let gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, css(top, 0.9)); gr.addColorStop(1, css(hz));
  g.fillStyle = gr; g.fillRect(0, 0, 512, 128);
  gr = g.createLinearGradient(0, 128, 0, 256);
  gr.addColorStop(0, '#3a3a40'); gr.addColorStop(0.15, '#1e1e23'); gr.addColorStop(1, '#111114');
  g.fillStyle = gr; g.fillRect(0, 128, 512, 128);
  // 柔光燈條（直立）＋上方一條橫的：玻璃邊上的亮線
  g.filter = 'blur(3px)';
  g.fillStyle = 'rgba(255,255,255,0.95)';
  for (const x of [40, 168, 296, 424]) g.fillRect(x, 34, 22, 96);
  g.fillRect(0, 18, 512, 10);
  g.filter = 'none';
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  const env = pmrem.fromEquirectangular(t); t.dispose();
  return env;                                        // render target（換桌布時整個 dispose）
}

async function buildScene(idx, beforeSwap) {
  const cfg = SCENES[idx];
  const geo = cfg.geoData || await (await fetch(vurl(cfg.geo))).json();
  const s = setupScene(cfg, geo);
  const texs = await Promise.all(s.layers.map((L) => tex(L.url)));
  beforeSwap?.();
  // 舊的拿掉
  for (const L of LAYERS) {
    scene.remove(L.mesh, L.frame);
    L.mesh.geometry.dispose(); L.mesh.material.map?.dispose(); L.mesh.material.dispose();
    L.frame.geometry.dispose(); L.frame.material.dispose();
  }
  if (petals) { petals.dispose(); petals = null; }
  if (cshadow) { cshadow.dispose(); cshadow = null; }
  envRT?.dispose();
  S = s; LAYERS = s.layers; water = null; sceneIdx = idx;
  for (const [i, L] of LAYERS.entries()) {
    // 「拆圖的部分想辦法補圖」：拆開圖層時卡片的邊會露出來 → 背景卡片在碰到畫面邊的那幾邊往外延伸，
    // 貼圖用鏡射（MirroredRepeat）接下去。平常看不到（眼睛範圍照原本的卡片算），只有拆開時才補上。人／動物（前景、沒有地面格子）不延伸
    L.gext = null;
    if (L.edges && !(L.front && !L.seg) && !L.drift && !/^(rider|girl|legs|dog|cat|people|vase|plants|curtain|subject)$/.test(L.name)) {
      const [x0, y0, x1, y1] = L.ext || [0, 0, S.FW, S.FH], mx = 0.45 * S.FW, my = 0.3 * S.FH, e = L.edges;
      L.gext = [x0 - (e.includes('l') ? mx : 0), y0 - (e.includes('t') ? my : 0), x1 + (e.includes('r') ? mx : 0), y1 + (e.includes('b') ? my : 0)];
      const t = texs[i], [gx0, gy0, gx1, gy1] = L.gext;
      t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
      t.repeat.set((gx1 - gx0) / (x1 - x0), (gy1 - gy0) / (y1 - y0));
      t.offset.set((gx0 - x0) / (x1 - x0), (y1 - gy1) / (y1 - y0));
      t.needsUpdate = true;
    }
    const seg = L.seg || [1, 1];
    const g = new THREE.PlaneGeometry(1, 1, seg[0], seg[1]);
    // 照片圖層都留在「不透明」那一輪（玻璃的折射緩衝看得到它們），但用一般的 alpha 混合、照 renderOrder 由後往前畫
    const m = new THREE.MeshBasicMaterial({ map: texs[i], toneMapped: false, depthWrite: false, depthTest: false });
    if (L.front) Object.assign(m, { transparent: true });                 // 前景：在玻璃時鐘前面，最後畫
    else if (i > 0) Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
    if (L.water && S.water) water = makeWater(m, { FW: S.FW, FH: S.FH, ...S.water });
    if (L.drift != null) {
      // 雲層左右無縫循環（period px 一圈）；卡片橫跨 ext 寬，取樣位置每格往左挪 → 雲往右飄
      const P = L.period, [x0, , x1] = L.ext;
      texs[i].wrapS = THREE.RepeatWrapping;
      texs[i].repeat.set((x1 - x0) / P, 1); texs[i].offset.set(x0 / P, 0);
      L.uDrift = { value: 0 };
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uDrift = L.uDrift;
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uDrift;')
          .replace('#include <map_fragment>', 'vec4 sampledDiffuseColor = texture2D( map, vMapUv - vec2( uDrift, 0. ) );\ndiffuseColor *= sampledDiffuseColor;');
      };
      m.customProgramCacheKey = () => 'cloud-drift';
    }
    if (L.swash) {
      // 浪花打上沙灘再退回去（swash）：以浪花前緣 y = a·x + b（F px）為起點，往沙灘推 reach px，週期 period 秒
      // 上沖快（ease-out，35 %）、回流慢；前緣有白色泡沫、水膜下的沙看起來被折射，退去後留下一段發亮的濕沙慢慢乾
      const w = L.swash, [x0, y0, x1, y1] = L.ext || [0, 0, S.FW, S.FH], f2 = (n) => (+n).toFixed(3);
      L.uSwash = { value: 0 };
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uSwT = L.uSwash;
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
uniform float uSwT;
float swH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float swN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(swH(i), swH(i + vec2(1, 0)), f.x), mix(swH(i + vec2(0, 1)), swH(i + vec2(1, 1)), f.x), f.y); }
float swEnv(float p) { return p < .35 ? 1. - pow(1. - p / .35, 2.) : pow(1. - (p - .35) / .65, 1.6); }`)
          .replace('#include <map_fragment>', `
  vec2 fp = vec2(${f2(x0)} + vMapUv.x * ${f2(x1 - x0)}, ${f2(y0)} + (1. - vMapUv.y) * ${f2(y1 - y0)});
  float d = fp.y - (${f2(w.line[0])} * fp.x + ${f2(w.line[1])});              // 離浪花前緣多遠（往沙灘是正）
  float T = ${f2(w.period)}, ph = fract(uSwT / T + .03 * sin(fp.x * .004));      // 沿著岸邊稍微不同步
  float shape = .82 + .12 * sin(fp.x * .006 + 1.3) + .1 * (swN(vec2(fp.x * .012, floor(uSwT / T) * 3.1)) - .5);
  float peak = ${f2(w.reach)} * shape;
  float front = peak * swEnv(ph) + 6. * (swN(vec2(fp.x * .05, uSwT * .7)) - .5);
  float cover = 1. - smoothstep(front - 3., front + 1., d);                       // 被水蓋住
  float depthW = clamp(1. - d / max(front, 1.), 0., 1.);                          // 越靠海水越厚
  vec2 wob = vec2(swN(fp * .05 + uSwT * .6), swN(fp * .05 - uSwT * .5)) - .5;
  vec4 sampledDiffuseColor = texture2D(map, vMapUv + cover * wob * vec2(4. / ${f2(x1 - x0)}, 4. / ${f2(y1 - y0)}));
  diffuseColor *= sampledDiffuseColor;
  vec3 sand = diffuseColor.rgb;
  // 濕沙：這一波推到的最遠處以內、水已經退掉的地方 → 變暗、發亮，慢慢乾
  float back = step(.35, ph), wet = back * step(front, d) * (1. - smoothstep(peak - 6., peak + 4., d)) * (1. - (ph - .35) / .65 * .6);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.78, .76, .78) + vec3(.06, .05, .05), wet * .8);
  // 水膜：透明、帶一點夕陽的天色，靠海那邊比較厚
  vec3 waterC = vec3(.86, .80, .78);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(sand * .8, waterC, .3 + .25 * depthW), cover * (.22 + .38 * depthW));
  diffuseColor.rgb += cover * vec3(1., .85, .7) * .12 * pow(swN(fp * vec2(.03, .2) + vec2(0., uSwT * .8)), 4.);   // 水膜上一點夕陽的反光
  // 前緣的泡沫：一條破碎的白線，加上水膜上的蕾絲狀泡沫
  float band = smoothstep(front - 16., front - 3., d) * cover;
  float lace = smoothstep(.55, .8, swN(fp * vec2(.09, .16) + vec2(uSwT * .3, 0.)));
  float foam = band * (.55 + .45 * swN(vec2(fp.x * .08, uSwT * .9))) + cover * lace * .25 * (1. - depthW * .5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .97, .93), clamp(foam, 0., .9));`);
      };
      m.customProgramCacheKey = () => 'swash-' + (S.id || '') + L.name;
    }
    if (L.sway) {
      // 隨風輕擺（樹枝、窗簾）：離固定點越遠擺越多；只挪取樣位置，卡片本身不動
      const w = L.sway, [x0, y0, x1, y1] = L.ext || [0, 0, S.FW, S.FH], f1 = (n) => n.toFixed(2);
      const reach = w.byY ? `clamp((fp.y - ${f1(w.ay)}) / ${f1(w.r)}, 0., 1.)` : `clamp(length(fp - vec2(${f1(w.ax)}, ${f1(w.ay)})) / ${f1(w.r)}, 0., 1.)`;
      L.uSway = { value: 0 };
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uSwayT = L.uSway;
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uSwayT;')
          .replace('#include <map_fragment>', `
  vec2 fp = vec2(${f1(x0)} + vMapUv.x * ${f1(x1 - x0)}, ${f1(y0)} + (1. - vMapUv.y) * ${f1(y1 - y0)});
  float sw = ${reach};
  sw *= sw;
  float ph = uSwayT * ${(2 * Math.PI * w.f).toFixed(4)};
  vec2 off = ${f1(w.amp)} * sw * vec2(sin(ph + fp.y * ${w.k.toFixed(4)}) + .35 * sin(ph * 2.3 + fp.x * ${(w.k * 1.7).toFixed(4)} + 1.7), .3 * sin(ph * .8 + fp.x * ${w.k.toFixed(4)} + .6));
  vec4 sampledDiffuseColor = texture2D( map, vMapUv - vec2(off.x / ${f1(x1 - x0)}, -off.y / ${f1(y1 - y0)}) );
  diffuseColor *= sampledDiffuseColor;`);
      };
      m.customProgramCacheKey = () => 'sway-' + (S.id || '') + L.name;
    }
    L.mesh = new THREE.Mesh(g, m);
    L.mesh.renderOrder = L.front ? 10 + i : i;
    L.mesh.frustumCulled = false;
    scene.add(L.mesh);
    // 拆開模式時看得到的卡片外框
    L.frame = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
    L.frame.renderOrder = 40; L.frame.frustumCulled = false;
    scene.add(L.frame);
  }
  // 玻璃的環境反射：天空那張
  const envSrc = texs[0].clone(); envSrc.mapping = THREE.EquirectangularReflectionMapping; envSrc.needsUpdate = true;
  envRT = pmrem.fromEquirectangular(envSrc); envSrc.dispose();
  scene.environment = envRT.texture;
  // 時鐘玻璃自己的反射環境：攝影棚那種（上面亮、幾條柔光燈條、下面暗地板）。
  // 倒角跟側面就會有暗邊＋亮邊 → 在白牆、白雲上也看得出是玻璃（場景本身的亮貼圖反射不出對比）
  studioRT?.dispose();
  studioRT = makeStudioEnv(new THREE.Color(S.bg[0]));
  clock.mat.envMap = studioRT.texture;
  BG0.set(S.bg[0]); BG1.set(S.bg[1]);
  clock.mat.attenuationColor.copy(S.clock.tint == null ? CLOCK_MAT0.att : Array.isArray(S.clock.tint) ? new THREE.Color().setRGB(...S.clock.tint) : new THREE.Color(S.clock.tint));
  // 玻璃：小獵犬＝原本的乳白磨砂玻璃；其他張＝清玻璃（scenes.js 的 GLASS_CLEAR），邊緣靠攝影棚環境的明暗線
  Object.assign(clock.mat, CLOCK_MAT0.glass, S.clock.glass || {});
  clock.mat.needsUpdate = true;
  clock.ramp = S.clock.ramp || CLOCK_MAT0.ramp;
  // 數字編排：字型、一行／兩行錯開（scenes.js 的 clock.font / clock.layout）
  const fname = S.clock.font || 'antonio';
  clock.setFont(await loadClockFont(fname), fname);
  clock.setLayout(S.clock.layout || {});
  clock.setGrad(S.clock.grad || null);
  clock.text = '';                                   // ramp／編排可能換了 → 重排
  // 玻璃設定：這張的預設（＝參考圖的玻璃）＋使用者在「玻璃設定」調過的（存在 localStorage，每張分開）
  glassBase = {
    attenuationDistance: clock.mat.attenuationDistance,
    transmission: clock.mat.transmission, roughness: clock.mat.roughness, thickness: clock.mat.thickness,
    envMapIntensity: clock.mat.envMapIntensity, iridescence: clock.mat.iridescence, dispersion: clock.mat.dispersion,
    depth: S.clock.shape?.depth ?? GLASS_SHAPE.depth, bevel: S.clock.shape?.bevel ?? GLASS_SHAPE.bevel,
    tint: '#' + clock.mat.attenuationColor.getHexString(), env: S.clock.env || 'sky',
  };
  try { glassUser = JSON.parse(localStorage.getItem(glassKey(idx)) || '{}'); } catch (e) { glassUser = {}; }
  applyGlass(false);
  if (gp.classList.contains('open')) syncGlassPanel();
  if (S.petals) petals = makePetals(scene, S.petals);
  // 時鐘投在牆上的影子（只在陽光照到的地方）
  if (S.clockShadow) cshadow = makeClockShadow(scene, clock, await tex(S.clockShadow.mask), S.clockShadow);
  setTimeout(applySun, 0);
  $('ui').style.setProperty('--shadow', S.uiShadow || 'rgba(0, 40, 90, .25)');
  $('ui').style.setProperty('--ui', S.uiColor || '#fff');
  if (window.__wall) window.__wall.DEPTH = S.DEPTH;
  home.el.style.setProperty('--shadow', S.uiShadow || 'rgba(0, 30, 60, .35)');
  home.el.style.setProperty('--ui', S.uiColor || '#fff'); home.el.classList.toggle('inky', !!S.uiColor);
  layout();
  home.sceneChanged(idx);
}

// ---------------------------------------------------------------- layout
const view = {};
function mmPerPx(framed) {
  if (framed) return 0.26;                                  // 桌機螢幕
  const short = Math.min(screen.width, screen.height);
  const coarse = matchMedia('(pointer: coarse)').matches;
  return coarse && short <= 500 ? 0.163 : coarse ? 0.19 : 0.26;
}

let resizePending=false;
function requestLayout(){ resizePending=true; }
function layout(resizing=false) {
  resizePending=false;
  if (!S) return;
  // A browser toolbar can shrink the visible page without resizing the layout viewport.
  const vv=window.visualViewport;
  const visible=vv && vv.scale===1 && vv.height>0 && vv.width>0;
  const vw=visible ? Math.round(Math.min(innerWidth,vv.width)) : innerWidth;
  const vh=visible ? Math.round(Math.min(innerHeight,vv.height)) : innerHeight;
  const WIN=S.WIN;
  const expanded=!!document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches;
  const framed = vw / vh > .62 && !(vw<=550 && vh>=vw*1.48);
  let w = vw, h = vh;
  if (framed) { h = expanded ? vh : Math.round(vh * .92); w = Math.round(h * .4615); }
  const phone = $('phone');
  const safe=framed ? 0 : parseFloat(getComputedStyle(phone).getPropertyValue('--safe-bottom')) || 0;
  const dockGap=Math.max(Math.round(h*(framed ? .034 : .018)),safe);
  if(resizing && w===view.w && h===view.h && framed===view.framed && dockGap===view.dockGap && expanded===view.expanded) return;
  view.expanded=expanded;
  phone.classList.toggle('expanded',expanded);
  view.dockGap=dockGap;
  phone.style.setProperty('--dock-gap',dockGap+'px');
  phone.classList.toggle('framed', framed);
  phone.style.width = w + 'px';
  phone.style.height = h + 'px';
  phone.style.setProperty('--w', w + 'px');
  phone.style.setProperty('--h', h + 'px');
  renderer.setSize(w, h, false);
  const a = w / h, aspect0 = WIN.w / WIN.h;
  const vwF = a <= aspect0 ? WIN.h * a : WIN.w, vhF = vwF / a;     // 看得到的 F 範圍（cover）
  const mm = mmPerPx(framed);
  Object.assign(view, { w, h, framed, vwF, vhF, Wm: w * mm / 1000, Hm: h * mm / 1000 });
  view.s = view.Wm / vwF;                                          // 每個 F px 在螢幕上幾公尺
  view.D0 = framed ? 0.55 : 0.32;                                  // 平常看螢幕的距離
  view.Href = WIN.h * view.s;
  const sxF = w / vwF, y0F = WIN.cy - vhF / 2;
  const fy = (v) => (v - y0F) * sxF;
  $('lock').style.top = (fy(S.ui.lock) - w * 0.031) + 'px';
  $('date').style.top = (fy(S.ui.date) - w * 0.023) + 'px';
  $('lunar').style.top = (fy(S.ui.lunar) - w * 0.023) + 'px';
  placeLayers();
  fitClock();
  home.layout(w, h, framed, dockGap);
  if (room.active) room.resize();
}

// F 影像座標 → 螢幕點 → 從正中的眼睛投影到深度 d（d < 0 = 玻璃前面）
function backProject(u, v, d) {
  const X = (u - S.WIN.cx) * view.s, Y = -(v - S.WIN.cy) * view.s;
  const k = (view.D0 + d) / view.D0;
  return [X * k, Y * k, -d];
}

let spread = 1;                     // 拆開模式：深度倍率（動畫）
function placeLayers() {
  for (const L of LAYERS) {
    const [x0, y0, x1, y1] = L.gext || L.ext || [0, 0, S.FW, S.FH];
    const pos = L.mesh.geometry.attributes.position, uv = L.mesh.geometry.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const u = x0 + uv.getX(i) * (x1 - x0), v = y0 + (1 - uv.getY(i)) * (y1 - y0);
      pos.setXYZ(i, ...backProject(u, v, L.depth(u, v) * view.Href * spread));
    }
    pos.needsUpdate = true;
    L.mesh.geometry.computeBoundingSphere();
    // 會飄動的前景（飛機）：F px → 公尺（在自己的深度上）
    L.kpx = view.s * (view.D0 + L.depth(0, 0) * view.Href * spread) / view.D0;
    const f = L.frame.geometry.attributes.position;
    [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([u, v], j) =>
      f.setXYZ(j, ...backProject(u, v, L.depth(u, S.frameV(v)) * view.Href * spread)));
    f.needsUpdate = true;
  }
  if (petals) petals.place(view, S, spread);
  if (cshadow) cshadow.place(view, S, (S.clockShadow.wallDepth ?? S.DEPTH[S.clockShadow.wall]) * view.Href * spread);
  placeClockDepth();
}

// ---------------------------------------------------------------- 不穿幫：眼睛的可移動範圍
// 卡片在深度 d、眼睛在 (ex, ey, ez)：視窗邊 xw 看到卡片上的 X = ex(1−k) + xw·k，k = (ez+d)/ez。
// 每個「有邊」的卡片要求視窗四邊看到的點都在卡片裡 → 對 ex、ey 各是一組線性不等式。
function eyeBounds(ez) {
  const s = view.s, D0 = view.D0, hw = view.Wm / 2, hh = view.Hm / 2, H = view.Href * spread, WIN = S.WIN;
  const b = { xlo: -Infinity, xhi: Infinity, ylo: -Infinity, yhi: Infinity };
  for (const c of S.constraints()) {
    const d = c.d * H; if (Math.abs(d) < 1e-6) continue;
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
  // 單側限制的另一端是無窮大，不能拿無窮大的區間算留白。
  const pad = Number.isFinite(hi - lo) ? (hi - lo) * 0.02 : 0;
  lo += pad; hi -= pad;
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
let clockFit = null, clockLift = 0;          // clockLift：解鎖的進度（0 鎖定畫面 … 1 整個滑出上緣）
// 時鐘的大小／位置一律用「13:46」擬合（所有參考圖都是 13:46），再換成現在的時間、不再拉伸：
// 之前用當下的時間擬合 → 「17:16」比較窄就被橫向拉寬、字變胖，上下緣也跑出使用者畫的線
const FIT_TEXT = '13:46';
function fitClock() {
  clock.setText(FIT_TEXT);
  clock.rotation.set(S.clock.rot.x || 0, S.clock.rot.y, S.clock.rot.z || 0);
  let [x0, y0, x1, y1] = S.clock.rect; const WIN = S.WIN;
  // 畫面比桌布窄（左右被裁掉）：時鐘整個等比縮小、上緣不動，數字才不會被切掉（使用者截圖裡「6」被切）
  const vis = view.vwF / WIN.w;
  if (vis < 0.999) { const k = Math.max(vis - 0.02, 0.6); x0 = WIN.cx + (x0 - WIN.cx) * k; x1 = WIN.cx + (x1 - WIN.cx) * k; y1 = y0 + (y1 - y0) * k; }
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
    // 最前面那一點放在 clock.near（沿著視線推，螢幕上的位置不變）
    box.setFromObject(clock, true);
    const want = -S.clock.near * view.Href, dz = want - box.max.z;
    const z1 = clock.position.z + dz, r = (view.D0 - z1) / (view.D0 - clock.position.z);
    clock.position.set(clock.position.x * r, clock.position.y * r, z1);
    clock.scale.multiplyScalar(r);
  }
  clockFit = { pos: clock.position.clone(), scale: clock.scale.clone(), d: -clock.position.z, up: (view.Hm / 2 - (tcy - th / 2)) * 1.06 * (view.D0 - clock.position.z) / view.D0 };
  clock.setText(frozenTime || timeText());
}
function placeClockDepth() {
  if (!clockFit) return;
  const d = clockFit.d * spread, k = (view.D0 + d) / (view.D0 + clockFit.d);
  clock.position.set(clockFit.pos.x * k, (clockFit.pos.y + clockLift * clockFit.up) * k, -d);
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
// ---------------------------------------------------------------- 依時間的太陽（午後窗光）
// 窗戶在左邊（照片裡的光一直從左邊來）→ 太陽一整天都從左邊的窗照進來，只是高度跟斜度跟著時間變：
// 早上／傍晚太陽低 → 光很斜、影子往右拉長；中午太陽高 → 影子短、往下；早晚偏金黃，晚上沒有直射光、整張變暗偏藍
let sunTest = null;                                   // 測試：__wall.sunAt(14.5)
function sunAt(h) {
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const day = sm(5.5, 7.2, h) * (1 - sm(17.6, 19.3, h));
  const k = Math.min(1, Math.max(-1, (h - 12.5) / 6.5));             // −1 早上 … 1 傍晚
  const el = Math.max(0.16, Math.cos(k * Math.PI / 2) * 1.0);        // 太陽高度（rad）
  const side = 0.28 + 0.2 * k;                                       // 早上光比較貼著牆、傍晚比較正面
  const L = [Math.cos(el) * (0.75 + side), -Math.sin(el), -0.6];     // 光前進的方向（往右、往下、進牆）
  const gold = Math.pow(Math.abs(k), 2.2);                           // 越靠早晚越金黃
  const tint = day > 0.02
    ? [1, 1 - 0.12 * gold, 1 - 0.28 * gold].map((c, i) => c * (0.55 + 0.45 * day) + [0.32, 0.36, 0.5][i] * (1 - day) * 0.45)
    : [0.32, 0.36, 0.5];
  return { day, L, tint, k };
}
function applySun() {
  if (!S || !S.sunByTime) { $('tint').style.background = 'transparent'; return; }
  const d = new Date(), h = sunTest ?? (d.getHours() + d.getMinutes() / 60);
  const sun = sunAt(h);
  if (cshadow) cshadow.setLight(sun.L, (S.clockShadow.opacity ?? 0.3) * sun.day);
  const lv = LAYERS.find((l) => l.name === S.sunByTime.leaves);
  if (lv) {
    // 樹影：光從左邊來時往右偏、從右邊來時往左偏；太陽低 → 影子拉長往下（F px → 公尺）
    const sh = S.sunByTime.shift, ref = { L: S.clockShadow.light };   // 照片裡的光＝原本的光向量
    lv.mesh.position.x = (sun.L[0] / -sun.L[2] - ref.L[0] / -ref.L[2]) * sh * view.s;
    lv.mesh.position.y = (sun.L[1] / -sun.L[2] - ref.L[1] / -ref.L[2]) * sh * view.s;
    lv.mesh.material.opacity = 0.25 + 0.75 * sun.day;         // 不切 transparent：還是在不透明那一輪（CustomBlending 照樣吃 opacity），玻璃才折射得到
  }
  const [r, g, b] = sun.tint.map((c) => Math.round(Math.min(1, c) * 255));
  $('tint').style.background = `rgb(${r}, ${g}, ${b})`;
}
function tickDate() {
  const d = new Date();
  if (d.getMinutes() === lastMin) return;
  lastMin = d.getMinutes();
  $('date').textContent = `${d.getMonth() + 1}月${d.getDate()}日 ${fmtWeek.format(d)}`;
  $('lunar').textContent = lunarText(d);
  if (view.w && !frozenTime) clock.setText(timeText(d));
  applySun();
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

// ---------------------------------------------------------------- 換桌布：左右快速滑一下／長按打開選單
const picker = $('picker'), strip = $('strip');
let switching = false, wallFade = null;
async function switchScene(idx, dir = 1) {
  idx = (idx + SCENES.length) % SCENES.length;
  if (switching || (idx === sceneIdx && S)) return;
  switching = true; perf.skipUntil = performance.now() + 1800;
  const onHome = home.p > 0.5;
  if (!onHome) {
    canvas.style.setProperty('--dx', (dir * -6) + '%');
    canvas.classList.add('out');
    await new Promise((r) => setTimeout(r, 260));
  }
  // 桌面那頁：玻璃跟圖示留著，只有後面的桌布交叉淡化（舊的那張先留一份）
  try { await buildScene(idx, onHome ? () => { clock.visible = false; home.glass.capture(scene, camera); wallFade = { t: 0, dir }; } : null); } catch (e) { console.error(e); }
  try { localStorage.setItem('wall.scene', SCENES[idx].id); } catch (e) { /* 私密模式 */ }
  history.replaceState(null, '', location.pathname + location.search.replace(/([?&])s=[^&]*&?/, '$1').replace(/[?&]$/, '') + '#' + SCENES[idx].id);
  if (!onHome) {
    canvas.style.setProperty('--dx', (dir * 6) + '%');
    draw();
    requestAnimationFrame(() => { canvas.classList.remove('out'); canvas.style.setProperty('--dx', '0%'); });
    showName();
  }
  markPicker();
  switching = false;
}
let nameTimer = 0;
function showName() {
  const el = $('sceneName');
  el.innerHTML = `<b>${SCENES[sceneIdx].title}</b><span>${SCENES.map((_, i) => `<i${i === sceneIdx ? ' class="on"' : ''}></i>`).join('')}</span>`;
  el.classList.add('show'); clearTimeout(nameTimer);
  nameTimer = setTimeout(() => el.classList.remove('show'), 1600);
}
// 選單：第一格 ＋ 上傳自己的照片；自己的照片右上角有 × 可以刪
function renderStrip() {
  strip.innerHTML = `<button class="th add" data-add="1" aria-label="上傳自己的照片"><span class="plus">＋</span><span>自己的照片</span></button>` +
    SCENES.map((c, i) => `<button class="th" data-i="${i}" aria-label="${c.title}"><img src="${c.thumb}" alt="">${c.user ? `<i class="del" data-del="${i}" aria-label="刪掉">×</i>` : ''}<span>${c.title}</span></button>`).join('');
  markPicker();
}
const filePick = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
filePick.style.display = 'none'; document.body.appendChild(filePick);
async function addPhoto(file) {
  openPicker(false);
  const rec = await editPhoto(file, $('phone'), SCENES.filter((c) => c.user).length);
  $('phone').scrollTop = 0; $('phone').scrollLeft = 0;
  if (!rec) return;
  try { await saveUserScene(rec); } catch (e) { console.warn('IndexedDB', e); }
  SCENES.push(sceneFromRecord(rec));
  renderStrip();
  switchScene(SCENES.length - 1, 1);
}
const pickFile = (cam) => { if (cam) filePick.setAttribute('capture', 'environment'); else filePick.removeAttribute('capture'); filePick.click(); };
filePick.addEventListener('change', () => { const f = filePick.files && filePick.files[0]; filePick.value = ''; if (f) addPhoto(f); });
strip.addEventListener('click', async (e) => {
  const del = e.target.closest('.del');
  if (del) {
    e.stopPropagation();
    const i = +del.dataset.del, c = SCENES[i];
    if (!confirm(`刪掉「${c.title}」？（只存在這支手機，刪了就沒有了）`)) return;
    try { await deleteUserScene(c.id); } catch (err) { /* ignore */ }
    SCENES.splice(i, 1);
    if (sceneIdx === i) { sceneIdx = -1; await buildScene(0); } else if (sceneIdx > i) sceneIdx--;
    renderStrip();
    return;
  }
  const b = e.target.closest('.th'); if (!b) return;
  if (b.dataset.add) { pickFile(false); return; }
  const i = +b.dataset.i; switchScene(i, i > sceneIdx ? 1 : -1);
});
function markPicker() { strip.querySelectorAll('.th[data-i]').forEach((b) => b.classList.toggle('on', +b.dataset.i === sceneIdx)); $('splitBtn').classList.toggle('on', split); }
function openPicker(v) { picker.classList.toggle('open', v); markPicker(); }
picker.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.target === picker) openPicker(false); });
$('splitBtn').addEventListener('click', () => { setSplit(!split); markPicker(); });

// ---------------------------------------------------------------- 玻璃設定（長按選單 →「玻璃設定」）：滑桿即時改、每張分開存
const GLASS_UI = [
  ['depth', '厚度', 0.002, 0.15, 0.001],
  ['bevel', '倒角', 0, 0.05, 0.001],
  ['transmission', '透明度', 0, 1, 0.01],
  ['roughness', '霧面', 0, 0.7, 0.01],
  ['thickness', '折射', 0, 1.5, 0.01],
  ['envMapIntensity', '邊緣亮光', 0, 4, 0.05],
  ['iridescence', '彩虹邊', 0, 1, 0.01],
  ['dispersion', '色散', 0, 8, 0.1],
];
const TINTS = [['預設', null], ['冰藍', '#dff1ff'], ['暖白', '#fff1df'], ['粉', '#ffe3ec'], ['灰', '#c9cbd0'], ['琥珀', '#d9b98c']];
function glassKey(i = sceneIdx) { return 'wall.glass.' + (SCENES[i] ? SCENES[i].id : ''); }
function applyGlass(refit = true) {
  const g = { ...glassBase, ...glassUser };
  const { depth, bevel, tint, env, ...mat } = g;
  Object.assign(clock.mat, mat);
  clock.mat.envMap = env === 'studio' ? studioRT.texture : null;        // null = 反射場景的天空（參考圖那樣）
  clock.mat.attenuationColor.set(tint || glassBase.tint);
  clock.mat.needsUpdate = true;
  clock.setShape({ depth, bevel });
  if (refit && view.w) { fitClock(); placeClockDepth(); }
}
const gp = document.createElement('div');
gp.id = 'glassPanel';
gp.inert = true;
gp.innerHTML = `<div class="gsheet">
  <div class="gtitle">時鐘玻璃<span>這張桌布</span><button type="button" id="toHomeGlass">桌面玻璃 ›</button></div>
  ${styleButtons(CLOCK_STYLES)}
  ${GLASS_UI.map(([k, name, lo, hi, st]) => `<label class="grow"><span>${name}</span><input type="range" data-k="${k}" min="${lo}" max="${hi}" step="${st}"><b data-v="${k}"></b></label>`).join('')}
  <div class="gtints">${TINTS.map(([n, c]) => `<button type="button" data-tint="${c || ''}" style="--c:${c || 'transparent'}">${n}</button>`).join('')}</div>
  <div class="genv"><span>反光</span><button type="button" data-env="sky">天空</button><button type="button" data-env="studio" title="適合明亮背景">攝影棚</button></div>
  <div class="gbtns"><button type="button" id="gReset">重設（照參考圖）</button><button type="button" id="gDone" class="pri">完成</button></div>
</div>`;
$('phone').appendChild(gp);
function syncGlassPanel() {
  const g = { ...glassBase, ...glassUser };
  markStyle(gp, CLOCK_STYLES, g);
  gp.querySelectorAll('input[data-k]').forEach((el) => { el.value = g[el.dataset.k]; });
  gp.querySelectorAll('b[data-v]').forEach((el) => { const v = g[el.dataset.v]; el.textContent = Math.abs(v) < 0.2 && v !== 0 ? v.toFixed(3) : v.toFixed(2); });
  gp.querySelectorAll('[data-tint]').forEach((el) => el.classList.toggle('on', (el.dataset.tint || null) === (glassUser.tint || null)));
  gp.querySelectorAll('[data-env]').forEach((el) => el.classList.toggle('on', el.dataset.env === g.env));
}
const saveGlass = () => { try { localStorage.setItem(glassKey(), JSON.stringify(glassUser)); } catch (e) { /* 私密模式 */ } };
gp.addEventListener('input', (e) => {
  const k = e.target.dataset.k; if (!k) return;
  glassUser[k] = +e.target.value; applyGlass(); syncGlassPanel(); saveGlass();
});
gp.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.style) {
    const { tint } = glassUser;
    glassUser = { ...CLOCK_STYLES[b.dataset.style] };
    if (tint) glassUser.tint = tint;
    applyGlass();
  }
  else if (b.dataset.env) { glassUser.env = b.dataset.env; applyGlass(); }
  else if (b.dataset.tint != null && b.closest('.gtints')) { if (b.dataset.tint) glassUser.tint = b.dataset.tint; else delete glassUser.tint; applyGlass(); }
  else if (b.id === 'gReset') { glassUser = {}; applyGlass(); }
  else if (b.id === 'gDone') { closeGlass(); return; }
  else if (b.id === 'toHomeGlass') { closeGlass(); home.go(1); home.openSettings(); return; }
  syncGlassPanel(); saveGlass();
});
gp.addEventListener('pointerdown', (e) => e.stopPropagation());
const quickGlass = $('quickGlass');
function closeGlass() { gp.classList.remove('open'); gp.inert = true; quickGlass.hidden = false; }
function openGlass() {
  openPicker(false); home.go(0); syncGlassPanel();
  quickGlass.hidden = true; gp.inert = false; gp.classList.add('open');
}
quickGlass.addEventListener('click', openGlass);
$('glassBtn').addEventListener('click', openGlass);

// ---------------------------------------------------------------- 桌面那一頁（home.js）
const home = new Home({
  phone: $('phone'), renderer, scenes: SCENES, lunarText, mobile: matchMedia('(pointer: coarse)').matches,
  act: {
    playDog: () => room.open(pet.cat),
    scene: (i) => { if (i !== sceneIdx) switchScene(i, i > sceneIdx ? 1 : -1); }, picker: () => openPicker(true), lockGlass: () => openGlass(), upload: (cam) => pickFile(cam),
    split: () => { setSplit(!split); markPicker(); return split; }, layers: () => LAYERS.length,
    recenter: () => { if (tracker.running) { tracker.recenter(); return '已經把現在的位置當成正中'; } startFace(); return MOBILE ? '看不到臉，改用手機的傾斜' : '沒有相機，改用滑鼠'; },
  },
});

// ---------------------------------------------------------------- 輸入：臉（自動開）／拖曳／滑鼠／陀螺儀 — 全部不顯示
const MOBILE = matchMedia('(pointer: coarse)').matches;
const tracker = new FaceTracker($('cam'));
const room = createDogRoom($('phone'), (active,cat) => {
  if (active) pet.select(cat);
  if (!active) home.el.querySelector('[data-do="ring"]').focus({ preventScroll: true });
}, () => {
  if (tracker.running) {
    tracker.stop();
    camState = 'off';
  } else startFace();
});
setupFullscreen($('phone'),requestLayout);
const pet=setupPetPicker(home);
let camState = 'unknown';
async function startFace() {
  if (tracker.running || camState === 'starting') return;
  if (!isSecureContext) { camState = 'insecure'; return; }
  if (!navigator.mediaDevices?.getUserMedia) { camState = 'unsupported'; return; }
  camState = 'starting';
  try {
    await tracker.start();
    const stream = tracker.stream;
    const track = stream.getVideoTracks()[0];
    const ended = () => {
      if (tracker.stream !== stream) return;
      tracker.stop();
      camState = 'nocam';
    };
    track.addEventListener('ended', ended, { once:true });
    camState = 'running';
    if (track.readyState === 'ended') ended();
  }
  catch (err) {
    const opened = Boolean(tracker.stream);
    tracker.stop();
    const n = err?.name;
    camState = opened ? 'model' :
      n === 'NotAllowedError' || n === 'SecurityError' ? 'tap' :
      n === 'NotFoundError' || n === 'DevicesNotFoundError' ? 'nocam' :
      n === 'NotReadableError' || n === 'AbortError' ? 'busy' : 'failed';
    if (camState === 'nocam') askGyro();
  }
}
const drag = { x: 0, y: 0, active: false, last: -1e9 };
let pressT = 0, pressTimer = 0, split = false;
// 手勢（鎖定畫面的畫布跟桌面那一層共用）：往上滑＝進桌面、桌面往下滑＝回鎖定畫面（跟著手指走），左右快速滑＝換桌布，其他方向的拖曳＝轉角度，長按＝選單
function down(e) {
  if (!gp.inert) { closeGlass(); return; }
  if (e.button > 0) return;
  drag.active = true; drag.axis = ''; drag.px = e.clientX; drag.py = e.clientY; drag.moved = 0; drag.el = e.currentTarget; drag.id = e.pointerId;
  drag.card = !!e.target.closest?.('#stack');
  if (drag.el === canvas) try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件 */ }
  drag.sx = e.clientX; drag.sy = e.clientY; drag.st = performance.now(); drag.vy = 0; drag.vt = drag.st;
  const now = performance.now();
  if (now - pressT < 300 && tracker.running) tracker.recenter();      // 點兩下：重新置中
  pressT = now;
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => { if (drag.active && drag.moved < 12) { drag.active = false; home.eat = performance.now(); openPicker(true); } }, 650);   // 長按：桌布選單（含拆開）
}
function move(e) {
  if (!drag.active || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy, now = performance.now();
  drag.moved += Math.abs(e.clientX - drag.px) + Math.abs(e.clientY - drag.py);
  if (!drag.axis && Math.hypot(dx, dy) > 9) {
    const vert = Math.abs(dy) > 1.4 * Math.abs(dx);
    drag.axis = vert && drag.card ? 'card' : vert && (home.on ? dy > 0 : dy < 0) && !split ? 'lock' : 'look';
    if (drag.el !== canvas) try { drag.el.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件 */ }   // 滑動了 → 手指下的按鈕不要被按到
  }
  if (drag.axis === 'lock') {
    const k = now - drag.vt; if (k > 0) { drag.vy = 0.6 * drag.vy + 0.4 * (e.clientY - drag.py) / k; drag.vt = now; }
    const q = Math.abs(dy) - 9, R = view.h * 0.42; home.hold(home.on ? 1 - Math.max(0, dy - 9) / R : dy < 0 ? q / R : 0);
  } else if (drag.axis === 'look') {
    const k = view.Wm / view.w * 1.6;
    drag.x += (e.clientX - drag.px) * k; drag.y -= (e.clientY - drag.py) * k; drag.last = now;
  }
  drag.px = e.clientX; drag.py = e.clientY;
}
function up(e) {
  clearTimeout(pressTimer);
  if (!drag.active || e.pointerId !== drag.id) return;
  drag.active = false;
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy, dt = performance.now() - drag.st, ok = e.type === 'pointerup';
  if (drag.moved > 12) home.eat = performance.now();
  if (drag.axis === 'lock') home.release(ok && Math.abs(drag.vy) > 0.35 ? (drag.vy < 0 ? 1 : 0) : undefined);
  else if (drag.axis === 'card' && ok) home.setCard(home.card + (dy < 0 ? 1 : -1));
  // 快速左右滑一下 = 換下一張／上一張
  else if (ok && dt < 450 && Math.abs(dx) > Math.max(50, view.w * 0.14) && Math.abs(dx) > 1.8 * Math.abs(dy)) {
    drag.x = 0; drag.y = 0; drag.last = -1e9;
    switchScene(sceneIdx + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  }
}
for (const el of [canvas, home.el]) {
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
home.el.addEventListener('click', (e) => { if (performance.now() - (home.eat || -1e9) < 350) { e.stopPropagation(); e.preventDefault(); } }, true);   // 滑動／長按之後的那一下不算點
addEventListener('wheel', (e) => {
  if (room.active) return;
  if (!gp.inert) return;
  if (e.target.closest?.('#picker, #glassPanel, #homeSheet, #ed') || Math.abs(e.deltaY) < 8) return;
  if (e.deltaY > 0 && !home.on) home.go(1); else if (e.deltaY < 0 && home.on) home.go(0);
}, { passive: true });
addEventListener('pointerdown', function first() {
  if (room.active) return;
  askGyro();
  if (camState === 'tap') startFace();
  if (camState !== 'tap') removeEventListener('pointerdown', first);
});
addEventListener('keydown', (e) => {
  if (room.active) return;
  if (!gp.inert) { if (e.key === 'Escape') closeGlass(); return; }
  if (e.target.matches?.('input')) return;                            // 滑桿的方向鍵是調數值
  if (e.key === 'ArrowRight') switchScene(sceneIdx + 1, 1);
  else if (e.key === 'ArrowLeft') switchScene(sceneIdx - 1, -1);
  else if (e.key === 'ArrowUp') home.go(1);
  else if (e.key === 'ArrowDown') home.go(0);
  else if (e.key === 'Escape') { openPicker(false); home.closeSheet(); }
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
// 時間 t 的動態：雲飄、水流、飛機上下晃、花瓣
function animate(t) {
  if (water) water.uTime.value = t;
  for (const L of LAYERS) {
    if (L.uDrift) L.uDrift.value = (t * L.drift / L.period) % 1;     // 真實速度（F px／秒）
    if (L.uSway) L.uSway.value = t;
    if (L.uSwash) L.uSwash.value = t;
    if (L.bob && L.kpx) {
      const b = L.bob, w = 2 * Math.PI * b.f;
      L.mesh.position.set(Math.sin(t * w * 0.71 + 0.6) * (b.x || 0) * L.kpx, -Math.sin(t * w) * (b.y || 0) * L.kpx, 0);
      L.mesh.rotation.z = Math.sin(t * w + 1.2) * (b.r || 0);
    }
  }
  if (petals) petals.update(t);
  if (cshadow) cshadow.update();
}
let override = null, mode = 'idle', t = 0;
// 畫一格：桌布（＋還沒滑走的 3D 時鐘）→ 桌面的玻璃
function draw() {
  renderer.render(scene, camera);
  if (!home.drawing) { if (wallFade) { home.glass.dropPrev(); wallFade = null; } return; }
  const v = clock.visible; clock.visible = false;                         // 玻璃後面的小圖不用時鐘（少一輪折射）
  home.glass.render(scene, camera, eye, home.a, home.s);
  clock.visible = v;
}

// 自動畫質：每 2 秒看一次格與格的間隔，中位數超過 20 ms（不到 50 fps）→ 解析度降一級（2 → 1.65 → 1.3），不會再升回去。
// 換桌布後 1.8 秒內不算（貼圖上傳那幾格本來就慢）；有一格超過 120 ms（分頁在背景被節流）整段重算；
// 幾乎每格都剛好 33 ms（省電模式鎖 30 fps）不算掉格。
const perf = { dts: [], last: 0, skipUntil: 0, steps: [] };
function adaptDpr(now) {
  const d = now - perf.last; perf.last = now;
  if (document.hidden || switching || now < perf.skipUntil || d > 120) { perf.dts.length = 0; return; }
  perf.dts.push(d);
  if (perf.dts.length < 120) return;
  const med = perf.dts.sort((a, b) => a - b)[60], capped = perf.dts.filter((x) => x > 31 && x < 35.5).length > 84;
  perf.dts.length = 0;
  if (med > 20 && !capped && dpr > 1.31) {
    dpr = Math.max(1.3, +(dpr - 0.35).toFixed(2)); renderer.setPixelRatio(dpr);
    perf.steps.push(Math.round(med * 10) / 10 + 'ms→' + dpr); perf.skipUntil = now + 1000;
  }
}
// Keep one calibrated eye position across the wallpaper, desktop and dog room.
function updateEye(now, dt) {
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
    // 放著不動：放開拖曳後先彈回，然後在正中附近慢慢晃（像手拿著手機的微動）
    drag.x *= Math.exp(-dt * 2.5); drag.y *= Math.exp(-dt * 2.5);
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
}

function frame() {
  if(resizePending) layout(true);
  clk.update(); const dt = Math.min(clk.getDelta(), 0.1); t += dt;
  const now = performance.now();
  updateEye(now, dt);
  if (room.active && !room.leaving) {
    room.track(now, eye.x / MOTION.capX, eye.y / MOTION.capY, camState, mode === 'face');
    // The revealed part of the home screen must keep its WebGL and DOM in sync.
    if (!room.revealing) {
      requestAnimationFrame(frame);
      return;
    }
  }
  adaptDpr(now);
  animate(t);
  // 拆開動畫
  const target = split ? 2.6 : 1;
  if (Math.abs(spread - target) > 1e-3) { spread += (target - spread) * (1 - Math.exp(-dt * 3.5)); placeLayers(); }
  const sp = THREE.MathUtils.clamp((spread - 1) / 1.6, 0, 1);
  for (const L of LAYERS) L.frame.material.opacity = 0;          // 卡片外框不畫了（使用者：「詭異的白線」）
  $('splitHint').classList.toggle('show', split);
  scene.background.copy(BG0).lerp(BG1, sp);

  // 解鎖：3D 時鐘跟上面的日期一起往上滑出去，整個出去以後就不畫了（桌面上省下玻璃時鐘那一輪）
  const p = home.tick(dt, now, eye.x / (view.Wm * 0.6), eye.y / (view.Hm * 0.4)), lp = Math.min(1, p / 0.78), lift = lp * lp * (3 - 2 * lp);      // 時鐘先走，桌面的字才浮出來（不疊在一起）
  if (lift !== clockLift) {
    quickGlass.hidden = p > .02 || !gp.inert;
    clockLift = lift; placeClockDepth();
    $('ui').style.transform = `translateY(${(-lift * view.h * 0.3).toFixed(1)}px)`; $('ui').style.opacity = Math.max(0, 1 - p * 1.8);
  }
  clock.visible = p < 0.8; cshadow?.show(clock.visible);
  if (wallFade) { wallFade.t += dt / 0.5; const q = Math.min(1, wallFade.t), e3 = 1 - (1 - q) ** 3; home.glass.fadePrev(1 - e3, wallFade.dir * e3 * 0.06); if (q >= 1) wallFade = null; }
  setCamera(eye);
  draw();
  tickDate();
  requestAnimationFrame(frame);
}

// 自己上傳的照片（IndexedDB）接在內建的後面
for (const rec of await loadUserScenes()) { try { SCENES.push(sceneFromRecord(rec)); } catch (e) { console.warn(e); } }
renderStrip();
// 一開始的桌布：網址 #id ／ ?s=id → 上次看的 → 第一張
let want = (location.hash.slice(1) || new URLSearchParams(location.search).get('s') || (() => { try { return localStorage.getItem('wall.scene'); } catch (e) { return null; } })() || '').trim();
// Old calico links used to override the wallpaper when the pet changed.
if(want==='calico'){
  let saved,previous;
  try{saved=localStorage.getItem('wall.scene');previous=localStorage.getItem('wall.beforeCat');}catch{}
  want=[saved,previous,'pool'].find(id=>SCENES.some(s=>s.id===id));
  const url=new URL(location.href);
  url.searchParams.delete('s');
  url.hash=want;
  history.replaceState(history.state,'',url);
  try{localStorage.setItem('wall.scene',want);}catch{}
}
await buildScene(Math.max(0, SCENES.findIndex((c) => c.id === want)));
markPicker();
const startPage = new URLSearchParams(location.search).get('ui');
let savedPet;
try{savedPet=localStorage.getItem('wall.pet');}catch{}
pet.select(startPage==='calico' || (startPage!=='shiba' && savedPet==='calico'));
if (['home','shiba','calico'].includes(startPage)) home.go(1, true);
else { quickGlass.hidden = false; home.showTip(); }
if (['shiba','calico'].includes(startPage)) room.open(pet.cat);
addEventListener('resize', requestLayout);
window.visualViewport?.addEventListener('resize', requestLayout);
addEventListener('pageshow', requestLayout);
requestLayout();
addEventListener('hashchange', () => { const i = SCENES.findIndex((c) => c.id === location.hash.slice(1)); if (i >= 0 && i !== sceneIdx) switchScene(i, i > sceneIdx ? 1 : -1); });
tickDate();
requestAnimationFrame(frame);

if (/[?&]fakecam\b/.test(location.search)) (await import('./_fakecam.js')).installFakeCam();   // 測試：用照片假裝前鏡頭
// Enumerating cameras can return an empty list until permission is granted.
startFace();

// ---------------------------------------------------------------- test hooks
window.__wall = {
  view, eye, clock, camera, tracker, eyeBounds, renderer, scene3: scene, home, refit: () => fitClock(),
  get S() { return S; }, get LAYERS() { return LAYERS; }, get water() { return water; }, get petals() { return petals; },
  DEPTH: S.DEPTH, MOTION, relayout: () => { placeLayers(); fitClock(); },
  get scenes() { return SCENES.map((c) => c.id); }, sunAt: (h) => { sunTest = h; applySun(); return sunAt(h ?? 12); }, addPhoto, scene: (id) => { const i = SCENES.findIndex((c) => c.id === id); return i < 0 ? null : (switching = false, buildScene(i).then(markPicker)); },
  state: () => ({ camState, mode, faceEye: tracker.eye, spread, scene: SCENES[sceneIdx].id, dpr, dprSteps: perf.steps, face: { mode: tracker.mode, delegate: tracker.delegate, ...tracker.stats } }),
  advance: (sec) => { t += sec; animate(t); return t; },
  // 測試：眼睛直接跳過去（一樣套用不穿幫的範圍），回傳實際用的位置
  setEye: (x, y, z) => {
    override = x == null ? null : { x, y, z: z ?? view.D0 };
    if (!override) return null;
    eye.set(x, y, override.z); eyeVel.set(0, 0, 0);
    if (!split) { const b = eyeBounds(eye.z); eye.x = softRange(eye.x, b.xlo, b.xhi); eye.y = softRange(eye.y, b.ylo, b.yhi); }
    override.x = eye.x; override.y = eye.y;
    setCamera(eye); draw();
    return [eye.x, eye.y, eye.z];
  },
  setTime: (s) => { frozenTime = s; clock.setText(s || timeText()); },
  split: (v) => { setSplit(v); spread = v ? 2.6 : 1; placeLayers(); },
  snap: async (name) => {
    draw();
    const url = canvas.toDataURL('image/png');
    return (await fetch('/__snap?name=' + encodeURIComponent(name), { method: 'POST', body: url })).text();
  },
};
