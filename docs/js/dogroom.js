import { bedtime, nightRest, chooseIdle, restSequence, roomCatIdle, catLabels } from './petidle.js?v=mxy19ahn';
import { createDust } from './petdust.js?v=mxy19ahn';
import { createPetLens } from './petlens.js?v=mxy19ahn';
import { setupGlass } from './petglass.js?v=mxy19ahn';
import { apps, dock, setAppTime } from './peticons.js?v=mxy19ahn';
import { iconMotion } from './petmotion.js?v=mxy19ahn';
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
const base = './assets/play/', version = new URL(import.meta.url).search;
export function createDogRoom(phone, onChange, toggleFace) {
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
  let frameId, lastFrame, sleepLeft=0, sleepTime=0;
  // Let the final breath finish. Pauses and background time don't count.
  function timedRest(seconds){
    sleepLeft=seconds;
    sleepTime=0;
    video.loop=true;
  }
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
      if(sleepLeft>0 && video.loop && !video.seeking){
        const delta=t-sleepTime+(t<sleepTime ? video.duration : 0);
        sleepTime=t;
        if(delta>0)sleepLeft-=delta/video.playbackRate;
        if(sleepLeft<=0)video.loop=false;
      }
      if(cat && effect && effect.playState==='paused')effect.currentTime=t*1000;
      if(cat && !napPhase && queuedCat && current==='sleep' && automaticClip && t<6.15)tryWakeCat();
      if(cat && ['anger1','anger2','hype1'].includes(action) && t>=.72 && !reduced.matches && video.playbackRate===1)
        video.playbackRate=.48;
      if(current==='dash' && t>=38/28 && video.playbackRate!==1) video.playbackRate=1;
      const lap=current==='lap';
      const beat=Math.floor(t/2.5);
      if(cat && lap && queuedCat?.key==='walkout' && beat===1){
        queuedCat=null;
        current='walkout';
        away=true;
        video.pause();
        pause.disabled=true;
        movie.hidden=true;
        front.hidden=true;
        lens(null);
        walk.title='叫回來';
        walk.setAttribute('aria-label','Maps，叫回來');
        field.setAttribute('aria-label','叫三花貓回來');
        status.textContent='點一下，叫我回來';
        frameId=video.requestVideoFrameCallback ? video.requestVideoFrameCallback(render) : requestAnimationFrame(render);
        return;
      }
      const inFront=lap && frontPass && beat>=1 && beat<=3;
      // Only swap planes while the studio frame is empty. No change of scale.
      if (inFront) out.clearRect(0,0,448,960);
      else out.putImageData(frame,0,0);
      movie.style.backgroundImage = 'none';
      motion.tick(action, t, reduced.matches || grid.inert || wallOnly, frame);
      if (lap) {
        front.style.opacity=inFront ? '1' : '0';
        if (inFront) foreground.putImageData(frame,0,0);
      }
      if (action==='bite' && !bitten && video.currentTime>=.91) {
        bitten=true;
        if (!wallOnly && !grid.inert && video.currentTime<1.17) dust.scatter([grid.querySelector('[data-toy="snack"]')],true);
      }
      lens(inFront ? null : frame);
    }
    frameId = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(render) : requestAnimationFrame(render);
  }
  let cat=false, queuedCat=null, wakeAttempted=false, napPhase=null;
  function tryWakeCat(){
    // Without byte ranges, repeated seeks can restart the movie every frame.
    // Let playback finish normally if the wake-up point isn't seekable.
    if(wakeAttempted || video.seeking || video.readyState<2 || video.currentTime>=6.2) return;
    const ranges=video.seekable;
    for(let i=0;i<ranges.length;i++){
      if(ranges.start(i)<=6.2 && ranges.end(i)>=6.2){
        wakeAttempted=true;
        video.currentTime=6.2;
        break;
      }
    }
  }
  const standingCat=new Set(['alert','sniff','listen','reach']);
  const catMap={fun2:'stretch',fun1:'reach',beg:'listen',anger2:'meow',walk:'lap',moon:'sleep',
    joy2:'sniff',anger1:'paw',love:'blink',sorrow2:'alert',hype1:'paw',idle2:'groom',
    dash:'dash',ball:'paw',howl:'meow',sorrow1:'sleep',snack:'lick',meh2:'yawn',meh1:'look',
    curious:'meow',cheeky:'lick'};
  const catTitles={ball:'撲球',snack:'吃零食',love:'摸摸，慢慢眨眼',moon:'哄睡',beg:'喵喵叫 / 側耳聽',
    joy2:'舔鼻子 / 低頭聞',anger2:'喵叫打亂圖示',anger1:'拍落圖示',hype1:'撲抓圖示'};
  const walk = panel.querySelector('[data-toy="walk"]');
  let historyKeys = [], effect, away = false;
  let current, taps, paused, sequence = 0;
  let rest=null, pose=null, pending=null, automaticClip=false, linked=false;
  const sustained=new Set(['fun1','fun2','beg','idle2','howl','curious','joy2','sorrow2']);
  function catPlay(key,auto=false,source=key){
    if(!auto && !paused && !video.ended && !video.error && current && !away){
      if(current==='sleep' && key==='sleep'){key='stretch';source=key;}
      queuedCat={key,source};
      if(current==='sleep'){
        if(!napPhase)tryWakeCat();
        else if(napPhase==='nap'){video.loop=false;video.playbackRate=1;}
        if(video.paused && !document.hidden)resume();
      }
      return;
    }
    queuedCat=null;
    // Every room clip starts and ends at rest except these standing clips.
    // Play the transition first, keeping the newest tap as its destination.
    const up=current==='rise' || standingCat.has(current);
    if(current && !away && up!==standingCat.has(key) && !reduced.matches){
      queuedCat={key,source,auto};
      key=up?'lie':'rise';
      source=key;
    }
    if(away && key!=='return'){
      queuedCat={key,source};
      key='return';
      source='walk';
    }
    away=false;
    movie.hidden=false;
    pause.disabled=false;
    current=key;
    automaticClip=auto;
    historyKeys=[...historyKeys.slice(-8),key];
    action=source==='snack'?'bite':source;
    wakeAttempted=false;
    bitten=false;
    effect?.cancel();
    motion.clear();
    frontPass=!reduced.matches && key==='lap';
    front.style.opacity='0';
    front.hidden=!frontPass;
    field.setAttribute('aria-label',key==='walkout'?'叫三花貓回來':'摸摸三花貓，隨機互動');
    walk.title=key==='walkout'?'叫回來':key==='lap'?'走出去':'繞一圈';
    walk.setAttribute('aria-label','Maps，'+walk.title);
    for(const b of petButtons){
      const k=b.dataset.toy || b.dataset.clip;
      b.setAttribute('aria-pressed',String(!auto && (k===source || expressions[k]===source)));
    }
    if(reduced.matches && auto){
      current='blink';
      status.textContent='點我，陪我玩';
      pauseState(true);
      video.src=base+'calico/blink.mp4'+version;
      movie.style.backgroundImage='url('+base+'calico/stand.png'+version+')';
      return;
    }
    napPhase=key==='sleep' && (!auto || bedtime())?'settle':null;
    segment('calico/'+(napPhase || key),key==='sleep' && !auto?'點我起來':catTitles[source] || catLabels[key]);
    video.playbackRate=key==='dash' && !reduced.matches?1.8:auto && key==='sleep' ? .85 : 1;
    if(!reduced.matches && (source==='ball' || source==='moon')) toss(source);
  }
  function nextIdle(){
    const follow=!linked && Math.random()<.57;
    linked=follow;
    play(reduced.matches ? 'idle1' : chooseIdle(historyKeys,new Date(),Math.random,follow), null, true);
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
    sleepLeft=0;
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
    const labels={pant:'休息一下',doze:'打個哈欠',listen:'聽到聲音了',settle:'打個哈欠',nap:'晚安，休息一下',wake:'醒來囉'};
    segment(step,rest.manual?'點我起來':labels[step],rest.manual);
    if(step==='nap'){
      video.playbackRate=.55;
      timedRest(rest.duration);
    }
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
    if(rest.duration){
      rest.steps=rest.step==='wake'?[]:['wake'];
      video.loop=false;
      video.playbackRate=1.25;
      if(paused){pauseState(false);resume();}
      return;
    }
    // Finish the current breath before lifting the chest. The pant opens and
    // closes symmetrically around the midpoint of its 56-frame loop.
    const t=video.currentTime, end=video.duration;
    if(!Number.isFinite(end)||t<.08||t>end-.08){rise();return;}
    rest.phase='settle';
    video.loop=false;
    if(rest.step==='pant' && t<end/2) video.currentTime=end-t;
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
    if(cat){
      const source=toy || key;
      catPlay(toy==='walk'?key:catMap[source] || 'look',automatic,source);
      return;
    }
    if(rest){
      wake(key==='sorrow1' ? ()=>play('idle1') : ()=>play(key,toy,automatic));
      return;
    }
    if(!automatic && !reduced.matches){
      linked=false;
      const next=()=>play(key,toy);
      next.returnOnly=key==='return';
      if(pose){
        releasePose(!automaticClip && key===current && !toy ? nextIdle : next);
        return;
      }
      if(away && key!=='return'){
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

    away = false;
    pause.disabled = false;
    movie.hidden = false;
    field.setAttribute('aria-label', key === 'walkout' ? '叫柴犬回來' : '摸摸柴犬，隨機互動');
    walk.title = key === 'walkout' ? '叫回來' : key==='lap' ? '走出去' : '繞一圈';
    walk.setAttribute('aria-label', 'Maps，' + walk.title);
    historyKeys = [...historyKeys.slice(-8), key];
    for (const b of buttons) {
      const clip=b.dataset.clip;
      b.setAttribute('aria-pressed',String(!toy && !automatic && (clip===key || expressions[clip]===key)));
    }
    for (const b of panel.querySelectorAll('[data-toy]')) b.setAttribute('aria-pressed', String(b.dataset.toy === toy));
    status.textContent = key === 'return' ? '回來囉！' : key==='walkout' ? '出門散步囉' : key==='lap' ? '繞一圈' : toy ? toys[toy][2] : moods[key];
    if(key==='sorrow1' && !reduced.matches){
      rest={phase:'down',manual:!automatic,next:null};
      field.setAttribute('aria-label','叫柴犬起來');
      segment('lie','趴下休息');
      if(toy==='moon')toss(toy);
      return;
    }
    if(!toy && sustained.has(key) && !reduced.matches && (!automatic || Math.random()<.74)){
      pose={phase:'in',cycles:automatic?(Math.random()<.24?2:1):Infinity,rate:.96+Math.random()*.08};
      field.setAttribute('aria-label','結束動作');
      segment(key+'-in',moods[key]);
      video.playbackRate=pose.rate;
      return;
    }
    video.loop=false;
    video.src = base + key + '.mp4' + version;
    video.playbackRate=automatic && !reduced.matches && key!=='lap' ? .93+Math.random()*.14 : 1;
    if(key==='dash' && !reduced.matches)video.playbackRate=1.8;
    pauseState(automatic && reduced.matches);
    if(toy && !reduced.matches && toy==='ball') toss(toy);
    if (!paused && !document.hidden) resume();
  }
  video.onended = () => {
    if (!panel.open || !video.ended) return;
    if(cat){
      if(current==='sleep' && napPhase && napPhase!=='wake'){
        effect?.cancel();
        effect=null;
        const waking=!!queuedCat || (automaticClip && napPhase==='nap');
        napPhase=waking?'wake':'nap';
        segment('calico/'+napPhase,waking?'醒來囉':'點我起來',!waking);
        video.playbackRate=waking ? 1.3 : .48;
        if(!waking && automaticClip)timedRest(nightRest() || 8);
        return;
      }
      const next=queuedCat;
      if(current==='walkout'){
        away=true;
        movie.hidden=true;
        lens(null);
        pause.disabled=true;
        status.textContent='點一下，叫我回來';
        if(!next)return;
      }
      if(next)catPlay(next.key,!!next.auto,next.source);
      else catPlay(roomCatIdle(historyKeys),true);
      return;
    }
    if(pose){
      if(pose.phase==='hold')pose.cycles--;
      if(pose.phase!=='out'){
        if(pose.cycles>0){
          pose.phase='hold';
          segment(current+'-hold',automaticClip?moods[current]:'點我繼續',!automaticClip);
          video.playbackRate=pose.rate;
        }else{
          pose.phase='out';
          segment(current+'-out',moods[current]);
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
        rest.duration=rest.manual?0:nightRest();
        rest.steps=rest.manual?['pant']:rest.duration?['settle','nap','wake']:restSequence();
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
      away = true;
      movie.hidden = true;
      lens(null);
      pause.disabled = true;
      if(pending){
        if(pending.returnOnly) pending=null;
        play('return','walk');
        return;
      }
      status.textContent = '點一下，叫我回來';
      return;
    }
    if(pending){
      const next=pending;
      pending=null;
      next();
    }else nextIdle();
  };
  pause.onclick = () => {
    pauseState(!paused);
    if (paused) { video.pause(); effect?.pause(); }
    else { resume(); if (!cat && effect?.playState === 'paused') effect.play(); }
  };
  document.addEventListener('visibilitychange', () => {
    if (!panel.open) return;
    if (document.hidden) video.pause(); else if (!paused && !away) resume();
  });
  for (const b of buttons) {
    const clip=b.dataset.clip, expression=expressions[clip];
    if (expression) {
      b.title=moods[expression]+' / '+moods[clip];
      b.setAttribute('aria-label',apps[clip][0]+'，'+b.title);
    }
    let alternate=false;
    b.onclick = () => {
      taps = [];
      if (expression) alternate=!alternate;
      play(alternate ? expression : clip);
    };
  }
  for (const b of panel.querySelectorAll('[data-toy]')) b.onclick = () => {
    const toy = b.dataset.toy;
    taps = [];
    if(rest){
      wake(toy==='moon' ? ()=>play('idle1') : ()=>b.click());
      return;
    }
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
    icon.innerHTML = toys[toy][3];
    icon.classList.add('petEffect'); panel.appendChild(icon);
    const r = b.getBoundingClientRect(), p = panel.getBoundingClientRect();
    const box=movie.getBoundingClientRect();
    // Frame 15 of paw.mp4 at 21 fps, measured in the packed 448 x 960 frame.
    const paw=[(box.left-p.left+box.width*208/448)/p.width,(box.top-p.top+box.height*590/960)/p.height];
    const path = cat && toy==='ball' ? [[.34,paw[1]-.16],paw,[.23,paw[1]-.12],[-.09,paw[1]+.12]] :
      toy === 'ball' ? [[.65,.32],[.35,.7],[.2,.43],[.08,.67]] :
      [[.72,.43],[.8,.2]];
    const points = [[(r.left + r.width/2 - p.left)/p.width, (r.top + r.height/2 - p.top)/p.height], ...path];
    const hit=15/21/1.8;
    const offsets=cat && toy==='ball'?[0,hit*.49,hit,.65,1]:[];
    effect = icon.animate(points.map(([x,y], i) => ({ offset:offsets[i] ?? null, left: x*100+'%', top: y*100+'%',
      opacity: i === points.length-1 ? 0 : 1, transform: `translate(-50%,-50%) rotate(${toy === 'ball' ? 170*i : -14*i}deg)` })),
      { duration: toy === 'ball' ? 1800 : 1300, easing: cat && toy==='ball'?'linear':'ease-out' });
    if(cat){effect.pause();effect.currentTime=0;}
    effect.onfinish = effect.oncancel = () => icon.remove();
  };
  const glass = setupGlass(panel, () => { taps = []; play('meh1'); });
  // Both pages share the same movie, rest state and face tracking.
  let wallOnly=false, swipe=null, suppressClick=false;
  function page(plain){
    wallOnly=plain;
    panel.classList.remove('dragPage');
    panel.style.removeProperty('--drag-page');
    panel.classList.toggle('wallOnly',plain);
    panel.setAttribute('aria-label',(cat?'三花貓':'柴犬')+(plain?'桌布，向左滑回圖示頁':'互動頁，向右滑看桌布'));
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
    if(glass.open || !e.isPrimary || e.button!==0)return;
    suppressClick=false;
    swipe={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp};
  });
  panel.addEventListener('pointermove',e=>{
    if(!swipe||swipe.id!==e.pointerId)return;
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
    if(pose){releasePose(nextIdle);return;}
    if(rest){wake(()=>play('idle1'));return;}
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
    if(cat){
      if(current==='sleep'){catPlay('stretch');return;}
      const options=(standingCat.has(current)?['sniff','listen','reach','alert']:
        ['lick','blink','look','meow','paw','groom','stretch','yawn']).filter(k=>!historyKeys.slice(-3).includes(k));
      catPlay(options[Math.floor(Math.random()*options.length)]);
      return;
    }
    if (current === 'sorrow1') { play('joy2'); return; }
    if (current === 'idle1' && !reduced.matches) { play('lap'); return; }
    const pool = Object.keys(moods).filter(k => !historyKeys.slice(-4).includes(k) && k !== 'anger1' && !k.startsWith('idle'));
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
    if (reduced.matches || document.hidden) { finishClose(); return; }
    leaving=true;
    panel.inert=true;
    if(reveal?.playState==='running') {
      reveal.reverse();
    } else {
      revealRoom(phone.querySelector('[data-do="ring"]')?.getBoundingClientRect(),true);
    }
    reveal.onfinish=finishClose;
  }
  function finishClose() {
    leaving=false;
    panel.inert=false;
    swipe=null;
    suppressClick=false;
    page(false);
    rest=null; pose=null; pending=null; current=null; linked=false; away=false;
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
  const petButtons=[...grid.querySelectorAll('button')].filter(b=>b.dataset.clip!=='meh1');
  const dogNames=petButtons.map(b=>[b.title,b.getAttribute('aria-label')]);
  function show() {
    cat=new URL(location.href).searchParams.get('ui')==='calico';
    queuedCat=null;
    panel.classList.toggle('isCat',cat);
    panel.setAttribute('aria-label',cat?'三花貓互動頁':'柴犬互動頁');
    glass.querySelector('.turn').textContent=cat?'三花貓側看':'柴犬回頭看';
    petButtons.forEach((b,i)=>{
      const key=b.dataset.toy || b.dataset.clip;
      b.title=cat?(catTitles[key] || catLabels[catMap[key]]):dogNames[i][0];
      b.setAttribute('aria-label',cat?apps[key][0]+'，'+b.title:dogNames[i][1]);
      b.setAttribute('aria-pressed','false');
    });
    front.hidden=true;
    front.style.opacity='0';
    movie.hidden=false;
    pause.disabled=false;
    const origin=phone.querySelector('[data-do="ring"]')?.getBoundingClientRect();
    taps = []; historyKeys = [];
    lastFrame=-1;
    updateTime(); clockTimer = setInterval(updateTime, 10000);
    out.clearRect(0, 0, 448, 960);
    movie.style.backgroundImage = `url("${base}${cat?"calico/upright":"stand"}.png${version}")`;
    panel.showModal(); onChange(true,cat);
    const night=bedtime();
    if(cat)catPlay(night?'yawn':'alert',true);
    else play(reduced.matches ? 'idle1' : night?'sorrow1':chooseIdle(['lap']), null, true);
    render();
    if (!reduced.matches && history.state?.dogRoom) {
      revealRoom(origin);
      reveal.onfinish=()=>reveal.cancel();
    }
  }
  addEventListener('popstate', () => {
    if (!['calico','shiba'].includes(new URL(location.href).searchParams.get('ui'))) close();
    else if (leaving) {
      reveal.onfinish=null;
      reveal.cancel();
      leaving=false;
      panel.inert=false;
    } else if (!panel.open) show();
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
    open(isCat=false) {
      if (panel.open) return;
      const target=isCat?'calico':'shiba';
      const url = new URL(location.href);
      if (url.searchParams.get('ui') !== target) {
        url.searchParams.set('ui', target);
        // Avoid creating a Back entry that brings up the host app's toolbar.
        if(!phone.classList.contains('framed')) history.replaceState({dogRoom:true,inlineRoom:true},'',url);
        else history.pushState({dogRoom:true},'',url);
      }
      show();
    },
  };
}
