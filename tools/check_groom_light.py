"""Compare delivered, decoded grooming frames against resting fur and previous export."""
from pack_calico import np,Image,root,ff,out,top
from pathlib import Path
import sys

def check(path):
    frames=ff.read_frames(str(path))
    meta=next(frames)
    assert meta['size']==(896,960) and meta['fps']==21
    samples=[]
    views=[]
    for i,data in enumerate(frames):
        image=np.frombuffer(data,np.uint8).reshape(960,896,3)
        alpha=image[:,448:,0]
        rgb=image[:,:448]
        def light(x,y):
            area=rgb[y:y+22,x:x+22][alpha[y:y+22,x:x+22]>232]
            assert len(area)>200
            return np.median(area,axis=0) @ [0.2126,0.7152,0.0722]
        samples.append([light(168,690),light(176,728),light(305,649)])
        if i in (0,15,27,38,55):
            a=alpha[548:768,138:358,None]/255
            views.append(np.uint8(rgb[548:768,138:358]*a+np.array([160,180,210])*(1-a)))
    assert len(samples)==56
    s=np.array(samples)
    d=np.abs(s[15:41]-s[0]).mean(axis=0)
    print(path,'mean luma drift (chest, foot, stripes)',d.round(2),'endpoint delta',np.abs(s[-1]-s[0]).round(2))
    return d,np.hstack(views)

if __name__=='__main__':
    d,view=check(out/'groom.mp4')
    if len(sys.argv)>1:
        old,before=check(Path(sys.argv[1]))
        Image.fromarray(np.vstack([before,view])).save(root/'groom-light-compare.png')
        assert d[0]<old[0]*.65 and d[1]<old[1]*.55 and d[2]<old[2]+2
