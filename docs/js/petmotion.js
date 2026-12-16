// Use decoded media time so buffering, pausing and slow devices cannot desync the icons.
const cues = { hype1: 1.03, anger2: .61, anger1: .85, bite: .55 };
export function iconMotion(panel, movie) {
  const buttons = [...panel.querySelectorAll('.petActions button')];
  const jobs = [];
  function reset() {
    for (const job of jobs) job.cancel();
    jobs.length = 0;
  }
  function start(key) {
    const rects = buttons.map(b => b.getBoundingClientRect());
    const floor = panel.querySelector('footer').getBoundingClientRect().top;
    const dog = movie.getBoundingClientRect();
    const add = (i, frames, duration, delay = 0) => {
      const job = buttons[i].animate(frames, { duration, delay, fill: 'both' });
      job.pause();
      jobs.push(job);
    };
    const home = { transform:'none', opacity:1 };
    if (key === 'bite') {
      for (const [toy,dx] of [['walk',-90],['moon',60]]) {
        const side = {transform:`translateX(${dx}%) rotate(${dx/5}deg) scale(.8)`,opacity:.22};
        add(buttons.findIndex(b=>b.dataset.toy===toy),[
          {...home,easing:'ease-out'}, {...side,offset:.22}, {...side,offset:.72,easing:'ease-in-out'}, home
        ],2200);
      }
      const i = buttons.findIndex(b => b.dataset.toy === 'snack'), r = rects[i];
      const x = dog.left + dog.width*.2 - r.left - r.width/2;
      const y = dog.top + dog.height*.18 - r.top - r.height/2;
      const bite = {transform:`translate(${x}px,${y}px) rotate(35deg) scale(.02)`, opacity:0};
      add(i, [{...home,easing:'ease-in'}, {offset:.22,transform:`translate(${x*.62}px,${y*.62-22}px) rotate(-15deg) scale(.72)`,opacity:1},
        {...bite,offset:.36},{...bite,offset:.68},{transform:'scale(0)',opacity:0,offset:.69},
        {transform:'scale(1.12)',opacity:1,offset:.91},home], 2650);
    } else if (key === 'hype1' || key === 'anger1') {
      rects.forEach((r,i) => {
        const tilt = (Math.random()-.5)*64;
        const drop = floor-r.bottom-12-Math.floor(i/4)*r.height*.33;
        const drift = (Math.random()-.5)*r.width*.34;
        const at = (height,angle) => `translate(${drift}px,${height}px) rotate(${angle}deg)`;
        add(i,[{...home,easing:'ease-in'}, {offset:.34,transform:at(drop,tilt),easing:'ease-out'},
          {offset:.43,transform:at(drop-40,-tilt*.6),easing:'ease-in'},
          {offset:.52,transform:at(drop,tilt*.6)}, {offset:.57,transform:at(drop-9,tilt*.48)},
          {offset:.62,transform:at(drop,tilt*.4)}, {offset:.74,transform:at(drop,tilt*.4),easing:'ease-in-out'},
          {offset:.96,transform:at(-8,0)},home], 1980, i*14+Math.random()*110);
      });
    } else {
      // A single random cycle guarantees every icon moves to a different slot.
      const slots = rects.map((_,i)=>i);
      for (let i=slots.length-1;i>0;i--) {
        const j = Math.floor(Math.random()*i);
        [slots[i],slots[j]] = [slots[j],slots[i]];
      }
      rects.forEach((r,i) => {
        const dest=rects[slots[i]], x=dest.left-r.left, y=dest.top-r.top;
        const moved={transform:`translate(${x}px,${y}px)`};
        add(i,[{...home,easing:'ease-in-out'},{offset:.14,transform:`translate(${x/2}px,${y/2-24}px) rotate(${i%2?20:-20}deg) scale(.75)`},
          {...moved,offset:.3},{...moved,offset:.75,easing:'ease-in-out'},home], 2340);
      });
    }
  }
  let triggered = false;
  return {
    clear() { reset(); triggered = false; },
    tick(key, time, disabled) {
      const elapsed = (time-cues[key])*1000;
      if (!(elapsed >= 0)) return;
      if (!triggered) {
        triggered = true;
        if (!disabled && elapsed < 2500) start(key);
      }
      if (disabled || elapsed > 2700) reset();
      for (const job of jobs) job.currentTime = elapsed;
    }
  };
}
