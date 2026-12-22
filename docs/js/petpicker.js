// The centre button owns this gesture. Ordinary clicks still bubble to Home.
export function setupPetPicker(home){
  const ring=home.el.querySelector('[data-do="ring"]');
  const bubble=document.createElement('div');
  bubble.className='petChoice';
  bubble.hidden=true;
  bubble.innerHTML='<div><canvas width="160" height="160"></canvas></div><b></b>';
  bubble.setAttribute('aria-hidden','true');
  home.el.append(bubble);
  let cat=false,press,blocked=false;
  function select(value){
    cat=value;
    ring.classList.toggle('calicoRing',value);
    ring.setAttribute('aria-label',value?'開啟三花貓互動頁':'開啟柴犬互動頁');
    ring.title='長按往上推切換成'+(value?'柴犬':'三花貓');
    ring.setAttribute('aria-description',ring.title+'，鍵盤按向上鍵切換');
    try{localStorage.setItem('wall.pet',value?'calico':'shiba');}catch{}
  }
  function swap(){
    select(!cat);
    home.toast(cat?'三花貓來了，點圓鈕陪牠玩':'柴犬回來了，點圓鈕陪牠玩');
  }
  function cancel(){
    clearTimeout(press?.timer);
    press=null;
    home.pressure=home.pull=home.speed=0;
    home.glass.panels.get('petLens').r=null;
    ring.style.removeProperty('transform');
    ring.style.removeProperty('--glint');
    bubble.firstChild.classList.remove('live');
    bubble.hidden=true;
    ring.classList.remove('picking');
  }
  function aim(x,y){
    const d=press.y-y;
    home.pressure=Math.min(1,Math.max(0,d/press.size));
    press.chosen=d>press.size*.65 && Math.abs(x-press.x)<press.size*1.25;
    bubble.classList.toggle('chosen',press.chosen);
    bubble.querySelector('b').textContent=press.chosen?'放開切換':'↑ 上推換'+(cat?'柴犬':'三花貓');
  }
  ring.addEventListener('contextmenu',e=>e.preventDefault());
  ring.addEventListener('pointerdown',e=>{
    e.stopPropagation();
    if(!e.isPrimary || e.button!==0 || press)return;
    blocked=false;
    ring.setPointerCapture(e.pointerId);
    const r=ring.getBoundingClientRect(),h=home.el.getBoundingClientRect();
    press={id:e.pointerId,x:e.clientX,y:e.clientY,size:r.width};
    press.timer=setTimeout(()=>{
      blocked=true;
      bubble.style.left=(r.left+r.width/2-h.left)+'px';
      bubble.style.top=(r.top-h.top-r.width*.24)+'px';
      bubble.classList.toggle('showDog',cat);
      bubble.hidden=false;
      ring.classList.add('picking');
      aim(press.x,press.y);
    },420);
  });
  ring.addEventListener('pointermove',e=>{
    if(e.pointerId!==press?.id)return;
    if(!bubble.hidden)aim(e.clientX,e.clientY);
    else if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>15){blocked=true;cancel();}
  });
  ring.addEventListener('pointerup',e=>{
    if(e.pointerId!==press?.id)return;
    if(!bubble.hidden)aim(e.clientX,e.clientY);
    const ok=press.chosen;
    cancel();
    if(ok)swap();
  });
  for(const event of ['pointercancel','lostpointercapture'])ring.addEventListener(event,e=>{
    if(e.pointerId===press?.id){blocked=true;cancel();}
  });
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
  ring.addEventListener('click',e=>{
    if(blocked && e.detail){e.preventDefault();e.stopPropagation();}
    blocked=false;
  },true);
  ring.addEventListener('keydown',e=>{
    if(e.key==='ArrowUp'&&!e.repeat){e.preventDefault();e.stopPropagation();cancel();swap();}
  });
  return {select,get cat(){return cat;}};
}
