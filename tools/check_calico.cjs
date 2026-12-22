const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const file=require('node:fs'),path=require('node:path');
const root=path.resolve(process.argv[2]||'web');
const dir='work/pet/calico';
const server=require('node:http').createServer((req,res)=>{
  const f=path.resolve(root,'.'+(req.url.split('?')[0] || '/'));
  if(!f.startsWith(root+path.sep)&&f!==root){res.writeHead(403);return res.end();}
  const p=f===root?path.join(root,'index.html'):f;
  const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.mp4':'video/mp4','.json':'application/json','.webp':'image/webp'};
  file.readFile(p,(err,data)=>{
    if(err){res.writeHead(404);return res.end();}
    res.setHeader('Content-Type',mime[path.extname(p)]||'application/octet-stream');
    res.end(data);
  });
});
server.listen(0,'127.0.0.1',async()=>{
 let browser;
 try{
  const base='http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  const page=await browser.newPage({viewport:{width:390,height:740},hasTouch:true});
  const errors=[];
  page.on('response',r=>{if(r.url().includes('/calico/') && r.status()>=400)errors.push(r.url());});
  page.on('pageerror',e=>{console.log(e.message);errors.push(e.message);});
  page.on('requestfailed',r=>console.log(r.url().slice(0,100),r.failure().errorText));
  page.setDefaultTimeout(30000);
  const ring=page.locator('[data-do=ring]');
  // Glass icons move continuously with parallax. Tap their actual screen centre.
  async function tapIcon(css){
    const r=await page.locator(css).boundingBox();
    await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
  }
  const shot=name=>page.screenshot({path:dir+'/'+name+'.jpg',quality:92});
  if(process.argv.includes('--night')){
    await page.clock.setFixedTime(new Date(2026,11,22,0,2));
    for(const [pet,sleep,awake] of [['calico','nap','stretch'],['shiba','nap','fun2']]){
      await page.goto(base+'?ui='+pet+'#pool');
      await page.waitForFunction(k=>{
        const v=document.querySelector('#dogRoom video');
        return v.loop && v.src.includes('/'+k+'.mp4') && v.currentTime>.15;
      },sleep);
      const start=Date.now();
      await page.waitForTimeout(6000);
      await shot('night-'+pet);
      assert(await page.locator('#dogRoom video').evaluate(v=>v.loop&&!v.paused));
      if(process.argv.includes('--duration')){
        await page.waitForFunction(()=>document.querySelector('#dogRoom video').src.includes('/wake.mp4'),null,{timeout:130000});
        const elapsed=(Date.now()-start)/1000;
        console.log('sleep seconds',pet,elapsed);
        assert(elapsed>60 && elapsed<125);
        continue;
      }
      await tapIcon('[data-clip=fun2]');
      await page.waitForFunction(k=>{
        const v=document.querySelector('#dogRoom video');
        return v.src.includes('/'+k) && v.currentTime>.1 && !v.loop;
      },awake);
      console.log('night rest and wake',pet);
    }
    assert.deepEqual(errors,[]);
    return;
  }
  await page.goto(base+'?ui=home#pool');
  await ring.waitFor();
  const checkGlass=async held=>{
    const state=await ring.evaluate(el=>[
      getComputedStyle(el.querySelector('svg')).opacity,
      getComputedStyle(el,'::after').content!=='none',
      !!el.style.transform
    ]);
    assert.deepEqual(state,held?['0.24',true,true]:['1',false,false]);
  };
  await checkGlass(false);
  await page.locator('.dog.ready').waitFor();
  await page.waitForTimeout(450);
  await shot('ring-dog');
  const push=async(ok=true)=>{
    const r=await ring.boundingBox();
    const x=r.x+r.width/2,y=r.y+r.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    await checkGlass(false);
    await page.locator('.petChoice').waitFor();
    await page.mouse.move(x,y-85,{steps:3});
    await page.locator('.petChoice.chosen').waitFor();
    await page.waitForFunction(()=>!!document.querySelector('.picking')?.style.transform);
    await checkGlass(true);
    if(!ok)await page.mouse.move(x,y);
    else await page.locator('.petChoice .live').waitFor();
    if(ok)await shot(await page.locator('.calicoRing').count()?'switch-dog':'switch-cat');
    await page.mouse.up();
    await page.locator('.petChoice').waitFor({state:'hidden'});
    await checkGlass(false);
    assert.equal(new URL(page.url()).hash,'#pool');
    assert(!await page.locator('#dogRoom').isVisible());
  };
  await push(false);
  assert(!await page.locator('.calicoRing').count());
  await push();
  await page.locator('.calicoRing').waitFor();
  await page.waitForTimeout(1900);
  const catIcon=page.locator('.calicoRing.catReady .dIn .catFrame');
  await catIcon.waitFor();
  const image=await catIcon.evaluate(c=>c.toDataURL());
  await page.waitForFunction(data=>document.querySelector('.dIn .catFrame').toDataURL()!==data,image);
  await shot('home');
  const contour=await catIcon.evaluate(c=>{
    const data=c.getContext('2d').getImageData(0,0,160,176).data;
    let max=0,count=0;
    for(let i=3;i<data.length;i+=4)if(data[i]>80){
      const j=(i-3)/4;
      max=Math.max(max,Math.hypot(Math.abs(j%160-79.5)+1.6,Math.abs(Math.floor(j/160)-95.5)+1.5));
      count++;
    }
    return {max,count};
  });
  assert(contour.max<75 && contour.count>1000,JSON.stringify(contour));
  console.log('ring',contour);
  if(process.argv.includes('--ring')){assert.deepEqual(errors,[]);return;}
  await ring.tap();
  await page.waitForURL(/ui=calico/);
  await page.locator('#dogRoom[open].isCat').waitFor();
  await page.waitForFunction(()=>document.querySelector('#dogRoom video').currentTime>.2);
  await page.waitForTimeout(700);
  await shot('cat');
  const waitClip=(key,t=.18)=>page.waitForFunction(([k,time])=>{
    const v=document.querySelector('#dogRoom video');
    return v.src.includes('/calico/'+k+'.mp4') && v.currentTime>=time && v.readyState>=2;
  },[key,t]);
  assert.equal(await page.locator('.petActions button').count(),19);
  assert(!await page.locator('.petActions button[title=undefined]').count());
  if(process.argv.includes('--groom')){
    await tapIcon('[data-clip=idle2]');
    await waitClip('groom',.9);
    await shot('groom-light');
    await waitClip('groom',2.1);
    await page.waitForFunction(()=>{
      const v=document.querySelector('#dogRoom video');
      return !v.src.includes('/groom.mp4') && v.currentTime>.15 && !v.paused;
    });
    await shot('groom-exit');
    assert.deepEqual(errors,[]);
    console.log('groom playback and transition passed');
    return;
  }
  if(process.argv.includes('--actions')){
    for(const [clip,control] of [['stretch','fun2'],['groom','idle2'],['meow','howl'],['alert','sorrow2'],['reach','fun1'],['meow','beg'],['listen','beg'],['lick','joy2'],['sniff','joy2'],['dash','dash']]){
      await tapIcon('[data-clip='+control+']');
      await waitClip(clip,clip==='dash'?1.55:.82);
      if(clip==='dash')await page.waitForFunction(()=>[...document.querySelectorAll('.petActions button')].some(b=>b.style.transform.includes('rotate(')));
      await shot('action-'+clip);
      console.log('played',clip);
    }
    await waitClip('dash',3.25);
    await shot('pressed');
    await waitClip('dash',4.6);
    await shot('slide');
    await waitClip('dash',6.45);
    await tapIcon('[data-toy=walk]');
    await waitClip('lap',3.9);
    assert.equal(await page.locator('.petFront').evaluate(e=>e.style.opacity),'1');
    await shot('front');
    await waitClip('lap',10.8);
    await tapIcon('[data-toy=walk]');
    await waitClip('walkout',.7);
    await page.waitForFunction(()=>document.querySelector('.petPause').disabled);
    await page.locator('.playField').evaluate(el=>el.click());
    await waitClip('return',1.6);
    await shot('return');
    await waitClip('return',2.3);
    console.log('walk and recall passed');
    for(const [source,key] of [['anger2','meow'],['anger1','paw'],['hype1','paw']]){
      await tapIcon('[data-clip='+source+']');
      await page.waitForFunction(k=>document.querySelector('[data-clip='+k+']').getAttribute('aria-pressed')==='true',source);
      await waitClip(key,1.02);
      await shot('icons-'+source);
      // A busy software renderer can skip the last 77 ms of the clip.
      // Check the next state rather than relying on a final-frame callback.
      await page.waitForFunction(k=>{
        const b=document.querySelector('[data-clip='+k+']');
        return b.getAttribute('aria-pressed')==='false' && !b.style.transform;
      },source);
    }
    console.log('cat icon actions passed');
  }
  await page.locator('.petPause').tap();
  await page.locator('.petPause.stopped').waitFor();
  await tapIcon('[data-toy=love]');
  await page.waitForFunction(()=>document.querySelector('#dogRoom video').src.includes('blink.mp4') && document.querySelector('#dogRoom video').currentTime>.2);
  for(const [key,control] of [['paw','[data-toy=ball]'],['lick','[data-toy=snack]'],['yawn','[data-clip=meh2]'],['settle','[data-toy=moon]']]){
    await tapIcon(control);
    await page.waitForFunction(k=>{const v=document.querySelector('#dogRoom video');return v.src.includes('/calico/'+k+'.mp4') && v.currentTime>.25 && v.readyState>=2;},key);
    console.log('played',key);
    if(key==='paw'){
      await waitClip('paw',.57);
      await page.locator('.petPause').tap();
      const read=()=>page.evaluate(()=>[document.querySelector('#dogRoom video').currentTime,
        document.querySelector('.petEffect').getAnimations()[0].currentTime/1000]);
      const a=await read();
      await page.waitForTimeout(350);
      const b=await read();
      assert(Math.abs(b[1]-b[0])<.16 && Math.abs(a[1]-b[1])<.09,JSON.stringify([a,b]));
      await shot('paw-sync');
      await page.locator('.petPause').tap();
    }
    await shot('play-'+key);
  }
  await waitClip('nap');
  await page.waitForTimeout(2300);
  assert(await page.locator('#dogRoom video').evaluate(v=>v.loop && !v.paused && v.src.includes('/nap.mp4')));
  await page.locator('.playField').evaluate(el=>el.click());
  await waitClip('wake');
  await waitClip('stretch');
  console.log('continuous nap and tap-to-wake passed');
  await page.keyboard.press('ArrowRight');await page.waitForTimeout(500);await shot('plain');
  await page.keyboard.press('ArrowLeft');
  await page.locator('.petBack').tap();
  await page.locator('#dogRoom').waitFor({state:'hidden'});
  await push();
  await page.waitForURL(/#pool/);
  await ring.tap();
  await page.waitForURL(/ui=shiba/);
  await page.waitForFunction(()=>document.querySelector('#dogRoom video').currentTime>.1);
  assert(!await page.locator('.isCat').count());
  await page.waitForTimeout(500);
  await shot('shiba-check');
  await page.evaluate(()=>{localStorage.setItem('wall.scene','calico');localStorage.setItem('wall.beforeCat','cat');});
  await page.goto(base+'#calico');
  await page.waitForURL(/#cat$/);
  await page.locator('#quickGlass').waitFor();
  await page.waitForTimeout(900);
  await shot('lock');
  await page.goto(base+'?ui=calico#calico');
  await page.locator('#dogRoom.isCat[open]').waitFor();
  await page.waitForFunction(()=>document.querySelector('#dogRoom video').currentTime>.1);
  // Exercise queued input during sleep on this server without Range support.
  await page.locator('.petPause').tap();
  await page.locator('.petPause.stopped').waitFor();
  await tapIcon('[data-toy=moon]');
  await page.waitForFunction(()=>{
    const v=document.querySelector('#dogRoom video');
    return v.src.includes('/settle.mp4') && v.currentTime>.2 && !v.paused;
  });
  await tapIcon('[data-clip=meh1]');
  await page.locator('.turn').tap();
  await page.locator('.petGlass').waitFor({state:'hidden'});
  await page.waitForFunction(()=>{
    const v=document.querySelector('#dogRoom video');
    return v.src.includes('/look.mp4') && v.currentTime>.1 && !v.paused;
  });
  await page.locator('.petBack').tap();
  await page.locator('#dogRoom').waitFor({state:'hidden'});
  await ring.focus();
  await page.keyboard.press('ArrowUp');
  await page.waitForURL(/#cat$/);
  assert(!await page.locator('.calicoRing').count());
  await page.reload();
  await ring.waitFor();
  assert.equal(new URL(page.url()).hash,'#cat');
  assert(!await page.locator('.calicoRing').count());
  assert.deepEqual(errors,[]);
  console.log('PASS',root);
 }catch(e){console.error(e);process.exitCode=1;}
 finally{if(browser)await browser.close();server.close();}
});
