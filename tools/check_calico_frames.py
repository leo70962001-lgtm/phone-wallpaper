"""Check both packed streams and the actual decoded dock sprite sheet."""
from pack_calico import out,ff,np,Image,cv2
from pathlib import Path
from PIL import ImageDraw
cv2.setNumThreads(1)

root=Path(__file__).resolve().parents[1]/'work/pet/calico'
stand=['alert','sniff','listen','reach']
contact=Image.new('RGB',(8*105,4*105),'#bed6ec')
for row,name in enumerate(stand):
    r=ff.read_frames(str(out/(name+'.mp4')))
    assert next(r)['size']==(896,960)
    ext=[]
    for i,data in enumerate(r):
        raw=np.frombuffer(data,np.uint8).reshape(960,896,3)
        mask=raw[:,448:,0]
        _,cc,stats,_=cv2.connectedComponentsWithStats(np.uint8(mask>110))
        main=np.argmax(stats[1:,cv2.CC_STAT_AREA])+1
        y,x=np.where(cc==main)
        # Tail edge and attachment. Detect a cut, a detached tuft or a hole
        # in the tail/body join on the right of the hips.
        ty,tx=np.where((cc==main) & (np.arange(448)[None,:]>271) & (np.arange(960)[:,None]<626))
        assert tx.size>50,(name,i,'tail',tx.size)
        assert x.max()<339 and x.min()>23,(name,i,x.min(),x.max())
        if name=='listen':
            # Look at the base where the arc joins the torso, accounting
            # for the 332-pixel plate and its (10, 470) origin on the stage.
            base=np.where(cc[:,273]==main)[0]
            # The curled tip can cross the same column above the attachment.
            base=np.split(base,np.flatnonzero(np.diff(base)>1)+1)[-1]
            assert len(base)>8,(name,i,'missing tail base')
            if i:assert abs(base[0]-prev)<9,(name,i,'tail base jumped')
            prev=base[0]
        ext.append([x.min(),x.max(),y.min(),y.max(),ty.min()])
    print(name,len(ext),'xy limits and tail height',np.min(ext,axis=0),np.max(ext,axis=0),flush=True)
    if name=='alert':assert np.ptp(np.array(ext)[:,4])>8
sheet=Image.open(out/'ring.webp').convert('RGBA')
for row,(start,n) in enumerate([(0,20),(20,28),(48,20),(68,20)]):
    for j in range(n):
        i=start+j
        x=i%10*160
        y=i//10*176
        c=sheet.crop((x,y,x+160,y+176))
        yy,xx=np.where(np.asarray(c)[:,:,3]>80)
        assert np.hypot(abs(xx+.5-80)+4.16,abs(yy+.5-96)+3.52).max()<67.2,i
    for col,j in enumerate(np.linspace(0,n-1,8).round().astype(int)):
        i=start+j
        x=i%10*160
        y=i//10*176+16
        tile=sheet.crop((x,y,x+160,y+160)).resize((94,94),Image.Resampling.LANCZOS)
        pos=(col*105+5,row*105+5)
        ImageDraw.Draw(contact).ellipse((*pos,pos[0]+94,pos[1]+94),fill='#e2f2ff',outline='white',width=3)
        contact.paste(tile,pos,tile)
contact.save(root/'ring-motion.png')
print('PASS')
