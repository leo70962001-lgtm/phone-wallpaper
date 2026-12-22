"""Compose full-body H3 motion on one 448x960 stage. Encoded alpha shares video time."""
from pack_calico import root,out,anchor,key,place,ff,cv2,Image,np,sys
from build_full import ear_cap,glass_contact

still=place(anchor)
blank=np.zeros_like(still)
def source(name):
    assert (root/name/'done.json').exists(),name
    for f in sorted((root/name).glob('*.png')):
        a=key(np.asarray(Image.open(f).convert('RGB')))
        alpha=a[:,:,3]
        alpha[alpha<16]=0
        alpha[alpha>220]=255
        a[:,:,3]=cv2.GaussianBlur(alpha,(3,3),.52)
        yield a

def encode(name,frames,fps=21):
    writer=ff.write_frames(str(out/(name+'.mp4')),(896,960),fps=fps,codec='libx264',quality=None,output_params=['-crf','17','-preset','fast','-movflags','+faststart','-threads','3'])
    writer.send(None)
    for i,frame in enumerate(frames):
        writer.send(np.concatenate([frame[:,:,:3],np.repeat(frame[:,:,3:],3,axis=2)],axis=1).tobytes())
    writer.close()
    print(name,i+1,flush=True)

def extend(im):
    # Process separate ear tips independently. A shared bounding box would
    # stretch the gap between them across the forehead.
    a=np.pad(im,((42,0),(0,0),(0,0)))
    edges=np.flatnonzero(np.diff(np.r_[False,im[0,:,3]>128,False]))
    for l,r in edges.reshape(-1,2):
        if r-l<3:continue
        alpha=im[:,:,3].copy()
        alpha[:,:l]=0
        alpha[:,r:]=0
        flip=(l+r)/2<210
        patch=ear_cap(im[:,::-1,:3],alpha[:,::-1])[:42,::-1] if flip else ear_cap(im[:,:,:3],alpha)[:42]
        take=patch[:,:,3]>a[:42,:,3]
        a[:42][take]=patch[take]
    return a

def stage(im,wide):
    a=extend(im)
    canvas=blank.copy()
    x,b,w=(44,773,305) if wide else (147,761,202)
    h=round(w*len(a)/384)
    canvas[b-h:b,x:x+w]=cv2.resize(a,(w,h),interpolation=cv2.INTER_AREA)
    if not wide and np.any(im[-1,:,3]>128):
        # Round the ends of the extended forepaws below the capture area.
        foot=extend(im[::-1])[:42][::-1]
        canvas[b:b+9,x:x+w]=cv2.resize(foot,(w,9),interpolation=cv2.INTER_AREA)
    if not wide and np.any(im[:,0,3]>128):
        side=extend(im.transpose(1,0,2))[:42].transpose(1,0,2)
        canvas[b-w:b,x-10:x]=cv2.resize(side,(10,w),interpolation=cv2.INTER_AREA)
    return canvas

def match_groom_light(frames):
    """Use the resting foreleg as a lighting reference during the paw lift."""
    # The other paw crosses the muzzle. Sampling it or the whole silhouette
    # changes the exposure of the stationary stripes as the cat looks down.
    y,x=np.mgrid[:384,:384].astype(np.float32)
    chest=np.exp(-.5*(((x-67)/60)**2+((y-252)/62)**2))
    foot=np.exp(-.5*(((x-76)/38)**2+((y-350)/43)**2))
    def sample(im):
        return np.array([np.median(im[t:b,l:r,:3][im[t:b,l:r,3]>232],axis=0)
                         for t,b,l,r in [(250,292,40,82),(322,364,55,97)]])
    ref=sample(anchor)
    drift=np.array([ref-sample(im) for im in frames])
    assert np.isfinite(drift).all()
    drift=cv2.GaussianBlur(drift,(1,7),1.3)
    for i,im in enumerate(frames):
        rgb=im[:,:,:3].astype(np.float32)
        # Fade the correction out over coloured fur and contact shadows.
        white=smooth((rgb[:,:,1]-85)/67)*smooth((92-(rgb[:,:,0]-rgb[:,:,2]))/33)
        amount=smooth(min(i,len(frames)-1-i)/5)
        foreleg,paw=np.clip(drift[i],0,40)
        correction=chest[:,:,None]*foreleg*.74+foot[:,:,None]*paw*.79
        rgb+=correction*(amount*white*smooth((244-rgb[:,:,1])/40))[:,:,None]
        im[:,:,:3]=np.uint8(np.clip(rgb+.5,0,255))

def clip(name,wide=False):
    raw=list(source(name))
    if name=='groom':match_groom_light(raw)
    frames=[stage(im,wide) for im in raw]
    if name!='alert':
        frames[0]=blank if name=='widein' else still
        if name!='standup':frames[-1]=blank if name=='wideout' else still
    return frames

def smooth(t):
    t=np.clip(t,0,1)
    return t*t*(3-2*t)

def charge(back):
    rush=list(source('rush'))
    for i in range(158):
        if i==0:
            yield still
            continue
        if i>=151:
            yield blank
            continue
        # Track the nose as the front paws advance. The final head remains
        # pressed against the pane until both ears slide out of view.
        j=min(i,38)
        im=rush[j]
        scale=.526+1.25*smooth((i-5)/9)
        targetX=236-54*smooth((i-6)/9)
        targetY=659+102*smooth((i-8)/8)-143*smooth((i-20)/18)
        noseX=np.interp(j,[0,6,11,16,22,27,31,38],[170,165,141,106,112,115,144,183])
        noseY=np.interp(j,[0,6,11,16,22,27,31,38],[188,204,219,246,254,251,260,238])
        if i>=38:
            targetY+=1370*(max(0,i-50)/101)**2.35
            im=glass_contact(im,i,55)
        # Keep the lower cut beyond the phone and round any cropped back.
        if j>=12:targetY=max(targetY,962-scale*(383-noseY)-90*smooth((j-26)/12))
        im=extend(im)
        if j>26:im=cv2.copyMakeBorder(im,0,60,0,0,cv2.BORDER_REFLECT)
        noseY+=42
        m=np.float32([[scale,0,targetX-scale*noseX],[0,scale,targetY-scale*noseY]])
        yield cv2.warpAffine(im,m,(448,960))
    yield from back

def sample(frames,n):
    return [frames[round(k)] for k in np.linspace(0,len(frames)-1,n)]

def fullbody(im,t=1):
    # Frame the union of the sniffing nose and raised tail, including gaze
    # travel. During get-up, register the first pose to the reclining plate.
    a=smooth(t)
    side=round(374-42*a)
    x=round(-10+20*a)
    y=round(432+38*a)
    dst=blank.copy()
    tile=cv2.resize(im,(side,side),interpolation=cv2.INTER_AREA)
    start=max(0,x)
    dst[y:y+side,start:x+side]=tile[:,start-x:]
    return dst

def standing(name):
    master=Image.open(root/'full-master.png').resize((384,384),Image.Resampling.LANCZOS)
    up=fullbody(np.asarray(master))
    raw=list(source(name))
    if name=='listen':
        # The tip leaves the source at frames 18..25. Keep the real head
        # turn and play the intact tail arc back over the stationary rump.
        y,x=np.mgrid[:384,:384]
        weight=(smooth((x-273)/24)*smooth((220-y)/28))[:,:,None]
        for i in range(18,len(raw)):
            j=round(17*smooth((38-i)/21))
            raw[i]=np.uint8(raw[i]*(1-weight)+raw[j]*weight)
    frames=[fullbody(im,(i-5)/37 if name=='getup' else 1) for i,im in enumerate(raw)]
    frames[0]=still if name=='getup' else up
    frames[-1]=up
    if name=='getup':
        encode('rise',frames)
        encode('lie',reversed(frames))
    else:
        if name=='tail': Image.fromarray(up).save(out/'upright.png')
        encode('alert' if name=='tail' else name,frames)

for name in sys.argv[1:]:
    if name=='walk':
        leave=clip('wideout',True)
        back=clip('widein',True)
        encode('walkout',leave)
        encode('return',back)
        # Each 50-frame beat changes planes only on a fully empty stage.
        encode('lap',sample(leave,49)+[blank]*2+sample(back,49)+sample(clip('look'),50)+sample(leave,49)+[blank]*2+sample(back,49),20)
        encode('dash',charge(back),28)
    elif name=='dash':
        encode('dash',charge(clip('widein',True)),28)
    elif name in ('tail','sniff','listen','reach','getup'):
        standing(name)
    elif name=='standup':
        rise=clip('standup',True)
        encode('rise',rise)
        encode('lie',reversed(rise))
        Image.fromarray(rise[-1]).save(out/'upright.png')
    elif name=='alert':
        frames=clip('alert',True)
        frames[0]=frames[-1]=clip('standup',True)[-1]
        encode('alert',frames)
    else:
        encode(name,clip(name))
