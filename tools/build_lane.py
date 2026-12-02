"""夏日巷弄：Klein 板子 → 圖層（web/scenes/lane/）。
plates: base（原圖）、nodog（拿掉柴犬）、nowires（再拿掉電線桿、電線、路燈）。（skyclouds 那張雲被重畫、對不上 → 不用）
layers (back -> front):
  sky     nowires 的晴空擬合漸層（3 倍卡片）
  clouds  nowires 天空範圍裡比漸層亮的 → 積雲；被房子擋住的地方往外補 70 px（頭一動、屋簷滑開時雲不會被切一刀）
  town    nowires 不是天空的部分（房子、巷子、腳踏車、花），深度用「走廊」模型：巷子地面照透視，
          兩邊的牆取它跟地面交界那一排的深度 → 存成 24×48 的深度格子
  wires   nodog 跟 nowires 不一樣的細線（電線桿、電線、變壓器、路燈），一個深度（主電線桿腳下那排）
  dog     BiRefNet(base)
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import cv2, numpy as np
from scenekit import *
from scipy.ndimage import median_filter

SID = 'lane'
P = load_plates(SID, ['base', 'nodog', 'nowires'])
H, W = P['base'].shape[:2]
print(align(P, ref='nodog'))
OUT = (f'layers3/{SID}', f'web/scenes/{SID}')
yy, xx = np.mgrid[0:H, 0:W]
I = f32(P['nowires']); b, g, r = I[:, :, 0], I[:, :, 1], I[:, :, 2]
lum = I.mean(2); mx = I.max(2); mn = I.min(2); sat = (mx - mn) / np.maximum(mx, 1)

# ---------------------------------------------------------------- sky region (blue sky or white cloud, connected to the top)
skyish = ((b > r + 18) & (b > 120)) | ((lum > 196) & (sat < 0.16))
skyish &= yy < H * 0.62
sk = clean_mask(skyish, 3, 500, fill=False, open_=3)
n, lab = cv2.connectedComponents(sk)
tops = set(np.unique(lab[0])) - {0}
sky_m = np.isin(lab, list(tops)).astype(np.uint8) * 255
sky_m = clean_mask(sky_m, 5, 2000, fill=True, open_=0)

# ---------------------------------------------------------------- gradient + clouds
blue = (sky_m > 0) & (b - r > 45) & (yy < H * 0.5)
fit0 = poly_fit(P['nowires'], blue, deg=(2, 2), clip_above=5)
YMAX = float(np.percentile(np.nonzero(blue)[0], 99))            # below the lowest real blue sky: keep that row's colour
fit = lambda X, Y: fit0(X, np.minimum(Y, YMAX))
S = fit(xx, yy)
print('sky fitted down to', int(YMAX))
sw, shh = W * 3 // 4, H * 3 // 4
gx = np.clip(np.linspace(-W, 2 * W, sw), 0, W - 1); gy = np.clip(np.linspace(-H, 2 * H, shh), 0, YMAX)
GX, GY = np.meshgrid(gx, gy)
L = {}
L['sky'] = save_layer(SID, 'sky', fit(GX, GY) + np.random.default_rng(3).normal(0, 1.2, (shh, sw, 3)), None, OUT)

slum = S.mean(2); ssat = (S.max(2) - S.min(2)) / np.maximum(S.max(2), 1)
a1 = np.clip((lum - slum) / np.maximum(252 - slum, 10), 0, 1)
a2 = np.clip((ssat - sat) / np.maximum(ssat, 0.05), 0, 1)
ca = cv2.GaussianBlur(np.maximum(a1, 0.9 * a2), (0, 0), 1.0) * (sky_m > 0)
ca[ca < 0.04] = 0
col = unpremultiply(I, S, ca)
# continue the clouds a little way behind the roofs and wires (inpaint colour and alpha)
band = cv2.dilate(sky_m, np.ones((141, 141), np.uint8)) & cv2.bitwise_not(sky_m)
rgba8 = np.dstack([col, ca * 255]).astype(np.uint8)
fillc = cv2.inpaint(rgba8[:, :, :3], band, 9, cv2.INPAINT_TELEA)
filla = cv2.inpaint(rgba8[:, :, 3], band, 9, cv2.INPAINT_TELEA)
col = np.where(band[..., None] > 0, fillc, col); ca = np.where(band > 0, f32(filla) / 255 * 0.95, ca)
cl, per = periodic(np.dstack([col, ca[..., None] * 255]), 240)
L['clouds'] = save_layer(SID, 'clouds', cl[:, :, :3], cl[:, :, 3] / 255, OUT)

# ---------------------------------------------------------------- town (everything that is not sky) + corridor depth grid
ta = 1 - feather(sky_m, 0.8)
L['town'] = save_layer(SID, 'town', I, ta, OUT)
# lane geometry (Klein px): vanishing point at the far end of the lane, street edges at the image sides
VP = (547.0, 1088.0)
EL = (0.0, 1338.0)                    # left street edge meets the left border
ER = (W * 1.0, 1392.0)                # right street edge meets the right border
vv = VP[1] - 70                       # vanishing line well above the lane end → no steep depth jump (rubber stretching)
def ground(v):                         # depth (window heights): far end 0.55 → bottom row −0.03
    tzf, tzb = 1 / (VP[1] + 10 - vv), 1 / (H - vv)
    tz = 1 / np.maximum(v - vv, 10)
    return np.clip(0.55 + (-0.03 - 0.55) * (tz - tzf) / (tzb - tzf), -0.03, 0.55)
def base_row(u):
    if u <= VP[0]:
        return VP[1] + (EL[1] - VP[1]) * (VP[0] - u) / (VP[0] - EL[0])
    return VP[1] + (ER[1] - VP[1]) * (u - VP[0]) / (ER[0] - VP[0])
NX, NY = 32, 64
grid = []
for j in range(NY + 1):
    v = j / NY * H
    row = []
    for i in range(NX + 1):
        u = i / NX * W
        row.append(round(float(ground(max(v, base_row(u)))), 4))
    grid.append(row)

# ---------------------------------------------------------------- wires / poles
d = dist(P['nodog'], P['nowires'], 3)
# wires over the sky: darker than the same place in nowires (thin dark lines, a few px wide)
dark = cv2.GaussianBlur(f32(P['nowires']).mean(2), (3, 3), 0) - cv2.GaussianBlur(f32(P['nodog']).mean(2), (3, 3), 0)
thin = ((d > 34) | ((dark > 14) & (sky_m > 0))) & (yy < 1250)
# outside the sky the plates also differ in redrawn house details: only keep long thin things there
wm = clean_mask(thin, 3, 60, fill=False, open_=0)
n, lab, st, _ = cv2.connectedComponentsWithStats(wm)
keep = np.zeros_like(wm)
for k in range(1, n):
    x, y, w_, h_, area = st[k]
    comp = lab == k
    in_sky = (sky_m[comp] > 0).mean()
    elong = max(w_, h_) / max(1, min(w_, h_))
    if in_sky > 0.5 or elong > 6 or area > 4000:
        keep[comp] = 255
wa = np.clip(cv2.GaussianBlur(f32(keep) / 255, (0, 0), 0.6) * np.clip(np.maximum(d / 55, dark / 40), 0.35, 1), 0, 1)
L['wires'] = save_layer(SID, 'wires', f32(P['nodog']), wa, OUT)
pole_foot = 1140
wire_d = float(ground(pole_foot))
print('wires depth', round(wire_d, 3))

# ---------------------------------------------------------------- dog
cut = cv2.imread(f'work/scenes/{SID}/cut/cut_src_base.png', cv2.IMREAD_UNCHANGED)[:, :, 3]
da = f32(cut) / 255; da[da < 0.03] = 0
ys_, xs_ = np.nonzero(da > 0.5)
# the dog's shadow on the asphalt (base is darker than nodog there) → baked into the dog layer as a soft dark patch
lb = cv2.GaussianBlur(f32(P['base']).mean(2), (0, 0), 3); ln = cv2.GaussianBlur(f32(P['nodog']).mean(2), (0, 0), 3)
near = np.zeros((H, W), bool); near[ys_.min() - 20:min(H, ys_.max() + 90), max(0, xs_.min() - 90):min(W, xs_.max() + 120)] = True
sh = np.clip(1 - lb / np.maximum(ln, 1), 0, 0.75) * near * (da < 0.5)
sh[sh < 0.06] = 0
sh = cv2.GaussianBlur(sh, (0, 0), 2)
dog_rgb = np.where(da[..., None] >= sh[..., None], f32(P['base']), np.array([20, 24, 30], np.float32))
da = np.maximum(da, sh)
print('dog bbox', xs_.min(), ys_.min(), xs_.max(), ys_.max(), 'ground at feet', round(float(ground(ys_.max())), 3))
L['dog'] = save_layer(SID, 'dog', dog_rgb, da, OUT)

order = ['sky', 'clouds', 'town', 'wires', 'dog']
c = np.zeros((H, W, 3), np.float32)
for nme in order:
    im = L[nme]
    if nme == 'sky': im = cv2.resize(im, (W * 3, H * 3))[H:2 * H, W:2 * W]
    if nme == 'clouds': im = np.concatenate([im, im], 1)[:, :W]
    a = im[:, :, 3:4] / 255.0; c = c * (1 - a) + im[:, :, :3] * a
cv2.imwrite(f'work/scenes/{SID}/_comp.jpg', cv2.resize(np.hstack([c, f32(P['base'])]), None, fx=0.45, fy=0.45).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 85])
sheet([L[nm] for nm in order], order, f'work/scenes/{SID}/_sheet.jpg')

win = [80, 27, 824, 1786]
geo = {
    'size': [W, H], 'window': win, 'horizon': VP[1],
    'layers': [
        {'name': 'sky', 'ext': [-W, -H, 2 * W, 2 * H]},
        {'name': 'clouds', 'ext': [-W, 0, 2 * W, H], 'period': per},
        {'name': 'town', 'edges': 'lrb', 'grid': {'nx': NX, 'ny': NY, 'd': grid}},
        {'name': 'wires', 'edges': 't', 'depth': round(wire_d, 3)},
        {'name': 'dog', 'edges': ''},
    ],
}
json.dump(geo, open(f'web/scenes/{SID}/scene.json', 'w'))
print('ok', per)
