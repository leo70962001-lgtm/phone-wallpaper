"""Cat clips with the same MiniMax H3 graph as the Shiba (tools/shiba_h3.json), run in-process.
  D:\\ComfyUI\\app\\.venv\\Scripts\\python.exe tools/cat_render.py D:\\ComfyUI\\app [key ...] [--fresh] [--size=576]
Master: tools/cat-full.png (Gemini, full body on a flat chroma-key green plate #01AF3E:
        the calico's white fur is too close to the Shiba's light gray plate to key).
Every clip starts and ends on the master pose; sleep/doze start and end on the loaf pose (loaf frame 28).
Output: work/pet/cat01/rgba/<key>/NNNN.png (straight RGBA) + done.json."""
from pathlib import Path
import sys, json, hashlib, asyncio, time, uuid
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent/'work/pet/cat01'
BASE=ROOT/'comfy'
INPUT=BASE/'input'
INPUT.mkdir(parents=True,exist_ok=True)
APP=Path(sys.argv[1]).resolve()
SIZE=next((int(a[7:]) for a in sys.argv[2:] if a.startswith('--size=')),384)   # H3 square size; build_cat.py reads it from the frames
selected=[k for k in sys.argv[2:] if not k.startswith('--')]
fresh='--fresh' in sys.argv[2:]
sys.path.insert(0,str(APP))
sys.argv=[sys.argv[0],'--base-directory',str(BASE),'--disable-all-custom-nodes','--disable-partner-nodes',
          '--disable-auto-launch','--extra-model-paths-config',str(APP/'extra_model_paths.yaml')]
import main, nodes, execution, server
loop=asyncio.new_event_loop()
asyncio.set_event_loop(loop)
srv=server.PromptServer(loop,execution.NoAssets(main.args))
loop.run_until_complete(nodes.init_extra_nodes(init_custom_nodes=False,init_api_nodes=False))
runner=execution.PromptExecutor(srv,cache_args={'ram':4,'ram_inactive':4,'lru':0})
import cv2, numpy as np
from PIL import Image
from shiba_matte import separate
cv2.setNumThreads(1)
prompts=json.loads((HERE/'cat_actions.json').read_text(encoding='utf8'))
model=(HERE/'shiba_h3.json').read_text()
SEED={}
LENGTH={'peek':39,'climbup':39}   # H3 snaps lengths (asked 33, got 39)
ANCHOR=('loaf',28)            # loaf pose = middle of the sit -> loaf -> sit clip
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
PLATE=0x01af3e
def despill(c,a):
    # Green bounce only near the silhouette; the eyes stay untouched inside.
    edge=cv2.dilate(np.uint8((a>.02)&(a<.98)),np.ones((7,7),np.uint8))>0
    edge|=cv2.erode(np.uint8(a>.5),np.ones((9,9),np.uint8))==0
    r,g,b=[c[...,i].astype(np.int16) for i in range(3)]
    lim=np.maximum(r,b)
    c[...,1]=np.where(edge&(g>lim),lim,g).astype(np.uint8)
    return c
def matte(rgb,keep_parts=False):
    c,a=separate(rgb)
    if a.any():
        n,lab,stats,_=cv2.connectedComponentsWithStats(np.uint8(a>.1))
        # Normally only the cat survives (largest blob). While climbing over the ledge the two front paws are
        # separate blobs, so keep every sizeable part instead of throwing the paws away.
        if n>1 and keep_parts:a[np.isin(lab,1+np.flatnonzero(stats[1:,4]<a.size*.002))]=0
        elif n>1:a[lab!=1+np.argmax(stats[1:,4])]=0
        c=despill(c,a)
    return Image.fromarray(np.dstack((c,np.uint8(np.rint(a*255)))))
master=ROOT/'master.png'
src=HERE/'cat-full.png'
if not src.exists():sys.exit('missing '+str(src))
# Leave studio floor around the cat so stretches, pounces and kneading never run off the bottom edge
# of the render (that showed up as a straight cut through the paws). Cat ~60% of the frame, feet at 80%.
full=matte(np.array(Image.open(src).convert('RGB')))
ys,xs=np.nonzero(np.asarray(full)[...,3]>128); n=full.width
k=.6/((ys.max()-ys.min())/n); small=full.resize((round(n*k),round(n*k)),Image.Resampling.LANCZOS)
pad=Image.new('RGBA',(n,n)); pad.alpha_composite(small,(round(n*.5-(xs.min()+xs.max())/2*k),round(n*.8-ys.max()*k)))
pad.save(master)
# Key frame for the entrance: both front paws hooked over a ledge, head peeking up (Gemini, tools/cat-paws.png).
# Scaled to the master's head size (ear-to-ear 199 px vs 329 px) with the ledge on the master's floor line.
paws=ROOT/'paws.png'
if (HERE/'cat-paws.png').exists():
    pk=matte(np.array(Image.open(HERE/'cat-paws.png').convert('RGB')),keep_parts=True)
    pk=pk.resize((round(pk.width*.6),round(pk.height*.6)),Image.Resampling.LANCZOS)
    bx,by=np.nonzero(np.asarray(pad)[...,3]>128)[1],np.nonzero(np.asarray(pad)[...,3]>128)[0]
    hx=(np.nonzero(np.asarray(pad)[by.min()+25,:,3]>128)[0].min()+np.nonzero(np.asarray(pad)[by.min()+25,:,3]>128)[0].max())/2
    kf=Image.new('RGBA',(n,n)); kf.alpha_composite(pk,(round(hx-518*.6),round(by.max()-935*.6)))
    kf.save(paws)
blank=ROOT/'empty.png'
Image.new('RGBA',(SIZE,SIZE)).save(blank)
def frame(k,i):return ROOT/'rgba'/k/f'{i:04}.png'
def condition(g,node,path,size):
    fn=node+'-'+digest(path)[:18]+f'-{size}.png'
    Image.open(path).convert('RGBA').resize((size,size),Image.Resampling.LANCZOS).save(INPUT/fn)
    g[node]={'class_type':'LoadImage','inputs':{'image':fn}}
    g[node+'-alpha']={'class_type':'InvertMask','inputs':{'mask':[node,1]}}
    g['plate']={'class_type':'EmptyImage','inputs':{'width':size,'height':size,'batch_size':1,'color':PLATE}}
    g[node+'-rgb']={'class_type':'ImageCompositeMasked','inputs':{'destination':['plate',0],'source':[node,0],'mask':[node+'-alpha',0],'x':0,'y':0,'resize_source':False}}
    return [node+'-rgb',0]
def render(key,seed):
    size=SIZE
    length=LENGTH.get(key,56)
    first=last=master
    if key in ('sleep','doze'):first=last=frame(*ANCHOR)
    if key=='walkout':last=blank          # leaves through the left edge
    if key=='return':first=blank          # wanders in from the right edge
    if key=='climb':first=blank           # paws first, climbs up over the bottom edge
    if key=='peek':first,last=blank,paws  # 1/2 of the entrance: paws hook over the ledge, head pops up
    if key=='climbup':first,last=paws,master   # 2/2: pulls itself up onto the floor and sits
    g=json.loads(model)
    start=condition(g,'img1',first,size)
    finish=start if last==first else condition(g,'img2',last,size)
    g['i2v']['inputs'].update(prompt=prompts[key],length=length,width=size,height=size,first_frame=start,last_frame=finish)
    g['noise']['inputs']['noise_seed']=seed
    g['save']['inputs']['filename_prefix']='raw/'+key
    folder=frame(key,0).parent
    folder.mkdir(exist_ok=True,parents=True)
    stamp=folder/'done.json'
    signature=hashlib.sha256(json.dumps(g,sort_keys=True).encode()).hexdigest()
    if not fresh and stamp.exists() and json.loads(stamp.read_text())['id']==signature and all(frame(key,i).exists() for i in range(length)):
        print('SKIP',key,flush=True);return
    print('START',key,time.ctime(),flush=True)
    t0=time.time()
    pid=str(uuid.uuid4())
    ok,err,outs,errors=loop.run_until_complete(execution.validate_prompt(pid,g,None))
    if not ok:raise RuntimeError((err,errors))
    run=runner.execute(g,pid,{},outs) or runner      # ComfyUI ≥ 0.4x 回傳 PromptRun；舊版結果掛在 runner 上
    if not run.success:raise RuntimeError(run.status_messages[-1])
    files=run.history_result['outputs']['save']['images']
    if len(files)!=length:print('H3 gave',len(files),'frames, asked',length,flush=True);length=len(files)
    for i,f in enumerate(files):
        raw=BASE/'output'/f['subfolder']/f['filename']
        im=Image.open(first if i==0 else last).convert('RGBA') if i in (0,length-1) else matte(np.array(Image.open(raw).convert('RGB')),keep_parts=key in ('peek','climbup','climb'))
        im.save(frame(key,i),compress_level=1)
    stamp.write_text(json.dumps(dict(id=signature,key=key,seed=seed,master=digest(master),length=length,raw=files)))
    print('DONE',key,f'{time.time()-t0:.0f}s',flush=True)
order=['idle1','loaf','sleep','doze','groom','lick','yawn','stretch','idle2',
       'blink','bunt','knead','swish','swat','pounce','chatter','trill','roll','walkout','return','charge']
for key in selected or order:
    render(key,SEED.get(key,1))
