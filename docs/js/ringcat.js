import { catIdle } from './petidle.js?v=mxxntusj';

const clips={blink:[0,28],look:[28,20],lick:[48,20],yawn:[68,20],sleep:[0,82],meow:[88,20],groom:[108,28]};
export class RingCat {
  constructor(btn){
    this.btn=btn;
    this.parts=['.dIn','.dUp'].map(selector=>{
      const el=document.createElement('canvas');
      el.className='catFrame';
      el.width=160;
      el.height=176;
      btn.querySelector(selector).append(el);
      return el.getContext('2d');
    });
    this.still=matchMedia('(prefers-reduced-motion: reduce)');
    this.key=catIdle(null);
    this.time=0;
  }
  tick(dt,ex,ey){
    if(!this.sheet){
      this.sheet=new Image();
      this.sheet.src='./assets/play/calico/ring.webp'+new URL(import.meta.url).search;
    }
    if(!this.sheet.naturalWidth)return;
    this.time+=Math.min(dt,.1)*10.5;
    if(this.time>=clips[this.key][1]){
      const next=catIdle(this.key);
      if(next==='look' && this.key!=='meow' && Math.random()<.45)this.key='meow';
      else if(next==='lick' && this.key!=='groom' && Math.random()<.5)this.key='groom';
      else this.key=next;
      this.time=0;
    }
    let i=this.still.matches?0:Math.floor(this.time);
    if(this.key==='sleep' && i>=12){
      // Hold the closed-eye breathing loop before playing the wake-up.
      i=i>=66?i-54:12+Math.min((i-12)%9,9-(i-12)%9);
    }
    const frame=clips[this.key][0]+i;
    for(const g of this.parts){
      if(!this.still.matches) g.canvas.style.transform='translate('+(-ex*2.6)+'%,'+(ey*2)+'%)';
      if(frame===this.frame)continue;
      g.clearRect(0,0,160,176);
      g.drawImage(this.sheet,frame%10*160,Math.floor(frame/10)*176,160,176,0,0,160,176);
    }
    this.frame=frame;
    this.btn.classList.add('catReady');
  }
}
