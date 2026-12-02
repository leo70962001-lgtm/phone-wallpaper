"""午後窗光（使用者在 Gemini 生的圖）：Klein 板子 → 圖層（web/scenes/wall/）。
plates: base（原圖）、novase（拿掉花瓶跟乾燥花）。（noleaves：Klein 拿不掉樹影 → 自己分）
layers:
  wall     novase 牆（含左邊窗框），樹影用「亮度閉運算」補成整片陽光 → 沒有樹影的牆
  leaves   樹影 = 1 − 亮度／補好的亮度（暗的半透明層），會隨風輕輕晃
  floor    木地板（地面式深度）
  vase     BiRefNet(base)：花瓶＋乾燥花，前景，花穗輕輕擺
  sunmask  陽光照到的範圍（時鐘影子只在這裡看得到）
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import cv2, numpy as np
from scenekit import *
from scipy.ndimage import median_filter

SID = 'wall'
P = load_plates(SID, ['base', 'novase'])
H, W = P['base'].shape[:2]
print(align(P, ref='novase'))
OUT = (f'layers3/{SID}', f'web/scenes/{SID}')
yy, xx = np.mgrid[0:H, 0:W]
N = f32(P['novase'])
lum = cv2.GaussianBlur(N, (0, 0), 1.0).mean(2)
L = {}

# ---------------------------------------------------------------- floor line (wall above: plaster; floor below: warm wood, darker)
rowm = cv2.GaussianBlur(N, (0, 0), 2)[:, W // 3: 2 * W // 3].mean(1)
g = np.abs(np.diff(rowm.mean(1)))
FL = int(H * 0.75) + int(np.argmax(g[int(H * 0.75):int(H * 0.97)])) + 1
print('floor line', FL)

# ---------------------------------------------------------------- sunlight without the leaf shadows (closing on a small copy)
s = 0.25
small = cv2.resize(lum, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
closed = cv2.morphologyEx(small, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
closed = cv2.GaussianBlur(closed, (0, 0), 3)
closed = cv2.resize(closed, (W, H), interpolation=cv2.INTER_CUBIC)
closed = np.maximum(closed, lum)
shade = np.percentile(lum[60:FL - 40, W // 2:], 8)          # plaster in shade
lit = np.percentile(closed[:FL], 99.5)
sun = np.clip((closed - shade - 4) / max(lit - shade - 4, 1), 0, 1) * (yy < FL - 2)
print('shade %.1f lit %.1f' % (shade, lit))
leaf_a = np.clip(1 - lum / np.maximum(closed, 1), 0, 1)
leaf_a = np.where(sun > 0.15, leaf_a / np.maximum(1 - shade / np.maximum(closed, 1), 0.05), 0)   # normalise: full shadow = 1
leaf_a = np.clip(leaf_a, 0, 1) * (yy < FL - 2) * 0.92
leaf_a[leaf_a < 0.05] = 0
leaf_a = cv2.GaussianBlur(leaf_a, (0, 0), 0.8)
# the wall without leaves: brighten each pixel back to the closed (sunlit) level, keeping the plaster texture
wall = N * (closed / np.maximum(lum, 1))[..., None]
wall = np.where((yy < FL)[..., None], np.clip(wall, 0, 255), N)
shadow_col = np.array([128, 140, 152], np.float32)          # BGR: the leaf shadow's own colour = plaster in shade
L['wall'] = save_layer(SID, 'wall', wall, None, OUT)
L['leaves'] = save_layer(SID, 'leaves', np.full((H, W, 3), 0, np.float32) + N[yy.clip(0, H - 1), xx] * 0 + shadow_col * (shade / shadow_col.mean()), leaf_a, OUT)
cv2.imwrite(f'web/scenes/{SID}/sunmask.webp', cv2.resize((sun * 255).astype(np.uint8), (W // 4, H // 4), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 90])

# ---------------------------------------------------------------- floor
L['floor'] = save_layer(SID, 'floor', N, feather(((yy >= FL - 3)).astype(np.uint8) * 255, 1.0), OUT)

# ---------------------------------------------------------------- vase (BiRefNet) + its contact shadow on the floor/wall
cut = cv2.imread(f'work/scenes/{SID}/cut/cut_src_base.png', cv2.IMREAD_UNCHANGED)[:, :, 3]
va = f32(cut) / 255; va[va < 0.03] = 0
ys_, xs_ = np.nonzero(va > 0.5)
print('vase bbox', xs_.min(), ys_.min(), xs_.max(), ys_.max())
lb = cv2.GaussianBlur(f32(P['base']).mean(2), (0, 0), 3); ln = cv2.GaussianBlur(N.mean(2), (0, 0), 3)
near = np.zeros((H, W), bool); near[ys_.max() - 160:min(H, ys_.max() + 40), max(0, xs_.min() - 80):min(W, xs_.max() + 80)] = True
sh = np.clip(1 - lb / np.maximum(ln, 1), 0, 0.6) * near * (va < 0.5); sh[sh < 0.05] = 0
sh = cv2.GaussianBlur(sh, (0, 0), 2)
vrgb = np.where(va[..., None] >= sh[..., None], f32(P['base']), np.array([60, 72, 84], np.float32))
L['vase'] = save_layer(SID, 'vase', vrgb, np.maximum(va, sh), OUT)

order = ['wall', 'leaves', 'floor', 'vase']
c = np.zeros((H, W, 3), np.float32)
for n in order:
    im = L[n]; a = im[:, :, 3:4] / 255.0; c = c * (1 - a) + im[:, :, :3] * a
cv2.imwrite(f'work/scenes/{SID}/_comp.jpg', cv2.resize(np.hstack([c, f32(P['base']), np.dstack([sun * 255] * 3)]), None, fx=0.3, fy=0.3).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 85])
sheet([L[n] for n in order], order, f'work/scenes/{SID}/_sheet.jpg')

win = [100, 27, 824, 1786]
geo = {
    'size': [W, H], 'window': win, 'horizon': FL,
    'layers': [
        {'name': 'wall', 'edges': 'lrt'},
        {'name': 'leaves', 'edges': ''},
        {'name': 'floor', 'edges': 'lrb'},
        {'name': 'vase', 'edges': ''},
    ],
    'vase': [int(xs_.min()), int(ys_.min()), int(xs_.max()), int(ys_.max())],
}
json.dump(geo, open(f'web/scenes/{SID}/scene.json', 'w'), indent=1)
print('ok')
