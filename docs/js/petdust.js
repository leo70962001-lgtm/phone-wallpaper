// glass-phone dust.js: sweep from left to right, lift particles in a curling breeze.
// One transient canvas for the entire screen, with colour from the original glyphs.
import { glyphPixels } from './peticons.js?v=mxxhsiz5';

export function createDust(panel, reduced) {
  const layer = document.createElement('canvas');
  layer.className='petDust';
  layer.setAttribute('aria-hidden','true');
  const ctx=layer.getContext('2d');
  let particles=[], raf=0, wipes=[];
  const rand=Math.random;
  function reset() {
    cancelAnimationFrame(raf);
    raf=0;
    particles=[];
    for (const wipe of wipes) wipe.cancel();
    wipes=[];
    layer.remove();
  }
  function tick(now) {
    ctx.clearRect(0,0,layer.width,layer.height);
    let alive=false;
    for (const p of particles) {
      const t=(now-p.start)/1000, u=t/p.life;
      if (u>=1) continue;
      alive=true;
      if (t<0) continue;
      const x=p.x+(p.vx+Math.sin(t*3.1+p.phase+p.y*.07)*18)*t;
      const y=p.y+(p.vy+Math.cos(t*2.4+p.phase+p.x*.07)*16)*t-38*t*t;
      const size=p.size*(1-.65*u);
      ctx.fillStyle=t<.045?'#fff':p.color;
      ctx.globalAlpha=(1-u)**2;
      ctx.fillRect(x,y,size,size);
    }
    if (alive) raf=requestAnimationFrame(tick); else reset();
  }
  function scatter(buttons, bite=false) {
    if (reduced.matches) return;
    const box=panel.getBoundingClientRect(), now=performance.now();
    if (!raf) {
      const scale=Math.min(2,devicePixelRatio);
      layer.width=Math.ceil(box.width*scale); layer.height=Math.ceil(box.height*scale);
      ctx.scale(scale,scale);
      panel.append(layer);
    }
    for (const button of buttons) {
      const svg=button.querySelector('svg'), r=svg.getBoundingClientRect();
      if (!r.width) continue;
      const pixels=glyphPixels.get(svg);
      const delay=bite?0:Math.max(0,r.left-box.left)*.42;
      const duration=bite?240:460;
      if (!bite) {
        wipes.push(button.animate([{clipPath:'inset(-14% -14% -14% -14%)'},
          {clipPath:'inset(-14% -14% -14% 114%)'}],{duration,delay,fill:'forwards'}));
      }
      const count=buttons.length>1?360:1050;
      for(let i=0;i<count;i++){
        const x=rand(),y=rand();
        if(Math.hypot(Math.max(0,Math.abs(x-.5)-.22),Math.max(0,Math.abs(y-.5)-.22))>.28) continue;
        const j=4*(Math.floor(y*64)*64+Math.floor(x*64));
        const color=pixels && pixels[j+3]>80 ? `rgb(${pixels[j]},${pixels[j+1]},${pixels[j+2]})` :
          ['#c7f8ff','#fff','#87cde5','#d2e7ff','#7199bf'][i%5];
        const a=rand()*Math.PI*2, spread=rand()*59;
        particles.push({x:r.left-box.left+x*r.width,y:r.top-box.top+y*r.height,
          start:now+delay+duration*(.08+.8*x+.05*y+.07*rand()),life:.48+.55*rand(),
          vx:42+46*rand()+Math.cos(a)*spread,vy:-25-38*rand()+Math.sin(a)*spread,
          phase:a,size:1.2+rand()*1.65,color});
      }
    }
    if (!raf) raf=requestAnimationFrame(tick);
  }
  return {reset,scatter};
}
