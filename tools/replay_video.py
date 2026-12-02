"""Side-by-side replay video: user's recorded head motion → old vs new settings (10 fps → 30 fps mp4)."""
import cv2, numpy as np, glob, subprocess, sys, imageio_ffmpeg
sets = sys.argv[1].split(',') ; labels = sys.argv[2].split(',') ; out = sys.argv[3]
fr = {s: sorted(glob.glob(f'work/snaps/rp_{s}_*.jpg')) for s in sets}
n = min(len(v) for v in fr.values())
tmp = 'work/_rp_frames'; import os, shutil; shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
for i in range(n):
    tiles = []
    for s, lab in zip(sets, labels):
        im = cv2.imread(fr[s][i]); im = cv2.resize(im, (394, 768), interpolation=cv2.INTER_AREA)
        cv2.rectangle(im, (0, 0), (394, 30), (0, 0, 0), -1)
        cv2.putText(im, lab, (8, 21), 0, 0.6, (255, 255, 255), 1, cv2.LINE_AA)
        tiles.append(im)
    frame = np.hstack([tiles[0], np.full((768, 6, 3), 255, np.uint8), *tiles[1:]])
    cv2.putText(frame, f'{i/10:4.1f}s', (frame.shape[1]-70, 760), 0, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
    cv2.imwrite(f'{tmp}/{i:04d}.png', frame)
ff = imageio_ffmpeg.get_ffmpeg_exe()
subprocess.run([ff, '-y', '-loglevel', 'error', '-framerate', '10', '-i', f'{tmp}/%04d.png', '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '20', out], check=True)
print('wrote', out, n, 'frames')
