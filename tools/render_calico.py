"""Use the same local ComfyUI runtime and first/last-frame graph as the Shiba."""
import asyncio,json,sys,uuid
from pathlib import Path
from PIL import Image,ImageOps
here=Path(__file__).resolve().parent
root=here.parent/'work/pet/calico'
base=root/'comfy'
inp=base/'input'
inp.mkdir(parents=True,exist_ok=True)
paths=root/'paths.yaml'
paths.write_text('shared:\n  base_path: '+(Path.home()/'ComfyUI-Shared/models').as_posix()+'\n'+''.join(f'  {k}: {k}\n' for k in ['diffusion_models','loras','text_encoders','vae','background_removal']))
sys.path.insert(0,str(Path(sys.argv[1]).resolve()))
sys.argv=[sys.argv[0],'--base-directory',str(base),'--disable-all-custom-nodes','--disable-partner-nodes','--disable-auto-launch','--extra-model-paths-config',str(paths)]
import main,nodes,execution,server
loop=asyncio.new_event_loop()
asyncio.set_event_loop(loop)
srv=server.PromptServer(loop,execution.NoAssets(main.args))
loop.run_until_complete(nodes.init_extra_nodes(init_custom_nodes=False,init_api_nodes=False))
runner=execution.PromptExecutor(srv,cache_args={'ram':4,'ram_inactive':4,'lru':0})
def run(g):
    pid=str(uuid.uuid4())
    ok,err,outs,errors=loop.run_until_complete(execution.validate_prompt(pid,g,None))
    if not ok:raise RuntimeError((err,errors))
    runner.execute(g,pid,{},outs)
    if not runner.success:raise RuntimeError(runner.status_messages[-1])
    return [base/'output'/f['subfolder']/f['filename'] for f in runner.history_result['outputs']['save']['images']]
def node(cls,**kw):return dict(class_type=cls,inputs=kw)
src=Image.open(root/'source.png').convert('RGB')
src.save(inp/'cat.png')
if not (root/'master.png').exists():
    g={'load':node('LoadImage',image='cat.png'),'model':node('LoadBackgroundRemovalModel',bg_removal_name='birefnet.safetensors'),'remove':node('RemoveBackground',image=['load',0],bg_removal_model=['model',0]),'m':node('MaskToImage',mask=['remove',0]),'save':node('SaveImage',images=['m',0],filename_prefix='mask')}
    mask=Image.open(run(g)[0]).convert('L').resize(src.size)
    if mask.getpixel((0,0))>127:mask=ImageOps.invert(mask)
    src.putalpha(mask)
    src.save(root/'master.png')
size=384
im=Image.open(root/'master.png')
plate=Image.new('RGB',im.size,(90,164,198))
plate.paste(im,mask=im.getchannel('A'))
plate.resize((size,size),Image.Resampling.LANCZOS).save(inp/'plate.png')
acts={'blink':'Slowly closes both eyes fully, rests with eyes shut, then gently opens both eyes.', 'look':'Its ears swivel and it turns its head to look to the left, then calmly faces us again.', 'lick':'Licks its own pink nose with its small pink tongue and closes its mouth again.', 'yawn':'Closes both eyes, opens its mouth very wide for a big sleepy yawn, then closes its mouth and looks back at us.'}
for i,(key,motion) in enumerate(acts.items()):
    folder=root/key
    if (folder/'done.json').exists():continue
    folder.mkdir(exist_ok=True)
    g=json.loads((here/'shiba_h3.json').read_text())
    g['img1']['inputs']['image']='plate.png'
    g['i2v']['inputs'].update(prompt='Fixed camera, real calico cat lying down on a perfectly solid light blue backdrop. '+motion+' Body and white paws remain still, fur markings unchanged. No camera movement.',length=56 if key=="blink" else 39,width=size,height=size,first_frame=['img1',0],last_frame=['img1',0])
    g['noise']['inputs']['noise_seed']=17+i
    g['save']['inputs']['filename_prefix']=key
    print('START',key,flush=True)
    files=sorted((base/"output").glob(key+"_*.png")) if key=="blink" else []
    if not files:files=run(g)
    assert len(files)==g["i2v"]["inputs"]["length"]
    for j,f in enumerate(files):Image.open(f).save(folder/f'{j:03}.png')
    (folder/'done.json').write_text(json.dumps(g))
    print('DONE',key,flush=True)
