"""One camera across all full-body shots, including the furthest tail tip."""
from pack_calico import out, root, ff, np, Image, cv2
from build_shiba import cell, CW, CH
import sys

def read(name):
    reader=ff.read_frames(str(out/(name+'.mp4')))
    assert next(reader)['size']==(896,960)
    for j,data in enumerate(reader):
        if j%2:continue
        frame=np.frombuffer(data,np.uint8).reshape(960,896,3)
        a=frame[:,448:,0].copy()
        a[a<25]=0
        a[a>234]=255
        yield np.dstack((frame[:,:448],a))

def camera(frames):
    # Fit the union of the silhouettes, leaving 3.3 units for eye parallax.
    coverage=np.maximum.reduce([f[:,:,3] for f in frames])
    y,x=np.where(coverage>55)
    (cx,cy),radius=cv2.minEnclosingCircle(np.column_stack((x,y)).astype(np.float32))
    return cx,cy,radius/37.5

def render(im,cam):
    a=im[:,:,3].astype(np.float32)/255
    pm=np.dstack((im[:,:,:3]*(a[...,None]/255),a))
    rgba=cell(pm,*cam)
    rgba[:,:,:3]/=np.maximum(rgba[:,:,3:],1/255)
    return Image.fromarray(np.uint8(np.clip(rgba*255+.5,0,255)))

if __name__=='__main__':
    names=['alert','sniff','listen','reach']
    frames=[]
    for name in names:
        print(name,len(frames),flush=True)
        frames.extend(read(name))
    assert len(frames)==88
    cam=camera(frames)
    print('camera',cam)
    sheet=Image.new('RGBA',(CW*10,CH*9))
    for i,f in enumerate(frames):
        im=render(f,cam)
        if not i:im.save(out/'ring-still.webp',quality=92)
        sheet.paste(im,(i%10*CW,i//10*CH))
    sheet.save(out/'ring.webp',quality=88,alpha_quality=95,method=5)
    # Check the actual decoded deliverable on all four extreme gaze offsets.
    rgba=np.asarray(Image.open(out/'ring.webp').convert('RGBA'))
    for i in range(len(frames)):
        r,c=divmod(i,10)
        y,x=np.where(rgba[r*CH:r*CH+CH,c*CW:c*CW+CW,3]>80)
        assert len(x)>1000
        assert np.hypot(abs(x+.5-80)+4.16,abs(y+.5-96)+3.52).max()<67.2,i
