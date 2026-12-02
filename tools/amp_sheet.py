"""Comparison sheet: rows = settings (old/new), columns = L C R U D eye; grey grid + house reference."""
import sys, cv2, numpy as np
rows = sys.argv[1].split(',')     # e.g. old,new
cols = ['L', 'C', 'R', 'U', 'D']
lab = {'L': 'eye left', 'C': 'centre', 'R': 'eye right', 'U': 'eye up', 'D': 'eye down'}
out = []
for r in rows:
    ims = []
    for c in cols:
        im = cv2.imread(f'work/snaps/amp2_{r}_{c}.png')
        im = cv2.resize(im, (im.shape[1] * 300 // im.shape[0] * 2, 600))
        h, w = im.shape[:2]
        for x in range(0, w, w // 8): cv2.line(im, (x, 0), (x, h), (0, 255, 255), 1)
        for y in range(0, h, h // 12): cv2.line(im, (0, y), (w, y), (0, 255, 255), 1)
        cv2.rectangle(im, (0, 0), (w, 22), (0, 0, 0), -1)
        cv2.putText(im, f'{r}: {lab[c]}', (4, 16), 0, 0.5, (255, 255, 255), 1)
        ims.append(im)
    out.append(np.hstack(ims))
cv2.imwrite(sys.argv[2], np.vstack(out), [cv2.IMWRITE_JPEG_QUALITY, 88])
