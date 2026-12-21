import { makeFall } from './petfall.js?v=mxxvwqop';

// All timings are relative to decoded video time. Only the normal contact
// response samples silhouettes. Larger actions have their own impact cues.
const cues = { dash: 38/28, hype1: 1.52, anger2: .62, anger1: .85, bite: .16, love: .32 };
const duration = key => key==='dash' ? 4.94 : 2.66;
export function iconMotion(panel, movie) {
  const buttons = [...panel.querySelectorAll('.petActions button')];
  const jobs = [];
  let fall=null, started=false, previous=null, last=0;
  const springs=buttons.map(()=>({x:0,y:0,vx:0,vy:0}));
  // Cat paw contact is earlier than the dog's jump. Run the same physical
  // response over the remaining media time, including the return to the grid.
  function progress(key,time){
    if(panel.classList.contains('isCat')){
      if(['anger1','anger2','hype1'].includes(key))return (time-.72)*2.45;
      if(key==='love')return (time-.18)*1.1;
    }
    return time-cues[key];
  }
  function reset() {
    fall?.dispose();
    fall=null;
    for(const job of jobs) job.cancel();
    jobs.length=0;
    if (previous) buttons.forEach((b,i)=>{
      b.style.transform='';
      springs[i]={x:0,y:0,vx:0,vy:0};
    });
    previous=null;
    last=0;
  }
  function impact(key) {
    const cat=panel.classList.contains('isCat');
    const rects=buttons.map(b=>b.querySelector('svg').getBoundingClientRect());
    const dog=movie.getBoundingClientRect();
    const at=(x,y)=>({x:dog.left+x*dog.width,y:dog.top+y*dog.height});
    const home={transform:'none',opacity:1};
    const add=(i,frames,duration,delay=0)=>{
      const job=buttons[i].animate(frames,{duration,delay,fill:'both'});
      job.pause();
      jobs.push(job);
    };
    if (key==='dash') {
      const source=cat?at(.405,.64):at(.405,.59);
      fall=makeFall(panel,buttons,source,true);
      const box=panel.getBoundingClientRect();
      const ripple=panel.querySelector('.petRipple');
      ripple.style.left=source.x-box.left+'px';
      ripple.style.top=source.y-box.top+'px';
      // One pressure wave, followed by a small damped recoil of the glass.
      const ring=ripple.animate([
        {transform:'translate(-50%,-50%) scale(.08)',opacity:0},
        {transform:'translate(-50%,-50%) scale(.44,.32)',opacity:.92,offset:.18},
        {transform:'translate(-50%,-50%) scale(1.82,1.58)',opacity:0}
      ],{duration:430,fill:'both',easing:'ease-out'});
      const bump=panel.querySelector('.petActions').animate([
        {translate:'none'}, {translate:'0 5px'}, {translate:'-3px -3px'},
        {translate:'2px 1px'}, {translate:'none'}
      ],{duration:260,composite:'add'});
      ring.pause(); bump.pause(); jobs.push(ring,bump);
    } else if (key==='hype1'||key==='anger1') {
      fall=makeFall(panel,buttons,cat?at(.465,.65):key==='hype1'?at(.41,.77):at(.31,.49));
    } else if (key==='bite'||key==='love') {
      const eating=key==='bite';
      const index=buttons.findIndex(b=>b.dataset.toy===(eating?'snack':'love'));
      const r=rects[index], target=cat?at(.53,eating ? .684 : .63):eating?at(.201,.402):at(.29,.47);
      const dx=target.x-r.left-r.width/2, dy=target.y-r.top-r.height/2;
      const frames=[];
      // A single ballistic arc. The actual glass tile flies out of its slot.
      for(let i=0;i<=18;i++){
        const t=i/18, arc=4*t*(1-t);
        frames.push({offset:t*.49,opacity:1,transform:`translate(${dx*t+arc*dog.width*.085}px,${dy*t-arc*dog.width*.16}px) rotate(${arc*22}deg) scale(${1-t*.46})`});
      }
      if(eating){
        const swallowed={opacity:0,transform:`translate(${dx}px,${dy}px) scale(.03)`};
        frames.push({...swallowed,offset:.56},{...swallowed,offset:.74},{opacity:0,transform:'scale(0)',offset:.75});
      } else {
        frames.push({offset:.61,transform:`translate(${dx}px,${dy+8}px) scale(.63)`,easing:'ease-in-out'});
      }
      frames.push({offset:.93,opacity:1,transform:'scale(1.09)'},home);
      add(index,frames,eating?1610:2050);
    } else {
      // A bark propagates outward from the muzzle. Each icon takes its own
      // curved path instead of moving across the grid at a constant speed.
      const mouth=cat?at(.53,.684):at(.26,.47);
      const slots=rects.map((_,i)=>i);
      for(let i=slots.length-1;i>0;i--){
        const j=Math.floor(Math.random()*i);
        [slots[i],slots[j]]=[slots[j],slots[i]];
      }
      rects.forEach((r,i)=>{
        const dest=rects[slots[i]],x=dest.left-r.left,y=dest.top-r.top;
        const turn=i%2?1:-1, bend=Math.min(45,Math.hypot(x,y)*.21);
        const moved={transform:`translate(${x}px,${y}px)`};
        const delay=260*Math.hypot(r.left-mouth.x,r.top-mouth.y)/dog.height;
        add(i,[{...home,easing:'ease-in'},{offset:.14,transform:`translate(${x/2+turn*bend}px,${y/2-bend}px) rotate(${turn*19}deg) scale(.83)`,easing:'ease-out'},
          {...moved,offset:.31},{...moved,offset:.65,easing:'ease-in-out'},
          {transform:`translate(${-x*.025}px,${-y*.025}px)`,offset:.94},home],2080,delay);
      });
    }
  }

  function brush(frame,time) {
    const box=movie.getBoundingClientRect();
    const rects=buttons.map(b=>b.querySelector('svg').getBoundingClientRect());
    const dt=Math.min(.1,time-last);
    const {data,width,height}=frame;
    if(previous && dt>0 && box.width) {
      rects.forEach((r,i)=>{
        const s=springs[i];
        let dx=0,dy=0,n=0;
        // Only newly occupied pixels push the glass. Resting fur exerts no force.
        for(let a=-3;a<=3;a++) for(let b=-3;b<=3;b++){
          const x=Math.round((r.left+r.width*(.5+a/7)-box.left-s.x)*width/box.width);
          const y=Math.round((r.top+r.height*(.5+b/7)-box.top-s.y)*height/box.height);
          if(x<0||y<0||x>=width||y>=height) continue;
          const p=(y*width+x)*4+3;
          if(data[p]>160 && previous[p]<85){dx-=a;dy-=b;n++;}
        }
        if(n>=3){
          const gain=Math.min(1,n/10)*r.width*1.4/n;
          s.vx+=dx*gain; s.vy+=dy*gain;
        }
        const steps=Math.ceil(dt*120),h=dt/steps;
        for(let j=0;j<steps;j++) for(const axis of ['x','y']){
          const v='v'+axis;
          s[v]-=h*(155*s[axis]+14*s[v]);
          s[axis]=Math.max(-r.width*.26,Math.min(r.width*.26,s[axis]+s[v]*h));
        }
        buttons[i].style.transform=Math.abs(s.x)+Math.abs(s.y)>.15?
          `translate(${s.x}px,${s.y}px) rotate(${s.x*.55}deg)`:'';
      });
    }
    previous=data;
    last=time;
  }

  return {
    clear(){reset();started=false;},
    advance(key,time) {
      if (!started) return;
      const elapsed=progress(key,time);
      if (elapsed<0 || elapsed>=duration(key)) return;
      fall?.draw(elapsed);
      for(const job of jobs) job.currentTime=elapsed*1000;
    },
    tick(key,time,disabled,frame){
      if(disabled){this.clear();return;}
      if(!(key in cues)){brush(frame,time);return;}
      const elapsed=progress(key,time);
      if(elapsed<0)return;
      if(elapsed>=duration(key)){if(started)this.clear();return;}
      if(!started){started=true;impact(key);}
      this.advance(key,time);
    }
  };
}
