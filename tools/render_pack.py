"""Run the ComfyUI H3 graph in-process. One clean master, no legacy clip fallback."""
from pathlib import Path
import sys, json, hashlib, asyncio, time, uuid
HERE=Path(__file__).resolve().parent
WORK=HERE.parent/'work/pet'
ROOT=WORK/'pack01'
BASE=ROOT/'comfy'
INPUT=BASE/'input'
INPUT.mkdir(parents=True,exist_ok=True)
selected=[k for k in sys.argv[2:] if not k.startswith("--")]
fresh="--fresh" in sys.argv[2:]
# --size=576：柴犬畫面在手機上約 620 px 寬，384 會糊；hype1 需要比較寬的畫面，照比例放大（384→448）。
SIZE=next((int(a[7:]) for a in sys.argv[2:] if a.startswith("--size=")),384)
WIDE=SIZE*448//384//32*32
paths=ROOT/'paths.yaml'
models=Path.home()/'ComfyUI-Shared/models'
if not models.exists():models=Path('D:/ComfyUI/models')   # 這台：MiniMax H3 放在 D 槽
paths.write_text('shared:\n  base_path: '+models.as_posix()+'\n'+''.join(f'  {k}: {k}\n' for k in ['diffusion_models','loras','text_encoders','vae']),encoding='utf8')
sys.path.insert(0,str(Path(sys.argv[1]).resolve()))
sys.argv=[sys.argv[0],'--base-directory',str(BASE),'--disable-all-custom-nodes','--disable-partner-nodes','--disable-auto-launch','--extra-model-paths-config',str(paths)]
import main, nodes, execution, server
loop=asyncio.new_event_loop()
asyncio.set_event_loop(loop)
srv=server.PromptServer(loop,execution.NoAssets(main.args))
loop.run_until_complete(nodes.init_extra_nodes(init_custom_nodes=False,init_api_nodes=False))
runner=execution.PromptExecutor(srv,cache_args={'ram':4,'ram_inactive':4,'lru':0})
sys.path.append(str(WORK.parent/'check1216/ff'))
import cv2, numpy as np
from PIL import Image
from shiba_matte import separate
from pet_fur import restore_fur
cv2.setNumThreads(1)
prompts=json.loads((HERE/'shiba_actions.json').read_text())
model=(HERE/'shiba_h3.json').read_text()
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def matte(rgb,key='',i=0):
    close=key in ('bonk','tilt') or (key=='charge' and i>=12)
    c,a=separate(rgb,closeup=close,stride=(key=='charge' and i<19) or (key=='bonk' and i<7),plate=(236,236,233) if close else None)
    if key not in ('walkout','return') and a.any():
        n,lab,stats,_=cv2.connectedComponentsWithStats(np.uint8(a>.1))
        if n>1:a[lab!=1+np.argmax(stats[1:,4])]=0
    a=np.uint8(np.rint(a*255))
    if key:c,a=restore_fur(key,i,c,a,rgb)
    return Image.fromarray(np.dstack((c,a)))
master=ROOT/'master.png'
matte(np.array(Image.open(HERE/'shiba-full.png').convert('RGB'))).save(master)
blank=ROOT/'empty.png'
Image.new('RGBA',(SIZE,SIZE)).save(blank)
def frame(k,i):return ROOT/'rgba'/k/f'{i:04}.png'
def condition(g,node,path,size):
    fn=node+'-'+digest(path)[:18]+f'-{size}.png'
    Image.open(path).convert('RGBA').resize((size,size),Image.Resampling.LANCZOS).save(INPUT/fn)
    g[node]={'class_type':'LoadImage','inputs':{'image':fn}}
    g[node+'-alpha']={'class_type':'InvertMask','inputs':{'mask':[node,1]}}
    g['plate']={'class_type':'EmptyImage','inputs':{'width':size,'height':size,'batch_size':1,'color':0xefefec}}
    g[node+'-rgb']={'class_type':'ImageCompositeMasked','inputs':{'destination':['plate',0],'source':[node,0],'mask':[node+'-alpha',0],'x':0,'y':0,'resize_source':False}}
    return [node+'-rgb',0]
def render(key,seed):
    size=WIDE if key=='hype1' else SIZE
    length={'bonk':22,'tilt':39}.get(key,56)
    first=last=master
    if key=='return':first=blank
    if key=='walkout':last=blank
    if key in ('pant','doze','listen'):first=last=frame('sorrow1',28)
    if key=='tilt':first=last=frame('charge',20)
    if key=='bonk':first,last=frame('charge',17),frame('tilt',12)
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
    if not fresh and stamp.exists() and json.loads(stamp.read_text())['id']==signature and all(frame(key,i).exists() for i in range(length)):return
    print('START',key,time.ctime(),flush=True)
    pid=str(uuid.uuid4())
    ok,err,outs,errors=loop.run_until_complete(execution.validate_prompt(pid,g,None))
    if not ok:raise RuntimeError((err,errors))
    run=runner.execute(g,pid,{},outs) or runner      # ComfyUI ≥ 0.4x 回傳 PromptRun；舊版結果掛在 runner 上
    if not run.success:raise RuntimeError(run.status_messages[-1])
    files=run.history_result['outputs']['save']['images']
    assert len(files)==length,len(files)
    for i,f in enumerate(files):
        raw=BASE/'output'/f['subfolder']/f['filename']
        if i in (0,length-1):im=Image.open(INPUT/g['img1' if i==0 or first==last else 'img2']['inputs']['image']).convert('RGBA')
        else:im=matte(np.array(Image.open(raw).convert('RGB')),key,i)
        im.save(frame(key,i),compress_level=1)
    stamp.write_text(json.dumps(dict(id=signature,fur_fix=1,key=key,seed=seed,master=digest(master),length=length,raw=files)))
    print('DONE',key,time.ctime(),flush=True)
order=['idle1','sorrow1','fun1','walkout','return','charge','tilt','bonk','pant','listen','doze']
for key in selected or order+[k for k in prompts if k not in order]:
    render(key,{'doze':12,'listen':33,'pant':51,'tilt':42,'bonk':37}.get(key,1))
