"""使用者給的兩張（單車女孩／草地奔跑）：圖裡原本就有 13:46 → Klein 先擦掉數字（同時放大到 ~928×2032），
再在乾淨的那張上一次拿掉一樣東西 → 圖層（web/scenes/<id>/）。人＝BiRefNet。
  bike   ： ground（馬路＋斑馬線，地面式深度）、rider（女孩＋單車＋花，前景）
  meadow ： trees（樹＋一點天空，遠）、fence（白柵欄）、grass（草地，地面式）、girl（女孩＋影子，前景）
背景圖層左右上下鏡射補邊（PAD），視窗用整張的 95 %（四邊各留 2.5 %），頭動很多也不會露邊。
  py tools/build_people.py bike|meadow"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import cv2, numpy as np
from scenekit import *

SID = sys.argv[1]
OUT = (f'layers3/{SID}', f'web/scenes/{SID}')
PADX, PADY = 0.12, 0.06                      # 鏡射補邊（畫面寬／高的比例）


def padr(im, px, py):
    return cv2.copyMakeBorder(np.ascontiguousarray(im), py, py, px, px, cv2.BORDER_REFLECT)


if SID == 'bike':
    P = load_plates(SID, ['clean', 'noperson'])
else:
    P = load_plates(SID, ['clean', 'noperson', 'nofence'])
H, W = P['clean'].shape[:2]
print(align(P, ref='clean'))
px, py = int(W * PADX), int(H * PADY)
EXT = [-px, -py, W + px, H + py]
yy, xx = np.mgrid[0:H, 0:W]
L = {}

cut = cv2.imread(f'work/scenes/{SID}/cut/clean.png', cv2.IMREAD_UNCHANGED)[:, :, 3]
pa = f32(cut) / 255; pa[pa < 0.03] = 0
# 2026-12-03：半透明的邊（輪框裡、髮絲、鞋邊）BiRefNet 的 alpha 帶進了背景（斑馬線的白、草的綠）→ 分層拉開後人一動就拖著一塊鬼影。
# 有乾淨的背景板（noperson）：跟背景幾乎一樣的地方 alpha 降下來（差 < 10 → 0，> 35 → 原值），剩下的顏色把背景扣掉（unpremultiply）
_dif = cv2.GaussianBlur(np.abs(f32(P['clean']) - f32(P['noperson'])).max(2), (0, 0), 1.2)
_soft = pa < 0.92
pa = np.where(_soft, pa * np.clip((_dif - 10) / 25, 0, 1), pa); pa[pa < 0.03] = 0
_fg = unpremultiply(P['clean'], P['noperson'], pa)
_w = np.clip((pa - 0.15) / 0.25, 0, 1)[..., None]               # 很淡的地方 unpremultiply 不穩 → 慢慢換回原色
CLEAN_FG = _fg * _w + f32(P['clean']) * (1 - _w)
# 人的影子（clean 比 noperson 暗的地方，在人的腳附近）也烤進前景
lc = cv2.GaussianBlur(f32(P['clean']).mean(2), (0, 0), 3); ln = cv2.GaussianBlur(f32(P['noperson']).mean(2), (0, 0), 3)
ys_, xs_ = np.nonzero(pa > 0.5)
near = np.zeros((H, W), bool); near[max(0, ys_.max() - int(H * 0.25)):min(H, ys_.max() + int(H * 0.08)), max(0, xs_.min() - 60):min(W, xs_.max() + 160)] = True
sh = np.clip(1 - lc / np.maximum(ln, 1), 0, 0.7) * near * (pa < 0.5); sh[sh < 0.08] = 0
sh = cv2.GaussianBlur(sh, (0, 0), 2)
prgb = np.where(pa[..., None] >= sh[..., None], CLEAN_FG, np.array([18, 22, 18], np.float32))
pall = np.maximum(pa, sh)
if SID == 'bike':
    L['rider'] = save_layer(SID, 'rider', prgb, pall, OUT)
else:
    # 原圖裡女孩夾在兩排數字中間：「13」在她後面、「46」蓋住她的腳 → 上半身（前景）／下半身（在時鐘後面）分兩層
    SPLIT = int(621 * H / 1212)                      # 參考圖 y 621 = 第一排底 600 跟第二排頂 643 之間
    w = np.clip((SPLIT + 12 - yy) / 24, 0, 1)        # 24 px 的柔和交界
    L['girl'] = save_layer(SID, 'girl', prgb, pall * w, OUT)
    L['legs'] = save_layer(SID, 'legs', prgb, pall * (1 - w), OUT)
    print('split at', SPLIT)
print('person bbox', xs_.min(), ys_.min(), xs_.max(), ys_.max())

if SID == 'bike':
    L['ground'] = save_layer(SID, 'ground', padr(f32(P['noperson']), px, py), None, OUT)
    layers = [{'name': 'ground', 'ext': EXT, 'edges': 'lrtb'}, {'name': 'rider', 'edges': 'b'}]
    order = ['ground', 'rider']
    horizon = 0
else:
    NF, NP = f32(P['nofence']), f32(P['noperson'])
    # 草地從哪一排開始：nofence 上每欄從下往上，第一個不是「草的綠」的地方（樹比較暗、比較藍）
    g = cv2.GaussianBlur(NF, (0, 0), 3)
    b_, g_, r_ = g[:, :, 0], g[:, :, 1], g[:, :, 2]
    grassy = (g_ > 110) & (g_ > r_ + 10) & (g_ > b_ + 40)
    top = []
    for x in range(W):
        col = grassy[:, x]; y = H - 1
        while y > H * 0.3 and col[y - 8:y].mean() > 0.6: y -= 4
        top.append(y)
    from scipy.ndimage import median_filter
    top = np.array(top, np.float32)
    med = median_filter(top, 151, mode='nearest')
    top = np.where(np.abs(top - med) > 60, med, top)          # 個別欄位找錯（直條）→ 用附近的中位數
    top = cv2.GaussianBlur(median_filter(top, 31, mode='nearest').reshape(1, -1), (1, 41), 0).ravel()
    HZ = int(np.median(top)); print('grass line', HZ, int(top.min()), int(top.max()))
    grass_m = (yy >= top[None, :]).astype(np.uint8) * 255
    L['trees'] = save_layer(SID, 'trees', padr(NF, px, py), None, OUT)
    L['grass'] = save_layer(SID, 'grass', padr(NF, px, py), padr(feather(grass_m, 3).astype(np.float32), px, py), OUT)
    d = dist(P['noperson'], P['nofence'], 5)
    # 柵欄＝兩張不一樣、而且是白色（亮、低飽和）的地方；Klein 重畫的草地／樹不算
    gb = cv2.GaussianBlur(NP, (0, 0), 1)
    mx_, mn_ = gb.max(2), gb.min(2)
    white = (gb.mean(2) > 150) & ((mx_ - mn_) / np.maximum(mx_, 1) < 0.22)
    fm = clean_mask((d > 25) & white, 5, 300, fill=False)    # 不補洞：欄杆中間圍起來的是草地
    fm = cv2.dilate(fm, np.ones((3, 3), np.uint8))           # 柱子的陰影邊也帶進來
    L['fence'] = save_layer(SID, 'fence', padr(NP, px, py), padr(feather(fm, 1.0).astype(np.float32), px, py), OUT)
    layers = [{'name': 'trees', 'ext': EXT, 'edges': 'lrtb'}, {'name': 'grass', 'ext': EXT, 'edges': 'lrb'},
              {'name': 'fence', 'ext': EXT, 'edges': ''}, {'name': 'legs', 'edges': ''}, {'name': 'girl', 'edges': ''}]
    order = ['trees', 'grass', 'fence', 'legs', 'girl']
    horizon = HZ

c = np.zeros((H, W, 3), np.float32)
for n in order:
    im = L[n]
    if im.shape[0] != H: im = im[py:py + H, px:px + W]
    a = im[:, :, 3:4] / 255.0; c = c * (1 - a) + im[:, :, :3] * a
cv2.imwrite(f'work/scenes/{SID}/_comp.jpg', cv2.resize(np.hstack([c, f32(P['clean'])]), None, fx=0.35, fy=0.35).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 85])
sheet([L[n] for n in order], order, f'work/scenes/{SID}/_sheet.jpg')
m = 0.025
geo = {'size': [W, H], 'window': [W * m, H * m, W * (1 - 2 * m), H * (1 - 2 * m)], 'horizon': horizon, 'layers': layers,
       'person': [int(xs_.min()), int(ys_.min()), int(xs_.max()), int(ys_.max())]}
# 之前 tools/relief.py 加上的深度格子（grid）留著，不要被重建洗掉
_old = f'web/scenes/{SID}/scene.json'
if os.path.exists(_old):
    _g = {l['name']: l for l in json.load(open(_old)).get('layers', [])}
    for l in geo['layers']:
        if 'grid' in _g.get(l['name'], {}): l['grid'] = _g[l['name']]['grid']
json.dump(geo, open(f'web/scenes/{SID}/scene.json', 'w'))          # 一行（跟 tools/relief.py 一樣，檔案小）
print('ok', W, H)
