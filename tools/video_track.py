"""Per frame (4 fps): furball centre/radius (saturated violet), its face (light pink inside the ball),
pause button (white disc, bottom right = screen-space UI), clock frame (pink dots left of the ball)."""
import glob, json
import cv2, numpy as np
rows = []
for f in sorted(glob.glob('ref/video/f4/f_*.png')):
    im = cv2.imread(f); hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    h, s, v = [hsv[:, :, i].astype(int) for i in range(3)]
    b, g, r = [im[:, :, i].astype(int) for i in range(3)]
    ball = ((h > 118) & (h < 150) & (s > 120) & (v > 60)).astype(np.uint8)
    ball = cv2.morphologyEx(ball, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    n, lab, st, cen = cv2.connectedComponentsWithStats(ball)
    if n < 2: continue
    i = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    bx, by = cen[i]; area = st[i, cv2.CC_STAT_AREA]; rad = np.sqrt(area / np.pi)
    x0, y0, w0, h0 = st[i, :4]
    # face: light pink (r high, b high, g mid) inside the ball's box
    pink = (r > 200) & (b > 170) & (g > 120) & (g < 215)
    sub = np.zeros_like(pink); sub[y0:y0 + h0, x0:x0 + w0] = pink[y0:y0 + h0, x0:x0 + w0]
    ys, xs = np.where(sub)
    if len(xs) < 30: continue
    fx, fy = np.median(xs), np.median(ys)
    # pause button: near-white disc in the lower right quarter
    wht = (v > 225) & (s < 40)
    H, W = v.shape
    q = np.zeros_like(wht); q[int(H * .55):, int(W * .72):] = wht[int(H * .55):, int(W * .72):]
    m = q.astype(np.uint8); n2, lab2, st2, cen2 = cv2.connectedComponentsWithStats(m)
    cand = [(st2[j, cv2.CC_STAT_AREA], cen2[j]) for j in range(1, n2) if 40 < st2[j, cv2.CC_STAT_AREA] < 3000]
    px, py = max(cand, key=lambda c: c[0])[1] if cand else (np.nan, np.nan)
    rows.append(dict(f=f[-7:-4], ball=[round(bx), round(by)], rad=round(rad, 1), face=[round(fx), round(fy)],
                     face_off=[round((fx - bx) / rad, 2), round((fy - by) / rad, 2)], pause=[round(px), round(py)] if px == px else None))
json.dump(rows, open('ref/video/track.json', 'w'), indent=0)
for r_ in rows[::3]: print(r_)
