"""Pack each 448x960 H3 clip and its alpha side by side for mobile H.264 playback."""
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import sys
import cv2
import imageio_ffmpeg as ff
import numpy as np
from PIL import Image
from build_shiba import SRC
from shiba_matte import separate

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'web/assets/play'
KEYS = 'idle1 idle2 fun1 fun2 beg bite howl joy2 hype1 sorrow1 sorrow2 meh1 meh2 anger1 anger2 walkout return'.split()


def build(key):
    cv2.setNumThreads(1)
    src = Path(SRC) / f'emo-{key}.webm'
    if not src.exists():
        src = ROOT / 'work/pet/out' / src.name
    frames = ff.read_frames(str(src), pix_fmt='rgb24')
    meta = next(frames)
    w, h = meta['size']
    assert (w, h) == (448, 960)
    tmp = OUT / f'_{key}.mp4'
    writer = ff.write_frames(str(tmp), (2*w, h), fps=meta['fps'], codec='libx264',
                             quality=None, output_params=['-crf','18','-threads','2','-movflags','+faststart'])
    writer.send(None)
    for i, frame in enumerate(frames):
        rgb = np.frombuffer(frame, np.uint8).reshape(h, w, 3)
        color, a = separate(rgb)
        alpha = np.rint(a * 255).astype(np.uint8)
        if key == 'idle1' and i == 0:
            Image.fromarray(np.dstack((color,alpha))).save(OUT / 'stand.png')
        writer.send(np.hstack((color, cv2.cvtColor(alpha, cv2.COLOR_GRAY2RGB))))
    writer.close()
    tmp.replace(OUT / f'{key}.mp4')
    print(key, i+1, flush=True)


if __name__ == '__main__':
    with ProcessPoolExecutor(3) as pool:
        list(pool.map(build, sys.argv[1:] or KEYS))
