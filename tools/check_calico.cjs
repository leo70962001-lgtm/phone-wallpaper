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
  page.setDefaultTimeout(18000);
  const ring=page.locator('[data-do=ring]');
  // Glass icons move continuously with parallax. Tap their actual screen centre.
  async function tapIcon(css){
    const r=await page.locator(css).boundingBox();
    await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
  }
  const shot=name=>page.screenshot({path:dir+'/'+name+'.jpg',quality:92});
  await page.goto(base+'?ui=home');
  await ring.waitFor();
  const push=async(ok=true)=>{
    const r=await ring.boundingBox();
    const x=r.x+r.width/2,y=r.y+r.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.locator('.petChoice').waitFor();
    await page.mouse.move(x,y-85,{steps:3});
    await page.locator('.petChoice.chosen').waitFor();
    if(!ok)await page.mouse.move(x,y);
    else await shot(await page.locator('.calicoRing').count()?'switch-dog':'switch-cat');
    await page.mouse.up();
    await page.locator('.petChoice').waitFor({state:'hidden'});
    assert(!await page.locator('#dogRoom').isVisible());
  };
  await push(false);
  assert(!await page.locator('.calicoRing').count());
  await push();
  await page.waitForURL(/#calico/);
  await page.waitForTimeout(1900);
  await shot('home');
  await ring.tap();
  await page.waitForURL(/ui=calico/);
  await page.locator('#dogRoom[open].isCat').waitFor();
  await page.waitForFunction(()=>document.querySelector('#dogRoom video').currentTime>.2);
  await page.waitForTimeout(700);
  await shot('cat');
  await page.locator('.petPause').tap();
  await page.locator('.petPause.stopped').waitFor();
  await tapIcon('[data-toy=love]');
  await page.waitForFunction(()=>document.querySelector('#dogRoom video').src.includes('blink.mp4') && document.querySelector('#dogRoom video').currentTime>.2);
  for(const [key,control] of [['look','[data-toy=ball]'],['lick','[data-toy=snack]'],['yawn','[data-clip=meh2]'],['sleep','[data-toy=moon]']]){
    await tapIcon(control);
    await page.waitForFunction(k=>{const v=document.querySelector('#dogRoom video');return v.src.includes('/calico/'+k+'.mp4') && v.currentTime>.25 && v.readyState>=2;},key);
    console.log('played',key);
    if(key!=='sleep')await shot('play-'+key);
  }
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
  await page.goto(base+'#calico');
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
    return v.src.includes('/sleep.mp4') && v.currentTime>.2 && !v.paused;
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
  await page.waitForURL(/#pool/);
  assert(!await page.locator('.calicoRing').count());
  assert.deepEqual(errors,[]);
  console.log('PASS',root);
 }catch(e){console.error(e);process.exitCode=1;}
 finally{if(browser)await browser.close();server.close();}
});
