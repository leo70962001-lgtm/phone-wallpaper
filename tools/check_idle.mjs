import {bedtime,nightRest,signature,chooseIdle,restSequence,catIdle,roomCatIdle} from '../web/js/petidle.js';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
// Test both sides of midnight and the first automatic action after waking.
for(const [hour,min,max] of [[22,0,0],[23,35,60],[0,65,110],[4,65,110],[5,0,0]]){
  const now=new Date(2026,11,22,hour,0);
  assert.equal(bedtime(now),min>0);
  assert.equal(nightRest(now,()=>0),min);
  assert.equal(nightRest(now,()=>1),max);
  if(min){
    assert.equal(roomCatIdle(['yawn'],now,()=>.99),'sleep');
    assert.equal(chooseIdle(['meh2'],now,()=>.99),'sorrow1');
  }
}
for(const [hour,pet,sequence] of [
  [7,'dog',['fun2','fun1','joy2']], [18,'dog',['meh1','beg','joy2']],
  [7,'cat',['sniff','listen','reach']], [18,'cat',['listen','reach','paw']],
  [13,'cat',['groom','blink','yawn','sleep']]
]){
  const history=[];
  for(const key of sequence){
    assert.equal(signature(pet,history,new Date(2026,11,22,hour),()=>0),key);
    history.push(key);
  }
}
// Probe both ends of the random interval across every time transition.
{
  let history=[], lastCat=null, follow=false;
  for(let minute=0;minute<1440;minute++){
    const now=new Date(2026,11,22,0,minute,59);
    for(const x of [0,.5,1-Number.EPSILON]){
      const dog=chooseIdle(history,now,()=>x,follow);
      follow=!follow;
      const cat=catIdle(lastCat,now,()=>x);
      assert(dog && !history.slice(-2).includes(dog), `dog repeat at minute ${minute}, random ${x}`);
      assert(cat && cat!==lastCat);
      history=[...history.slice(-5),dog];
      lastCat=cat;
    }
  }
}
let seed=131;
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const seen=new Set(), stats=[];
for(let h=0;h<24;h++){
  let hist=[],linked=false,quiet=0,play=0,length=0;
  for(let i=0;i<10000;i++){
    const now=new Date(2026,11,17,h,i%60,i%59);
    linked=!linked&&rand()<.57;
    const k=chooseIdle(hist,now,rand,linked);
    assert(!hist.slice(-2).includes(k));
    seen.add(k);
    hist=[...hist.slice(-8),k];
    if(['sorrow1','idle1','meh2'].includes(k)) quiet++;
    if(['lap','joy2','fun1','beg','cheeky','howl'].includes(k)) play++;
    const steps=restSequence(now,rand);
    assert(steps[0]==='pant' && steps.length<=6);
    steps.forEach(s=>seen.add(s));
    length+=steps.length;
  }
  stats.push({h,quiet:quiet/100,play:play/100,rest:length/10000});
}
for(const k of seen) assert(existsSync(new URL('../web/assets/play/'+k+'.mp4',import.meta.url)),k);
assert.equal(seen.size,17);
assert(stats[2].play===0 && stats[2].rest>stats[13].rest);
for(const h of [8,18]) assert(stats[h].play>stats[13].play && stats[h].quiet<stats[13].quiet);
console.table(stats.filter(s=>[2,6,8,11,13,18,21].includes(s.h)));

const cats=[];
for(let h=0;h<24;h++){
  let last=null,active=0,sleep=0;
  for(let i=0;i<10000;i++){
    const key=catIdle(last,new Date(2026,11,17,h,i%60,i%59),rand);
    assert.notEqual(key,last);
    if(key==='look'||key==='lick')active++;
    if(key==='sleep')sleep++;
    last=key;
  }
  cats.push({h,active:active/100,sleep:sleep/100});
}
for(const h of [6,18]){
  assert(cats[h].active>cats[13].active+35);
  assert(cats[h].active>cats[2].active+45);
}
assert(stats[8].play>stats[13].play+30 && stats[18].play>stats[13].play+35);
console.table(cats.filter(s=>[2,6,8,11,13,18,21].includes(s.h)));
const repertoire=new Set();
for(let h=0;h<24;h++){
  let history=[],trips=0;
  for(let i=0;i<1000;i++){
    const key=roomCatIdle(history,new Date(2026,11,17,h,i%60),rand);
    assert(key && key!==history.at(-1));
    if(key==='lap')trips++;
    repertoire.add(key);
    history=[...history.slice(-8),key];
  }
  if([6,18].includes(h))assert(trips>0);
  if([2,13,23].includes(h))assert.equal(trips,0);
}
assert.equal(repertoire.size,14);
for(const k of repertoire)assert(existsSync(new URL('../web/assets/play/calico/'+k+'.mp4',import.meta.url)),k);
