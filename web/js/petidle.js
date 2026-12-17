// Relative frequencies per automatic choice, using the phone's local clock.
// Transitions interpolate between adjacent rows, including across midnight.
const clips=['idle1','idle2','fun2','sorrow1','meh2','joy2','fun1','beg','howl','curious','cheeky','lap','meh1','sorrow2'];
const sleep  =[26,5,4,35,23,1,0,0,0,4,2,0,1,4];
const morning=[10,13,24,4,9,8,6,5,1,9,6,5,5,2];
const day    =[7,9,5,3,2,14,10,9,3,14,14,10,6,3];
const evening=[12,9,6,14,10,9,5,8,1,11,10,5,4,4];
const stages=[[0,sleep],[5,sleep],[7,morning],[9,morning],[11,day],[17,day],
              [19,evening],[21,evening],[23,sleep],[24,sleep]];

const groups=[['fun1','beg'],['idle1','meh2','howl'],['idle2','sorrow2'],['joy2','cheeky'],['curious','meh1']];
const links={
  idle2:['curious','meh1','fun2'], curious:['fun1','beg','idle2'],
  fun1:['joy2','cheeky'], beg:['cheeky','joy2'], joy2:['fun2','meh1'],
  fun2:['idle2','sorrow1'], meh2:['sorrow1','fun2'], sorrow1:['fun2','curious'],
  sorrow2:['sorrow1','curious'], howl:['curious','idle2'], lap:['idle2','joy2'],
  cheeky:['fun1','fun2'], meh1:['idle2','fun1']
};

export function chooseIdle(history,now=new Date(),random=Math.random,follow=false){
  const hour=now.getHours()+now.getMinutes()/60;
  const next=stages.findIndex(([h])=>h>hour);
  const [start,from]=stages[next-1], [end,to]=stages[next];
  const mix=(hour-start)/(end-start);
  const weights=clips.map((key,i)=>{
    if(history.slice(-4).includes(key) || (key==='lap' && history.includes(key))) return 0;
    const related=groups.some(group=>group.includes(key)&&group.includes(history.at(-1)));
    const repeat=history.includes(key) ? .35 : 1;
    const link=follow && links[history.at(-1)]?.includes(key);
    return (from[i]*(1-mix)+to[i]*mix)*repeat*(related ? .12:1)*(link?9:1);
  });
  let pick=random()*weights.reduce((total,n)=>total+n,0);
  for(let i=0;i<clips.length;i++){
    pick-=weights[i];
    if(pick<0) return clips[i];
  }
  return 'idle1';
}
