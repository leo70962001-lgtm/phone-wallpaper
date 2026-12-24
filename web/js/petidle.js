// Relative frequencies per automatic choice, using the phone's local clock.
// Transitions interpolate between adjacent rows, including across midnight.
const clips=['idle1','idle2','fun2','sorrow1','meh2','joy2','fun1','beg','howl','curious','cheeky','lap','meh1','sorrow2'];
// Last column controls the pacing of a sequence, not the odds of a clip.
const night  =[40,4,6,46,30,0,0,0,0,3,0,0,2,3,.03];
const dawn   =[15,13,32,9,17,4,2,2,0,9,3,2,5,2,.46];
const morning=[6,18,17,2,3,15,9,7,1,14,9,15,6,2,.94];
const day    =[11,14,6,6,4,10,7,6,2,17,9,6,10,3,.65];
const noon   =[27,7,7,29,17,3,1,1,0,8,2,1,4,4,.22];
const evening=[6,14,6,3,3,18,12,14,2,13,15,16,6,2,1];
const dusk   =[18,10,8,19,14,7,3,5,0,11,4,2,6,4,.36];
const stages=[[0,night],[5,night],[6,dawn],[7.5,morning],[9,morning],[11,day],
              [13,noon],[14,noon],[16,day],[18,evening],[19.5,evening],
              [21,dusk],[23,night],[24,night]];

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

export function chooseIdle(history,now=new Date(),random=Math.random,follow=false){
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
    // 時段差異拉大：權重取 1.8 次方，每個時段的主要動作更突出，冷門動作更少見。
    return row[i]**1.8*cooldown*repeat*(related ? .12:1)*(link ? (follow?5:2):1)*(abrupt ? .04:1);
  });
  let pick=random()*weights.reduce((total,n)=>total+n,0);
  for(let i=0;i<clips.length;i++){
    pick-=weights[i];
    if(pick<0) return clips[i];
  }
  return 'idle1';
}
