"""日落海浪（使用者在 Gemini 生的圖）：Klein 板子 → 圖層（web/scenes/beach/）。
plates: base（原圖）、seaonly（拿掉沙灘 → 海一直到下緣）、skyonly（只剩天空＋雲）。
layers: sky（漸層，3 倍卡片）、clouds（粉紅雲，慢慢飄）、sea（水平線以下，水波 shader）、shore（濕沙灘＋沙，前景）
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import cv2, numpy as np
from scenekit import *
from scipy.ndimage import median_filter

SID = 'beach'
P = load_plates(SID, ['base', 'seaonly', 'skyonly'])
H, W = P['base'].shape[:2]
sk = np.zeros((H, W), np.uint8); sk[40:740] = 255
print(align(P, masks={'skyonly': sk, 'seaonly': None}))
OUT = (f'layers3/{SID}', f'web/scenes/{SID}')
yy, xx = np.mgrid[0:H, 0:W]
L = {}

# ---------------------------------------------------------------- horizon (sharp edge: sky above, darker sea below)
lb = cv2.GaussianBlur(f32(P['base']), (5, 5), 0).mean(2)
grad = np.abs(np.diff(lb[600:950], axis=0)).mean(1)
HZ = 600 + int(np.argmax(grad)) + 1
print('horizon', HZ)

# ---------------------------------------------------------------- sky + clouds (skyonly)
_ss = (yy < HZ - 10)
_rs = np.clip(f32(P['base'])[_ss].mean(0) / np.maximum(f32(P['skyonly'])[_ss].mean(0), 1), 0.7, 1.4)
print('sky tone', np.round(_rs, 3))
P['skyonly'] = np.clip(f32(P['skyonly']) * _rs, 0, 255).astype(np.uint8)
I = f32(P['skyonly'])
lum = I.mean(2); sat = (I.max(2) - I.min(2)) / np.maximum(I.max(2), 1)
# clear sky = smooth; clouds = locally different from a heavy blur of the sky
smooth = cv2.GaussianBlur(I, (0, 0), 25)
dev = np.sqrt(((cv2.GaussianBlur(I, (0, 0), 1.5) - smooth) ** 2).sum(2))
clear = (dev < 6) & (yy < HZ - 4)
fit0 = poly_fit(P['skyonly'], clear, deg=(2, 4), clip_above=6)
fit = lambda X, Y: fit0(X, np.minimum(Y, HZ))
S = fit(xx, yy)
sw, shh = W * 3 // 4, H * 3 // 4
GX, GY = np.meshgrid(np.clip(np.linspace(-W, 2 * W, sw), 0, W - 1), np.clip(np.linspace(-H, 2 * H, shh), 0, HZ))
L['sky'] = save_layer(SID, 'sky', fit(GX, GY) + np.random.default_rng(5).normal(0, 1.0, (shh, sw, 3)), None, OUT)
# clouds: colour differs from the gradient (pink-grey clouds are darker or more saturated than the sky)
dc = np.sqrt(((cv2.GaussianBlur(I, (0, 0), 1.2) - S) ** 2).sum(2))
ca = np.clip((dc - 6) / 40, 0, 1) * (yy < HZ - 6)
ca = cv2.GaussianBlur(ca, (0, 0), 1.0); ca[ca < 0.05] = 0
col = unpremultiply(I, S, np.maximum(ca, 0.15))
cl, per = periodic(np.dstack([col, ca[..., None] * 255]), 260)
L['clouds'] = save_layer(SID, 'clouds', cl[:, :, :3], cl[:, :, 3] / 255, OUT)

# ---------------------------------------------------------------- shore = wet sand below the foam front (front layer)
# 使用者在截圖上畫的線：數字要站在浪花的前緣上 → 前景（濕沙灘）從浪花前緣開始，數字的腳被它蓋住。
# 浪花前緣：每欄在預估線 ±170 px 內最後一排「白、低飽和」的浪花，再中值濾波（保留真實的波浪曲線）
Bb = cv2.GaussianBlur(f32(P['base']), (0, 0), 2)
blum = Bb.mean(2); bsat = (Bb.max(2) - Bb.min(2)) / np.maximum(Bb.max(2), 1)
foam = (blum > 150) & (bsat < 0.3)
pred = lambda x: 1234 - 0.271 * (x - 100)          # 使用者畫的線（換成 F px）
top = []
for x in range(W):
    y0, y1 = int(pred(x) - 170), int(pred(x) + 170)
    idx = np.nonzero(foam[max(0, y0):min(H, y1), x])[0]
    top.append(max(0, y0) + idx.max() + 2 if len(idx) else pred(x))
top = median_filter(np.array(top, np.float32), 31, mode='nearest')
FOAM = np.polyfit(np.arange(W), top, 1)              # 數字底線用的直線
print('foam front fit y = %.3f x + %.1f' % (FOAM[0], FOAM[1]))
shore_m = (yy >= top[None, :]).astype(np.uint8) * 255
SH0 = int(top.min())
print('shore top', SH0, int(top.max()))
L['shore'] = save_layer(SID, 'shore', f32(P['base']), feather(shore_m, 2.0), OUT)

# ---------------------------------------------------------------- sea (seaonly, tone-matched to base above the shore)
sel = (yy > HZ + 30) & (yy < SH0 - 20)
ratio = np.clip(f32(P['base'])[sel].mean(0) / np.maximum(f32(P['seaonly'])[sel].mean(0), 1), 0.7, 1.4)
print('sea tone', np.round(ratio, 3))
sea = f32(P['seaonly']) * ratio
# above the shore the base sea is the real one; below it (hidden under the sand) seaonly
sea = np.where((yy < top[None, :] - 10)[..., None], f32(P['base']), sea)
L['sea'] = save_layer(SID, 'sea', sea, feather(((yy >= HZ - 1)).astype(np.uint8) * 255, 0.8), OUT)

order = ['sky', 'clouds', 'sea', 'shore']
c = np.zeros((H, W, 3), np.float32)
for n in order:
    im = L[n]
    if n == 'sky': im = cv2.resize(im, (W * 3, H * 3))[H:2 * H, W:2 * W]
    if n == 'clouds': im = np.concatenate([im, im], 1)[:, :W]
    a = im[:, :, 3:4] / 255.0; c = c * (1 - a) + im[:, :, :3] * a
cv2.imwrite(f'work/scenes/{SID}/_comp.jpg', cv2.resize(np.hstack([c, f32(P['base'])]), None, fx=0.4, fy=0.4).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 85])
sheet([L[n] for n in order], order, f'work/scenes/{SID}/_sheet.jpg')

win = [100, 27, 824, 1786]
geo = {
    'size': [W, H], 'window': win, 'horizon': HZ,
    'layers': [
        {'name': 'sky', 'ext': [-W, -H, 2 * W, 2 * H]},
        {'name': 'clouds', 'ext': [-W, 0, 2 * W, H], 'period': per},
        {'name': 'sea', 'edges': 'lrb'},
        {'name': 'shore', 'edges': 'lrb'},
    ],
    'shoreTop': SH0, 'foamLine': [round(float(FOAM[0]), 4), round(float(FOAM[1]), 1)],
}
json.dump(geo, open(f'web/scenes/{SID}/scene.json', 'w'), indent=1)
print('ok', per)
