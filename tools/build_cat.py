"""窗邊的貓：Klein 同一張拆出來的板子 → 圖層（web/scenes/cat/）。
plates (work/scenes/cat/k): base（原圖）、nocat（拿掉貓）、bare（再拿掉窗簾、盆栽）、view（整個窗戶拿掉、只剩外面的街景）、
skyclouds（只剩天空＋雲）。
layers (back -> front):
  sky      天空漸層：skyclouds 晴空的部分擬合 2-D 多項式，往外延伸成 3 倍大卡片（座標夾在原圖範圍 → 外面是同一個漸層）
  clouds   skyclouds 比天空亮的部分 → alpha＋還原顏色；左右做成無縫循環（會慢慢飄）
  town     view 裡不是天空的部分（屋頂、樹、遠山），地面式深度：地平線深、越下面越近
  window   bare 跟 view 不一樣的部分（窗框、牆、窗台）＝ 螢幕玻璃那一層
  plants   nocat 跟 bare 不一樣、在右邊窗台上的（仙人掌、黃金葛）
  cat      BiRefNet（base）∩ base≠nocat 的範圍
  curtain  左邊 nocat≠bare 的部分，薄紗：alpha 0.9
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import cv2, numpy as np
from scenekit import *

SID = 'cat'
names = ['base', 'nocat', 'bare', 'view', 'skyclouds']
P = load_plates(SID, names)
H, W = P['base'].shape[:2]
m = np.zeros((H, W), np.uint8); m[60:1300, 300:900] = 255
sk = np.zeros((H, W), np.uint8); sk[60:700, 300:900] = 255
print(align(P, masks={'view': m, 'skyclouds': sk}))
OUT = (f'layers3/{SID}', f'web/scenes/{SID}')
yy, xx = np.mgrid[0:H, 0:W]
b, g, r = [f32(P['skyclouds'][:, :, i]) for i in range(3)]

# ---------------------------------------------------------------- sky gradient (clear-sky pixels of skyclouds)
blue = (b - r > 20) & (yy < H * 0.9)
fit = poly_fit(P['skyclouds'], blue, deg=(2, 3), clip_above=6)
S = fit(xx, yy)
# 3x card, coordinates clamped to the picture (outside = same gradient)
sw, shh = W * 3 // 4, H * 3 // 4                         # quarter resolution is plenty for a smooth gradient
gx = np.clip(np.linspace(-W, 2 * W, sw), 0, W - 1); gy = np.clip(np.linspace(-H, 2 * H, shh), 0, H - 1)
GX, GY = np.meshgrid(gx, gy)
sky_big = fit(GX, GY)
noise = np.random.default_rng(3).normal(0, 1.2, sky_big.shape)   # dither: no banding in the smooth gradient
L = {}
L['sky'] = save_layer(SID, 'sky', sky_big + noise, None, OUT)

# ---------------------------------------------------------------- clouds
I = f32(P['skyclouds'])
lum = I.mean(2); slum = S.mean(2)
sat = (I.max(2) - I.min(2)) / np.maximum(I.max(2), 1); ssat = (S.max(2) - S.min(2)) / np.maximum(S.max(2), 1)
a1 = np.clip((lum - slum) / np.maximum(250 - slum, 10), 0, 1)
a2 = np.clip((ssat - sat) / np.maximum(ssat, 0.05), 0, 1)
ca = np.clip(np.maximum(a1, a2 * 0.9), 0, 1)
ca = cv2.GaussianBlur(ca, (0, 0), 1.2)
ca[ca < 0.07] = 0
ca *= np.maximum(cv2.morphologyEx((ca > 0.12).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)), (ca > 0.3).astype(np.uint8)).astype(np.float32)
ca *= np.clip((H * 0.62 - yy) / 120, 0, 1)                # below the town line the plate is invented haze
col = unpremultiply(I, S, ca)
ov = 220
cl, per = periodic(np.dstack([col, ca[..., None] * 255]), ov)
L['clouds'] = save_layer(SID, 'clouds', cl[:, :, :3], cl[:, :, 3] / 255, OUT)

# ---------------------------------------------------------------- town (everything in the view plate that is not sky)
# skyline = per column, the first row (from 600 down) where the view plate leaves the fitted sky colour
# (clouds are brighter than the sky, the hazy hills and roofs darker → darker than the sky by > 20 = land)
d_vs = S.mean(2) - cv2.GaussianBlur(f32(P['view']), (5, 5), 0).mean(2)
y0s = 640
top = np.array([y0s + int(np.argmax(d_vs[y0s:, x] > 20)) for x in range(W)], np.float32)
from scipy.ndimage import median_filter
top = median_filter(top, 21, mode='nearest')
HZ = int(np.median(top))
print('skyline median', HZ, 'range', int(top.min()), int(top.max()))
town_m = (yy >= top[None, :]).astype(np.uint8) * 255
ta = feather(town_m, 1.2)
L['town'] = save_layer(SID, 'town', f32(P['view']), ta, OUT)

# ---------------------------------------------------------------- window (frames, wall, sill) = bare where it is not the view
d_bv = dist(P['bare'], P['view'], 7)
low = ((d_bv < 34) & (xx > 250)).astype(np.uint8)
low = cv2.morphologyEx(low, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
n, lab = cv2.connectedComponents(low)
op = (lab == lab[600, 600]).astype(np.uint8) * 255
op = clean_mask(op, 9, 1000, fill=True, open_=0)
win_m = cv2.bitwise_not(op)
wa = feather(win_m, 0.8)
print('opening bbox', cv2.boundingRect(op))
L['window'] = save_layer(SID, 'window', f32(P['bare']), wa, OUT)

# ---------------------------------------------------------------- cat (BiRefNet on base, inside where base differs from nocat)
cut = cv2.imread(f'work/scenes/{SID}/cut/a_base.png', cv2.IMREAD_UNCHANGED)[:, :, 3]
d_bc = dist(P['base'], P['nocat'], 5)
near = cv2.dilate((d_bc > 30).astype(np.uint8) * 255, np.ones((25, 25), np.uint8))
cat_a = (f32(cut) / 255) * (near > 0)
cat_a[cat_a < 0.03] = 0
L['cat'] = save_layer(SID, 'cat', f32(P['base']), cat_a, OUT)

# ---------------------------------------------------------------- plants (right part of the sill: nocat vs bare)
d_nb = dist(P['nocat'], P['bare'], 5)
nb, ng, nr = [f32(P['nocat'][:, :, i]) for i in range(3)]
nsat = (np.maximum(np.maximum(nr, ng), nb) - np.minimum(np.minimum(nr, ng), nb)) / np.maximum(np.maximum(np.maximum(nr, ng), nb), 1)
leafy = (ng > nb + 12) & (ng > nr - 14) & (nsat > 0.22)
pot = (nr > 120) & (nr - nb > 55) & (nr - ng > 22)
region = cv2.dilate(((d_nb > 38) & (xx > 560) & (yy > 1100) & (yy < 1720)).astype(np.uint8) * 255, np.ones((9, 9), np.uint8)) > 0
pl_m = clean_mask(region & (leafy | pot), 5, 150, fill=True)
cact = cv2.imread(f'work/scenes/{SID}/cut/a_nocat.png', cv2.IMREAD_UNCHANGED)[:, :, 3]
pa = np.maximum(feather(pl_m, 1.0), f32(cact) / 255 * (xx > 560))
L['plants'] = save_layer(SID, 'plants', f32(P['nocat']), pa, OUT)

# ---------------------------------------------------------------- curtain (left, sheer)
cu = (d_nb > 18) & (xx < 235)
cu_m = clean_mask(cu, 15, 5000, fill=True)
# a curtain hangs from the top to the bottom: per row, everything left of its right edge
right = np.array([np.max(np.nonzero(cu_m[y])[0]) if cu_m[y].any() else 0 for y in range(H)], np.float32)
right = np.minimum(cv2.GaussianBlur(right.reshape(-1, 1), (1, 31), 0).ravel(), 212)
cu_m = (xx <= right[:, None]).astype(np.uint8) * 255
A = 0.9
ua = feather(cu_m, 3) * A
ucol = unpremultiply(P['nocat'], P['bare'], np.maximum(ua, 0.3))
L['curtain'] = save_layer(SID, 'curtain', ucol, ua, OUT)

# ---------------------------------------------------------------- composite check + scene.json
def comp(order):
    c = np.zeros((H, W, 3), np.float32)
    for n in order:
        im = L[n]
        if n == 'sky':
            im = cv2.resize(im, (W * 3, H * 3))[H:2 * H, W:2 * W]
        if n == 'clouds':
            im = np.concatenate([im, im, im], 1)[:, :W]
        a = im[:, :, 3:4] / 255.0
        c = c * (1 - a) + im[:, :, :3] * a
    return c
order = ['sky', 'clouds', 'town', 'window', 'plants', 'cat', 'curtain']
c = comp(order)
cv2.imwrite(f'work/scenes/{SID}/_comp.jpg', np.hstack([c, f32(P['base'])]).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 85])
sheet([L[n] for n in order], order, f'work/scenes/{SID}/_sheet.jpg')

win = [140, 27, 824, 1786]                       # phone window inside the plate (aspect 0.4615)
geo = {
    'size': [W, H], 'window': win, 'horizon': HZ,
    'layers': [
        {'name': 'sky', 'ext': [-W, -H, 2 * W, 2 * H]},
        {'name': 'clouds', 'ext': [-W, 0, 2 * W, H], 'period': per},
        {'name': 'town', 'edges': ''},                         # hidden behind the window frame on every side
        {'name': 'window', 'edges': ''},
        {'name': 'plants', 'edges': ''},
        {'name': 'cat', 'edges': ''},
        {'name': 'curtain', 'edges': 'ltb'},
    ],
}
json.dump(geo, open(f'web/scenes/{SID}/scene.json', 'w'), indent=1)
print('ok', geo['horizon'], per)
