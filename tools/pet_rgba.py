from pathlib import Path
import cv2
import numpy as np
import imageio_ffmpeg as ff
from shiba_matte import separate

def cutout_clip(path):
    """Cache lossless RGBA frames next to the original ComfyUI studio clip."""
    path=Path(path)
    key=path.stem.removeprefix('full-')
    folder=path.parent/'rgba'/path.stem
    folder.mkdir(parents=True,exist_ok=True)
    marker=folder/'count.txt'
    if marker.exists() and marker.stat().st_mtime_ns>max(p.stat().st_mtime_ns for p in
            (path,Path(__file__),Path(__file__).with_name('shiba_matte.py'))):
        files=sorted(folder.glob('*.png'))
        if len(files)==int(marker.read_text()): return files
    marker.unlink(missing_ok=True)
    stream=ff.read_frames(str(path))
    w,h=next(stream)['size']
    files=[]
    for i,raw in enumerate(stream):
        rgb=np.frombuffer(raw,np.uint8).reshape(h,w,3)
        close=key in ('bonk','tilt','lean','cute','press','squint','slide') or (key=='charge' and i>=12)
        color,a=separate(rgb,closeup=close,stride=key=='charge' or (key=='bonk' and i<7))
        dst=folder/f'{i:04}.png'
        if not cv2.imwrite(str(dst),np.dstack((color[:,:,::-1],np.rint(a*255).astype(np.uint8))),[cv2.IMWRITE_PNG_COMPRESSION,1]):
            raise IOError(dst)
        files.append(dst)
    if not files: raise ValueError(path)
    for old in folder.glob('[0-9][0-9][0-9][0-9].png'):
        if int(old.stem)>=len(files): old.unlink()
    marker.write_text(str(len(files)))
    return files

def read_rgba(path):
    image=cv2.imread(str(path),cv2.IMREAD_UNCHANGED)
    return image[:,:,2::-1].copy(),image[:,:,3].copy()
