"""Pack the H3 cat clips (work/pet/cat01/rgba) into web/assets/cat: colour | alpha mp4, 448x960.
  D:\\ComfyUI\\app\\.venv\\Scripts\\python.exe tools/build_cat.py [--install]
Same layout as the Shiba clips (tools/build_full.py), one fixed lens for every clip:
the cat is a little smaller than the dog, its paws stand on the same line."""
from pathlib import Path
import sys, json, hashlib, shutil
import cv2, numpy as np
import imageio_ffmpeg as ff
from PIL import Image
ROOT=Path(__file__).resolve().parent.parent
WORK=ROOT/'work/pet/cat01'
OUT=WORK/'assets/cat'
WEB=ROOT/'web/assets/cat'
OUT.mkdir(parents=True,exist_ok=True)
W,H=448,960
FLOOR=771            # Shiba paws: H*.804 + 1.39*W*(.8325-.834)
HEIGHT=310           # a sitting cat ~0.75x a standing Shiba (414 px): a bit above real scale so it reads on the phone
CLIPS=['idle1','idle2','groom','lick','yawn','stretch','loaf','lie','rise','sleep','doze',
       'blink','bunt','knead','swish','swat','pounce','chatter','trill','roll','walkout','return','charge','climb','hop']
CLIMB_LINE=810        # frame y of the Dock's top edge in the room's crop (canvas 1.734x, offset -619 on a 900 px phone)
FREE={'walkout','return','charge','climb','hop'}   # hop: the head leaves the top of the render at the peak (= the top of the phone)   # these leave the frame or fill it with the face
master=WORK/'master.png'
a0=np.asarray(Image.open(master))[...,3]
ys,xs=np.nonzero(a0>128)
mh,mw=a0.shape
top,bottom,cx=ys.min()/mh,ys.max()/mh,(xs.min()+xs.max())/2/mw
def frames(key):
    base=WORK/'rgba'/key
    meta=json.loads((base/'done.json').read_text())
    if meta['master']!=hashlib.sha256(master.read_bytes()).hexdigest():raise ValueError('Mismatched master: '+key)
    out=[]
    size=cv2.imread(str(base/'0001.png'),cv2.IMREAD_UNCHANGED).shape[0]   # H3 render size of this clip
    for i in range(meta['length']):
        im=cv2.imread(str(base/f'{i:04}.png'),cv2.IMREAD_UNCHANGED)
        if im.shape[0]!=size:   # first/last frame is the full-size master
            im=cv2.resize(im,(size,size),interpolation=cv2.INTER_AREA)
        c,a=im[:,:,2::-1].copy(),im[:,:,3].copy()
        # Backdrop trapped between the front paws (the matte keeps holes < 80 px).
        # Plate-green only: the yellow-green eyes have a strong red channel.
        r,g,b=[c[...,k].astype(np.int16) for k in range(3)]
        plate=(g>110)&(r<100)&(g>np.maximum(r,b)+40)
        if plate.any():
            a[plate]=0
            near=cv2.dilate(np.uint8(plate),np.ones((5,5),np.uint8))>0
            c[...,1]=np.where(near&(g>np.maximum(r,b)),np.maximum(r,b),g).astype(np.uint8)
        n,lab,st,_=cv2.connectedComponentsWithStats(np.uint8(a>30))
        if n>1:a[lab!=1+np.argmax(st[1:,cv2.CC_STAT_AREA])]=0
        out.append((c,a))
    return out
def build(key):
    src={'lie':'loaf','rise':'loaf'}.get(key,key)
    seq=frames(src)
    if key=='lie':seq=seq[:29]
    if key=='rise':seq=seq[28:]
    h,w=seq[0][1].shape
    size=HEIGHT/(bottom-top)              # rendered frame edge in phone pixels
    s=size/w
    matrix=np.float32([[s,0,W/2-size*cx],[0,s,FLOOR-size*bottom]])
    tmp=OUT/f'_{key}.mp4'
    writer=ff.write_frames(str(tmp),(W*2,H),fps=16,codec='libx264',quality=None,
        output_params=['-crf','16','-threads','2','-movflags','+faststart'])
    writer.send(None)
    margin=999
    # charge: while the face fills the render, ease the lens up to a full-screen frame so its
    # square edges fall outside the phone; feet-on-the-floor framing before and after.
    grow=np.zeros(len(seq))
    if key=='charge':
        touch=np.array([max(a[:2].max(),a[-2:].max(),a[:,:2].max(),a[:,-2:].max())>128 for _,a in seq],float)
        hit=np.flatnonzero(touch)
        if len(hit):
            t=np.arange(len(seq),dtype=float)
            grow=np.clip(np.minimum((t-hit[0]+7)/6,(hit[-1]+7-t)/6),0,1)   # full zoom from 1 frame before the first touch to 1 after the last
            grow=grow*grow*(3-2*grow)
    # climb: H3 hides the cat behind a ledge ~5% above the floor, which would read as a cut in mid-air.
    # Pin the lowest visible row to a smooth curve instead: while the cat is still cut by the ledge it stays
    # exactly on the Dock's top edge (CLIMB_LINE; this also hides the ledge wobbling a few px), then it eases
    # up to the normal floor over ~1 s. No dip-then-jump when the cat steps from the ledge onto the floor.
    lift=np.zeros(len(seq))
    if key=='climb':
        hh=seq[1][1].shape[0]
        low=np.array([(lambda r:r.max()/hh if len(r) else np.nan)(np.nonzero((a>128).any(1))[0]) for _,a in seq])
        raw=FLOOR-size*(bottom-low)                     # where that row lands with the normal framing
        seen=np.flatnonzero(~np.isnan(low[:-1]))
        start=seen[0]; ledge=np.nanmedian(low[start:start+8])
        # stay on the Dock edge until the ledge no longer cuts the cat (its feet reached the floor), else a flat cut shows in mid-air
        leave=next(i for i in range(start,len(seq)-1) if low[i]>=bottom-.012)
        settle=leave+10
        # Up to `leave` the lowest row is pinned to the Dock edge; after that the offset fades out over
        # ~0.6 s so the rendered jump plays as it is (no pinning, no fake hop on top of it).
        for i in range(start,leave+1):
            if not np.isnan(raw[i]):lift[i]=CLIMB_LINE-raw[i]
        lift[:start]=lift[start]
        t=np.arange(len(seq),dtype=float)
        u=np.clip((t-leave)/(settle-leave),0,1); u=u*u*u*(u*(u*6-15)+10)       # smootherstep
        lift[leave+1:]=lift[leave]*(1-u[leave+1:])
        print('climb ledge',round(ledge,3),'leave',leave,'settle',settle,'lift',np.round(lift[start:settle+1]).astype(int).tolist(),flush=True)
    big=H/w*1.06                                  # source frame edge = phone height (+ a little)
    for i,(c,a) in enumerate(seq):
        if grow[i]>0:
            g=grow[i]; k=s+(big-s)*g
            ox=(W/2-size*cx)*(1-g)+(W/2-k*w/2)*g; oy=(FLOOR-size*bottom)*(1-g)+(H*.46-k*w/2)*g
            matrix=np.float32([[k,0,ox],[0,k,oy]])
        else:matrix=np.float32([[s,0,W/2-size*cx],[0,s,FLOOR-size*bottom+lift[i]]])
        rgba=cv2.warpAffine(np.dstack((c,a)),matrix,(W,H),flags=cv2.INTER_LINEAR)
        c,a=rgba[:,:,:3],rgba[:,:,3]
        y,_=np.nonzero(a>64)
        if len(y):margin=min(margin,y.min(),H-1-y.max())
        if key=='idle1' and i==0:
            Image.fromarray(rgba).save(OUT/'stand.png')
            # Tight crop for the Dock capsule on the home screen (home.js catPeek).
            yy,xx=np.nonzero(rgba[:,:,3]>8);pad=10
            Image.fromarray(rgba[max(0,yy.min()-pad):yy.max()+pad,max(0,xx.min()-pad):xx.max()+pad]).save(OUT/'peek.png')
        writer.send(np.ascontiguousarray(np.hstack([c,cv2.cvtColor(a,cv2.COLOR_GRAY2RGB)])))
    writer.close()
    if margin<10 and key not in FREE:raise ValueError((key,margin))
    tmp.replace(OUT/f'{key}.mp4')
    print(key,len(seq),'margin',margin,flush=True)
def sheet():
    rows=[]
    for key in [k for k in CLIPS if (OUT/f'{k}.mp4').exists()]:
        stream=ff.read_frames(str(OUT/f'{key}.mp4'));meta=next(stream)
        fr=[np.frombuffer(r,np.uint8).reshape(H,W*2,3) for r in stream]
        cells=[]
        for f in [fr[j] for j in np.linspace(0,len(fr)-1,7).round().astype(int)]:
            c=f[:,:W].astype(np.float32);a=f[:,W:,:1].astype(np.float32)/255
            im=np.uint8(c*a+np.array([32,72,116])*(1-a))
            cells.append(cv2.resize(im,(112,240),interpolation=cv2.INTER_AREA))
        row=np.hstack(cells)[:,:,::-1].copy()
        cv2.putText(row,key,(4,16),0,.5,(255,255,255),1,cv2.LINE_AA)
        rows.append(row)
    cv2.imwrite(str(WORK/'review.jpg'),np.vstack(rows))
if __name__=='__main__':
    cv2.setNumThreads(1)
    for key in CLIPS:
        if key in ('climb','hop') and not (WORK/'rgba'/key/'done.json').exists():continue   # newest clips, may still be rendering
        build(key)
    sheet()
    if '--install' in sys.argv:
        WEB.mkdir(parents=True,exist_ok=True)
        for f in OUT.iterdir():
            if not f.name.startswith('_'):shutil.copy2(f,WEB/f.name)
        print('Installed',len(list(WEB.iterdir())))
