// Relative frequencies per automatic choice, using the phone's local clock.
// Transitions interpolate between adjacent rows, including across midnight.
const clips=['idle1','idle2','fun2','sorrow1','meh2','joy2','fun1','beg','howl','curious','cheeky','lap','meh1','sorrow2'];
// Last column controls the pacing of a sequence, not the odds of a clip.
const night  =[40,4,6,46,30,0,0,0,0,3,0,0,2,3,.03];
const dawn   =[15,13,32,9,17,4,2,2,0,9,3,2,5,2,.46];
const morning=[3,16,18,1,1,26,19,16,1,10,17,24,4,1,.98];
const day    =[11,14,6,6,4,10,7,6,2,17,9,6,10,3,.65];
const noon   =[38,6,7,49,24,1,0,0,0,6,1,0,3,3,.13];
const evening=[3,10,4,1,1,29,20,24,2,12,24,27,5,1,1];
const dusk   =[28,8,8,34,23,3,1,1,0,8,2,0,6,4,.21];
const stages=[[0,night],[5,night],[6,dawn],[7.5,morning],[9,morning],[11,day],
              [13,noon],[14,noon],[16,day],[18,evening],[19.5,evening],
              [21,dusk],[23,night],[24,night]];

// Local-time art direction. Duration is in seconds of visible playback.
export function bedtime(now=new Date()){
  return now.getHours()<5 || now.getHours()===23;
}
export function nightRest(now=new Date(),random=Math.random){
  const h=now.getHours();
  if(h<5)return 65+random()*45;
  if(h===23)return 35+random()*25;
  return 0;
}
export function signature(kind,history,now,random){
  const h=now.getHours(),last=history.at(-1);
  const chain=h<5||h===23
    ? (kind==='cat'?['yawn','sleep']:['meh2','sorrow1'])
    : h>=5&&h<10
    ? (kind==='cat'?['sniff','listen','reach']:['fun2','fun1','joy2'])
    : h>=12&&h<15
    ? (kind==='cat'?['groom','blink','yawn','sleep']:['meh2','sorrow1'])
    : h>=16&&h<21
    ? (kind==='cat'?['listen','reach','paw']:['meh1','beg','joy2'])
    : [];
  if(!chain.length)return;
  const i=chain.indexOf(last);
  const next=chain[i+1];
  if(!next || history.slice(-4).includes(next))return;
  if((bedtime(now) && i===0) || random()<(i>=0 ? .82 : .36))return next;
}

function rhythm(now){
  const hour=now.getHours()+now.getMinutes()/60+now.getSeconds()/3600;
  const next=stages.findIndex(([h])=>h>hour);
  const [start,from]=stages[next-1], [end,to]=stages[next];
  const t=(hour-start)/(end-start), mix=t*t*(3-2*t);
  return from.map((v,i)=>v+(to[i]-v)*mix);
}

// All prone clips start and finish at the same lying pose.
export function restSequence(now=new Date(),random=Math.random){
  const quiet=1-rhythm(now).at(-1);
  const steps=['pant'];
  if(random()<.45+.5*quiet) steps.push(random()<quiet?'doze':'listen');
  if(random()<quiet) steps.push('pant');
  if(random()<quiet*quiet) steps.push('pant');
  if(quiet>.9) steps.push('pant','pant');
  return steps;
}

const groups=[['fun1','beg'],['idle1','meh2','howl'],['idle2','sorrow2'],['joy2','cheeky'],['curious','meh1']];
const links={
  idle2:['curious','meh1','fun2'], curious:['fun1','beg','idle2'],
  fun1:['joy2','cheeky'], beg:['cheeky','joy2'], joy2:['fun2','meh1'],
  fun2:['idle2','sorrow1'], meh2:['sorrow1','fun2'], sorrow1:['fun2','idle1','idle2'],
  sorrow2:['sorrow1','curious'], howl:['curious','idle2'], lap:['idle2','joy2'],
  dash:['idle2','idle1'], hype1:['idle2','joy2'], cheeky:['fun1','fun2'], meh1:['idle2','fun1']
};

function weightedClip(keys,weights,random){
  let pick=random()*weights.reduce((total,n)=>total+n,0);
  let lastEligible;
  for(let i=0;i<keys.length;i++){
    if(weights[i]<=0) continue;
    lastEligible=keys[i];
    pick-=weights[i];
    if(pick<0) return keys[i];
  }
  // Rounding near 1 can leave a tiny remainder. Never pick an excluded clip.
  return lastEligible;
}

export function chooseIdle(history,now=new Date(),random=Math.random,follow=false){
  const action=signature('dog',history,now,random);
  if(action)return action;
  const row=rhythm(now), energy=row.at(-1), last=history.at(-1);
  const settling=['sorrow1','meh2','lap','dash','hype1','return'].includes(last);
  const recent=history.slice(-4);
  const weights=clips.map((key,i)=>{
    if(recent.slice(-2).includes(key) || (key==='lap' && history.includes(key))) return 0;
    const related=groups.some(group=>group.includes(key)&&group.includes(history.at(-1)));
    const repeat=history.includes(key) ? .35 : 1;
    const link=links[last]?.includes(key);
    const abrupt=settling && ['lap','howl','fun1','beg','joy2','cheeky'].includes(key);
    const cooldown=recent.includes(key)?Math.max(0,1-3*energy):1;
    return row[i]*cooldown*repeat*(related ? .12:1)*(link ? (follow?5:2):1)*(abrupt ? .04:1);
  });
  return weightedClip(clips,weights,random);
}

// Columns: slow blink, listen, lick, yawn, sleep. Local time, including midnight.
const catHours=[
  [0,15,1,1,9,74],[4,15,1,1,9,74],[6,10,49,21,19,1],
  [8,11,49,31,8,1],[11,28,25,32,10,5],[13,19,3,4,14,60],
  [15,20,6,6,17,51],[18,13,51,31,4,1],[20,15,42,31,10,2],
  [22,26,6,8,29,31],[23.5,15,1,1,9,74],[24,15,1,1,9,74]
];
export const catLabels={blink:'慢慢眨眼',look:'聽到聲音了',lick:'舔舔鼻子',yawn:'打個哈欠',sleep:'瞇一下'};
export function catIdle(last,now=new Date(),random=Math.random){
  const h=now.getHours()+now.getMinutes()/60+now.getSeconds()/3600;
  const i=catHours.findIndex(row=>row[0]>h);
  const a=catHours[i-1],b=catHours[i],t=(h-a[0])/(b[0]-a[0]);
  const keys=['blink','look','lick','yawn','sleep'];
  const weights=keys.map((k,j)=>(a[j+1]*(1-t)+b[j+1]*t)*(k===last?0:1));
  return weightedClip(keys,weights,random);
}

// Expand alert and grooming periods while keeping the compact dock repertoire separate.
Object.assign(catLabels,{alert:'搖搖尾巴',reach:'伸手打招呼',listen:'側耳聽',sniff:'低頭聞一聞',rise:'起來囉',lie:'趴下來',stretch:'伸懶腰',paw:'伸爪拍一拍',meow:'喵～',groom:'舔爪洗臉',
  dash:'衝過來撞玻璃',lap:'繞一圈',walkout:'走出去',return:'回來囉！'});
export function roomCatIdle(history,now=new Date(),random=Math.random){
  const last=history.at(-1);
  const action=signature('cat',history,now,random);
  if(action)return action;
  const base=catIdle(last,now,random);
  const h=now.getHours();
  const active=(h>=5 && h<10)||(h>=16 && h<21);
  const standing=['alert','reach','sniff','listen'];
  if(standing.includes(last) && !standing.includes(history.at(-3)) && random()<(active ? .86 : .45)){
    const fresh=standing.filter(k=>!history.slice(-2).includes(k));
    return fresh[Math.floor(random()*fresh.length)];
  }
  const options={
    look:active?['look','reach','meow','paw','lap','stretch','alert','listen','sniff']:['look','alert','meow','listen','sniff'],
    lick:['lick','groom','groom'],
    yawn:['yawn','yawn','stretch'],
    blink:last==='sleep'?['blink','stretch']:['blink'],
    sleep:['sleep']
  }[base];
  const pool=options.filter(k=>!history.slice(-2).includes(k) && (k!=='lap'||!history.includes(k)));
  return pool.length?pool[Math.floor(random()*pool.length)]:base;
}
