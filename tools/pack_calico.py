"""Encode the ComfyUI key plate as a colour/alpha pair for the pet room."""
from pathlib import Path
from PIL import Image
import numpy as np,sys
top=Path(__file__).resolve().parents[1]
sys.path.append(str(top/'work/check1216/ff'))
import cv2, imageio_ffmpeg as ff
root=top/'work/pet/calico'
out=top/'web/assets/play/calico'
out.mkdir(exist_ok=True)
master=Image.open(root/'master.png').resize((384,384),Image.Resampling.LANCZOS)
anchor=np.array(master)
def key(rgb):
    f=rgb.astype(np.float32)
    # Recover edge coverage from blue chroma. Keep neutral white fur opaque.
    blue=f[:,:,2]-f[:,:,0]
    green=f[:,:,1]-f[:,:,0]
    spill=np.clip(np.minimum((blue-9)/91,(green+1)/69),0,1)
    a=1-spill
    clean=(f-np.array([90,164,198])*spill[:,:,None])/np.maximum(a[:,:,None],.04)
    clean[a<.04]=[164,151,146]
    return np.uint8(np.clip(np.dstack([clean,255*a]),0,255))
def place(im):
    canvas=np.zeros((960,448,4),np.uint8)
    canvas[559:761,147:349]=cv2.resize(im,(202,202),interpolation=cv2.INTER_AREA)
    return canvas
if __name__=='__main__':
    Image.fromarray(place(anchor)).save(out/'stand.png')
    for name in sys.argv[1:]:
        sleep=name in ('sleep','settle','nap','wake')
        folder=root/('blink' if sleep else name)
        assert (folder/'done.json').exists()
        files=sorted(folder.glob('*.png'))
        frames=[]
        for i,file in enumerate(files):
            im=key(np.array(Image.open(file).convert('RGB')))
            # First and last frame share the high-quality still at every cut.
            if i==0 or i==len(files)-1: im=anchor
            # Retain the original matte on unmoving paws and use soft antialiasing on hair.
            if i and i!=len(files)-1:
                im[:,:,3]=cv2.GaussianBlur(im[:,:,3],(3,3),.58)
                mix=np.clip((np.arange(384)[:,None,None]-300)/42,0,1)
                im=np.uint8(im*(1-mix)+anchor*mix)
            frames.append(im)
        if sleep:
            j=24
            breath=frames[j:j+10]+frames[j+8:j:-1]
            # The loop returns to frame j without reopening the eyes.
            if name=='settle': frames=frames[:j+1]
            elif name=='nap': frames=breath
            elif name=='wake': frames=frames[j:]
            else: frames=frames[:j]+breath*6+frames[j:]
        writer=ff.write_frames(str(out/(name+'.mp4')),(896,960),fps=21,codec='libx264',quality=None,output_params=['-crf','17','-preset','fast','-movflags','+faststart','-threads','3'])
        writer.send(None)
        for im in frames:
            f=place(im)
            writer.send(np.concatenate([f[:,:,:3],np.repeat(f[:,:,3:],3,axis=2)],axis=1).tobytes())
        writer.close()
        print(name,len(frames),flush=True)
