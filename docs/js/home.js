// 桌面那一頁（使用者給的 HarmonyOS 桌面截圖，2026-12-14「追加一個這個 UI 的畫面」）。
// 鎖定畫面往上滑 → 桌面；桌面往下滑（或點圓點左邊的鎖）→ 回鎖定畫面。兩頁後面都是同一張會動的 3D 桌布。
// 版面照截圖量的（927×2000，單位 u = 畫面寬 / 927）；玻璃在 homeglass.js（WebGL），字和圖示是一般的 DOM。
// 圖示全部自己畫（homeicons.js），每一個都真的有用；不放任何現成 App 的標誌。
import { HomeGlass } from './homeglass.js?v=my0y97br';
import { ICONS, GLYPH, weatherGlyph } from './homeicons.js?v=my0y97br';
import { RingDog } from './shiba.js?v=my0y97br';
import { HOME_STYLES, styleButtons, markStyle } from './glasspresets.js?v=my0y97br';

// 兩個時鐘可以選的城市：[名稱, 時區, 緯度, 經度]
const CITIES = [
  ['台北', 'Asia/Taipei', 25.04, 121.56], ['高雄', 'Asia/Taipei', 22.63, 120.30], ['上海', 'Asia/Shanghai', 31.23, 121.47], ['北京', 'Asia/Shanghai', 39.90, 116.40],
  ['深圳', 'Asia/Shanghai', 22.54, 114.06], ['香港', 'Asia/Hong_Kong', 22.32, 114.17], ['東京', 'Asia/Tokyo', 35.68, 139.69], ['大阪', 'Asia/Tokyo', 34.69, 135.50],
  ['橫濱', 'Asia/Tokyo', 35.44, 139.64], ['首爾', 'Asia/Seoul', 37.57, 126.98], ['新加坡', 'Asia/Singapore', 1.35, 103.82], ['曼谷', 'Asia/Bangkok', 13.76, 100.50],
  ['杜拜', 'Asia/Dubai', 25.20, 55.27], ['伊斯坦堡', 'Europe/Istanbul', 41.01, 28.98], ['巴黎', 'Europe/Paris', 48.86, 2.35], ['柏林', 'Europe/Berlin', 52.52, 13.41],
  ['倫敦', 'Europe/London', 51.51, -0.13], ['紐約', 'America/New_York', 40.71, -74.01], ['芝加哥', 'America/Chicago', 41.88, -87.63], ['洛杉磯', 'America/Los_Angeles', 34.05, -118.24],
  ['溫哥華', 'America/Vancouver', 49.28, -123.12], ['雪梨', 'Australia/Sydney', -33.87, 151.21], ['奧克蘭', 'Pacific/Auckland', -36.85, 174.76], ['檀香山', 'Pacific/Honolulu', 21.31, -157.86],
];
const ls = { get(k, d) { try { const v = localStorage.getItem('wall.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('wall.' + k, JSON.stringify(v)); } catch (e) { /* 私密模式 */ } } };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const two = (n) => String(n).padStart(2, '0');
const pic = (c) => c.user ? c.thumb : c.dir + '/card.webp';                 // 沒有時鐘的方形圖（tools/build_cards.py）
const WEEK = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

// 桌面玻璃的滑桿（1 = 照參考圖）
const GSET = [['blur', '模糊', 0.2, 2.5, 0.05], ['white', '白霧', 0, 3, 0.05], ['bend', '邊緣折射', 0, 2.5, 0.05], ['rim', '亮邊', 0, 1.6, 0.05], ['lift', '數字亮度', 0, 2.5, 0.05]];
// 資料夾裡的七個（最後一個是圓形照片）
const FOLDER = [['glass', '時鐘的玻璃設定'], ['add', '用自己的照片'], ['shuffle', '隨機換一張'], ['layers', '拆開圖層'], ['eyes', '看的角度重新置中'], ['city', '選城市'], ['view', '只看桌布']];

export class Home {
  // act：main.js 給的動作（換桌布、開選單…）
  constructor({ phone, renderer, scenes, act, lunarText, mobile }) {
    Object.assign(this, { phone, scenes, act, lunarText, mobile });
    this.p = 0; this.v = 0; this.to = 0; this.held = false;        // 0 = 鎖定畫面、1 = 桌面
    this.glass = new HomeGlass(renderer);
    Object.assign(this.glass.set, ls.get('homeglass', {}));
    for (const [n, o] of [['dock', { white: 0.1 }], ['folder', { white: 0.1 }], ['steps', { white: 0.66, rim: 1.3, bend: 28 }]]) this.glass.panel(n, o);
    this.frozen = null; this.card = 1; this.cardT = 0; this.hidden = false; this.seen = false; this.ready = false;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone, here = CITIES.find((c) => c[1] === tz) || CITIES[6];
    const saved = ls.get('cities', null);
    this.city = [0, 1].map((i) => CITIES.find((c) => saved && c[0] === saved[i]) || (i ? here : CITIES.find((c) => c[0] === (here[1] === 'Asia/Shanghai' ? '東京' : '上海'))));
    this.wx = [null, null];
    this.build();
    this.steps();
    this.ready = this.glass.loadDigits().then(() => { this.glass.clock(0); this.glass.clock(1); this.ok = true; if (this.w) this.layout(this.w, this.h, this.framed); this.tickTime(true); });
  }

  build() {
    const el = this.el = document.createElement('div'); el.id = 'home'; el.setAttribute('aria-hidden', 'true');
    const app = (id, name) => `<button type="button" class="app" data-do="${id}" aria-label="${name}">${ICONS[id] || ''}</button>`;
    el.innerHTML = `
    <div id="sbar"><b id="sbT"></b><span class="sbR">
      <svg viewBox="0 0 38 30" style="width:calc(var(--u)*38)"><rect x="11.500" y="2" width="15" height="26" rx="3.500" fill="none" stroke="#fff" stroke-width="3"/><path d="M6.500 8V22M31.500 8V22M2 11.500V18.500M36 11.500V18.500" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/></svg>
      <i class="gl" style="width:calc(var(--u)*34)">${GLYPH.moon}</i>
      <svg viewBox="0 0 60 30" style="width:calc(var(--u)*58)"><text x="0" y="12" font-size="15" font-weight="700" fill="#fff" id="sbNet">4G</text><path d="M22 27.500V24M30 27.500V19.500M38 27.500V14.500M46 27.500V9M54 27.500V3" stroke="#fff" stroke-width="4.400" stroke-linecap="round"/></svg>
      <span id="sbBat"><i></i><em></em></span></span></div>
    <div class="hg" id="hTop">${[0, 1].map((i) => `<button type="button" class="city" data-city="${i}" style="left:calc(var(--u)*${i ? 480 : 87})">
      <span class="pl"><i class="gl">${i ? GLYPH.pin : GLYPH.home}</i><b></b></span><span class="dt"></span><span class="lu"></span><span class="wx"><i class="gl"></i><b></b></span></button>`).join('')}</div>
    <div class="hg" id="hMid">
      <div id="stack"><i class="under"></i><button type="button" id="card" class="card" data-do="card"><img alt=""><span class="shade"></span><span class="ct">立體桌布</span><span class="cb">${GLYPH.swap}</span><b></b><em></em></button></div>
      <span class="lb" style="left:calc(var(--u)*243);top:calc(var(--u)*414)">建議 | 換桌布</span>
      <button type="button" id="steps" data-do="steps"><b>0</b><em>步</em><i>${GLYPH.walk}</i></button>
      <span class="lb" style="left:calc(var(--u)*684);top:calc(var(--u)*176)">運動健康</span>
      <div id="folder">${FOLDER.map(([k, n]) => k === 'view' ? `<button type="button" class="app av" data-do="view" aria-label="${n}" title="${n}"><img alt=""></button>` : app(k, n).replace('<button', `<button title="${n}"`)).join('')}</div>
      <span class="lb" style="left:calc(var(--u)*684);top:calc(var(--u)*649)">工具</span>
      <div class="big" style="left:calc(var(--u)*64)">${app('settings', '設定')}<span class="lb">設定</span></div>
      <div class="big" style="left:calc(var(--u)*285)">${app('gallery', '圖庫')}<span class="lb">圖庫</span></div>
    </div>
    <div class="hg" id="hBot"><div id="dots"></div>
      <div id="dock">${[['phone', '電話'], ['message', '訊息'], ['ring', '柴犬'], ['share', '分享這張桌布'], ['camera', '拍一張當桌布']].map(([k, n]) => app(k, n)).join('')}</div></div>`;
    this.phone.insertBefore(el, document.getElementById('sceneName'));
    this.$ = (s) => el.querySelector(s);
    this.dog = new RingDog(this.$('#dock [data-do="ring"]'), ICONS.ring);
    this.ringPets(this.$('#dock [data-do="ring"]'));
    this.toastEl = Object.assign(document.createElement('div'), { id: 'hToast' }); this.phone.appendChild(this.toastEl);
    this.hint = Object.assign(document.createElement('div'), { id: 'hHint', innerHTML: '<i></i>上滑進桌面' }); this.phone.appendChild(this.hint);
    // 選城市／桌面設定：同一張從下面滑上來的玻璃面板（樣式跟玻璃設定一樣）
    const sh = this.sheet = document.createElement('div'); sh.id = 'homeSheet';
    sh.innerHTML = '<div class="gsheet"></div>'; this.phone.appendChild(sh);
    sh.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.target === sh) this.closeSheet(); });
    sh.addEventListener('input', (e) => {
      const k = e.target.dataset.k; if (!k) return;
      this.glass.set[k] = +e.target.value; e.target.nextElementSibling.textContent = (+e.target.value).toFixed(2);
      markStyle(sh, HOME_STYLES, this.glass.set); ls.set('homeglass', this.glass.set);
    });
    sh.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.side) this.openCity(+b.dataset.side);
      else if (b.dataset.name) { this.city[this.side] = CITIES.find((c) => c[0] === b.dataset.name); ls.set('cities', this.city.map((c) => c[0])); this.wx[this.side] = null; this.tickTime(true); this.weather(this.side); this.openCity(this.side); }
      else if (b.dataset.style || b.dataset.act === 'reset') {
        Object.assign(this.glass.set, HOME_STYLES[b.dataset.style || '液態玻璃']);
        ls.set('homeglass', this.glass.set); this.openSettings();
      }
      else if (b.dataset.act === 'lockglass') { this.closeSheet(); this.act.lockGlass(); }
      else this.closeSheet();
    });
    el.addEventListener('click', (e) => {
      if (this.hidden) { this.setHidden(false); return; }
      const b = e.target.closest('[data-do],[data-city],[data-page]'); if (!b || this.p < 0.6) return;
      if (b.dataset.city) return this.openCity(+b.dataset.city);
      if (b.dataset.page) return b.dataset.page === 'lock' ? this.go(0) : this.act.scene(+b.dataset.page);
      this.run(b.dataset.do, b);
    });
  }

  // 長按圓環 → 上面冒出一隻貓 → 往上推就進貓咪互動頁（放開沒推夠就縮回去；點一下還是柴犬）
  ringPets(btn) {
    // 圓環裡可以是柴犬或貓：長按切換、雙擊讓圓環裡那一隻走進桌面、按住直接拖可以移動圓環。
    const cat = Object.assign(document.createElement('span'), { className: 'dCat' });
    cat.innerHTML = '<canvas width="240" height="240"></canvas>';
    btn.appendChild(cat);
    // 圓環裡的貓跟柴犬一樣是即時動畫：播 idle1（左原色右透明度），每格合成到小畫布。
    // 大小：坐著的貓約是站著柴犬的 0.75 倍高（見 CSS 的 .dCat）。
    const cv = cat.querySelector('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    const vid = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'none' });
    const work = Object.assign(document.createElement('canvas'), { width: 240, height: 480 }), wx = work.getContext('2d', { willReadFrequently: true });
    // 取景：貓坐在 448×960 畫面中央，腳在 y=771（tools/build_cat.py 的 FLOOR）；方框比身高大一點。
    const CROP = { x: 39, y: 413, s: 370 };            // 貓高 310（tools/build_cat.py 的 HEIGHT），佔方框 0.84
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (vid.readyState < 2 || document.hidden) return;
      wx.drawImage(vid, CROP.x, CROP.y, CROP.s, CROP.s, 0, 0, 240, 240);
      wx.drawImage(vid, CROP.x + 448, CROP.y, CROP.s, CROP.s, 0, 240, 240, 240);
      const c = wx.getImageData(0, 0, 240, 240), a = wx.getImageData(0, 240, 240, 240).data;
      for (let i = 3; i < c.data.length; i += 4) c.data[i] = a[i - 1];
      cx.putImageData(c, 0, 0);
    };
    const live = (on) => {
      cancelAnimationFrame(raf);
      if (on) { if (!vid.src) vid.src = './assets/cat/idle1.mp4' + new URL(import.meta.url).search; vid.play().catch(() => {}); raf = requestAnimationFrame(draw); }
      else vid.pause();
    };
    this.ringPet = ls.get('ringPet', 'shiba') === 'cat' ? 'cat' : 'shiba';
    const showPet = (pop) => {
      const isCat = this.ringPet === 'cat';
      btn.classList.toggle('isCat', isCat);
      btn.setAttribute('aria-label', (isCat ? '貓咪' : '柴犬') + '：雙擊叫牠出來，長按換成' + (isCat ? '柴犬' : '貓咪'));
      live(isCat);
      if (pop) { btn.classList.remove('swap'); void btn.offsetWidth; btn.classList.add('swap'); }
    };
    showPet(false);
    let st = null;
    // 像鴻蒙的懸浮導航球：按住直接拖就能把圓環拖出 Dock，放開吸到左右邊緣；拖回 Dock 就歸位。
    // 位置用 --u（桌面設計單位）存，換手機尺寸也對得上；只放在下半部，膠囊才有空間往上長。
    const dock = this.$('#dock');
    const unit = () => dock.offsetWidth / 844 || 1;
    let pos = ls.get('ringPos', null);                      // 相對 Dock 原位的位移（u）
    const place = (x, y, snap) => {
      btn.style.transition = snap ? 'translate .42s cubic-bezier(.2, 1.3, .35, 1)' : 'none';
      btn.style.translate = x || y ? `calc(var(--u) * ${x}) calc(var(--u) * ${y})` : '';
      btn.classList.toggle('floating', !!(x || y));
    };
    const settle = (x, y) => {                              // 放開：回 Dock 或吸邊
      const u = unit(), r = btn.getBoundingClientRect(), d = dock.getBoundingClientRect(), p = this.phone.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cy > d.top - r.height * .25 && cy < d.bottom && cx > d.left && cx < d.right) { pos = null; ls.set('ringPos', null); place(0, 0, true); return; }
      const m = p.width * .035 + r.width / 2;
      const tx = cx - p.left < p.width / 2 ? p.left + m : p.right - m;
      const ty = Math.min(d.top - r.height * .7, Math.max(p.top + p.height * .45, cy));
      pos = { x: x + (tx - cx) / u, y: y + (ty - cy) / u };
      ls.set('ringPos', pos); place(pos.x, pos.y, true);
    };
    if (pos) requestAnimationFrame(() => { place(pos.x, pos.y, false); settle(pos.x, pos.y); });
    addEventListener('resize', () => { if (pos) settle(pos.x, pos.y); });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || this.p < 0.6 || this.hidden) return;
      e.stopPropagation();                                   // 不要再觸發桌面的長按選單／滑回鎖定畫面
      st = { id: e.pointerId, y: e.clientY, x: e.clientX, on: false };
      st.timer = setTimeout(() => {                          // 長按：柴犬 ↔ 貓
        if (!st) return;
        st.on = true; this.eat = performance.now();
        this.ringPet = this.ringPet === 'cat' ? 'shiba' : 'cat';
        ls.set('ringPet', this.ringPet);
        showPet(true);
        this.toast?.(this.ringPet === 'cat' ? '換成貓咪，雙擊叫牠出來' : '換成柴犬，雙擊叫牠出來');
        navigator.vibrate?.(12);
      }, 480);
    });
    btn.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id || st.on) return;
      const dy = st.y - e.clientY;
      if (!st.drag && Math.hypot(e.clientX - st.x, dy) > 10) {   // 長按前就動了 → 拖著走
        clearTimeout(st.timer); st.drag = true; st.from = pos || { x: 0, y: 0 };
        try { btn.setPointerCapture(st.id); } catch (err) { /* 合成事件 */ }
        btn.classList.add('dragging');
      }
      if (st.drag) {
        e.stopPropagation();
        const k = this.phone.getBoundingClientRect().width / this.phone.offsetWidth || 1, u = unit() * k;
        st.now = { x: st.from.x + (e.clientX - st.x) / u, y: st.from.y - dy / u };
        place(st.now.x, st.now.y, false);
      }
    });
    const finish = (e) => {
      if (!st || e.pointerId !== st.id) return;
      clearTimeout(st.timer);
      if (st.drag) {
        const now = st.now || st.from; st = null;
        e.stopPropagation(); this.eat = performance.now(); btn.classList.remove('dragging');
        settle(now.x, now.y); return;
      }
      if (st.on) { e.stopPropagation(); this.eat = performance.now(); }
      st = null;
    };
    btn.addEventListener('pointerup', finish); btn.addEventListener('pointercancel', finish);
  }

  // 單擊只讓圓環彈一下；300 ms 內再點一次（雙擊），圓環裡那一隻就走進桌面。
  ringTap(b) {
    const now = performance.now();
    if (now - (this.eat || 0) < 450) return;               // 剛長按切換或剛拖完
    if (now - (this.ringAt || 0) < 320) {
      this.ringAt = 0;
      if (this.ringPet === 'cat') this.act.playCat?.(); else this.act.playDog();
      return;
    }
    this.ringAt = now;
    b.classList.remove('swap'); void b.offsetWidth; b.classList.add('swap');
  }

  run(id, b) {
    const a = this.act;
    if (id === 'settings') this.openSettings();
    else if (id === 'gallery') a.picker();
    else if (id === 'card') { a.scene(this.card); }
    else if (id === 'steps') this.askMotion();
    else if (id === 'glass') a.lockGlass();
    else if (id === 'add') a.upload(false);
    else if (id === 'camera') a.upload(true);
    else if (id === 'shuffle') { const n = this.scenes.length; if (n > 1) a.scene((this.idx + 1 + Math.floor(Math.random() * (n - 1))) % n); }
    else if (id === 'layers') { const on = a.split(); this.toast(on ? '拆開圖層了，再按一次合起來' : '合起來了'); }
    else if (id === 'eyes') this.toast(a.recenter());
    else if (id === 'city') this.openCity(this.side || 0);
    else if (id === 'view') { this.setHidden(true); this.toast('點一下畫面回桌面'); }
    else if (id === 'ring') this.ringTap(b);
    else if (id === 'share') this.share();
    else if (id === 'phone' || id === 'message') { if (this.mobile) location.href = id === 'phone' ? 'tel:' : 'sms:'; else this.toast(id === 'phone' ? '在手機上按會打開電話' : '在手機上按會打開訊息'); }
  }
  async share() {
    const url = location.origin + location.pathname + '#' + this.scenes[this.idx].id, title = '立體桌布 · ' + this.scenes[this.idx].title;
    if (this.scenes[this.idx].user) return this.toast('自己的照片只存在這支手機，沒有連結可以分享');
    try { if (navigator.share && this.mobile) await navigator.share({ title, url }); else { await navigator.clipboard.writeText(url); this.toast('連結複製好了'); } } catch (e) { if (e.name !== 'AbortError') this.toast(url); }
  }
  toast(s) { const t = this.toastEl; t.textContent = s; t.classList.add('show'); clearTimeout(this.tt); this.tt = setTimeout(() => t.classList.remove('show'), 2200); }
  setHidden(v) { this.hidden = v; this.el.classList.toggle('bare', v); this.dirty = true; }

  // ---------------------------------------------------------------- 面板
  openCity(i) {
    this.side = i;
    this.sheet.firstChild.innerHTML = `<div class="gtitle">${i ? '右邊' : '左邊'}的時鐘<span>時間跟天氣都照這個城市</span></div>
      <div class="seg"><button type="button" data-side="0" class="${i ? '' : 'on'}">左邊 · ${this.city[0][0]}</button><button type="button" data-side="1" class="${i ? 'on' : ''}">右邊 · ${this.city[1][0]}</button></div>
      <div class="cgrid">${CITIES.map((c) => `<button type="button" data-name="${c[0]}" class="${c === this.city[i] ? 'on' : ''}">${c[0]}</button>`).join('')}</div>
      <div class="gbtns"><button type="button" class="pri" data-act="done">完成</button></div>`;
    this.sheet.classList.add('open');
  }
  openSettings() {
    const g = this.glass.set;
    this.sheet.firstChild.innerHTML = `<div class="gtitle">桌面玻璃<span>Dock、資料夾、時鐘</span></div>
      ${styleButtons(HOME_STYLES)}
      ${GSET.map(([k, n, lo, hi, st]) => `<label class="grow"><span>${n}</span><input type="range" data-k="${k}" min="${lo}" max="${hi}" step="${st}" value="${g[k]}"><b>${(+g[k]).toFixed(2)}</b></label>`).join('')}
      <div class="seg"><button type="button" data-side="0">左邊 · ${this.city[0][0]}</button><button type="button" data-side="1">右邊 · ${this.city[1][0]}</button><button type="button" data-act="lockglass">鎖定畫面的玻璃</button></div>
      <div class="gbtns"><button type="button" data-act="reset">重設（照參考圖）</button><button type="button" class="pri" data-act="done">完成</button></div>`;
    markStyle(this.sheet, HOME_STYLES, g);
    this.sheet.classList.add('open');
  }
  closeSheet() { this.sheet.classList.remove('open'); }

  // ---------------------------------------------------------------- 版面：上面一組靠上、中間一組、下面一組靠下
  layout(w, h, framed, dockGap=this.dockGap) {
    this.dockGap=dockGap;
    this.w = w; this.h = h; this.framed = framed;
    const k = this.k = Math.min(w / 927, h / 1560), H = h / k, E = H - 2000, x0 = (w - 927 * k) / 2;
    const full = framed || matchMedia('(display-mode: fullscreen)').matches || !!document.fullscreenElement;
    const top = 215 + (E > 0 ? E * 0.3 : Math.max(E * 0.42, -150)), bot = (h - dockGap) / k - 288.5;
    const mid = Math.max(E > 0 ? 891 + E * 0.8 : 891 + E * 0.96, top + 335);
    this.el.classList.toggle('nosb', !full);
    const st = this.el.style; st.setProperty('--u', k + 'px'); st.setProperty('--x', x0 + 'px');
    this.$('#hTop').style.top = top * k + 'px'; this.$('#hMid').style.top = mid * k + 'px'; this.$('#hBot').style.top = bot * k + 'px';
    const G = this.glass; G.resize(w, h, k);
    const put = (n, x, y, ww, hh, r) => G.place(n, x0 + x * k, y * k, ww * k, hh * k, r);
    put('steps', 498, mid + 15, 372.5, 136, 58); put('folder', 498, mid + 252.5, 372.5, 372, 66); put('dock', 41, bot + 106, 844.5, 182.5, 74);
    if (this.ok) { G.placeClock(0, x0 + 267.5 * k, (top + 103.5) * k); G.placeClock(1, x0 + 660 * k, (top + 103.5) * k); }
    this.dirty = true;
  }

  // ---------------------------------------------------------------- 時間、天氣
  local(i, d = new Date()) { return this.frozen && this.frozen[i] instanceof Date ? this.frozen[i] : new Date(d.toLocaleString('en-US', { timeZone: this.city[i][1] })); }
  tickTime(force) {
    const now = new Date(), m = now.getMinutes(); if (!force && m === this.min) return; this.min = m;
    this.el.querySelectorAll('.city').forEach((c, i) => {
      const d = this.local(i), t = `${two(d.getHours())}:${two(d.getMinutes())}`, q = (s) => c.querySelector(s), w = this.wx[i];
      if (this.ok) this.glass.setText(i, t);
      q('.pl b').textContent = this.city[i][0]; q('.dt').textContent = `${d.getMonth() + 1}月${d.getDate()}日${WEEK[d.getDay()]}`; q('.lu').textContent = this.lunarText(d);
      q('.wx i').innerHTML = w ? GLYPH[weatherGlyph(w.code, w.day)] : GLYPH.cloud; q('.wx b').textContent = w ? Math.round(w.t) + '°' : '--°';
      c.setAttribute('aria-label', `${this.city[i][0]} ${t}，換城市`);
    });
    const d = this.frozen ? this.local(1) : now; this.$('#sbT').textContent = `${two(d.getHours())}:${two(d.getMinutes())}`;
    if (this.seen) for (const i of [0, 1]) this.weather(i);
  }
  // Open-Meteo（免金鑰）：只送出城市的經緯度；30 分鐘內用上次的
  async weather(i) {
    const c = this.city[i], key = 'wx.' + c[0], old = ls.get(key, null);
    if (old && Date.now() - old.at < 18e5) { if (!this.wx[i] || this.wx[i].at !== old.at) { this.wx[i] = old; this.tickTime(true); } return; }
    if (this.busy === (this.busy |= 1 << i)) return;
    try {
      const j = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${c[2]}&longitude=${c[3]}&current=temperature_2m,weather_code,is_day`)).json();
      const w = { t: j.current.temperature_2m, code: j.current.weather_code, day: j.current.is_day, at: Date.now() };
      ls.set(key, w); if (this.city[i] === c) { this.wx[i] = w; this.tickTime(true); }
    } catch (e) { /* 沒有網路：--° */ }
    this.busy &= ~(1 << i);
  }

  // ---------------------------------------------------------------- 步數：開著的時候用加速度計數（網頁拿不到手機的健康資料）
  steps() {
    const day = () => new Date().toDateString(), s = ls.get('steps', null);
    this.st = s && s.day === day() ? s : { day: day(), n: 0 };
    const show = () => { this.$('#steps b').textContent = this.st.n; }; show();
    let lp = 9.8, hi = false, last = 0, run = 0;
    addEventListener('devicemotion', (e) => {
      const a = e.accelerationIncludingGravity; if (!a || a.x == null) return; this.motion = true;
      const m = Math.hypot(a.x, a.y, a.z), now = performance.now(); lp += (m - lp) * 0.05; const d = m - lp;
      if (!hi && d > 1.3 && now - last > 280) {
        run = now - last < 1300 ? run + 1 : 1; last = now; hi = true;                  // 連續走 4 步以上才開始算（拿起手機那一下不算）
        if (run >= 4) { if (this.st.day !== day()) this.st = { day: day(), n: 0 }; this.st.n += run === 4 ? 4 : 1; show(); if (this.st.n % 5 === 0) ls.set('steps', this.st); }
      } else if (hi && d < 0.4) hi = false;
    });
    addEventListener('pagehide', () => ls.set('steps', this.st));
  }
  async askMotion() {
    if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission && !this.motion) { try { await DeviceMotionEvent.requestPermission(); } catch (e) { /* 不給也沒關係 */ } }
    this.toast(this.mobile ? '開著這一頁走路才會算，每天從 0 開始' : '在手機上打開，走路時會算步數');
  }
  battery() {
    const b = this.$('#sbBat'), set = (v) => { b.querySelector('em').textContent = v == null ? '' : Math.round(v * 100); b.querySelector('i').style.width = (v == null ? 100 : Math.max(8, v * 100)) + '%'; };
    set(null);
    if (navigator.getBattery) navigator.getBattery().then((x) => { const f = () => set(x.level); f(); x.addEventListener('levelchange', f); }).catch(() => {});
    const n = navigator.connection && navigator.connection.effectiveType; if (n) this.$('#sbNet').textContent = n.toUpperCase().replace('SLOW-', '');
  }

  // ---------------------------------------------------------------- 桌布換了／建議卡片
  sceneChanged(idx) {
    this.idx = idx; const n = this.scenes.length;
    const pitch = Math.min(33, 360 / Math.max(1, n));
    this.$('#dots').innerHTML = `<button type="button" data-page="lock" aria-label="回鎖定畫面" class="lk">${GLYPH.lock}</button>` + this.scenes.map((c, i) => `<button type="button" data-page="${i}" aria-label="${c.title}" class="${i === idx ? 'on' : ''}" style="width:calc(var(--u)*${(i === idx ? pitch + 14 : pitch).toFixed(1)})"><i></i></button>`).join('');
    this.$('.av img').src = pic(this.scenes[idx]);
    const badge = (id, v) => { const b = this.$(`#folder [data-do="${id}"]`); b.querySelector('.bd')?.remove(); if (v) b.insertAdjacentHTML('beforeend', `<span class="bd">${v}</span>`); };
    badge('layers', this.act.layers()); badge('add', this.scenes.filter((c) => c.user).length);
    this.setCard((idx + 1) % n, false);
  }
  setCard(i, anim = true) {
    const n = this.scenes.length; i = (i + n) % n; if (i === this.idx && n > 1) i = (i + 1) % n;
    this.card = i; this.cardT = performance.now(); const c = this.scenes[i], el = this.$('#card');
    const put = () => { el.querySelector('img').src = pic(c); el.querySelector('b').textContent = c.title; el.querySelector('em').textContent = c.sub.split('・').reduce((q, x) => (q + '・' + x).length <= 11 ? q + '・' + x : q); el.setAttribute('aria-label', '換成' + c.title); };
    const next = this.scenes[(i + 1) % n === this.idx ? (i + 2) % n : (i + 1) % n]; new Image().src = pic(next);        // 先載好下一張
    if (!anim) { put(); return; }
// 上面那張往上飛走，下一張已經在底下
    this.$('#stack .fly')?.remove(); const fly = el.cloneNode(true); fly.removeAttribute('id'); fly.removeAttribute('data-do'); fly.className = 'card fly'; fly.tabIndex = -1; fly.setAttribute('aria-hidden', 'true');
    put(); el.after(fly); void fly.offsetWidth; fly.classList.add('go'); setTimeout(() => fly.remove(), 420);
  }

  // ---------------------------------------------------------------- 鎖定 ↔ 桌面
  get on() { return this.to === 1; }
  go(v, fast) { this.to = v; this.held = false; if (fast) { this.p = v; this.v = 0; } if (!v) { this.closeSheet(); this.setHidden(false); } else ls.set('hometip', 1); this.dirty = true; this.act.moved?.(v); }
  hold(p) { this.held = true; this.p = clamp(p, 0, 1); this.v = 0; this.dirty = true; }
  release(vel) { this.go(vel != null ? vel : (this.to ? (this.p < 0.75 ? 0 : 1) : (this.p > 0.25 ? 1 : 0))); }
  tick(dt, now, ex = 0, ey = 0) {
    if (!this.held && (Math.abs(this.p - this.to) > 5e-4 || Math.abs(this.v) > 1e-3)) {
      const W = 15, n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) { this.v += (W * W * (this.to - this.p) - 2 * W * this.v) * h; this.p += this.v * h; }
      if (Math.abs(this.p - this.to) < 1e-3 && Math.abs(this.v) < 0.02) { this.p = this.to; this.v = 0; }
      this.p = clamp(this.p, 0, 1); this.dirty = true;
    }
    if (this.tip > 0 && (this.tip -= dt) <= 0) this.dirty = true;
    this.a = smooth(0.34, 0.96, this.p); this.s = 1.12 - 0.12 * smooth(0.1, 1, this.p);
    if (this.dirty) {
      this.dirty = false; const st = this.el.style;
      st.opacity = this.a; st.transform = `scale(${this.s.toFixed(4)})`; st.visibility = this.a > 0.004 ? 'visible' : 'hidden';
      this.el.classList.toggle('live', this.p > 0.6); this.el.setAttribute('aria-hidden', this.p > 0.6 ? 'false' : 'true');
      this.hint.classList.toggle('show', this.tip > 0 && this.p < 0.05);
    }
    if (this.p > 0.5 && !this.seen) { this.seen = true; this.battery(); this.weather(0); this.weather(1); }
    if (this.p === 1 && !this.hidden && !document.hidden && now - this.cardT > 7000 && this.scenes.length > 2) this.setCard(this.card + 1);
    this.dog.tick(dt, this.p > 0.4 && !this.hidden && !document.hidden, clamp(ex, -1, 1), clamp(ey, -1, 1));
    this.tickTime();
    return this.p;
  }
  // 玻璃那一層要不要畫
  get drawing() { return this.ok && this.a > 0.004 && !this.hidden; }
  showTip() { if (ls.get('hometip', 0)) return; this.tip = 7; this.dirty = true; }      // 第一次來：提示 7 秒（真的看得到的時間）
}
