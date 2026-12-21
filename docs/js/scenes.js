// 每張桌布的設定：圖層、深度、時鐘位置、文字顏色。
// 深度單位 = 視窗高度（手機上 1 ≈ 13 cm），正 = 螢幕玻璃後面、負 = 玻璃前面（往反方向動）。
// 軸心（深度 0）= 螢幕玻璃。時鐘最前面那一點在 clock.near，往左越深（rot.y）。
// 前景（front: true）在玻璃時鐘前面畫 → 擋住數字，像小獵犬擋住 13:46。

// 一般桌布的鎖屏文字／時鐘位置（視窗比例）：照小獵犬那張量的
const UI = { lock: 0.0745, date: 0.1085, lunar: 0.1357 };
const CLOCK = [0.125, 0.115, 0.873, 0.444];
// 參考鎖屏（小獵犬原圖）的玻璃（使用者：「要一樣」「厚度也是」）：薄的霧面玻璃板、看得到後面的天空和雲、細細的亮邊。
// 六張＋上傳的照片都用這個當預設；長按選單「玻璃設定」可以每張自己調（存在 localStorage），「重設」回到這裡。
// 跟原圖並排比過三組（work/_glassref2.jpg）：乳白霧面、比天空亮、看得到後面的雲、薄板 → 這組。
// 第二次（「做到一樣」）：在數字裡面跟參考圖逐像素比（模糊後的 MAE）自動搜尋 → 折射 0.6、彩虹邊少一點。
export const GLASS_REF = { transmission: 0.5, roughness: 0.38, thickness: 0.6, dispersion: 2.5, iridescence: 0.25, envMapIntensity: 1.6, attenuationDistance: 0.3 };
export const GLASS_SHAPE = { depth: 0.012, bevel: 0.008 };   // 玻璃板的厚度、倒角（字高 = 1）：參考圖是薄板

export const SCENES = [
  {
    id: 'pool', title: '泳池小獵犬', sub: '小獵犬・泳池・夏天的雲',
    geo: 'assets/layers.json', dir: 'assets', thumb: 'assets/thumb.webp', setup: poolSetup,
  },
  {
    id: 'calico', title:'暖光三花貓', sub:'三花貓・暖光・午睡',
    geo:'scenes/calico/scene.json', dir:'scenes/calico', thumb:'scenes/calico/thumb.webp',
    layers:{room:{depth:.25},subject:{depth:-.035,front:true}},
    clock:{rect:[.16,.154,.84,.396],rot:{x:-.06,y:-.18},near:.04,font:'ref',tint:0xffecd9,env:'studio'},
    uiShadow:'rgba(69,36,12,.55)', bg:[0xdcc8b4,0x332a25],
  },
  {
    // 窗邊的貓：窗框＝螢幕玻璃；時鐘浮在窗外（窗框、貓、窗簾在它前面，街景、雲在後面）
    id: 'cat', title: '窗邊的貓', sub: '午後・窗台・小鎮屋頂',
    geo: 'scenes/cat/scene.json', dir: 'scenes/cat', thumb: 'scenes/cat/thumb.webp',
    layers: {
      sky: { depth: 1.6 },
      clouds: { depth: 1.0, drift: 1.8 },
      town: { ground: [779, 0.95, 1840, 0.32] },
      window: { depth: 0, front: true },
      plants: { depth: -0.025, front: true },
      cat: { depth: -0.045, front: true },
      curtain: { depth: -0.1, front: true, sway: { ax: 100, ay: 0, r: 1500, amp: 5, f: 0.11, k: 0.004, byY: true } },
    },
    // 窗台上的東西往前一點（窗框＝螢幕玻璃不動）
    zmap: [[-0.1, -0.16], [0, 0], [2, 2]],
    // 兩行錯開（13 左上、46 右下），貓頭從「4」的下緣探進來；圓體
    clock: { rect: [0.2, 0.17, 0.86, 0.6], rot: { x: -0.1, y: -0.16 }, near: 0.12, font: 'ref', layout: { mode: 'stack', stagger: 0.45, gap: -0.04 },
      tint: 0xfff0dc, env: 'studio' },
    uiShadow: 'rgba(90, 60, 20, .35)', bg: [0xa9cdef, 0x15120d],
  },
  {
    // 夏日巷弄：巷子照透視（深度格子），電線桿與電線在時鐘前面，柴犬趴在最前面
    id: 'lane', title: '夏日巷弄', sub: '柴犬・電線・積雲',
    geo: 'scenes/lane/scene.json', dir: 'scenes/lane', thumb: 'scenes/lane/thumb.webp',
    layers: {
      sky: { depth: 1.6 },
      clouds: { depth: 1.05, drift: 2.2 },
      town: { front: true },
      wires: { front: true },
      dog: { depth: -0.02, front: true },
    },
    // 柴犬（跟牠趴著的那段路）往玻璃前面拉，路往後退得快一點；電線、時鐘、天空不動
    zmap: [[-0.05, -0.2], [0, -0.13], [0.1, 0.05], [0.3, 0.3], [1.6, 1.6]],
    // 一行細長字、大小一致，整塊稍微斜；電線桿跟電線從數字前面穿過（像華為的塔）
    clock: { rect: [0.1, 0.14, 0.9, 0.46], rot: { x: -0.06, y: -0.2, z: 0.01 }, ramp: [1, 1], near: 0.3, font: 'ref',
      tint: 0xe6f1ff, env: 'studio' },
    bg: [0x5d93d6, 0x0d1219],
  },
  {
    // 河邊的夕陽：太陽在天空那層（最遠），樹枝在最前面隨風擺，水面有波光
    id: 'sunset', title: '河邊的夕陽', sub: '斜張橋・倒影・兩個人',
    geo: 'scenes/sunset/scene.json', dir: 'scenes/sunset', thumb: 'scenes/sunset/thumb.webp',
    layers: {
      sky: { depth: 1.6 },
      clouds: { depth: 1.15 },            // 卷雲自己一層：頭一動，雲跟太陽錯開
      skyline: { depth: 0.9 },
      bridge: { depth: 0.6 },
      water: { ground: [1065, 0.85, 1840, 0.12], water: true },
      embank: { ground: [1296, 0.16, 1840, -0.04], front: true },
      people: { depth: 0.03, front: true },
      branch: { depth: -0.12, front: true, sway: { ax: 1024, ay: 0, r: 1100, amp: 7, f: 0.16, k: 0.006 } },
    },
    // 一行細長字；樹枝從右上垂下來蓋住「46」
    // 玻璃薄一點：厚玻璃會把後面的斜張橋折射成第二座塔（使用者圈出來的「重影」）
    clock: { rect: [0.1, 0.15, 0.9, 0.47], rot: { x: -0.06, y: -0.22, z: 0.01 }, ramp: [1, 1], near: 0.15, font: 'ref', tint: 0xffe6cc },
    water: { caustic: 0, glint: [1.0, 0.78, 0.5], amp: 0.8 },
    uiShadow: 'rgba(70, 30, 10, .4)', bg: [0xd99a6c, 0x120c0a],
  },
  {
    // 單車女孩（使用者給的圖）：斑馬線上騎單車；數字一行、銀灰霧面玻璃、底線往右下斜，女孩的頭擋住冒號跟 4
    id: 'bike', title: '單車女孩', sub: '斑馬線・向日葵・銀灰玻璃',
    geo: 'scenes/bike/scene.json', dir: 'scenes/bike', thumb: 'scenes/bike/thumb.webp',
    layers: {
      ground: { lin: [0, 0.6, 2032, 0.03] },
      rider: { depth: -0.03, front: true },
    },
    // 女孩＋單車往玻璃前面（−0.2，像小獵犬），輪子壓的那段路跟著往前；遠的馬路往後（0.6 → 0.85）
    zmap: [[-0.05, -0.2], [-0.03, -0.19], [0.04, -0.12], [0.3, 0.35], [0.6, 0.85]],
    // 「要有空間感的角度」：不再一個字一個字往下錯開，改成整個時鐘在 3D 裡轉（左邊往後、右邊往前、往後仰）→ 每個字自己的上下緣
    // 都順著使用者畫的兩條 pass line（上緣 (0.106,0.110)→(1.0,0.211)、下緣 (0.075,0.349)→(1.043,0.491)），筆畫保持直立（跟原圖一樣）。
    // 擬合字框四個角＋筆畫要直（使用者畫的旋轉箭頭：字不要斜）：RMS 3.1 px（504 寬），不翻滾（z = 0），
    // 筆畫只剩透視本身的一點收斂（−0.03…+0.03）；字寬、字的位置跟原圖一致。頭一動角度跟著變（真的 3D）。
    clock: { rect: [0.0988, 0.1274, 0.917, 0.4597], rot: { x: 0.4438, y: -0.6512, z: 0.0003 }, ramp: [1, 1],
      layout: { baseSlope: 0, track: 0.885, cond: 1.296, colonDrop: 0.238 },
      near: 0.06, font: 'ref', tint: [0.604, 0.604, 0.604], env: 'studio',
      // 玻璃：在數字裡面跟原圖逐像素比（縮小 6 倍的 MAE），用擬合後的字位置重新搜尋 → 16.8：上暗下亮、帶一點暖的銀灰霧面
      glass: { transmission: 0.772, roughness: 0.578, thickness: 0.3, iridescence: 0.1, envMapIntensity: 0.965 },
      grad: { top: [0.72, 0.72, 0.692], bottom: [1.15, 1.019, 0.91], addBottom: [0.045, 0.045, 0.063] } },
    bg: [0x3a3a3a, 0x0c0c0c],
  },
  {
    // 草地奔跑（使用者給的圖）：數字兩排錯開，「13」在女孩後面、「46」擋住她的腳；上白下萊姆綠的漸層玻璃
    id: 'meadow', title: '草地奔跑', sub: '白柵欄・格子洋裝・萊姆綠玻璃',
    geo: 'scenes/meadow/scene.json', dir: 'scenes/meadow', thumb: 'scenes/meadow/thumb.webp',
    layers: {
      trees: { depth: 1.0 },
      grass: { ground: [900, 0.9, 2032, 0.0] },
      fence: { depth: 0.35 },
      legs: { depth: 0.05 },
      girl: { depth: 0.05, front: true },
    },
    // 女孩（跟她腳下的草、影子）往玻璃前面；白柵欄、中段的草往後拉開；樹（最遠）幾乎不動（它的補邊不夠再遠）
    zmap: [[0, -0.1], [0.05, -0.07], [0.12, 0.2], [0.2, 0.35], [0.5, 0.65], [0.9, 0.95], [1.2, 1.2]],
    // 「也調整」：跟單車一樣改成整個時鐘在 3D 裡轉（往後仰 0.175、左後右前 −0.495、不翻滾）→ 每個字的四個角順著使用者畫的線
    // （「13」0.19／0.20、「46」0.18／0.17），筆畫直立（±0.014），字的大小、位置維持原圖（band RMS 6.4 px／504 寬）
    clock: { rect: [0.04, 0.1996, 0.9503, 0.8426], rot: { x: 0.175, y: -0.495, z: 0 }, ramp: [1, 1],
      layout: { mode: 'stack', stagger: 1.025, gap: 0.097, track: 0.951, baseSlope: -0.075 },
      near: 0.03, font: 'ref', tint: [0.871, 1, 0.871],
      // 玻璃：自動搜尋＋「46」那排再亮一點（原圖 218/245/164）：乳白、往下帶萊姆綠；擬合後的字位置上 MAE 17.5
      glass: { transmission: 0.814, roughness: 0.561, thickness: 0.25, iridescence: 0.15, envMapIntensity: 1.6 },
      grad: { top: [1.325, 1.253, 1.375], bottom: [1.4, 1.4, 1.4], addTop: [0, 0.009, 0], addBottom: [0.216, 0.157, 0.106] } },
    uiShadow: 'rgba(0, 40, 0, .35)', bg: [0x6aa84f, 0x0d140b],
  },
  {
    // 海邊的黃昏（使用者在 Gemini 生的圖）：粉紅雲慢慢飄、海面有波光，濕沙灘在最前面
    id: 'beach', title: '海邊的黃昏', sub: '浪花・濕沙灘・粉紅雲',
    geo: 'scenes/beach/scene.json', dir: 'scenes/beach', thumb: 'scenes/beach/thumb.webp',
    layers: {
      sky: { depth: 1.6 },
      clouds: { depth: 1.0, drift: 1.4 },
      sea: { ground: [775, 0.95, 1840, 0.12], water: true },
      shore: { ground: [1074, 0.2, 1840, -0.04], front: true , swash: { reach: 150, period: 9 } },   // 「慢慢打上來，再退回去」：浪花沿著浪花前緣往沙灘上推、再退回去
    },
    // 數字站在浪花前緣上（使用者畫的線）：一行高窄字，底線沿著浪花前緣（右邊高 ≈ 9°），左邊近一點、大一點；
    // 濕沙灘在前面蓋住數字的腳；時鐘的深度 = 浪花前緣那排的深度
    // 「這也是」（使用者畫的 pass line：上緣往右下 0.21、下緣往右上 0.25 → 往右收、右邊遠）：整個時鐘在 3D 裡轉（右邊往後 y 0.74）
    // ＋往右漸小 1 → 0.76，筆畫直立、字距跟原本一樣緊；字框四角貼線 RMS 6.5 px（504 寬）
    clock: { rect: [0.0381, 0.2536, 0.8959, 0.6989], rot: { x: 0.0362, y: 0.74, z: 0 }, ramp: [1, 0.76], layout: { track: 0.9525 }, near: 0.15, font: 'ref', tint: 0xffe2c8 },
    water: { caustic: 0, glint: [1.0, 0.84, 0.62], amp: 0.9 },
    uiShadow: 'rgba(80, 40, 30, .35)', bg: [0xe8b89a, 0x120d0c],
  },
  {
    // 午後窗光（使用者在 Gemini 生的圖）：牆離螢幕 1.4 cm，時鐘浮在牆前 → 陽光把數字的影子投在牆上；樹影隨風晃
    id: 'wall', title: '午後窗光', sub: '樹影・乾燥花・木地板',
    geo: 'scenes/wall/scene.json', dir: 'scenes/wall', thumb: 'scenes/wall/thumb.webp',
    layers: {
      wall: { depth: 0.1 },
      leaves: { depth: 0.1, sway: { ax: 330, ay: 1300, r: 900, amp: 5, f: 0.3, k: 0.02 } },
      floor: { ground: [1616, 0.1, 1840, -0.04] },
      vase: { depth: -0.03, front: true, sway: { ax: 790, ay: 1450, r: 600, amp: 3, f: 0.22, k: 0.01 } },
    },
    // 整個房間前後拉開 2.5 倍、往前挪 0.06：牆 1.4 → 2.6 cm、花瓶跟時鐘到玻璃前面（之前全部只差 2 % 畫面寬，像一張平的照片）
    zmap: [[-0.1, -0.31], [0.2, 0.44]],
    // 使用者畫的：兩行大字像房間裡的物件，下面那行站在地板上（牆前 0.07 → 地板那排在螢幕 0.917），乾燥花蓋住右下；
    // 琥珀色煙燻玻璃（淺色牆上白玻璃看不清：「數字明顯些」），影子落在陽光照到的牆上
    clock: { rect: [0.24, 0.25, 0.76, 0.917], rot: { x: -0.03, y: -0.08 }, near: 0.0, font: 'ref', layout: { mode: 'stack', stagger: 0.12, gap: -0.02 }, tint: 0xf5e6cf, env: 'studio' },
    clockShadow: { mask: 'sunmask.webp', wall: 'wall', light: [0.7, -0.45, -0.55], opacity: 0.26, color: 0x6b5a48, order: 1.5 },
    // 「根據時間做出光的方向變化」：太陽依現在的時間移動 → 時鐘的影子方向／長短、樹影的位置、整張的光色都跟著變（早上暖、中午白、傍晚橘、晚上暗藍）
    sunByTime: { leaves: 'leaves', shift: 110 },
    ui: '#5a4a3b', uiShadow: 'rgba(255, 250, 240, .5)', bg: [0xe9e2d8, 0x141210],
  },
];

// 深度重新對應（2026-12-03 使用者：「分層也不是很明顯」）：zmap = 單調的折線 [[原深度, 新深度], …]（兩端照最後一段延伸），
// 套在每一層＋時鐘上。單調 → 前後順序、碰在一起的地方（輪子壓在馬路、腳踩草地、花瓶站在地板）一樣碰在一起，
// 只是把前後拉開：主體往玻璃前面（跟眼睛反方向動）、主體後面那一圈往後（跟眼睛同方向動）→ 交界的相對位移變大。
function zmapFn(knots) {
  if (!knots || knots.length < 2) return (d) => d;
  const k = knots.slice().sort((a, b) => a[0] - b[0]);
  return (d) => {
    let i = 0;
    while (i < k.length - 2 && d > k[i + 1][0]) i++;
    const [x0, y0] = k[i], [x1, y1] = k[i + 1];
    return y0 + (y1 - y0) * (d - x0) / (x1 - x0);
  };
}

const winOf = (w) => { const W = { x: w[0], y: w[1], w: w[2], h: w[3] }; W.cx = W.x + W.w / 2; W.cy = W.y + W.h / 2; return W; };

// ------------------------------------------------------------------ 泳池小獵犬（原本那張：特別的地面透視＋三層雲）
function poolSetup(geo) {
  const [FW, FH] = geo.size, WIN = winOf(geo.window);
  const REF = { w: 640, h: 1409, clock: [107, 195, 557, 630] };
  const [PX, PY, PW, PH] = geo.photo;
  const refToF = (u, v) => [PX + u / REF.w * PW, PY + v / REF.h * PH];
  // 雲：三層的深度 = clouds × (1/sinθ 相對值)^cloudsPow（保留遠近順序，但差距壓小）
  const DEPTH = { sky: 1.5, clouds: 0.66, cloudsPow: 0.5, cloudsMax: 1.2, trees: 0.12, house: 0, dog: -0.17, groundMin: -0.45 };
  // 地面（水＋池邊）：池的遠端 = 0（房子腳下），狗腳那排 = 狗的深度，中間照透視 1/(v − 消失線)
  const VH = geo.horizon, VP = geo.paw, VV = VH - 0.05 * WIN.h;
  const tz = (v) => 1 / Math.max(v - VV, 1);
  const groundDepth = (v) => v <= VH ? 0 : Math.max(DEPTH.groundMin, DEPTH.dog * (tz(v) - tz(VH)) / (tz(VP) - tz(VH)));
  const dir = 'assets/';
  const layers = [
    { name: 'sky', ext: [-FW, -FH, 2 * FW, 2 * FH], depth: () => DEPTH.sky },
    // 雲：依高度分三層（遠／中／近），各自照真實速度往右飄；越高的雲越近 → 視差越大（depthRel ∝ 1/sinθ）
    ...geo.cloudBands.map((c) => ({ name: c.name, ext: [-FW, 0, 2 * FW, FH], depth: () => Math.min(DEPTH.cloudsMax, DEPTH.clouds * c.depthRel ** DEPTH.cloudsPow), drift: c.speed, period: geo.cloudPeriod })),
    { name: 'trees', depth: () => DEPTH.trees },
    { name: 'house', depth: () => DEPTH.house },
    { name: 'water', depth: (u, v) => groundDepth(v), seg: [2, 260], water: true },
    { name: 'deck', depth: (u, v) => groundDepth(v), seg: [2, 260] },
    { name: 'dog', depth: () => DEPTH.dog, front: true },
  ].map((L) => ({ url: dir + L.name + '.webp', ...L }));
  const [cx0, cy0] = refToF(REF.clock[0], REF.clock[1]), [cx1, cy1] = refToF(REF.clock[2], REF.clock[3]);
  const refF = (v) => PY + v / REF.h * PH;
  return {
    FW, FH, WIN, DEPTH, layers,
    frameV: (v) => Math.max(v, VH + 1),
    // 不穿幫：有邊的卡片（d = 視窗高為單位）
    constraints: () => [
      { d: DEPTH.sky, u0: -FW, u1: 2 * FW, v0: -FH, v1: 2 * FH },
      { d: DEPTH.trees, u0: 0, u1: FW },
      { d: DEPTH.dog, u0: PX + 4 },                                  // 狗的身體在照片左邊被切掉
      { d: groundDepth(FH), u0: 0, u1: FW, v1: FH },                 // 地面最近那排：左右、下緣
      { d: groundDepth((VH + FH) / 2), u0: 0, u1: FW },
    ],
    // 跟參考鎖屏逐字對齊（使用者畫線：數字的頂端、底線都往右上）：每個字的上下左右框自動擬合（RMS 17.6 → 9.5 px）
    // → 往後仰 x −0.425、右邊近 y −0.5、左小右大 0.85→1.12、字距 0.86、字寬 ×1.2（冒號不變）
    clock: { rect: [cx0, cy0, cx1, cy1], rot: { x: -0.425, y: -0.5, z: 0 }, ramp: [0.85, 1.12], layout: { track: 0.86, cond: 1.2 },
      near: -0.08, font: 'ref', glass: GLASS_REF },
    ui: { lock: refF(141), date: refF(186), lunar: refF(222) },
    water: { horizon: VH, vanish: VV, cx: WIN.cx },
    bg: [0x2f86d6, 0x0c1522],
  };
}

// ------------------------------------------------------------------ 一般桌布（tools/build_scene.py 產生 scene.json）
// cfg.layers[name] = { depth: 數字 | { ground: [v0, d0, v1, d1] }（F px 的兩排 + 深度，中間照透視）,
//                      front, drift（F px／秒）, bob: { x, y, f }（F px、Hz）, water }
function genericSetup(geo, cfg) {
  const [FW, FH] = geo.size, WIN = winOf(geo.window);
  const DEPTH = {};
  const Z = zmapFn(typeof location !== 'undefined' && /[?&]zmap=0/.test(location.search) ? null : cfg.zmap);   // ?zmap=0：看改之前的深度（比較用）
  const vv = geo.vanish ?? (geo.horizon ?? FH * 0.5) - 0.05 * WIN.h;
  const tz = (v) => 1 / Math.max(v - vv, 1);
  const layers = geo.layers.map((gl) => {
    const c = cfg.layers[gl.name] || {};
    const L = { name: gl.name, url: cfg.urls?.[gl.name] || `${cfg.dir}/${gl.name}.webp`, ext: gl.ext, edges: gl.edges || '', front: !!c.front,
      drift: c.drift, period: gl.period, bob: c.bob, water: !!c.water, sway: c.sway,
      swash: c.swash && geo.foamLine ? { ...c.swash, line: geo.foamLine } : null };
    if (gl.grid) {
      // 深度格子（build 腳本算好的，例如巷子的走廊透視）：雙線性內插 × scale
      const { nx, ny, d } = gl.grid;
      DEPTH[gl.name + 'Scale'] = c.scale ?? 1;
      L.depth = (u, v) => {
        const fx = Math.min(Math.max(u / FW, 0), 1) * nx, fy = Math.min(Math.max(v / FH, 0), 1) * ny;
        const i = Math.min(Math.floor(fx), nx - 1), j = Math.min(Math.floor(fy), ny - 1), a = fx - i, b = fy - j;
        const z = (d[j][i] * (1 - a) + d[j][i + 1] * a) * (1 - b) + (d[j + 1][i] * (1 - a) + d[j + 1][i + 1] * a) * b;
        return z * DEPTH[gl.name + 'Scale'];
      };
      L.seg = [nx * 2, ny * 2];
    } else if (c.lin) {
      // 直線漸層（上傳的照片：上遠下近）
      const [v0, d0, v1, d1] = c.lin;
      DEPTH[gl.name + '0'] = d0; DEPTH[gl.name + '1'] = d1;
      L.depth = (u, v) => DEPTH[gl.name + '0'] + (DEPTH[gl.name + '1'] - DEPTH[gl.name + '0']) * Math.min(1, Math.max(0, (v - v0) / (v1 - v0)));
      L.seg = [2, 60];
    } else if (c.ground) {
      const [v0, d0, v1, d1] = c.ground;
      DEPTH[gl.name + '0'] = d0; DEPTH[gl.name + '1'] = d1;
      L.depth = (u, v) => {
        const a = DEPTH[gl.name + '0'], b = DEPTH[gl.name + '1'];
        if (v <= v0) return a;
        return a + (b - a) * (tz(v) - tz(v0)) / (tz(v1) - tz(v0));
      };
      L.seg = [2, 200];
    } else {
      DEPTH[gl.name] = c.depth ?? gl.depth ?? 0;
      L.depth = () => DEPTH[gl.name];
    }
    if (cfg.zmap) { const raw = L.depth; L.depth = (u, v) => Z(raw(u, v)); }
    return L;
  });
  const fr = (f) => WIN.y + f * WIN.h;
  const cr = cfg.clock?.rect || CLOCK;
  return {
    id: cfg.id, FW, FH, WIN, DEPTH, layers,
    frameV: (v) => v,
    constraints: () => {
      const out = [];
      for (const L of layers) {
        if (!L.edges) continue;
        const [x0, y0, x1, y1] = L.ext || [0, 0, FW, FH];
        const c = {};
        if (L.edges.includes('l')) c.u0 = x0;
        if (L.edges.includes('r')) c.u1 = x1;
        if (L.edges.includes('t')) c.v0 = y0;
        if (L.edges.includes('b')) c.v1 = y1;
        // 地面／格子：最近那排（下緣）跟中間各算一次；左右邊用該邊的深度
        if (L.seg) {
          if (c.u0 != null) out.push({ d: L.depth(x0 + 1, y1 - 1), u0: c.u0 }, { d: L.depth(x0 + 1, (y0 + y1) / 2), u0: c.u0 });
          if (c.u1 != null) out.push({ d: L.depth(x1 - 1, y1 - 1), u1: c.u1 }, { d: L.depth(x1 - 1, (y0 + y1) / 2), u1: c.u1 });
          if (c.v1 != null) out.push({ d: L.depth((x0 + x1) / 2, y1 - 1), v1: c.v1 });
          if (c.v0 != null) out.push({ d: L.depth((x0 + x1) / 2, y0 + 1), v0: c.v0 });
        } else out.push({ d: L.depth(0, 0), ...c });
      }
      return out;
    },
    clock: { rect: [WIN.x + cr[0] * WIN.w, fr(cr[1]), WIN.x + cr[2] * WIN.w, fr(cr[3])],
      rot: cfg.clock?.rot || { y: -0.5, z: 0.045 }, near: Z(cfg.clock?.near ?? -0.08), tint: cfg.clock?.tint, ramp: cfg.clock?.ramp, glass: { ...GLASS_REF, ...(cfg.clock?.glass || {}) }, shape: cfg.clock?.shape, env: cfg.clock?.env || 'sky', font: cfg.clock?.font, layout: cfg.clock?.layout, grad: cfg.clock?.grad },
    ui: { lock: fr(UI.lock), date: fr(UI.date), lunar: fr(UI.lunar) },
    uiShadow: cfg.uiShadow, uiColor: cfg.ui,
    water: geo.horizon != null ? { horizon: geo.horizon, vanish: vv, cx: WIN.cx, ...(cfg.water || {}) } : null,
    bg: cfg.bg || [0x2f86d6, 0x0c1522],
    petals: cfg.petals, sunByTime: cfg.sunByTime,
    // 影子：牆拉遠了，時鐘到牆的距離變大 → 光線的斜度照比例收（lateral），影子落在原本設計的位置
    clockShadow: cfg.clockShadow && (() => {
      const n0 = cfg.clock?.near ?? -0.08, w0 = DEPTH[cfg.clockShadow.wall];
      return { ...cfg.clockShadow, mask: `${cfg.dir}/${cfg.clockShadow.mask}`, ext: cfg.clockShadow.ext || [0, 0, FW, FH],
        wallDepth: Z(w0), lateral: Z(1) !== 1 || Z(0) !== 0 ? (w0 - n0) / (Z(w0) - Z(n0)) : 1 };
    })(),
  };
}

export function setupScene(cfg, geo) {
  return cfg.setup ? cfg.setup(geo, cfg) : genericSetup(geo, cfg);
}
