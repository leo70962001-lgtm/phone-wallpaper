"""Downsample the same transparent room movies for the parallax dock."""
from pathlib import Path
from PIL import Image
import sys
root=Path(__file__).resolve().parents[1]
sys.path.append(str(root/'work/check1216/ff'))
import imageio_ffmpeg as ff
out=root/'web/assets/play/calico'
sheet=Image.new('RGBA',(1600,2464))
idx=0
for key in ['blink','look','lick','yawn','meow','groom']:
    frames=ff.read_frames(str(out/(key+'.mp4')))
    info=next(frames)
    print(key,idx)
    for j,data in enumerate(frames):
        if j%2:continue
        frame=Image.frombytes('RGB',info['size'],data)
        crop=frame.crop((166,562,303,713))
        crop.putalpha(frame.crop((614,562,751,713)).convert('L').point(lambda p:0 if p<10 else 255 if p>235 else p))
        sheet.paste(crop.resize((160,176),Image.Resampling.LANCZOS),(idx%10*160,idx//10*176))
        idx+=1
assert idx==136
sheet.save(out/'ring.webp',quality=88,method=5)
