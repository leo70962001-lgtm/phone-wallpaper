// 貓咪：和柴犬共用互動頁（dogroom.js），但動作和互動照貓的習性另外設計，不是柴犬換皮。
// 素材在 assets/cat/（tools/cat_render.py → tools/build_cat.py，左原色右透明度 mp4）。
// 每段都從坐姿開始、回到坐姿；lie／rise 是 loaf（坐 → 揣手手 → 坐）的前後半，sleep／doze 從揣手手開始、回到揣手手。
//
// 狗和貓的差別（依獸醫與動物行為資料整理）：
// - 摸摸：狗越摸越興奮；貓有忍耐度，先慢眨眼、蹭蹭、踩奶，摸太多會甩尾巴警告，再摸就揮爪，之後一陣子不理你。
// - 翻肚：狗翻肚是要你摸；貓翻肚是信任，但去摸肚子會被揮爪（belly trap）。
// - 玩具：狗追球、撿回來；貓是獵捕順序：盯住 → 壓低身體扭屁股 → 撲。
// - 出門：狗出門繞一圈；貓不散步，看窗外的鳥，下巴喀喀抖（chattering）。
// - 叫醒：狗一點就醒；貓睡得沉，第一下只動耳朵，要再點一次才起來。
// - 打招呼：貓開心時尾巴直直豎起、翹成問號，發出咕嚕的短叫（trill）。
// - 在不在：狗一直陪著；貓常常不在畫面裡，自己晃進來待幾段就走，叫牠多半只動耳朵不理你（貓認得名字但常不回應）。
// - 搗蛋：貓推東西下桌多半是玩、無聊、討關注；出現時會把圖示撥下去、撲、衝向鏡頭，越沒人理越常搗蛋。
const clips = ['idle1', 'idle2', 'groom', 'lick', 'yawn', 'stretch', 'loaf', 'knead', 'chatter', 'blink', 'swat', 'pounce', 'charge'];
const MISCHIEF = new Set(['swat', 'pounce', 'charge']);
// 每個時段各動作的相對權重。貓是晨昏性動物：清晨和黃昏最瘋（暴衝、撲、撥東西），深夜和午後幾乎都在睡，
// 早上專心洗臉伸懶腰，白天守著窗外看鳥，晚上黏人踩奶慢眨眼。每個時段都有一兩個「招牌動作」佔大半，
// 不同時間打開一眼就看得出差別（模擬結果見 tools/check_cat_idle.mjs）。後三欄是搗蛋（撥圖示、撲、衝鏡頭）。
//               idle1 idle2 groom lick yawn stretch loaf knead chatter blink swat pounce charge
const rows = {
  night:     [3, 1, 0, 1, 4, 0, 88, 2, 0, 1, 0, 0, 0],      // 23–05 深夜：揣手手睡覺
  dawn:      [2, 6, 3, 1, 2, 6, 2, 4, 16, 2, 18, 20, 18],   // 05–08 清晨暴走：叫你起床
  morning:   [3, 6, 34, 16, 6, 24, 1, 3, 3, 2, 1, 1, 0],    // 08–11 早上：洗臉、伸懶腰
  day:       [10, 22, 6, 6, 3, 4, 8, 4, 26, 5, 4, 2, 0],    // 11–13 白天：東張西望、看窗外的鳥
  nap:       [3, 1, 1, 2, 8, 1, 80, 3, 0, 1, 0, 0, 0],      // 13–16 午後：再睡一輪
  afternoon: [8, 18, 6, 5, 3, 5, 6, 4, 22, 6, 8, 6, 3],     // 16–18 傍晚前：醒來看鳥
  dusk:      [2, 5, 2, 1, 1, 4, 2, 2, 10, 2, 22, 25, 22],   // 18–21 黃昏暴走：最會搗蛋
  evening:   [6, 4, 8, 4, 10, 4, 10, 28, 1, 22, 1, 1, 0],   // 21–23 晚上：黏人踩奶、慢眨眼
};
// 最後一次有人碰牠的時間（dogroom.js 在使用者動作時呼叫 noteUser）。超過 12 秒沒人理，搗蛋權重 ×2.5。
let lastUser = 0;
export function noteCatUser(now = Date.now()) { lastUser = now; }
function rowAt(now) {
  const h = now.getHours();
  return h < 5 || h >= 23 ? rows.night : h < 8 ? rows.dawn : h < 11 ? rows.morning : h < 13 ? rows.day
    : h < 16 ? rows.nap : h < 18 ? rows.afternoon : h < 21 ? rows.dusk : rows.evening;
}
export function chooseCatIdle(history, now = new Date(), random = Math.random) {
  // 待了幾段就走：進來（return）後第 3 段起越來越可能離開，深夜、午睡時比較懶得動。
  const h = now.getHours(), sleepy = h < 6 || h >= 23 || (h >= 13 && h < 16);
  const since = history.length - 1 - history.lastIndexOf('return');
  if (since >= 3 && random() < Math.min(0.7, 0.15 + 0.12 * (since - 3)) * (sleepy ? 0.4 : 1)) return 'walkout';
  const bored = now.getTime() - lastUser > 12000;
  // 一般動作：最近 2 次出現過的不選、更早出現過的減半；揣手手只避開緊接著重複（它後面本來就接好幾段睡覺）。
  const weights = rowAt(now).map((v, i) => {
    const k = clips[i];
    if (k === 'loaf') return history.at(-1) === k ? 0 : v;
    const w = history.slice(-2).includes(k) ? 0 : v * (history.includes(k) ? 0.5 : 1);
    return MISCHIEF.has(k) && bored ? w * 2.5 : w;
  });
  let pick = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < clips.length; i++) { pick -= weights[i]; if (pick < 0) return clips[i]; }
  return 'idle1';
}
// 揣手手之後睡幾段：深夜睡得長（3–5 段），午後中等，其他時段打個盹就起來。
export function catRest(now = new Date(), random = Math.random) {
  const h = now.getHours(), deep = h < 6 || h >= 23, nap = h >= 13 && h < 16;
  const steps = ['sleep'];
  if (deep) {
    steps.push('sleep');
    if (random() < 0.6) steps.push('doze', 'sleep');
    if (random() < 0.5) steps.push('sleep');
  } else if (nap) {
    if (random() < 0.7) steps.push('sleep');
    if (random() < 0.4) steps.push('doze');
  } else if (random() < 0.5) steps.push('doze');
  return steps;
}
// 摸摸的忍耐度：8 秒內連續摸的次數決定反應。揮爪之後 7 秒不理人；摸翻肚中的貓直接揮爪。
const PATIENCE = 8000, SULK = 7000;
export function createCatPetting() {
  let pats = [], sulkUntil = 0;
  return function pet(current, now = performance.now(), random = Math.random) {
    if (now < sulkUntil) return { clip: 'idle2', label: '哼，不理你', mark: '…' };
    if (current === 'roll') {
      pats = []; sulkUntil = now + SULK;
      return { clip: 'swat', label: '肚子不能摸！', mark: '!' };
    }
    pats = [...pats.filter(t => now - t < PATIENCE), now];
    const n = pats.length;
    if (n === 1) return { clip: random() < 0.5 ? 'blink' : 'bunt', mark: '♥' };
    if (n === 2) return { clip: random() < 0.55 ? 'knead' : 'bunt', mark: '♥' };
    if (n === 3) return { clip: 'swish', label: '尾巴甩起來了，先別摸', mark: '…' };
    pats = []; sulkUntil = now + SULK;
    return { clip: 'swat', label: '摸太多了！', mark: '!' };
  };
}
const FEATHER = '<path stroke="#8a6a4a" stroke-width="1.4" d="M3 22 14 8"/><path fill="#ff8fb6" d="M14 8c1-4 5-6 8-6-1 3-2 7-6 8Z"/><path fill="#ffd36e" d="M13 9c-3-1-6 0-8 2 3 1 6 1 8-2Z"/>';
const BIRD = '<path fill="#6aa9ff" d="M3 13c3-4 7-5 10-3l3-3 1 4c2 0 4 1 5 3-4 0-6 3-11 3-4 0-6-2-8-4Z"/><path fill="#ffd36e" d="m22 14 2 1-2 1Z"/><circle cx="18" cy="13" r=".9" fill="#14202c"/>';
export const CAT = {
  id: 'cat', name: '貓咪', base: './assets/cat/',
  moods: {
    idle1: '點我，陪我玩', idle2: '東張西望', groom: '洗臉', lick: '舔舔嘴',
    yawn: '打哈欠', stretch: '伸懶腰', loaf: '揣手手',
    blink: '慢慢眨眼，喜歡你', bunt: '蹭蹭你', knead: '踩奶中', swish: '甩尾巴',
    swat: '揮爪！把東西撥下去', pounce: '撲！', chatter: '窗外有鳥', trill: '尾巴翹高高，打招呼', roll: '翻肚',
    walkout: '走掉了', return: '晃進來了', charge: '衝過來！', climb: '從下面爬上來了', hop: '跳一下！',
  },
  // 圖示（沿用柴犬頁的按鈕）→ 貓的動作
  map: {
    fun2: 'stretch', fun1: 'groom', beg: 'knead', anger2: 'swish', joy2: 'trill', anger1: 'swat',
    sorrow2: 'loaf', hype1: 'pounce', idle2: 'idle2', dash: 'charge', howl: 'chatter',
    sorrow1: 'blink', meh2: 'roll', meh1: 'bunt',
  },
  toys: {
    love: ['慢眨眼', 'blink', '對你慢慢眨眼'],
    snack: ['零食', 'lick', '好吃，舔舔嘴'],
    ball: ['逗貓棒', 'pounce', '盯… 扭屁股… 撲！', FEATHER],
    moon: ['哄睡', 'loaf', '晚安，揣手手'],
    walk: ['看窗外', 'chatter', '有鳥！喀喀喀', BIRD],
  },
  rest: 'loaf', loopRest: 'sleep', symmetricRest: false,
  restLabels: { sleep: '睡著了', doze: '好睏…' },
  calm: 'idle1', wakeTo: 'idle2', tap5: 'swat',
  sustained: new Set(),
  deepSleep: true,
  noteUser: () => noteCatUser(),
  // 打開時常常不在（白天 55%、夜裡 30%）；離開後 15–60 秒自己回來；叫牠只有 25% 會來，零食和玩具比較有用。
  startAway: (now = new Date(), random = Math.random) => {
    const h = now.getHours();
    return random() < (h < 6 || h >= 23 ? 0.3 : 0.55);
  },
  awayFor: (random = Math.random) => 15000 + random() * 45000,
  // 叫出來時：前爪先從 Dock 上緣伸出來，再整隻爬上來（climb）；自己回來時一半走進來、一半爬上來。
  enter: 'climb',
  backClip: (random = Math.random) => random() < 0.5 ? 'climb' : 'return',
  answersCall: (random = Math.random) => random() < 0.25,
  awayLabel: '貓咪不在…晚點會自己晃回來',
  petting: createCatPetting(),
  greet: (now = new Date(), random = Math.random) => {
    const h = now.getHours();
    return h >= 6 && h < 23 && random() < 0.5 ? 'trill' : null;
  },
  idle: (history, now, random) => chooseCatIdle(history, now, random),
  restSteps: catRest,
};
