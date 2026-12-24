import { chooseIdle, restSequence } from './petidle.js?v=my0y97br';
import { createDust } from './petdust.js?v=my0y97br';
import { createPetLens } from './petlens.js?v=my0y97br';
import { setupGlass } from './petglass.js?v=my0y97br';
import { apps, dock, setAppTime } from './peticons.js?v=my0y97br';
import { iconMotion } from './petmotion.js?v=my0y97br';
import { CAT } from './petcat.js?v=my0y97br';
// 直式原片只在進入互動頁時載入。桌面的透明圖集保留原本的播放位置。
const choices = {
  curious: '歪頭聽你說', cheeky: '吐舌頭',
  lap: '繞一圈', dash: '衝撞螢幕', joy2: '開心', meh1: '回頭看', anger2: '鬧脾氣',
  fun1: '揮手', beg: '拜託', howl: '長嚎', fun2: '伸懶腰', sorrow1: '趴下', meh2: '哈欠',
  idle2: '聞一聞', sorrow2: '垂耳',
};
const moods = { ...choices, hype1: '跳躍', idle1: '點我，陪我玩', anger1: '齜牙' };

const expressions = {beg:'curious', joy2:'cheeky'};
const toys = {
  love: ['摸摸', 'joy2', '好開心！'],
  snack: ['零食', 'bite', '我也想吃！'],
  ball: ['玩球', 'hype1', '來玩球！', '<circle fill="#9cd888" cx="12" cy="12" r="10"/><path stroke="white" d="M4 6Q15 9 8 21M16 3Q9 15 20 18"/>'],
  moon: ['哄睡', 'sorrow1', '晚安，休息一下', '<path fill="#b6a5ff" d="M20 16A10 10 0 0 1 8 3a10 10 0 1 0 12 13Z"/><path fill="#ffd979" d="m17 2 1.3 3.7L22 7l-3.7 1.3L17 12l-1.3-3.7L12 7l3.7-1.3Z"/>'],
  walk: ['繞一圈', 'lap', '出門散步囉'],
};
const version = new URL(import.meta.url).search;
const SHIBA = {
  id: 'shiba', name: '柴犬', base: './assets/play/', moods, toys, map: {},
  rest: 'sorrow1', loopRest: 'pant', symmetricRest: true,
  restLabels: { pant: '休息一下', doze: '打個哈欠', listen: '聽到聲音了' },
  calm: 'idle1', wakeTo: 'joy2', tap5: 'hype1',  // 狗越摸越興奮；生氣的是貓
  sustained: new Set(['fun1','fun2','beg','idle2','howl','curious','joy2','sorrow2']),
  idle: chooseIdle, restSteps: restSequence,
};
const PETS = { shiba: SHIBA, cat: CAT };
export function createDogRoom(phone, onChange, toggleFace) {
  let pet = SHIBA, base = pet.base;
  const panel = document.createElement('dialog');
  panel.id = 'dogRoom';
  panel.setAttribute('aria-label', '柴犬互動頁');
  panel.innerHTML = `
    <button class="playField" aria-label="摸摸柴犬，隨機互動">
      <video hidden muted playsinline disablepictureinpicture></video>
      <canvas class="petMovie" width="448" height="960"></canvas>
      <span class="petHeart" aria-hidden="true">♥</span>
    </button>
    <canvas aria-hidden="true" class="petMovie petFront" width="448" height="960"></canvas>
    <span class="petRipple" aria-hidden="true"></span>
    <header><button class="petFace" aria-label="開啟臉部追蹤">臉部追蹤</button><small aria-live="polite"></small><time></time></header>
    <div class="petPages" aria-hidden="true"><i></i><i></i></div>
    <span class="petHomeBar" aria-hidden="true"></span>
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
    if (!paused && !grid.inert && !wallOnly) motion.advance(action,video.currentTime);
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
  const front=panel.querySelector('.petFront');
  const foreground=front.getContext('2d');
  let frontPass=false, action;
  const lens = createPetLens(panel, movie);
  const motion = iconMotion(panel, movie);
  const dust = createDust(panel,reduced);
  const grid=panel.querySelector('.petActions');
  let hideTimer=0, bitten=false;
  const viewButton = panel.querySelector('.petView');
  viewButton.onclick = () => {
    if(wallOnly){
      page(false);
      if(!grid.inert)return;
    }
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
  const out = movie.getContext('2d'), buffer = document.createElement('canvas');
  buffer.width = 896; buffer.height = 960;
  const ctx = buffer.getContext('2d', { willReadFrequently: true });
  let frameId, lastFrame;
  const DESK_DROP = 39;   // frame px between the room floor (y 771) and the top of the Dock icons (y 810)
  // 同一幀左邊是原色，右邊是透明度。只在解碼新幀時合成。
  function render(now, metadata) {
    if (!panel.open) return;
    if (video.readyState >= 2 && video.currentTime !== lastFrame) {
      lastFrame = video.currentTime;
      ctx.drawImage(video, 0, 0);
      const frame = ctx.getImageData(0, 0, 448, 960), mask = ctx.getImageData(448, 0, 448, 960).data;
      // Keep soft fur at contours. At the screen crop, test only visible
      // neighbours so codec bleed cannot turn solid fur translucent.
      const row = frame.width * 4;
      for (let i = 0; i < mask.length; i += 4) {
        let a = mask[i];
        if (a > 128 && a < 238) {
          const x = i % row;
          if ((x < 12 || mask[i-12] > 128) && (x >= row-12 || mask[i+12] > 128) &&
              (i < 3*row || mask[i-3*row] > 128) &&
              (i >= mask.length-3*row || mask[i+3*row] > 128)) a = 255;
        }
        frame.data[i+3] = a < 8 ? 0 : a >= 238 ? 255 : a;
      }
      const t=metadata?.mediaTime ?? video.currentTime;
      if(current==='dash' && t>=38/28 && video.playbackRate!==1) video.playbackRate=1;
      const lap=current==='lap';
      const beat=Math.floor(t/2.5);
      const inFront=lap && frontPass && beat>=1 && beat<=3;
      // Only swap planes while the studio frame is empty. No change of scale.
      // 桌面上的貓站在 Dock 圖示上緣（比平常的地板線低 39 格），從那裡爬上來就不用再往上浮。
      const drop = desk && pet.id === 'cat' ? DESK_DROP : 0;
      if (inFront || drop) out.clearRect(0,0,448,960);
      if (!inFront) out.putImageData(frame,0,drop);
      movie.style.backgroundImage = 'none';
      motion.tick(action, t, reduced.matches || grid.inert || wallOnly, frame);
      if (lap) {
        front.style.opacity=inFront ? '1' : '0';
        if (inFront) foreground.putImageData(frame,0,0);
      }
      if (current==='bite' && !bitten && video.currentTime>=.91) {
        bitten=true;
        if (!wallOnly && !grid.inert && video.currentTime<1.17) dust.scatter([grid.querySelector('[data-toy="snack"]')],true);
      }
      lens(inFront ? null : frame);
    }
    frameId = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(render) : requestAnimationFrame(render);
  }
  const walk = panel.querySelector('[data-toy="walk"]');
  let historyKeys = [], effect, away = false, awayTimer = 0;
  let current, taps, paused, sequence = 0;
  let rest=null, pose=null, pending=null, automaticClip=false, linked=false, cue=null;
  function nextIdle(){
    const follow=!linked && Math.random()<.57;
    linked=follow;
    play(reduced.matches ? pet.calm : pet.idle(historyKeys,new Date(),Math.random,follow), null, true);
  }
  function releasePose(next){
    pending=next;
    pose.cycles=0;
    video.loop=false;
    video.playbackRate=1.2;
    if(paused){pauseState(false);resume();}
  }
  function segment(key,label,loop=false){
    sequence++;
    lastFrame=-1;
    status.textContent=label;
    video.loop=loop;
    video.src=base+key+'.mp4'+version;
    video.playbackRate=1;
    pauseState(false);
    if(!document.hidden)resume();
  }
  function restStep(){
    const step=rest.step=rest.steps.shift();
    if(!step){rise();return;}
    segment(step,rest.manual?'點我起來':pet.restLabels[step],rest.manual);
  }
  function rise(){
    rest.phase='up';
    segment('rise','起來囉！');
  }
  function wake(next){
    rest.next=next;
    if(rest.phase!=='rest'){
      if(paused){pauseState(false);resume();}
      return;
    }
    // Finish the current breath before lifting the chest. The pant opens and
    // closes symmetrically around the midpoint of its 56-frame loop.
    const t=video.currentTime, end=video.duration;
    if(!Number.isFinite(end)||t<.08||t>end-.08){rise();return;}
    rest.phase='settle';
    video.loop=false;
    if(pet.symmetricRest && rest.step===pet.loopRest && t<end/2) video.currentTime=end-t;
    video.playbackRate=1.35;
    if(paused){pauseState(false);resume();}
  }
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
    if(rest){
      wake(key===pet.rest ? ()=>play(pet.calm) : ()=>play(key,toy,automatic));
      return;
    }
    if(!automatic && !reduced.matches){
      linked=false;
      const next=()=>play(key,toy);
      next.returnOnly=key==='return'||key==='climb';
      if(pose){
        releasePose(!automaticClip && key===current && !toy ? nextIdle : next);
        return;
      }
      if(away && key!=='return' && key!=='climb'){
        pending=next;
        play('return','walk');
        return;
      }
      // Finish a committed move on its feet. The latest tap wins.
      if(current && !away && !video.ended && (video.currentTime>.18 || pending) && !video.error){
        pending=next;
        if(current!=='dash' && current!=='lap') video.playbackRate=automaticClip?1.28:1.18;
        if(paused){pauseState(false);resume();}
        return;
      }
    }
    if(!away)pending=null;
    clearTimeout(awayTimer);
    if(!automatic)pet.noteUser?.();
    automaticClip=automatic;
    sequence++;
    effect?.cancel();
    motion.clear();
    lastFrame = -1;
    current = key;

    action=toy==='love' ? 'love' : key;
    frontPass=!reduced.matches && key==='lap';
    front.style.opacity='0';
    front.hidden=!frontPass;
    bitten=false;

    // 進場的片段從空畫面開始：先拿掉站姿底圖，否則影片第一格解出來前，會在正中間閃一下站著的牠。
    if (key === 'return' || key === 'climb') movie.style.backgroundImage = 'none';
    away = false;
    pause.disabled = false;
    movie.hidden = false;
    field.setAttribute('aria-label', key === 'walkout' ? '叫'+pet.name+'回來' : '摸摸'+pet.name+'，隨機互動');
    walk.title = pet!==SHIBA ? pet.toys.walk[0] : key === 'walkout' ? '叫回來' : key==='lap' ? '走出去' : '繞一圈';
    walk.setAttribute('aria-label', 'Maps，' + walk.title);
    historyKeys = [...historyKeys.slice(-8), key];
    for (const b of buttons) {
      const clip=b.dataset.clip;
      b.setAttribute('aria-pressed',String(!toy && !automatic && (clipFor(clip)===key || (pet===SHIBA && expressions[clip]===key))));
    }
    for (const b of panel.querySelectorAll('[data-toy]')) b.setAttribute('aria-pressed', String(b.dataset.toy === toy));
    status.textContent = key === 'return' ? '回來囉！' : key==='walkout' ? '出門散步囉' : key==='lap' ? '繞一圈' : toy ? pet.toys[toy][2] : pet.moods[key];
    // A petting reaction keeps its own words even if it waited for the previous move.
    if(cue){ if(cue.key===key && !toy) status.textContent=cue.text; cue=null; }
    if(key===pet.rest && !reduced.matches){
      rest={phase:'down',manual:!automatic,next:null};
      field.setAttribute('aria-label','叫'+pet.name+'起來');
      segment('lie',pet===SHIBA?'趴下休息':pet.moods[key]);
      if(toy==='moon')toss(toy);
      return;
    }
    if(!toy && pet.sustained.has(key) && !reduced.matches && (!automatic || Math.random()<.74)){
      pose={phase:'in',cycles:automatic?(Math.random()<.24?2:1):Infinity,rate:.96+Math.random()*.08};
      field.setAttribute('aria-label','結束動作');
      segment(key+'-in',pet.moods[key]);
      video.playbackRate=pose.rate;
      return;
    }
    video.loop=false;
    video.src = base + key + '.mp4' + version;
    video.playbackRate=automatic && !reduced.matches && key!=='lap' ? .93+Math.random()*.14 : 1;
    if(key==='dash' && !reduced.matches)video.playbackRate=1.8;
    pauseState(automatic && reduced.matches);
    if(toy && !reduced.matches && (toy==='ball' || (toy==='walk' && pet!==SHIBA))) toss(toy);
    if (!paused && !document.hidden) resume();
  }
  video.onended = () => {
    if (!panel.open || !video.ended) return;
    if(pose){
      if(pose.phase==='hold')pose.cycles--;
      if(pose.phase!=='out'){
        if(pose.cycles>0){
          pose.phase='hold';
          segment(current+'-hold',automaticClip?pet.moods[current]:'點我繼續',!automaticClip);
          video.playbackRate=pose.rate;
        }else{
          pose.phase='out';
          segment(current+'-out',pet.moods[current]);
          video.playbackRate=pending?1.2:pose.rate;
        }
        return;
      }
      pose=null;
    }
    if(rest){
      if(rest.phase==='down'){
        if(rest.next){rise();return;}
        rest.phase='rest';
        rest.steps=rest.manual?[pet.loopRest]:pet.restSteps();
        restStep();
        return;
      }
      if(rest.phase==='rest'){restStep();return;}
      if(rest.phase==='settle'){rise();return;}
      const next=rest.next;
      rest=null;
      if(next){next();return;}
    }
    if (current === 'walkout') {
      goneOut();
      if(pending){
        if(pending.returnOnly) pending=null;
        play('return','walk');
        return;
      }
      return;
    }
    if(pending){
      const next=pending;
      pending=null;
      next();
    }else if(pet.after?.[current]) play(pet.after[current], null, true);   // 接著演的動作（pet.after，目前沒有用到）
    else nextIdle();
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
  // 圖示固定是同一組；貓咪的時候換成 pet.map 對應的動作。
  function clipFor(clip){ return pet.map[clip] ?? clip; }
  function labelButtons(){
    for (const b of buttons) {
      const clip=b.dataset.clip, expression=pet===SHIBA && expressions[clip];
      b.title=expression ? moods[expression]+' / '+moods[clip] : pet.moods[clipFor(clip)] ?? '';
      b.setAttribute('aria-label',apps[clip][0]+'，'+b.title);
    }
    for (const b of panel.querySelectorAll('[data-toy]')) {
      b.title=pet.toys[b.dataset.toy][0];
      b.setAttribute('aria-label',apps[b.dataset.toy][0]+'，'+b.title);
    }
  }
  for (const b of buttons) {
    const clip=b.dataset.clip;
    let alternate=false;
    b.onclick = () => {
      taps = [];
      const expression=pet===SHIBA && expressions[clip];
      if (expression) alternate=!alternate;
      play(expression && alternate ? expression : clipFor(clip));
    };
  }
  for (const b of panel.querySelectorAll('[data-toy]')) b.onclick = () => {
    const toy = b.dataset.toy;
    taps = [];
    if(rest){
      wake(toy==='moon' ? ()=>play(pet.calm) : ()=>b.click());
      return;
    }
    if (pet!==SHIBA) { play(pet.toys[toy][1], toy); return; }
    if (toy === 'walk') {
      play(current==='walkout' ? 'return' : current==='lap'||reduced.matches ? 'walkout' : 'lap', toy);
      return;
    }
    play(toys[toy][1], toy);
  };
  function toss(toy){
    const b=panel.querySelector('[data-toy="'+toy+'"]');
    const icon = document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    icon.innerHTML = pet.toys[toy]?.[3] ?? toys[toy][3];
    icon.classList.add('petEffect'); panel.appendChild(icon);
    const r = b.getBoundingClientRect(), p = panel.getBoundingClientRect();
    // Cat wand: twitch low like prey. Bird: flit past the top of the window.
    const path = toy === 'ball' ? (pet===SHIBA ? [[.65,.32],[.35,.7],[.2,.43],[.08,.67]] : [[.6,.62],[.42,.7],[.5,.66],[.46,.72]]) :
      toy === 'walk' ? [[.75,.18],[.45,.1],[.15,.2],[-.1,.08]] : [[.72,.43],[.8,.2]];
    const points = [[(r.left + r.width/2 - p.left)/p.width, (r.top + r.height/2 - p.top)/p.height], ...path];
    effect = icon.animate(points.map(([x,y], i) => ({ left: x*100+'%', top: y*100+'%',
      opacity: i === points.length-1 ? 0 : 1, transform: `translate(-50%,-50%) rotate(${toy === 'ball' ? 170*i : -14*i}deg)` })),
      { duration: toy === 'ball' || toy === 'walk' ? 1800 : 1300, easing: 'ease-out' });
    effect.onfinish = effect.oncancel = () => icon.remove();
  };
  const glass = setupGlass(panel, () => { taps = []; play(clipFor('meh1')); });
  // Both pages share the same movie, rest state and face tracking.
  let wallOnly=false, swipe=null, suppressClick=false;
  function page(plain){
    if(plain)resetZoom(false);
    wallOnly=plain;
    panel.classList.remove('dragPage');
    panel.style.removeProperty('--drag-page');
    panel.classList.toggle('wallOnly',plain);
    panel.setAttribute('aria-label',pet.name+(plain?'桌布，向左滑回圖示頁':'互動頁，向右滑看桌布'));
    const hidden=plain || grid.inert;
    viewButton.lastChild.textContent=hidden?'顯示':'隱藏';
    viewButton.setAttribute('aria-label',hidden?'顯示圖示':'隱藏圖示');
    if(plain){
      motion.clear();
      dust.reset();
      effect?.cancel();
    } else lens();
  }
  panel.addEventListener('pointerdown',e=>{
    if(glass.open || desk || !e.isPrimary || e.button!==0 || zoom.s>1 || pinch)return;
    suppressClick=false;
    swipe={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp};
  });
  panel.addEventListener('pointermove',e=>{
    if(!swipe||swipe.id!==e.pointerId||pinch)return;
    const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
    if(!swipe.drag){
      if(Math.abs(dy)>10 && Math.abs(dy)>Math.abs(dx)){swipe=null;return;}
      if(Math.abs(dx)<10||Math.abs(dx)<1.25*Math.abs(dy))return;
      swipe.drag=true;
      suppressClick=true;
      panel.setPointerCapture(e.pointerId);
      // A second swipe can start before the previous slide has settled.
      const transform=getComputedStyle(grid).transform;
      swipe.start=transform==='none' ? (wallOnly?panel.clientWidth:0) : new DOMMatrixReadOnly(transform).m41;
      panel.classList.add('dragPage');
    }
    const w=panel.clientWidth;
    const offset=Math.max(0,Math.min(w,swipe.start+dx));
    if(!reduced.matches)panel.style.setProperty('--drag-page',offset+'px');
  });
  function finishSwipe(e){
    if(e.type==='lostpointercapture' && e.target!==panel)return;
    if(!swipe||swipe.id!==e.pointerId)return;
    const {drag,x,time}=swipe;
    swipe=null;
    if(!drag)return;
    const dx=e.clientX-x;
    const change=e.type==='pointerup' && (Math.abs(dx)>panel.clientWidth*.19 ||
      (Math.abs(dx)>32 && Math.abs(dx)>.48*(e.timeStamp-time)));
    page(change?dx>0:wallOnly);
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])panel.addEventListener(type,finishSwipe);
  // Pinch (or wheel) to zoom into the pet, drag to look around while zoomed,
  // double-tap to zoom in at that spot or back out. Both movie canvases move together.
  const movies=[...panel.querySelectorAll('.petMovie')];
  const zoom={s:1,x:0,y:0}, touches=new Map();
  let pinch=null, pan=null, lastTap=null;
  function applyZoom(animate){
    for(const m of movies){
      m.style.transformOrigin='0 0';
      m.style.transition=animate?'transform .32s cubic-bezier(.2,.9,.3,1)':'none';
      m.style.transform=zoom.s>1?`translate(${zoom.x}px,${zoom.y}px) scale(${zoom.s})`:'';
    }
    panel.classList.toggle('zoomed',zoom.s>1);
  }
  function clampZoom(snap){
    zoom.s=Math.min(4,Math.max(1,zoom.s));
    if(snap && zoom.s<1.06)zoom.s=1;
    const m=movies[0];
    zoom.x=Math.min(0,Math.max(-(zoom.s-1)*m.offsetWidth,zoom.x));
    zoom.y=Math.min(0,Math.max(-(zoom.s-1)*m.offsetHeight,zoom.y));
  }
  function local(e){            // pointer in the panel's own (unscaled) pixels
    const r=panel.getBoundingClientRect(), k=r.width/panel.offsetWidth||1;
    return {x:(e.clientX-r.left)/k, y:(e.clientY-r.top)/k};
  }
  function zoomAt(f,scale,from=zoom,f0=f){
    // Keep the point of the pet that was under f0 under f.
    const m=movies[0], ox=m.offsetLeft, oy=m.offsetTop;
    const px=(f0.x-ox-from.x)/from.s, py=(f0.y-oy-from.y)/from.s;
    zoom.s=Math.min(4,Math.max(1,scale));
    zoom.x=f.x-ox-zoom.s*px; zoom.y=f.y-oy-zoom.s*py;
  }
  function resetZoom(animate=true){ zoom.s=1; zoom.x=zoom.y=0; pinch=pan=null; touches.clear(); applyZoom(animate); }
  function startPinch(){
    const [a,b]=[...touches.values()];
    pinch={from:{...zoom}, f0:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}, d0:Math.hypot(a.x-b.x,a.y-b.y)||1};
    pan=null;
  }
  panel.addEventListener('pointerdown',e=>{
    // 在桌面上不縮放：連點是摸牠／連點三下叫回圓環，不是雙擊放大。
    if(glass.open || wallOnly || desk || e.button!==0)return;
    touches.set(e.pointerId,local(e));
    if(touches.size===2){
      // A second finger turns any page swipe into a pinch.
      if(swipe?.drag)page(wallOnly);
      swipe=null; suppressClick=true; startPinch();
      try{panel.setPointerCapture(e.pointerId);}catch(err){}
    }else if(touches.size===1 && zoom.s>1){
      pan={id:e.pointerId, from:{...zoom}, at:local(e), moved:false};
    }
  });
  panel.addEventListener('pointermove',e=>{
    if(!touches.has(e.pointerId))return;
    touches.set(e.pointerId,local(e));
    if(pinch && touches.size>=2){
      const [a,b]=[...touches.values()];
      zoomAt({x:(a.x+b.x)/2,y:(a.y+b.y)/2}, pinch.from.s*Math.hypot(a.x-b.x,a.y-b.y)/pinch.d0, pinch.from, pinch.f0);
      clampZoom(false); applyZoom(false);
    }else if(pan && pan.id===e.pointerId){
      const p=local(e), dx=p.x-pan.at.x, dy=p.y-pan.at.y;
      if(!pan.moved && Math.hypot(dx,dy)<7)return;
      if(!pan.moved){ pan.moved=true; suppressClick=true; try{panel.setPointerCapture(e.pointerId);}catch(err){} }
      zoom.x=pan.from.x+dx; zoom.y=pan.from.y+dy;
      clampZoom(false); applyZoom(false);
    }
  });
  function endTouch(e){
    if(!touches.has(e.pointerId))return;
    const p=touches.get(e.pointerId);
    touches.delete(e.pointerId);
    if(pinch){
      if(touches.size<2){
        pinch=null; clampZoom(true); applyZoom(true);
        const [rest]=[...touches.entries()];
        if(rest && zoom.s>1)pan={id:rest[0], from:{...zoom}, at:rest[1], moved:true};
      }
      lastTap=null; return;
    }
    const moved=pan?.moved; pan=null;
    if(moved || e.type!=='pointerup'){ lastTap=null; return; }
    // Double-tap: zoom in where tapped, or back out.
    const now=e.timeStamp;
    if(lastTap && now-lastTap.t<320 && Math.hypot(p.x-lastTap.x,p.y-lastTap.y)<40){
      lastTap=null; suppressClick=true;
      if(zoom.s>1)resetZoom(); else { zoomAt(p,2.2); clampZoom(true); applyZoom(true); }
    }else lastTap={t:now,x:p.x,y:p.y};
  }
  for(const type of ['pointerup','pointercancel'])panel.addEventListener(type,endTouch);
  panel.addEventListener('wheel',e=>{
    if(glass.open || wallOnly || desk)return;
    e.preventDefault();
    zoomAt(local(e), zoom.s*Math.exp(-e.deltaY*.0015));
    clampZoom(true); applyZoom(false);
  },{passive:false});
  panel.addEventListener('click',e=>{
    if(!suppressClick||!e.detail)return;
    suppressClick=false;
    e.preventDefault();
    e.stopImmediatePropagation();
  },true);
  window.addEventListener('keydown',e=>{
    if(!panel.open || leaving || glass.open || !['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    e.stopPropagation();
    page(e.key==='ArrowRight');
  });
  glass.addEventListener('input', () => lens());
  glass.querySelector('.restore').addEventListener('click', () => lens());
  field.onclick = e => {
    // 在桌面上連點三下（1.4 秒內）：牠縮回圓環，畫面回到原本的桌面。
    if (desk) {
      deskTaps = [...deskTaps.filter(t => e.timeStamp - t < 1400), e.timeStamp];
      if (deskTaps.length >= 3) { deskTaps = []; status.textContent = '回圓環囉'; leave(); return; }
    }
    if(pose){releasePose(nextIdle);return;}
    if(rest){
      // A cat sleeps through the first touch: only an ear twitches.
      if(pet.deepSleep && rest.phase==='rest' && !rest.nudged){
        rest.nudged=true;
        status.textContent='耳朵動了一下…再點一次';
        setTimeout(()=>{ if(rest) rest.nudged=false; },3000);
        return;
      }
      wake(()=>play(pet.calm));return;
    }
    if (current === 'walkout') {
      if (pet.answersCall && !pet.answersCall()) { status.textContent = '叫了，牠聽到了，但不想理你'; return; }
      { const k = pet.backClip?.() ?? 'return'; play(k, k === 'return' ? 'walk' : null); } return;
    }
    const now = performance.now();
    taps = taps.filter(t => now - t < 4000);
    taps.push(now);
    // Cats tolerate only so much petting: affection, a tail-lash warning, then a swat.
    const reaction = pet.petting?.(current, now);
    if (!reduced.matches) {
      const heart = panel.querySelector('.petHeart'), rect = field.getBoundingClientRect();
      heart.textContent = reaction ? reaction.mark : taps.length === 5 ? '!' : '♥';
      heart.style.left = (e.detail ? e.clientX - rect.left : rect.width / 2) + 'px';
      heart.style.top = (e.detail ? e.clientY - rect.top : rect.height / 2) + 'px';
      heart.animate([{ transform: 'translate(-50%,-50%) scale(.65)', opacity: 1 },
        { transform: 'translate(-50%,-220%) scale(1.2)', opacity: 0 }], { duration: 650, easing: 'ease-out' });
    }
    if (reaction) {
      taps = [];
      cue=reaction.label ? {key:reaction.clip,text:reaction.label} : null;
      play(reaction.clip);
      return;
    }
    if (taps.length === 5) { taps = []; play(pet.tap5); return; }
    if (current === pet.rest) { play(pet.wakeTo); return; }
    if (pet===SHIBA && current === 'idle1' && !reduced.matches) { play('lap'); return; }
    const pool = Object.keys(pet.moods).filter(k => !historyKeys.slice(-4).includes(k) && k !== pet.tap5 && !k.startsWith('idle'));
    play(pool[Math.floor(Math.random() * pool.length)]);
  };
  // Keep both scenes alive until the aperture covers the switch.
  let leaving=false;
  // Older engines with no overflow:clip can still scroll a focused dialog.
  if(!CSS.supports('overflow','clip'))panel.addEventListener('scroll',()=>{
    if(panel.open)panel.scrollTo(0,0);
  });
  function close() {
    if (!panel.open || leaving) return;
    if (glass.open) glass.close();
    if (desk && !reduced.matches && !document.hidden && !movie.hidden) { shrinkToRing(); return; }
    if (reduced.matches || document.hidden || desk) { finishClose(); return; }
    leaving=true;
    panel.inert=true;
    if(reveal?.playState==='running') {
      reveal.reverse();
    } else {
      revealRoom(phone.querySelector('[data-do="ring"]')?.getBoundingClientRect(),true);
    }
    reveal.onfinish=finishClose;
  }
  // 從桌面回去：牠縮進圓環原本的位置（圓環同時長回來），再關掉。
  function shrinkToRing() {
    leaving = true;
    panel.inert = true;
    const ring = phone.querySelector('[data-do="ring"]')?.getBoundingClientRect();
    const jobs = [movie, front].map(c => {
      const r = c.getBoundingClientRect();
      const ox = ring ? (ring.left + ring.width / 2 - r.left) / r.width * 100 : 50, oy = ring ? (ring.top + ring.height / 2 - r.top) / r.height * 100 : 80;
      c.style.transformOrigin = `${ox}% ${oy}%`;
      return c.animate([{ scale: 1, opacity: 1 }, { scale: .06, opacity: .2 }], { duration: 420, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
    });
    onChange(false);                                   // 圓環開始長回來
    jobs[0].onfinish = () => { jobs.forEach(j => j.cancel()); movie.style.transformOrigin = front.style.transformOrigin = ''; finishClose(); };
  }
  function finishClose() {
    leaving=false;
    panel.inert=false;
    swipe=null;
    suppressClick=false;
    page(false);
    rest=null; pose=null; pending=null; current=null; linked=false; away=false; clearTimeout(awayTimer);
    video.loop=false;
    if (glass.open) glass.close();
    reveal?.cancel();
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
    setDesk(false);
    panel.close(); onChange(false);
  }
  function leave() {
    if(leaving)return;
    if (history.state?.dogRoom && !history.state?.inlineRoom) history.back();
    else {
      const url = new URL(location.href);
      url.searchParams.set('ui', 'home');
      history.replaceState(null, '', url);
      close();
    }
  }
  panel.querySelector('.petBack').onclick = leave;
  panel.oncancel = e => { e.preventDefault(); leave(); };
  let reveal;
  function revealFrames(origin,closing) {
    const r=panel.getBoundingClientRect();
    const x=origin?.width ? origin.left+origin.width/2-r.left : r.width/2;
    const y=origin?.height ? origin.top+origin.height/2-r.top : r.height*.93;
    const far=Math.hypot(Math.max(x,r.width-x),Math.max(y,r.height-y));
    const mask='radial-gradient(circle closest-side,#000 0% 67%,rgba(0,0,0,.89) 74%,rgba(0,0,0,.42) 85%,transparent 100%)';
    const at = radius => ({
      maskImage:mask, maskRepeat:'no-repeat', maskSize:(2*radius)+'px '+(2*radius)+'px',
      maskPosition:(x-radius)+'px '+(y-radius)+'px'
    });
    const frames=[at(1),at(far*1.53)];
    return closing?frames.reverse():frames;
  }
  function revealRoom(origin,closing=false) {
    reveal=panel.animate(revealFrames(origin,closing),{
      fill:'both', duration:closing?420:640, easing:'cubic-bezier(.32,.12,.23,1)'
    });
  }
  // Out of the picture. A cat wanders back by itself after a while; the dog waits to be called.
  function goneOut(walkedOff = true){
    current = 'walkout';
    away = true;
    movie.hidden = true;
    lens(null);
    pause.disabled = true;
    status.textContent = pet.awayLabel ?? '點一下，叫我回來';
    clearTimeout(awayTimer);
    if (desk && !walkedOff) return;                      // 剛叫出來，正要從右邊走進來
    if (desk && panel.open && !leaving) { awayTimer = setTimeout(() => { if (away && desk) leave(); }, 900); return; }
    if (pet.awayFor) awayTimer = setTimeout(() => { if (away && panel.open && !leaving) play(pet.backClip?.() ?? 'return', null, true); }, pet.awayFor());
  }
  // 走進桌面：房間變透明，不畫自己的背景和圖示，撞的、撥的是桌面上真的 App 圖示。
  // 背景跟著牠的方向漸層換過去：從右邊走進來，牠的漸層底色就從右邊掃進桌面（畫在桌面圖示底下）；
  // 從左邊走掉，底色也往左邊收走。
  let desk = false, deskWall = null, deskTaps = [];
  function sweep(enter) {
    const home = phone.querySelector('#home');
    if (!home) return;
    if (!deskWall) { deskWall = document.createElement('div'); deskWall.id = 'deskWall'; deskWall.setAttribute('aria-hidden', 'true'); }
    if (enter) {
      palettes[color].forEach((value, i) => deskWall.style.setProperty('--wall-' + i, value));
      home.prepend(deskWall);
    }
    deskWall.getAnimations().forEach(a => a.cancel());
    if (!deskWall.isConnected) return;
    const run = deskWall.animate(enter
      ? [{ maskPosition: '0% 0', webkitMaskPosition: '0% 0' }, { maskPosition: '100% 0', webkitMaskPosition: '100% 0' }]
      : [{ maskPosition: '0% 0', webkitMaskPosition: '0% 0' }, { maskPosition: '100% 0', webkitMaskPosition: '100% 0' }],
      { duration: enter ? 2600 : 1500, easing: enter ? 'cubic-bezier(.3,.1,.3,1)' : 'ease-in', fill: 'forwards' });
    deskWall.classList.toggle('out', !enter);
    if (!enter) run.onfinish = () => deskWall.remove();
  }
  function setDesk(on, opts = {}) {
    if (desk !== on) sweep(on);
    desk = on;
    panel.classList.toggle('onDesk', on);
    motion.setIcons(on ? opts.icons?.() : null, on ? opts.layer?.() : null);
  }
  function show(opts = {}) {
    resetZoom(false);
    setDesk(!!opts.walkIn && !reduced.matches, opts);
    const origin=phone.querySelector('[data-do="ring"]')?.getBoundingClientRect();
    taps = []; historyKeys = [];
    lastFrame=-1;
    updateTime(); clockTimer = setInterval(updateTime, 10000);
    out.clearRect(0, 0, 448, 960);
    movie.style.backgroundImage = `url("${base}stand.png${version}")`;
    panel.showModal(); onChange(true);
    if (opts.walkIn && !reduced.matches) { goneOut(false); const k = pet.enter ?? 'return'; play(k, k === 'return' ? 'walk' : null); }   // 從圓環叫出來：柴犬從右邊走進來，貓從畫面底下爬上來
    else if (!reduced.matches && pet.startAway?.()) goneOut();      // 貓常常不在
    else play(reduced.matches ? pet.calm : pet.greet?.() ?? pet.idle(['lap']), null, true);
    render();
    if (!reduced.matches && history.state?.dogRoom && !opts.walkIn) {
      revealRoom(origin);
      reveal.onfinish=()=>reveal.cancel();
    }
  }
  // 同一個互動頁：柴犬或貓咪。只在關著的時候換。
  function setPet(id) {
    resetZoom(false);
    pet = PETS[id] || SHIBA; base = pet.base;
    panel.dataset.pet = pet.id;
    labelButtons();
    page(false);
  }
  labelButtons();
  addEventListener('popstate', () => {
    const ui = new URL(location.href).searchParams.get('ui');
    if (!PETS[ui] || (panel.open && ui !== pet.id)) close();
    else if (leaving) {
      reveal.onfinish=null;
      reveal.cancel();
      leaving=false;
      panel.inert=false;
    } else if (!panel.open) { setPet(ui); show(); }
  });
  return {
    track,
    get active() { return panel.open; },
    get leaving() { return leaving; },
    get revealing() { return reveal?.playState==='running'; },
    resize(){
      if(reveal?.playState==='running' && reveal.effect?.setKeyframes){
        const origin=phone.querySelector('[data-do="ring"]')?.getBoundingClientRect();
        // Preserve progress and direction when a toolbar appears mid-reveal.
        reveal.effect.setKeyframes(revealFrames(origin,leaving && reveal.playbackRate>0));
      }
      if(paused) lens();
    },
    get pet() { return pet.id; },
    open(id = 'shiba', opts = {}) {
      if (panel.open) return;
      setPet(id);
      const url = new URL(location.href);
      if (url.searchParams.get('ui') !== pet.id) {
        url.searchParams.set('ui', pet.id);
        // Avoid creating a Back entry that brings up the host app's toolbar.
        if(!phone.classList.contains('framed')) history.replaceState({dogRoom:true,inlineRoom:true},'',url);
        else history.pushState({dogRoom:true},'',url);
      }
      show(opts);
    },
  };
}
