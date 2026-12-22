// Full-body ComfyUI clips share the same standing frame, footprint and scale.
const clips={alert:[0,20],sniff:[20,28],listen:[48,20],reach:[68,20]};
export class RingCat {
  constructor(btn){
    this.btn=btn;
    this.parts=['.dIn'].map(selector=>{
      const el=document.createElement('canvas');
      el.className='catFrame';
      el.width=160;
      el.height=176;
      btn.querySelector(selector).append(el);
      return el.getContext('2d');
    });
    this.still=matchMedia('(prefers-reduced-motion: reduce)');
    this.key='alert';
    this.time=0;
    this.history=[];
  }
  next(){
    this.history=[...this.history.slice(-1),this.key];
    const hour=new Date().getHours();
    const active=hour>=5 && hour<10 || hour>=16 && hour<21;
    const choices=Object.keys(clips).filter(k=>!this.history.includes(k));
    const lead=hour<10?'sniff':'listen';
    const favourite=active?(this.key===lead?'reach':lead):'alert';
    const weighted=choices.flatMap(k=>Array(k===favourite?7:1).fill(k));
    return weighted[Math.floor(Math.random()*weighted.length)];
  }
  tick(dt,ex,ey){
    if(!this.sheet){
      this.sheet=new Image();
      this.sheet.src='./assets/play/calico/ring.webp'+new URL(import.meta.url).search;
    }
    if(!this.sheet.naturalWidth)return;
    if(!this.still.matches)this.time+=Math.min(dt,.1)*10.5;
    if(this.time>=clips[this.key][1]){
      this.key=this.next();
      this.time=0;
    }
    const frame=this.still.matches?0:clips[this.key][0]+Math.floor(this.time);
    for(const g of this.parts){
      g.canvas.style.transform=this.still.matches?'none':'translate('+(-ex*.85)+'%,'+(ey*.7)+'%)';
      if(frame===this.frame)continue;
      g.clearRect(0,0,160,176);
      g.drawImage(this.sheet,frame%10*160,Math.floor(frame/10)*176,160,176,0,0,160,176);
    }
    this.frame=frame;
    this.btn.classList.add('catReady');
  }
}
