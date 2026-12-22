"""Repack local ComfyUI sequences for the dock, before H.264 chroma subsampling."""
from pathlib import Path
import json
import cv2
import numpy as np
from PIL import Image
from build_full import studio
from build_shiba import CAM
from pack_cat_actions import source, smooth, root

assets=Path(__file__).resolve().parents[1]/'web/assets'
dog=assets/'shiba'
cat=assets/'play/calico'
cv2.setNumThreads(1)

def plate(im):
    # Ignore edge spill and highlights when estimating ambient light.
    rgb=im[:,:,:3][im[:,:,3]>240]
    return np.percentile(rgb,65,axis=0)

def cell(im,reference,centre,scale):
    alpha=np.clip((im[:,:,3].astype('float32')-14)/222,0,1)
    # Remove detached specks. Keep gaps between paws open.
    count,labels,stats,_=cv2.connectedComponentsWithStats(np.uint8(alpha>.1))
    good=stats[:,4]>16
    good[0]=False
    alpha[~good[labels]]=0
    gain=np.clip(reference/np.maximum(plate(im),1),.93,1.07)
    rgb=np.clip(im[:,:,:3]*gain,0,255).astype('float32')
    # Use nearby fur colour at partially transparent boundaries.
    inner=np.clip((alpha-.7)/.3,0,1)
    weight=cv2.GaussianBlur(inner,(7,7),1.4)
    fur=cv2.GaussianBlur(rgb*inner[:,:,None],(7,7),1.4)/np.maximum(weight[:,:,None],.001)
    edge=((weight>.04)*(1-alpha))[:,:,None]
    rgb+=(fur-rgb)*edge
    pm=np.dstack((rgb*alpha[:,:,None],alpha))
    x,y=centre
    m=np.float32([[scale,0,80-x*scale],[0,scale,96-y*scale]])
    tile=cv2.warpAffine(pm,m*3,(480,528),flags=cv2.INTER_LINEAR)
    tile=cv2.resize(tile,(160,176),interpolation=cv2.INTER_AREA)
    a=tile[:,:,3:]
    rgba=np.dstack((tile[:,:,:3]/np.maximum(a,.001),a*255))
    assert not np.any(np.concatenate([a[0],a[-1],a[:,0],a[:,-1]])>.35)
    return np.uint8(np.clip(rgba+.5,0,255))

def pack(tiles,cols,path):
    atlas=Image.new('RGBA',(cols*160,((len(tiles)+cols-1)//cols)*176))
    for i,tile in enumerate(tiles):
        atlas.paste(Image.fromarray(tile),(i%cols*160,i//cols*176))
    atlas.save(path,quality=91,alpha_quality=100,method=5)
    print(path.name,len(tiles),flush=True)

def cats():
    master=np.asarray(Image.open(root/'full-master.png').convert('RGBA').resize((384,384),Image.Resampling.LANCZOS))
    reference=plate(master)
    frames=[]
    for name in ['tail','sniff','listen','reach']:
        raw=list(source(name))
        if name=='listen':
            y,x=np.mgrid[:384,:384]
            blend=(smooth((x-273)/24)*smooth((220-y)/28))[:,:,None]
            for i in range(18,len(raw)):
                j=round(17*smooth((38-i)/21))
                raw[i]=np.uint8(raw[i]*(1-blend)+raw[j]*blend)
        raw[0]=raw[-1]=master
        frames.extend(raw[::2])
    assert len(frames)==88
    y,x=np.where(np.maximum.reduce([im[:,:,3] for im in frames])>44)
    centre,r=cv2.minEnclosingCircle(np.float32(np.column_stack((x,y))))
    tiles=[cell(im,reference,centre,71/r) for im in frames]
    pack(tiles,10,cat/'ring.webp')
    pack(tiles[:1],1,cat/'ring-still.webp')

def dogs():
    manifest=dict(cell=[160,176],cols=12,fps=16,unit=1.6,clips={})
    idle=np.array(Image.open(studio('idle1')[0]))
    reference=plate(idle)
    for k in CAM:
        files=studio(k)[:-1]
        tiles=[cell(np.array(Image.open(f)) if i else idle,reference,(186,217),.53) for i,f in enumerate(files)]
        path=dog/(k+'.webp')
        pack(tiles,12,path)
        if k=='idle1':pack(tiles[:1],1,dog/'still.webp')
        manifest['clips'][k]=dict(hold='1'*len(tiles),kb=round(path.stat().st_size/1024))
    (dog/'manifest.json').write_text(json.dumps(manifest))

if __name__=='__main__':
    cats()
    dogs()
