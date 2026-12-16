"""Export a standalone looping transparent WebP from the same matte as the phone."""
from pathlib import Path
import sys
import cv2
import imageio_ffmpeg as ff
import numpy as np
from PIL import Image
from build_dogroom import ROOT, SRC
from shiba_matte import separate


def export(key):
    source = Path(SRC) / f'emo-{key}.webm'
    if not source.exists():
        source = ROOT / 'work/pet/out' / source.name
    frames = ff.read_frames(str(source), pix_fmt='rgb24')
    meta = next(frames)
    w, h = meta['size']
    images = []
    for raw in frames:
        color, alpha = separate(np.frombuffer(raw, np.uint8).reshape(h, w, 3))
        images.append(Image.fromarray(np.dstack((color, np.rint(alpha*255).astype(np.uint8)))))
    target = ROOT / 'work/transparent'
    target.mkdir(exist_ok=True, parents=True)
    times = [round(i * 1000 / meta['fps']) for i in range(len(images)+1)]
    images[0].save(target / f'{key}.webp', save_all=True, append_images=images[1:],
                   duration=[b-a for a,b in zip(times,times[1:])], loop=0, quality=92, alpha_quality=100)
    print(key, len(images), flush=True)


if __name__ == '__main__':
    cv2.setNumThreads(1)
    for key in sys.argv[1:]:
        export(key)
