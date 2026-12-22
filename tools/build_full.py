"""Normalize full-body studio clips with one framing per shot, then pack RGB and alpha."""
from build_dogroom import ROOT, KEYS, ff, cv2, np, Image
from pet_rgba import read_rgba
import hashlib, json
import sys
PACK=ROOT/'work/pet/pack01'
WORK=PACK/'rgba'
OUT=PACK/'assets/play'
OUT.mkdir(parents=True,exist_ok=True)
W,H=448,960
def ear_cap(color,alpha):
    # Extend a cropped ear along its outer contour, tapering the adjacent fur
    # to a rounded tip. The original studio framing below row zero is unchanged.
    pad=42
    rgba=np.pad(np.dstack((color,alpha)),((pad,0),(0,0),(0,0)))
    cut=np.flatnonzero(alpha[0]>128)
    if cut.size<4: return rgba
    left,right=cut[0],cut[-1]
    span=right-left+1
    height=min(pad-1,round(span*.55))
    y,x=np.mgrid[1:height+1,0:alpha.shape[1]].astype(np.float32)
    p=y/(height+.25)
    mid=(left+right)*.5
    shrink=np.sqrt(1-p**1.38)
    u=mid+(x-mid-span*.29*p)/shrink
    cap=cv2.remap(rgba[pad:],np.float32(u),y*.38,cv2.INTER_LINEAR)
    cap[:,:,3]=np.uint8(cap[:,:,3]*np.clip((span*.5-np.abs(u-mid))*shrink,0,1))
    rgba[pad-height:pad]=cap[::-1]
    return rgba

def glass_contact(rgba,i,pad):
    """Soft contact around the nose and leading cheek, in local head coordinates."""
    if i<38 or i>=149:return rgba
    h,w=rgba.shape[:2]
    y,x=np.mgrid[:h,:w].astype(np.float32)
    dx=x/w-.496
    dy=(y-pad)/w-.477
    # First compress, then load the skin under gravity. Friction holds the
    # nose back as the jaw sinks, releasing gradually as the dog slips.
    def ease(start,stop):
        u=np.clip((i-start)/(stop-start),0,1)
        return float(u*u*(3-2*u))
    press=(.72*ease(37,41)+.28*ease(40,62))*(1-ease(96,139))
    lag=ease(48,91)*(1-ease(91,125))
    muzzle=np.exp(-((dx/.175)**2+(dy/.145)**2))
    cheek=np.exp(-(((dx+.14)/.163)**2+((dy+.029)/.201)**2))
    jowl=np.exp(-(((dx-.058)/.205)**2+((dy-.19)/.146)**2))
    # Deform the colour and its matte together, leaving the ears free.
    u=x-w*press*(.17*dx*muzzle-.026*cheek)
    v=y+w*(press*(.13*dy*muzzle+.012*cheek)+lag*(.065*muzzle+.036*cheek-.019*jowl))
    return cv2.remap(rgba,u,v,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)

def quiet_pant(frames):
    """Use the shallow portion of the generated breath with a stable chest."""
    # Interpolate premultiplied RGBA to keep the fur and coverage together.
    h,w=frames[0].shape[:2]
    y,x=np.mgrid[:h,:w].astype(np.float32)
    torso=np.clip((x/w-.36)/.17,0,1)
    torso=torso*torso*(3-2*torso)
    def flow(a,b):
        return cv2.calcOpticalFlowFarneback(cv2.cvtColor(a,cv2.COLOR_RGB2GRAY),
            cv2.cvtColor(b,cv2.COLOR_RGB2GRAY),None,.5,3,21,4,7,1.5,0)
    def sample(im,d,t):
        return cv2.remap(im,x-d[:,:,0]*t,y-d[:,:,1]*t,cv2.INTER_LINEAR,
                         borderMode=cv2.BORDER_REPLICATE)
    poses=[frames[0]]
    for im in frames[1:18]:
        # Cancel most of the fast rib motion without moving the planted paws.
        d=flow(im,frames[0])
        poses.append(sample(im,d,.72*torso))
    # Ease at either end and interpolate adjacent video frames. Keep the
    # original duration and match the chin-on-paws pose at both transitions.
    inhale=[]
    for i in range(28):
        pos=17*np.sin(np.pi*i/54)
        j=min(16,int(pos))
        a,b=poses[j:j+2]
        t=float(pos-j)
        inhale.append(cv2.addWeighted(sample(a,flow(a,b),t),1-t,
                                      sample(b,flow(b,a),1-t),t,0))
    return inhale+inhale[::-1]

def midpoint(first,second):
    # Follow each planted paw and the shoulder separately. Warp one complete
    # silhouette instead of cross-fading two translucent outlines.
    c,a=first
    h,w=a.shape
    y,x=np.mgrid[:h,:w].astype(np.float32)
    def gray(pair):
        rgb,alpha=pair
        return np.uint8(240+(cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype(np.float32)-240)*(alpha/255))
    d=cv2.calcOpticalFlowFarneback(gray(first),gray(second),None,.5,4,23,4,7,1.5,0)
    u,v=x-d[:,:,0]*.5,y-d[:,:,1]*.5
    mid=cv2.remap(np.dstack((c,a)),u,v,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    return mid[:,:,:3],mid[:,:,3]

def studio(key):
    base=WORK/key
    meta=json.loads((base/'done.json').read_text())
    if meta['key']!=key or meta['master']!=hashlib.sha256((PACK/'master.png').read_bytes()).hexdigest():
        raise ValueError('Mismatched master: '+key)
    paths=[base/f'{i:04}.png' for i in range(meta['length'])]
    if not all(p.is_file() for p in paths):raise ValueError('Incomplete: '+key)
    return paths

# Only sustained gestures: never reverse a jump, a landing or a swallow.
POSES={'idle2':(21,31),'fun1':(18,28),'fun2':(24,34),'beg':(19,29),
       'howl':(23,33),'joy2':(24,32),'sorrow2':(22,32),'curious':(20,30)}

def build_pose(key,packed):
    start,end=POSES[key]
    # The return path rejoins the exact source frame where the loop began.
    parts={'in':packed[:start], 'hold':packed[start:end]+packed[end:start:-1],
           'out':packed[start:]}
    for part,frames in parts.items():
        path=OUT/f'{key}-{part}.mp4'
        tmp=path.with_name('_'+path.name)
        writer=ff.write_frames(str(tmp),(W*2,H),fps=16,codec='libx264',quality=None,
            output_params=['-crf','16','-threads','2','-movflags','+faststart'])
        writer.send(None)
        for frame in frames: writer.send(frame)
        writer.close()
        tmp.replace(path)

def build(key):
    if key=='lap':
        return build_lap()
    source={'dash':'charge','lie':'sorrow1','rise':'sorrow1'}.get(key,key)
    if key=='pant':
        # Use the same transparent rest sequence and keep the alpha attached
        # while stabilizing the torso. Premultiply to avoid colour leakage.
        poses=[]
        for file in studio(key)[:18]:
            c,a=read_rgba(file)
            poses.append(np.dstack((np.uint8(c*(a[:,:,None]/255)),a)))
        def straighten(im):
            a=im[:,:,3]
            c=np.clip(im[:,:,:3]*255.0/np.maximum(1,a[:,:,None]),0,255)
            return np.uint8(c),a
        pairs=map(straighten,quiet_pant(poses))
    else:
        files=studio(source)
        pairs=map(read_rgba,files[:17] if key=='dash' else files)
    walk=key in ('walkout','return')
    frames=[]
    for i,(color,a) in enumerate(pairs):
        h,w=a.shape
        # The generator occasionally adds a separate flying biscuit. Keep the
        # connected animal; the actual glass tile takes the biscuit's place.
        if not walk:
            count,labels,stats,_=cv2.connectedComponentsWithStats(np.uint8(a>30))
            if count>1:
                keep=1+np.argmax(stats[1:,cv2.CC_STAT_AREA])
                a[labels!=keep]=0
        y,x=np.nonzero(a>100)
        if not walk and key!='dash' and (not len(x) or x.min()<1 or x.max()>=w-1 or y.min()<1 or y.max()>=h-1):
            raise ValueError(f'{key} touches boundary at {i}')
        frames.append((color,a))
    if key=='dash':
        # Keep the head level until the last step. Source 17 is shared with
        # the first frame of the final gallop; the cheek settles at tilt 12.
        approach=[]
        for j,pose in enumerate(frames):
            approach.append(pose)
            if 3<=j<=10: approach.append(midpoint(pose,frames[j+1]))
        stride=studio('bonk')
        approach.extend(read_rgba(stride[n]) for n in (0,3,5,7,9,10,11,12,13,14,15,16,18,20,21))
        assert len(approach)==40
        reaction=list(map(read_rgba,studio('tilt')))
        assert len(reaction)==39
        entering=list(map(read_rgba,studio('return')[4:55]))
        recovery=[]
        for a,b in zip(entering,entering[1:]):
            recovery.extend((a,midpoint(a,b)))
        assert len(recovery)==100
        # Keep only the pressed-cheek frames. Preserve small movements without
        # allowing the open-eyed end of the original loop into the descent.

        held=[reaction[j] for j in np.rint(np.interp(np.arange(110),
            [0,34,59,84,109],[12,17,14,19,16])).astype(int)]
        frames=approach+held+[held[-1]]*8+recovery
    if key=='lie': frames=frames[:29]
    if key=='rise': frames=frames[28:]
    # Fixed lens across every clip. For long poses follow the nose horizontally,
    # never zoom out to fit the tail. The phone intentionally crops both sides.
    scale=1.39*W/w
    pan=np.zeros(len(frames))
    if key in ('idle2','fun2','curious','cheeky'):
        for i,(_,a) in enumerate(frames):
            left=np.nonzero(a>96)[1].min()
            pan[i]=max(0,(40 if key=="curious" else 44)-(W/2+scale*(left-w/2)))
        pan=np.convolve(pan,[.05,.1,.2,.3,.2,.1,.05],mode='same')
    matrix=np.float32([[scale,0,W/2-scale*w/2],[0,scale,H*.804-scale*h*.834]])
    temp=OUT/f'_{key}.mp4'
    fps=28 if key=='dash' else 14 if key in ('hype1','anger1') else 16
    writer=ff.write_frames(str(temp),(W*2,H),fps=fps,codec='libx264',quality=None,
        output_params=['-crf','16','-threads','2','-movflags','+faststart'])
    writer.send(None)
    packed=[]
    margin=999
    for i,(color,a) in enumerate(frames):
        matrix[0,2]=W/2-scale*w/2+pan[i]
        if key=='dash':
            if i<158:
                # Slide along the glass at constant magnification.
                # Follow the muzzle before impact. No turn or pullback after it.
                # Track the real footfalls, then arrest the snout on the pane.
                # The last two frames take up the remaining forward momentum.
                size=np.interp(i,[0,9,19,25,31,36,38,39,41,44],
                               [1.39*W,1.39*W,695,730,737,772,797,757,730,738])
                bottom=np.interp(i,[0,10,21,29,35,38,40,43],
                                 [H*.804+scale*h*.166,H*.804+scale*h*.166,910,909,902,899,917,916])
                nose=np.interp(i,[0,9,15,20,23,25,27,30,33,36,38,39],
                               [.5,.5,.412,.401,.426,.437,.435,.441,.44,.434,.485,.486])
                center=W*np.interp(i,[0,9,20],[.5,.5,.405])
                slip=np.clip((i-66)/83,0,1)
                bottom+=850*(.10*slip+.90*slip**1.94)
                matrix=np.float32([[size/w,0,center-size*nose],[0,size/h,bottom-size]])
            else:
                matrix=np.float32([[scale,0,W/2-scale*w/2],[0,scale,H*.804-scale*h*.834]])
        if key=='dash' and 37<=i<158:
            source_frame=ear_cap(color,a)
            source_frame=glass_contact(source_frame,i,source_frame.shape[0]-h)
            matrix[1,2]-=(source_frame.shape[0]-h)*matrix[1,1]
        else:
            source_frame=np.dstack([color,a])
        rgba=cv2.warpAffine(source_frame,matrix,(W,H),flags=cv2.INTER_LINEAR)
        color,a=rgba[:,:,:3],rgba[:,:,3]
        y,x=np.nonzero(a>64)
        if len(x):
            margin=min(margin,y.min())
            if not (key=="dash" and 66<=i<158): margin=min(margin,H-1-y.max())
        if key=='idle1' and i==0: Image.fromarray(rgba).save(OUT/'stand.png')
        frame=np.hstack([color,cv2.cvtColor(a,cv2.COLOR_GRAY2RGB)])
        writer.send(frame)
        if key in POSES or key=='doze': packed.append(frame)
    writer.close()
    if not walk and margin<10: raise ValueError((key,margin))
    temp.replace(OUT/f'{key}.mp4')
    if key in POSES: build_pose(key,packed)
    if key=='doze':
        # Keep the closed-eyed interval only. Both adjacent shots share pose 42.
        for name,ids,fps in [('settle',range(43),16),('nap',[42,43,44,45,44,43],6),('wake',range(42,len(packed)),16)]:
            writer=ff.write_frames(str(OUT/(name+'.mp4')),(W*2,H),fps=fps,codec='libx264',quality=None,
                output_params=['-crf','15','-threads','2','-movflags','+faststart'])
            writer.send(None)
            for j in ids:writer.send(packed[j])
            writer.close()
    print(key,len(frames),'margin',margin,'scale',round(scale*w/W,3),flush=True)

def build_lap():
    """Five equal beats. Both layer changes happen on verified empty frames."""
    tmp=OUT/'_lap.mp4'
    writer=ff.write_frames(str(tmp),(W*2,H),fps=20,codec='libx264',quality=None,
        output_params=['-crf','15','-threads','2','-movflags','+faststart'])
    writer.send(None)
    for beat,(key,start) in enumerate([('walkout',0),('return',4),('joy2',2),('walkout',0),('return',4)]):
        stream=ff.read_frames(str(OUT/f'{key}.mp4'))
        next(stream)
        n=0
        for i,raw in enumerate(stream):
            if i<start: continue
            if i>=start+50: break
            if (beat*50+n) in (49,50,199,200):
                frame=np.frombuffer(raw,np.uint8).reshape(H,W*2,3)
                assert frame[:,W:,0].max()<32, 'Dog visible during layer change'
            writer.send(raw)
            n+=1
        stream.close()
        assert n==50
    writer.close()
    tmp.replace(OUT/'lap.mp4')
    print('lap: 250 frames, both crossings clear')

if __name__=='__main__':
    cv2.setNumThreads(1)
    for key in sys.argv[1:] or KEYS+['curious','cheeky','dash','lap','lie','rise','doze','listen','pant']: build(key)
