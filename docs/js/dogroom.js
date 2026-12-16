import { createDust } from './petdust.js?v=mxphgabp';
import { createPetLens } from './petlens.js?v=mxphgabp';
import { setupGlass } from './petglass.js?v=mxphgabp';
import { apps, dock, setAppTime } from './peticons.js?v=mxphgabp';
import { iconMotion } from './petmotion.js?v=mxphgabp';
// 直式原片只在進入互動頁時載入。桌面的透明圖集保留原本的播放位置。
const choices = {
  joy2: '開心', meh1: '轉身', anger2: '鬧脾氣',
  fun1: '揮手', beg: '拜託', howl: '長嚎', fun2: '伸懶腰', sorrow1: '趴下', meh2: '哈欠',
  idle2: '聞一聞', sorrow2: '垂耳',
};
const moods = { ...choices, hype1: '跳躍', idle1: '點我，陪我玩', anger1: '齜牙' };
const idle = ['idle1','idle2','fun2','sorrow1','meh2','joy2','fun1','beg','howl'];
const toys = {
  love: ['摸摸', 'joy2', '好開心！', '<path fill="#ff777c" d="M12 21S2 15 2 8a5.4 5.4 0 0 1 10-2.7A5.4 5.4 0 0 1 22 8c0 7-10 13-10 13Z"/>'],
  snack: ['零食', 'bite', '我也想吃！'],
  ball: ['玩球', 'hype1', '來玩球！', '<circle fill="#9cd888" cx="12" cy="12" r="10"/><path stroke="white" d="M4 6Q15 9 8 21M16 3Q9 15 20 18"/>'],
  moon: ['哄睡', 'sorrow1', '晚安，休息一下', '<path fill="#b6a5ff" d="M20 16A10 10 0 0 1 8 3a10 10 0 1 0 12 13Z"/><path fill="#ffd979" d="m17 2 1.3 3.7L22 7l-3.7 1.3L17 12l-1.3-3.7L12 7l3.7-1.3Z"/>'],
  walk: ['走出去', 'walkout', '出門散步囉'],
};
const base = './assets/play/', version = new URL(import.meta.url).search;
export function createDogRoom(phone, onChange, toggleFace) {
  const panel = document.createElement('dialog');
  panel.id = 'dogRoom';
  panel.setAttribute('aria-label', '柴犬互動頁');
  panel.innerHTML = `
    <button class="playField" aria-label="摸摸柴犬，隨機互動">
      <video hidden muted playsinline disablepictureinpicture></video>
      <span class="petGround" aria-hidden="true"></span>
      <canvas class="petMovie" width="448" height="960"></canvas>
      <span class="petHeart" aria-hidden="true">♥</span>
    </button>
    <header><button class="petFace" aria-label="開啟臉部追蹤">臉部追蹤</button><small aria-live="polite"></small><time></time></header>
    <footer>
      ${['petBack','petView','petPause','petWall'].map((cls,i) =>
        `<button class="${cls}" aria-label="${['返回桌面','隱藏圖示','暫停動畫','切換漸層背景'][i]}" ${i===0?'autofocus':''}>${dock[i]}<span>${['桌面','隱藏','暫停','底色'][i]}</span></button>`).join('')}
    </footer>
    <div class="petActions">
      ${Object.entries(apps).map(([k,[name,svg]]) =>
        `<button title="${toys[k]?.[0] ?? moods[k]}" aria-label="${name}，${toys[k]?.[0] ?? moods[k]}" data-${toys[k] ? 'toy' : 'clip'}="${k}">${svg}${name}</button>`).join('')}
    </div>`;
  phone.appendChild(panel);
  const face = panel.querySelector('.petFace');
  face.onclick = toggleFace;
  const labels = {
    nocam:'找不到相機', tap:'允許相機', busy:'相機忙碌', model:'追蹤載入失敗',
    insecure:'需 HTTPS', unsupported:'瀏覽器不支援', failed:'相機重試', off:'臉部追蹤',
  };
  let px=0, py=0, lastTick=0;
  function track(now,x,y,state,seen) {
    const active = state === 'running', loading = state === 'starting';
    const label = loading ? '啟動中…' : active ? (seen ? '追蹤中' : '尋找臉部') :
      labels[state] || '臉部追蹤';
    if (face.textContent !== label) {
      face.textContent = label;
      face.disabled = loading;
      face.title = active ? '關閉臉部追蹤' : loading ? label : label + '，點一下開啟臉部追蹤';
      face.setAttribute('aria-pressed',String(active));
      face.setAttribute('aria-label',active ? '關閉臉部追蹤' : '開啟臉部追蹤');
    }
    if (now-lastTick < 32) return;
    x=Math.max(-1,Math.min(1,x)); y=Math.max(-1,Math.min(1,y));
    lastTick=now;
    if (reduced.matches) x=y=0;
    if (Math.abs(px-x)+Math.abs(py-y)<.001) return;
    px=x; py=y;
    panel.style.setProperty('--face-x',px.toFixed(4));
    panel.style.setProperty('--face-y',py.toFixed(4));
    if (paused) lens();
  }
  const video = panel.querySelector('video'), status = panel.querySelector('small');
  const pause = panel.querySelector('.petPause'), field = panel.querySelector('.playField');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const buttons = panel.querySelectorAll('[data-clip]');
  const movie = panel.querySelector('.petMovie');
  const lens = createPetLens(panel, movie);
  const motion = iconMotion(panel, movie);
  const dust = createDust(panel,reduced);
  const grid=panel.querySelector('.petActions');
  let hideTimer=0, bitten=false;
  const viewButton = panel.querySelector('.petView');
  viewButton.onclick = () => {
    const hidden = !grid.hidden && !grid.inert;
    clearTimeout(hideTimer);
    dust.reset();
    grid.inert=hidden;
    if (hidden && !reduced.matches) {
      dust.scatter([...grid.querySelectorAll('button')]);
      hideTimer=setTimeout(()=>{ grid.hidden=true; },620);
    } else grid.hidden=hidden;
    lens();
    viewButton.lastChild.textContent = hidden ? '顯示' : '隱藏';
    viewButton.setAttribute('aria-label', hidden ? '顯示圖示' : '隱藏圖示');
  };
  const colors = ['#f4f3f1','#2367dd', '#287e77', '#7758ab', '#bc6262', '#222733'];
  let color = 0;
  try { color = Math.max(0, colors.indexOf(localStorage.getItem('wall.petColor'))); } catch {}
  const palettes = [
    ['#a0b4d0','#fff9ed','#ccd3df','#a2aec5'],
    ['#112e81','#6bcdf9','#396fda','#172664'],
    ['#103e4b','#7be3cd','#319989','#143f55'],
    ['#302764','#e3b8ff','#8365cc','#342c65'],
    ['#6b3048','#ffcfaa','#d77576','#6a364e'],
    ['#080d1b','#566985','#313d56','#0c1021'],
  ];
  function setWall() {
    panel.style.backgroundColor=colors[color];
    panel.classList.toggle('light',color===0);
    palettes[color].forEach((value,i)=>panel.style.setProperty('--wall-'+i,value));
  }
  setWall();
  panel.querySelector('.petWall').onclick = () => {
    color = (color + 1) % colors.length;
    setWall();
    try { localStorage.setItem('wall.petColor', colors[color]); } catch {}
  };
  let clockTimer;
  function updateTime() {
    setAppTime(panel, new Date());
    panel.querySelector('time').textContent = new Date().toTimeString().slice(0, 5);
  }
  const ground = panel.querySelector('.petGround');
  function contactShadow(mask) {
    let left=448, right=0, bottom=0;
    for (let y=956;y>450;y-=4) {
      if (bottom && y<bottom-78) break;
      for (let x=0;x<448;x+=4) {
        if (mask[(y*448+x)*4]<140) continue;
        if (!bottom) bottom=y;
        left=Math.min(x,left); right=Math.max(x,right);
      }
    }
    ground.hidden=!bottom;
    if (!bottom) return;
    const w=movie.clientWidth;
    ground.style.width=(right-left+72)*w/448+'px';
    ground.style.right=(1-(left+right)/896)*w+'px';
    ground.style.bottom='calc(1% + '+(960-bottom)*w/448+'px)';
    ground.style.transform=movie.style.transform+' translate(50%,50%)';
    ground.style.opacity=Math.max(.05,Math.min(.52,(bottom-620)/370));
  }
  const out = movie.getContext('2d'), buffer = document.createElement('canvas');
  buffer.width = 896; buffer.height = 960;
  const ctx = buffer.getContext('2d', { willReadFrequently: true });
  let frameId, lastFrame;
  // 同一幀左邊是原色，右邊是透明度。只在解碼新幀時合成。
  function render() {
    if (!panel.open) return;
    if (video.readyState >= 2 && video.currentTime !== lastFrame) {
      lastFrame = video.currentTime;
      ctx.drawImage(video, 0, 0);
      const frame = ctx.getImageData(0, 0, 448, 960), mask = ctx.getImageData(448, 0, 448, 960).data;
      for (let i = 0; i < mask.length; i += 4) frame.data[i + 3] = mask[i] < 8 ? 0 : mask[i];
      out.putImageData(frame, 0, 0);
      // 短螢幕的影片靠右。尾巴通過時，讓影片的左邊緣貼到螢幕外。
      if (current === 'walkout') {
        const offset = Math.min(1, Math.max(0, (video.currentTime - .3) / 1.4));
        movie.style.transform = `translateX(${-offset * Math.max(0, panel.clientWidth - movie.clientWidth)}px)`;
      }
      movie.style.backgroundImage = 'none';
      contactShadow(mask);
      motion.tick(current, video.currentTime, reduced.matches || grid.inert);
      if (current==='bite' && !bitten && video.currentTime>=1.06) {
        bitten=true;
        if (!grid.inert && video.currentTime<1.56) dust.scatter([grid.querySelector('[data-toy="snack"]')],true);
      }
      lens(frame);
    }
    frameId = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(render) : requestAnimationFrame(render);
  }
  const walk = panel.querySelector('[data-toy="walk"]');
  let historyKeys = [], effect, away = false;
  let current, taps, paused, sequence = 0;
  function pauseState(value) {
    paused = value;
    pause.setAttribute('aria-label', paused ? '播放動畫' : '暫停動畫');
    pause.lastChild.textContent = paused ? '播放' : '暫停';
    pause.classList.toggle('stopped', paused);
  }
  function resume() {
    const id = sequence;
    video.play().catch(() => {
      if (sequence !== id || paused || document.hidden) return;
      pauseState(true);
      status.textContent = '播放失敗，點動作重試';
    });
  }
  function play(key, toy, automatic = false) {
    sequence++;
    effect?.cancel();
    motion.clear();
    lastFrame = -1;
    current = key;
    bitten=false;
    movie.style.transform = '';
    away = false;
    pause.disabled = false;
    movie.hidden = false;
    field.setAttribute('aria-label', key === 'walkout' ? '叫柴犬回來' : '摸摸柴犬，隨機互動');
    walk.title = key === 'walkout' ? '叫回來' : '走出去';
    walk.setAttribute('aria-label', 'Maps，' + walk.title);
    historyKeys = [...historyKeys.slice(-2), key];
    for (const b of buttons) b.setAttribute('aria-pressed', String(!toy && !automatic && b.dataset.clip === key));
    for (const b of panel.querySelectorAll('[data-toy]')) b.setAttribute('aria-pressed', String(b.dataset.toy === toy));
    status.textContent = key === 'return' ? '回來囉！' : toy ? toys[toy][2] : moods[key];
    video.src = base + key + '.mp4' + version;
    pauseState(automatic && reduced.matches);
    if (!paused && !document.hidden) resume();
  }
  video.onended = () => {
    if (!panel.open || !video.ended) return;
    if (current === 'walkout') {
      away = true;
      movie.hidden = true;
      ground.hidden=true;
      lens(null);
      pause.disabled = true;
      status.textContent = '點一下，叫我回來';
      return;
    }
    const pool = idle.filter(k => !historyKeys.includes(k));
    play(reduced.matches ? 'idle1' : pool[Math.floor(Math.random() * pool.length)], null, true);
  };
  pause.onclick = () => {
    pauseState(!paused);
    if (paused) { video.pause(); effect?.pause(); }
    else { resume(); if (effect?.playState === 'paused') effect.play(); }
  };
  document.addEventListener('visibilitychange', () => {
    if (!panel.open) return;
    if (document.hidden) video.pause(); else if (!paused && !away) resume();
  });
  for (const b of buttons) b.onclick = () => { taps = []; play(b.dataset.clip); };
  for (const b of panel.querySelectorAll('[data-toy]')) b.onclick = () => {
    const toy = b.dataset.toy;
    taps = [];
    if (toy === 'walk') {
      play(current === 'walkout' ? 'return' : 'walkout', toy);
      return;
    }
    play(toys[toy][1], toy);
    if (reduced.matches) return;
    if (toy === 'snack') return;
    const icon = document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    icon.innerHTML = toys[toy][3];
    icon.classList.add('petEffect'); panel.appendChild(icon);
    const r = b.getBoundingClientRect(), p = panel.getBoundingClientRect();
    const path = toy === 'ball' ? [[.65,.32],[.35,.7],[.2,.43],[.08,.67]] :
      toy === 'moon' ? [[.72,.43],[.8,.2]] : [[.3,.35],[.45,.16]];
    const points = [[(r.left + r.width/2 - p.left)/p.width, (r.top + r.height/2 - p.top)/p.height], ...path];
    effect = icon.animate(points.map(([x,y], i) => ({ left: x*100+'%', top: y*100+'%',
      opacity: i === points.length-1 ? 0 : 1, transform: `translate(-50%,-50%) rotate(${toy === 'ball' ? 170*i : -14*i}deg)` })),
      { duration: toy === 'ball' ? 1800 : 1300, easing: 'ease-out' });
    effect.onfinish = effect.oncancel = () => icon.remove();
  };
  const glass = setupGlass(panel, () => { taps = []; play('meh1'); });
  glass.addEventListener('input', () => lens());
  glass.querySelector('.restore').addEventListener('click', () => lens());
  field.onclick = e => {
    if (current === 'walkout') { play('return', 'walk'); return; }
    const now = performance.now();
    taps = taps.filter(t => now - t < 4000);
    taps.push(now);
    if (!reduced.matches) {
      const heart = panel.querySelector('.petHeart'), rect = field.getBoundingClientRect();
      heart.textContent = taps.length === 5 ? '!' : '♥';
      heart.style.left = (e.detail ? e.clientX - rect.left : rect.width / 2) + 'px';
      heart.style.top = (e.detail ? e.clientY - rect.top : rect.height / 2) + 'px';
      heart.animate([{ transform: 'translate(-50%,-50%) scale(.65)', opacity: 1 },
        { transform: 'translate(-50%,-220%) scale(1.2)', opacity: 0 }], { duration: 650, easing: 'ease-out' });
    }
    if (taps.length === 5) { taps = []; play('anger1'); return; }
    if (current === 'sorrow1') { play('joy2'); return; }
    const pool = Object.keys(moods).filter(k => k !== current && k !== 'anger1' && !k.startsWith('idle'));
    play(pool[Math.floor(Math.random() * pool.length)]);
  };
  function close() {
    if (!panel.open) return;
    if (glass.open) glass.close();
    clearInterval(clockTimer);
    clearTimeout(hideTimer);
    grid.hidden=grid.inert;
    dust.reset();
    sequence++;
    effect?.cancel();
    motion.clear();
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(frameId); else cancelAnimationFrame(frameId);
    video.pause(); video.removeAttribute('src'); video.load();
    lens(null);
    panel.close(); onChange(false);
  }
  function leave() {
    if (history.state?.dogRoom) history.back();
    else {
      const url = new URL(location.href);
      url.searchParams.set('ui', 'home');
      history.replaceState(null, '', url);
      close();
    }
  }
  panel.querySelector('.petBack').onclick = leave;
  panel.oncancel = e => { e.preventDefault(); leave(); };
  function show() {
    taps = []; historyKeys = [];
    updateTime(); clockTimer = setInterval(updateTime, 10000);
    out.clearRect(0, 0, 448, 960);
    movie.style.backgroundImage = `url("${base}stand.png${version}")`;
    panel.showModal(); onChange(true); play(reduced.matches ? 'idle1' : 'fun1', null, true); render();
    if (!reduced.matches && history.state?.dogRoom) panel.animate(
      [{ clipPath: 'circle(4% at 50% 93%)' }, { clipPath: 'circle(135% at 50% 93%)' }],
      { duration: 450, easing: 'cubic-bezier(.25,.65,.35,1)' });
  }
  addEventListener('popstate', () => {
    if (new URL(location.href).searchParams.get('ui') !== 'shiba') close();
    else if (!panel.open) show();
  });
  return {
    track,
    get active() { return panel.open; },
    open() {
      if (panel.open) return;
      const url = new URL(location.href);
      if (url.searchParams.get('ui') !== 'shiba') {
        url.searchParams.set('ui', 'shiba');
        history.pushState({ dogRoom: true }, '', url);
      }
      show();
    },
  };
}
