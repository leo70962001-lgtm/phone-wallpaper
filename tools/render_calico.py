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
# Keep the complete tail on a separate standing plate. Key the backdrop
# before motion generation, including the cast shadow below the paws.
full=Image.open(root/'calico-standing-v1.jpg').convert('RGB')
if not (root/'full-master.png').exists():
    full.save(inp/'standing.png')
    g={'load':node('LoadImage',image='standing.png'),'model':node('LoadBackgroundRemovalModel',bg_removal_name='birefnet.safetensors'),'remove':node('RemoveBackground',image=['load',0],bg_removal_model=['model',0]),'m':node('MaskToImage',mask=['remove',0]),'save':node('SaveImage',images=['m',0],filename_prefix='standing-mask')}
    mask=Image.open(run(g)[0]).convert('L').resize(full.size)
    if mask.getpixel((0,0))>127:mask=ImageOps.invert(mask)
    full.putalpha(mask)
    full.save(root/'full-master.png')
full=Image.open(root/'full-master.png')
blue=Image.new('RGB',full.size,(90,164,198))
blue.paste(full,mask=full.getchannel('A'))
blue.resize((384,384),Image.Resampling.LANCZOS).save(inp/'whole.png')
size=384
im=Image.open(root/'master.png')
plate=Image.new('RGB',im.size,(90,164,198))
plate.paste(im,mask=im.getchannel('A'))
plate.resize((size,size),Image.Resampling.LANCZOS).save(inp/'plate.png')
acts={'blink':'Slowly closes both eyes fully, rests with eyes shut, then gently opens both eyes.', 'look':'Its ears swivel and it turns its head to look to the left, then calmly faces us again.', 'lick':'Licks its own pink nose with its small pink tongue and closes its mouth again.', 'yawn':'Closes both eyes, opens its mouth very wide for a big sleepy yawn, then closes its mouth and looks back at us.'}
Image.new('RGB',(size,size),(90,164,198)).save(inp/'empty.png')
plate.crop((130,110,444,424)).resize((size,size)).save(inp/'nose.png')
wide=Image.new('RGB',(size,size),(90,164,198))
wide.paste(plate.resize((254,254),Image.Resampling.LANCZOS),(130,115))
wide.save(inp/'wide.png')
rest=Image.new('RGB',(384,384),(90,164,198))
rest.paste(plate.resize((207,207),Image.Resampling.LANCZOS),(161,130))
rest.save(inp/'rest.png')
actions={
    'tail':('whole','whole','The standing cat looks at camera and slowly curls its striped tail upward, gently waving the tip. Blinks peacefully. All paws stay planted. Keep full tail visible.'),
    'getup':('rest','whole','The reclining cat rises naturally onto all four feet, extending the front legs and lifting the hindquarters, then looks at camera with a curled tail.'),
    'sniff':('whole','whole','The cat bends its neck to sniff the floor by its paws, then raises its head again. Keep paws still, curled tail entirely visible.'),
    'listen':('whole','whole','Swivels its ears and turns head to the left following a sound, tilts head inquisitively then looks forward again. Paws stay planted, tail tip twitches.'),
    'reach':('whole','whole','Raises a single white front paw high, reaches forward gently batting at the air, places paw down again. Other paws firmly planted. Tail stays curled.'),

    'standup':('wide',None,'The calico cat raises its head and stands up on all four paws. It stays standing, ears upright looking into the camera, front paws slightly apart, hind legs visible to the right, whole body in frame from ears to paws.'),
    'wideout':('wide','empty','The calico cat stands up, turns to its right and quickly walks out of frame on the right edge. Entire animal leaves. Camera stays fixed.'),
    'widein':('empty','wide','One calico cat walks in from the right edge on all fours and then lies down looking into camera. Its ears, back and paws entirely in the frame.'),
    'paw':('plate','plate','Crouches low, then suddenly pounces forward reaching out with a white front paw to swipe toward the lens, then pulls paw back.'),
    'rush':('plate','nose','Runs straight towards camera very fast then presses its pink nose and cheeks right up against the glass lens.'),
    'stretch':('plate','plate','Stretches both front legs far forward, bows its head down low and arches its back up in a long cat stretch. Relaxes again.'),
    'meow':('plate','plate','Tilts head upward and opens mouth to meow twice, then relaxes.'),
    'groom':('plate','plate','Raises one white paw and licks it several times to groom itself then puts it down.'),
    'alert':('upright','upright','Stays standing on all four paws and looks into camera, blinks, ears twitch, then glances slightly to the side and back, gentle breathing, paws firmly planted in place.'),
}
for i,(key,motion) in enumerate(list(acts.items())+[(k,v[2]) for k,v in actions.items()]):
    folder=root/key
    if (folder/'done.json').exists():continue
    folder.mkdir(exist_ok=True)
    g=json.loads((here/'shiba_h3.json').read_text())
    g['img1']['inputs']['image']='plate.png'
    g['i2v']['inputs'].update(prompt='Fixed camera, real calico cat lying down on a perfectly solid light blue backdrop. '+motion+' Body and white paws remain still, fur markings unchanged. No camera movement.',length=56 if key=="blink" else 39,width=size,height=size,first_frame=['img1',0],last_frame=['img1',0])
    if key in actions:
        start,end,_=actions[key]
        g['img1']['inputs']['image']=start+'.png'
        if start=='upright':
            candidate=root/'standup/038.png'
            Image.open(candidate).save(inp/'upright.png')
        if end:g['img2']=node('LoadImage',image=end+'.png')
        g['i2v']['inputs'].update(prompt='Locked stationary wide camera. Real calico cat on solid flat blue seamless background. '+motion+' Natural motion, consistent fur, no objects, no camera movement.',last_frame=['img2',0],length=56 if key in ('stretch','groom','wideout','widein','getup','sniff') else 39)
        if not end:g['i2v']['inputs'].pop('last_frame')
    g['noise']['inputs']['noise_seed']={'standup':21,'wideout':27,'widein':44,'paw':21,'rush':24,'stretch':25,'meow':26,'groom':27,'alert':28,'tail':63,'getup':64,'sniff':65,'listen':66,'reach':67}.get(key,17+i)
    g['save']['inputs']['filename_prefix']=key
    print('START',key,flush=True)
    files=sorted((base/"output").glob(key+"_*.png")) if key=="blink" else []
    if not files:files=run(g)
    assert len(files)==g["i2v"]["inputs"]["length"]
    for j,f in enumerate(files):Image.open(f).save(folder/f'{j:03}.png')
    (folder/'done.json').write_text(json.dumps(g))
    print('DONE',key,flush=True)
