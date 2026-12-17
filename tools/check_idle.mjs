import {chooseIdle,restSequence} from '../web/js/petidle.js';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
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
    assert(steps[0]==='pant' && steps.length<=4);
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
