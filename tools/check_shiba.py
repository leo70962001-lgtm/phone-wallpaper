"""Check decoded phone videos, including codec artifacts. Run from project root."""
from pathlib import Path
import sys
import numpy as np
import cv2
import imageio_ffmpeg as ff
from build_dogroom import KEYS, OUT


def inspect(path):
    frames = ff.read_frames(str(path), pix_fmt='rgb24')
    w, h = next(frames)['size']
    if (w, h) != (896,960):
        raise ValueError(path)
    count = white = edges = visible = 0
    peak = (0, 0)
    for frame in frames:
        rgb = np.frombuffer(frame, np.uint8).reshape(h,w,3)
        mask = rgb[:, w//2:, 0]
        edge = (mask > 128) & (cv2.erode(mask, np.ones((7,7),np.uint8)) < 100)
        # A diagnostic only. White fur can also produce bright edge pixels.
        light = int((rgb[:,:w//2][edge].min(-1) > 220).sum())
        peak = max(peak, (light,count))
        white += light
        visible += int((mask > 128).sum())
        edges += int(edge.sum())
        count += 1
    if not edges or not visible:
        raise ValueError(f'{path}: no visible dog or no transparent edge')
    print(f'{path.stem:10} {count:3} frames, bright edge {white}/{edges} ({white/edges:.2%}), peak {peak[0]} at frame {peak[1]}')
    return count, white, edges


if __name__ == '__main__':
    cv2.setNumThreads(1)
    paths = [Path(p) for p in sys.argv[1:]] or [OUT/f'{k}.mp4' for k in KEYS]
    print('Total frames, bright edge pixels, edge pixels:', np.sum([inspect(p) for p in paths],axis=0))
