"""河邊的夕陽：Klein 板子 → 圖層（web/scenes/sunset/）。
plates: base（原圖，Klein 把它調亮了 → 只拿人）、nopeople（顏色基準）、nobranch（再拿掉樹枝）、noembank（再拿掉河堤 → 河一直到下緣）、
nobridge（拿掉橋）。
layers (back -> front):
  sky      nobranch 天際線以上（太陽、卷雲都在），卡片往外延伸：外面接多項式漸層（60 px 羽化）、往下接最後一排
  skyline  nobridge 遠岸（樓、樹）的暗帶
  bridge   nobranch 跟 nobridge 不一樣的（塔、斜張鋼索、橋面）
  water    noembank 水線以下（水面＋夕陽倒影），地面式深度，水波 shader
  embank   nopeople 跟 noembank 不一樣的（河堤階梯）
  people   BiRefNet(base)
  branch   nopeople 比 nobranch 暗的（右上的樹枝），剪影 alpha，會隨風輕輕擺
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import cv2, numpy as np
from scenekit import *
from scipy.ndimage import median_filter

SID = 'sunset'
P = load_plates(SID, ['base', 'nopeople', 'nobranch', 'noembank', 'nobridge'])
H, W = P['base'].shape[:2]
print(align(P, ref='nopeople'))
OUT = (f'layers3/{SID}', f'web/scenes/{SID}')
yy, xx = np.mgrid[0:H, 0:W]
lumof = lambda im: cv2.GaussianBlur(f32(im), (5, 5), 0).mean(2)
L = {}

# ---------------------------------------------------------------- skyline top + waterline per column (nobridge)
lb = lumof(P['nobridge'])
NB = f32(P['nobridge'])
# sky reference per row: median of the row (sky rows are smooth)
# going down a column the sky only gets brighter (towards the horizon / the sun): the first clear drop below the
# column's own sky brightness at rows 860-880 is the top of a building or tree
y0s = 880
ref = np.median(lb[860:880], 0)
top = np.array([y0s + int(np.argmax(lb[y0s:1150, x] < ref[x] - 26)) for x in range(W)], np.float32)
top = median_filter(top, 5, mode='nearest')
# waterline: below the dark bank, the first row that gets clearly brighter again (water reflects the sky)
wl = []
for x in range(W):
    t = int(top[x]); col = lb[t:t + 200, x]
    dark = np.minimum.accumulate(col)
    k = np.argmax(col > dark + 28) if (col > dark + 28).any() else 120
    wl.append(t + k)
wl = median_filter(np.array(wl, np.float32), 41, mode='nearest')
SKY_TOP, WATER = int(np.median(top)), int(np.median(wl))
print('skyline', SKY_TOP, int(top.min()), int(top.max()), 'waterline', WATER, int(wl.min()), int(wl.max()))

# ---------------------------------------------------------------- sky (bigger card)
SB = f32(P['nobranch'])
skym = yy < (top[None, :] - 4)
fit = poly_fit(P['nobranch'], skym & (yy < SKY_TOP - 30) & ((xx - 507) ** 2 + (yy - 916) ** 2 > 260 ** 2), deg=(2, 3), clip_above=8)
# below the skyline (hidden): repeat each column's last sky row
# the sky must not contain the bridge: nobridge everywhere, except under the branch (nobridge still has it) → nobranch
_lo, _lnb = lumof(P['nobridge']), lumof(P['nobranch'])
_br = np.clip((_lnb - _lo) / np.maximum(_lnb - 28.0, 20), 0, 1) * ((xx > 380) & (yy < 900))
_br = cv2.GaussianBlur(cv2.dilate((_br > 0.08).astype(np.uint8) * 255, np.ones((9, 9), np.uint8)).astype(np.float32) / 255, (0, 0), 3)[..., None]
# match nobranch's tone to nobridge (low-frequency ratio measured where neither has the branch)
_ok = (1 - np.clip(_br[..., 0] * 3, 0, 1)) * (yy < 940)
_sel = (_ok > 0.99) & (yy < 800) & (xx > 380)
_ratio = np.clip(NB[_sel].mean(0) / np.maximum(SB[_sel].mean(0), 1), 0.7, 1.4)
print('nobranch -> nobridge tone', np.round(_ratio, 3))
# 樹枝底下那塊用 nobranch 補，但 nobranch 有橋 → 橋（塔、鋼索）的像素先挖掉、用旁邊的天空補（不然天空那層會多一座淡淡的塔＝重影）
_bm = (dist(P['nobranch'], P['nobridge'], 3) > 12) & (xx > 560) & (yy > 600)
_bm = cv2.dilate(_bm.astype(np.uint8) * 255, np.ones((11, 11), np.uint8))
_SB8 = np.clip(SB * _ratio, 0, 255).astype(np.uint8)
_SB8 = cv2.inpaint(_SB8, _bm, 9, cv2.INPAINT_TELEA)
_SBc = cv2.medianBlur(_SB8, 21).astype(np.float32)                   # 樹枝底下的天空本來就很平：中值濾波抹掉剩下的細線
skyfill = NB * (1 - _br) + _SBc * _br
last = np.clip(top.astype(int) - 16, 0, H - 1)
for x in range(W):
    skyfill[last[x]:, x] = skyfill[last[x], x]
EXT = [-W // 2, -H // 2, W + W // 2, H]                     # card: half a width each side, half a height above
cw, ch = EXT[2] - EXT[0], EXT[3] - EXT[1]
sc = 0.5                                                  # outside part only needs half resolution
GX, GY = np.meshgrid(np.linspace(EXT[0], EXT[2], int(cw * sc)), np.linspace(EXT[1], EXT[3], int(ch * sc)))
# outside the picture: the picture's own edge, repeated outwards and blurred (so cirrus doesn't streak)
soft = cv2.GaussianBlur(skyfill.astype(np.float32), (0, 0), 25)
big = cv2.remap(soft, np.clip(GX, 0, W - 1).astype(np.float32), np.clip(GY, 0, H - 1).astype(np.float32), cv2.INTER_LINEAR)
big = cv2.GaussianBlur(big, (0, 0), 12)
# paste the real sky (with sun and cirrus) at full res inside, feathered 60 px into it
big = cv2.resize(big.astype(np.float32), (cw, ch), interpolation=cv2.INTER_LINEAR)
ox, oy = -EXT[0], -EXT[1]
wmask = np.zeros((ch, cw), np.float32); wmask[oy:oy + H, ox:ox + W] = 1
wmask = cv2.GaussianBlur(cv2.erode(wmask, np.ones((61, 61), np.uint8)), (0, 0), 20)
inner = big.copy(); big0 = big.copy()
# 卷雲：比大範圍模糊的天空亮（或暗）一點、細細長長的 → 自己一層（深度比天空近，頭一動雲跟太陽錯開）
_sm = cv2.GaussianBlur(skyfill.astype(np.float32), (0, 0), 30)
_dv = cv2.GaussianBlur(skyfill.astype(np.float32), (0, 0), 1.2).mean(2) - _sm.mean(2)
_sun = np.sqrt((xx - 507.0) ** 2 + (yy - 916.0) ** 2)
cla = np.clip((np.abs(_dv) - 4) / 22, 0, 1) * (yy < top[None, :] - 30) * np.clip((_sun - 110) / 60, 0, 1) * (1 - np.clip(_br[..., 0] * 2, 0, 1))
cla = cv2.GaussianBlur(cla, (0, 0), 1.2); cla[cla < 0.06] = 0
clc = unpremultiply(skyfill, _sm, np.maximum(cla, 0.2))
L['clouds'] = save_layer(SID, 'clouds', clc, cla, OUT)
# 天空那層把卷雲抹平（不然雲會出現兩次）
skyfill = skyfill * (1 - cla[..., None]) + _sm * cla[..., None]
inner[oy:oy + H, ox:ox + W] = skyfill
big = inner * wmask[..., None] + big0 * (1 - wmask[..., None])
big = cv2.resize(big, (int(cw * 0.75), int(ch * 0.75)), interpolation=cv2.INTER_AREA)
L['sky'] = save_layer(SID, 'sky', big + np.random.default_rng(4).normal(0, 1.0, big.shape), None, OUT)

# ---------------------------------------------------------------- skyline (far bank)
# soft top edge: in a band around the skyline, alpha = how much darker than the sky just above that column
skylum = np.array([lb[max(0, int(top[x]) - 10), x] for x in range(W)], np.float32)
dk = np.clip((skylum[None, :] - lb) / 30, 0, 1)
band = (yy >= top[None, :] - 14) & (yy < top[None, :] + 30)
sk_alpha = np.where(band, dk, ((yy >= top[None, :] + 30) & (yy < wl[None, :] + 10)).astype(np.float32))
sk_alpha = cv2.GaussianBlur(sk_alpha.astype(np.float32), (0, 0), 0.7)
PADX = 160
padr = lambda im: cv2.copyMakeBorder(np.ascontiguousarray(im), 0, 0, PADX, PADX, cv2.BORDER_REFLECT)
L['skyline'] = save_layer(SID, 'skyline', padr(NB), padr(sk_alpha.astype(np.float32)), OUT)

# ---------------------------------------------------------------- bridge
db = dist(P['nobranch'], P['nobridge'], 3)
br = (db > 16) & (xx > 600) & (yy > 700) & (yy < WATER + 40)
br_m = clean_mask(br, 3, 40, fill=False, open_=0)
ba = np.clip(cv2.GaussianBlur(f32(br_m) / 255, (0, 0), 0.6) * np.clip(db / 40, 0.4, 1), 0, 1)
L['bridge'] = save_layer(SID, 'bridge', SB, ba, OUT)

# ---------------------------------------------------------------- water (noembank below the waterline)
wa = feather(((yy >= wl[None, :] - 2)).astype(np.uint8) * 255, 1.0)
L['water'] = save_layer(SID, 'water', padr(f32(P['noembank'])), padr(wa.astype(np.float32)), OUT)

# ---------------------------------------------------------------- embankment
de = dist(P['nopeople'], P['noembank'], 7)
em = clean_mask((de > 30) & (yy > WATER + 150), 15, 5000, fill=True)
# the steps reach the bottom: everything below each column's top edge
etop = np.array([np.argmax(em[:, x] > 0) if em[:, x].any() else H for x in range(W)], np.float32)
etop = median_filter(etop, 31, mode='nearest')
em = (yy >= etop[None, :]).astype(np.uint8) * 255
print('embankment top', int(etop.min()), int(etop.max()))
L['embank'] = save_layer(SID, 'embank', f32(P['nopeople']), feather(em, 1.0), OUT)

# ---------------------------------------------------------------- people
cut = cv2.imread(f'work/scenes/{SID}/cut/cut_src_base.png', cv2.IMREAD_UNCHANGED)[:, :, 3]
pa = f32(cut) / 255; pa[pa < 0.03] = 0
ys_, xs_ = np.nonzero(pa > 0.5)
print('people bbox', xs_.min(), ys_.min(), xs_.max(), ys_.max())
L['people'] = save_layer(SID, 'people', f32(P['base']), pa, OUT)

# ---------------------------------------------------------------- branch (dark silhouette over the sky)
lo, lnb = lumof(P['nopeople']), lumof(P['nobranch'])
leaf = 28.0
a = np.clip((lnb - lo) / np.maximum(lnb - leaf, 20), 0, 1)
a *= ((xx > 380) & (yy < 900))
# Klein 在 nopeople／nobranch 畫的橋塔差了幾 px → 相減會在樹枝層留下一座淡淡的塔（使用者圈的重影）→ 橋的範圍不算樹枝
_brg = (dist(P['nobranch'], P['nobridge'], 3) > 12) & (xx > 560) & (yy > 600)
_brg = cv2.dilate(_brg.astype(np.uint8), np.ones((13, 13), np.uint8)) > 0
a[_brg & (lumof(P['nobridge']) > 90)] = 0                          # nobridge 那裡是天空（沒有葉子）→ 是塔／鋼索的差異，去掉；葉子在 nobridge 也是暗的 → 留下
a[a < 0.08] = 0
a = cv2.GaussianBlur(a, (0, 0), 0.6)
bcol = unpremultiply(P['nopeople'], P['nobranch'], np.maximum(a, 0.25))
L['branch'] = save_layer(SID, 'branch', bcol, a, OUT)
ys_b, xs_b = np.nonzero(a > 0.5)
print('branch bbox', xs_b.min(), ys_b.min(), xs_b.max(), ys_b.max())

order = ['sky', 'clouds', 'skyline', 'bridge', 'water', 'embank', 'people', 'branch']
c = np.zeros((H, W, 3), np.float32)
for n in order:
    im = L[n]
    if n == 'sky':
        im = cv2.resize(im, (cw, ch))[oy:oy + H, ox:ox + W]
    if n in ('skyline', 'water'):
        im = im[:, PADX:PADX + W]
    al = im[:, :, 3:4] / 255.0; c = c * (1 - al) + im[:, :, :3] * al
cv2.imwrite(f'work/scenes/{SID}/_comp.jpg', cv2.resize(np.hstack([c, f32(P['nopeople'])]), None, fx=0.45, fy=0.45).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 85])
sheet([L[n] for n in order], order, f'work/scenes/{SID}/_sheet.jpg')

win = [90, 27, 824, 1786]
geo = {
    'size': [W, H], 'window': win, 'horizon': WATER,
    'layers': [
        {'name': 'sky', 'ext': EXT},
        {'name': 'clouds', 'edges': ''},
        {'name': 'skyline', 'ext': [-PADX, 0, W + PADX, H], 'edges': 'lr'},
        {'name': 'bridge', 'edges': 'r'},
        {'name': 'water', 'ext': [-PADX, 0, W + PADX, H], 'edges': 'lrb'},
        {'name': 'embank', 'edges': 'lrb'},
        {'name': 'people', 'edges': ''},
        {'name': 'branch', 'edges': 'tr'},
    ],
    'peopleFoot': int(ys_.max()),
}
json.dump(geo, open(f'web/scenes/{SID}/scene.json', 'w'), indent=1)
print('ok')
