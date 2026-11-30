"""Find the laptop screen quad in each frame of the reference video and warp it to a fixed rect (screen coords),
so layer motion can be measured on the screen itself, independent of the filming phone's angle."""
import glob, json, sys
import cv2, numpy as np
fs = sorted(glob.glob('ref/video/hi/h_*.png'))
OUT_W, OUT_H = 1280, 720
res = {}
for f in fs:
    im = cv2.imread(f); g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    g = cv2.GaussianBlur(g, (5, 5), 0)
    m = (g > 34).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, st, cen = cv2.connectedComponentsWithStats(m)
    H, W = g.shape
    best = None
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < W * H * 0.15: continue
        # the screen does not touch the frame border on all sides like the green wall does
        touches = (x <= 1) + (y <= 1) + (x + w >= W - 1) + (y + h >= H - 1)
        cx, cy = cen[i]
        score = a - touches * W * H * 0.3 - abs(cx - W / 2) * 50
        if best is None or score > best[0]: best = (score, i)
    if best is None: continue
    comp = (lab == best[1]).astype(np.uint8) * 255
    cnts, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    c = max(cnts, key=cv2.contourArea)
    hull = cv2.convexHull(c)
    quad = None
    for eps in np.linspace(0.01, 0.08, 30):
        ap = cv2.approxPolyDP(hull, eps * cv2.arcLength(hull, True), True)
        if len(ap) == 4: quad = ap.reshape(4, 2).astype(np.float32); break
    if quad is None: continue
    s = quad.sum(1); d = np.diff(quad, axis=1).ravel()
    tl, br = quad[np.argmin(s)], quad[np.argmax(s)]; tr, bl = quad[np.argmin(d)], quad[np.argmax(d)]
    src = np.array([tl, tr, br, bl], np.float32)
    dst = np.array([[0, 0], [OUT_W, 0], [OUT_W, OUT_H], [0, OUT_H]], np.float32)
    Hm = cv2.getPerspectiveTransform(src, dst)
    warp = cv2.warpPerspective(im, Hm, (OUT_W, OUT_H))
    name = f.split('_')[-1].split('.')[0]
    cv2.imwrite(f'ref/video/hi/r_{name}.jpg', warp, [cv2.IMWRITE_JPEG_QUALITY, 88])
    res[name] = src.tolist()
json.dump(res, open('ref/video/hi/quads.json', 'w'))
print(len(fs), 'frames,', len(res), 'rectified')
