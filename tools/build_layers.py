"""Split the Gemini plates into wallpaper layers (all in one frame F, RGBA):
  sky    — notrees above the horizon, Gemini's sky-only plate below it
  trees  — nohouse where it differs from notrees (pines, grass strip at the far pool edge)
  house  — clean plate from the roofline down to the horizon (walls, windows, people, umbrella)
  pool   — clean plate from the far pool edge down (water + deck), with the dog's shadow baked in
  dog    — BiRefNet cut-out of the reference photo, registered onto the plates
Gemini drew its plates ~6.4 % wider than the photo; every layer is squeezed back (sx) so the dog keeps its shape.
Writes layers/<name>.png (full size), web/assets/<name>.webp and web/assets/layers.json (geometry for the page)."""
import json, os
import cv2, numpy as np

A_DIR = 'work/aligned/'
info = json.load(open(A_DIR + 'warps.json'))
MW, MH = info['master']
Aph = np.array(info['warps']['photo'], np.float64)
SX = Aph[0, 0] / Aph[1, 1]                      # Gemini's horizontal stretch vs the photo
K = 1.5                                          # output scale
FW, FH = round(MW / SX * K), round(MH * K)
M2F = np.array([[K / SX, 0, 0], [0, K, 0]], np.float64)          # master px -> F px
os.makedirs('layers', exist_ok=True); os.makedirs('web/assets', exist_ok=True)

def to_f(img, interp=cv2.INTER_LANCZOS4):
    return cv2.warpAffine(img, M2F, (FW, FH), flags=interp, borderMode=cv2.BORDER_REPLICATE)

def compose(a, b):
    return (np.vstack([a, [0, 0, 1]]) @ np.vstack([b, [0, 0, 1]]))[:2]

clean, nohouse, notrees, sky = [cv2.imread(A_DIR + n + '.png') for n in ('clean', 'nohouse', 'notrees', 'sky')]
f32 = lambda im: im.astype(np.float32)

# ---- horizon: the first row of pool water (far pool edge), measured on the no-trees plate
water = (notrees[:, :, 0] > 200) & (notrees[:, :, 2] < 170)
rows = water[:, 100:MW - 100].mean(1)
HZ = int(next(y for y in range(600, MH) if rows[y] > 0.45 and rows[y + 4] > 0.6))
print('horizon (master px)', HZ)

def dist(a, b):
    a = cv2.GaussianBlur(f32(a), (5, 5), 0); b = cv2.GaussianBlur(f32(b), (5, 5), 0)
    return np.sqrt(((a - b) ** 2).sum(2))

def clean_mask(m, close=7, min_area=400, fill=True):
    m = m.astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((close, close), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    keep = np.zeros_like(m)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] >= min_area: keep[lab == i] = 255
    if not fill: return keep
    # fill holes = background pieces that touch no image border
    n, lab = cv2.connectedComponents(cv2.bitwise_not(keep))
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    holes = np.isin(lab, [i for i in range(1, n) if i not in border])
    keep[holes] = 255
    return keep

# ---- trees: nohouse vs notrees above the horizon
dt = dist(nohouse, notrees)
tm = (dt > 40); tm[HZ + 3:] = False
trees_m = clean_mask(tm, 5, 300, fill=False)      # gaps between the pines are real sky

# ---- house: walk up each column of the clean plate from the horizon to the roofline
b, g, r = [f32(clean[:, :, i]) for i in range(3)]
lum = (r + g + b) / 3; mx = np.maximum(np.maximum(r, g), b); mn = np.minimum(np.minimum(r, g), b)
sat = (mx - mn) / np.maximum(mx, 1)
blue = (b - r > 45) & (b - g > 28) & (b > 140) & (sat > 0.22)   # sky, not the teal trim
green = (g > r + 6) & (g >= b - 4) & (lum < 165)
grey = (sat < 0.13) & (lum > 45) & (lum < 175)
white = (lum >= 175) & (sat < 0.16)
# roof top = first row (from above) that starts a run of >= 8 warm-grey roof pixels (clouds are brighter, sky is bluer,
# pines are darker/greener); columns with no roof run are filled from their neighbours
roofgrey = (sat < 0.26) & (lum > 85) & (lum < 172) & (r >= b + 2) & (r >= g - 4)   # warm brown-grey shingles
roof = np.full(MW, -1, int)
for x in range(MW):
    col = roofgrey[HZ - 330:HZ, x]
    run = 0
    for i, v in enumerate(col):
        run = run + 1 if v else 0
        if run >= 8: roof[x] = HZ - 330 + i - 7; break
ok = np.where(roof >= 0)[0]
roof = np.interp(np.arange(MW), ok, roof[ok]).astype(int)
roof = np.array([int(np.median(roof[max(0, x - 4):x + 5])) for x in range(MW)])
# straight roof edges: main roof and the gable are each one straight line (break = lowest point in the right third);
# columns that sit on a line within 6 px snap onto it
brk = int(np.argmax(roof[MW // 2:MW - 40])) + MW // 2
for xa, xb in ((0, brk), (brk, MW - 24)):
    xs = np.arange(xa, xb); keep = np.ones(len(xs), bool)
    for _ in range(4):
        k = np.polyfit(xs[keep], roof[xa:xb][keep], 1); keep = np.abs(np.polyval(k, xs) - roof[xa:xb]) < 6
    line = np.polyval(k, xs)
    roof[xa:xb] = np.where(np.abs(line - roof[xa:xb]) < 6, np.round(line), roof[xa:xb])
    print('roof line x %d-%d: y = %.4f x + %.1f' % (xa, xb, k[0], k[1]))
yy = np.arange(MH)[:, None]
house_m = ((yy >= roof[None, :]) & (yy < HZ + 2)).astype(np.uint8) * 255
house_m[(dist(clean, nohouse) < 18) & (yy < HZ - 12)] = 0     # same in both plates = not the house (sky gaps)
house_m = clean_mask(house_m > 0, 5, 2000)
print('roofline min/median/max', int(roof.min()), int(np.median(roof)), int(roof.max()))

# ---- dog: BiRefNet cut of the reference photo, onto the master frame
dog_src = cv2.imread('work/cut/dogclean.png', cv2.IMREAD_UNCHANGED)
photo = cv2.imread('work/klein/dogclean.png')
dog = cv2.warpAffine(dog_src, Aph, (MW, MH), flags=cv2.INTER_LANCZOS4, borderValue=(0, 0, 0, 0))
photo_m = cv2.warpAffine(photo, Aph, (MW, MH), flags=cv2.INTER_LANCZOS4)
dog_a = dog[:, :, 3]
ys = np.where(dog_a.max(1) > 128)[0]
PAW = int(ys.max()) - 6
print('paw contact row (master)', PAW)

# ---- dog shadow on the deck: low-frequency luminance ratio photo / clean around the feet, outside the dog
lp = cv2.GaussianBlur(cv2.cvtColor(photo_m, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 7)
lc = cv2.GaussianBlur(cv2.cvtColor(clean, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 7)
ratio = np.clip(lp / np.maximum(lc, 1), 0.35, 1.0)
zone = np.zeros((MH, MW), np.float32)
x0, x1 = np.where(dog_a.max(0) > 128)[0][[0, -1]]
cv2.rectangle(zone, (int(x0) - 40, PAW - 260), (int(x1) + 60, min(MH - 1, PAW + 70)), 1, -1)
valid = cv2.warpAffine(np.full(photo.shape[:2], 255, np.uint8), Aph, (MW, MH), flags=cv2.INTER_NEAREST)
zone *= cv2.erode(valid, np.ones((31, 31), np.uint8)).astype(np.float32) / 255     # only where the photo exists
zone = cv2.GaussianBlur(zone, (0, 0), 20)
dogd = cv2.dilate(dog_a, np.ones((9, 9), np.uint8)).astype(np.float32) / 255
shade = 1 - (1 - ratio) * zone
shade = np.where(ratio < 0.93, shade, 1.0)
# under the dog itself the clean plate has no reference: continue the shadow inward from its surroundings
shade = cv2.inpaint((shade * 255).astype(np.uint8), (dogd > 0.5).astype(np.uint8), 9, cv2.INPAINT_TELEA).astype(np.float32) / 255
shade = cv2.GaussianBlur(shade, (0, 0), 2.5)
shade[:HZ] = 1
pool = (f32(clean) * shade[:, :, None]).clip(0, 255).astype(np.uint8)
print('shadow: min shade %.2f, area %d px' % (shade.min(), int((shade < 0.9).sum())))

# ---- sky: notrees above the horizon, sky-only plate below (behind the pool), 40 px blend
wsky = np.clip((yy - (HZ - 50)) / 35.0, 0, 1)[:, :, None]   # the far pool edge stays out of the sky
sky_l = (f32(notrees) * (1 - wsky) + f32(sky) * wsky).astype(np.uint8)

def rgba(rgb, a): return np.dstack([rgb, a])
def feather(m, px=1.2): return cv2.GaussianBlur(m, (0, 0), px)

pool_a = np.zeros((MH, MW), np.uint8); pool_a[HZ - 2:] = 255
layers = {
    'sky': rgba(sky_l, np.full((MH, MW), 255, np.uint8)),
    'trees': rgba(nohouse, feather(trees_m)),
    'house': rgba(clean, feather(house_m, 0.8)),
    'pool': rgba(pool, feather(pool_a, 0.8)),
    'dog': dog,
}
out = {}
for name, im in layers.items():
    f = to_f(im)
    if name != 'sky' and name != 'dog':
        f[:, :, 3] = cv2.warpAffine(im[:, :, 3], M2F, (FW, FH), flags=cv2.INTER_LINEAR, borderValue=0)
    if name == 'dog':
        f = cv2.warpAffine(im, M2F, (FW, FH), flags=cv2.INTER_LANCZOS4, borderValue=(0, 0, 0, 0))
    cv2.imwrite(f'layers/{name}.png', f)
    cv2.imwrite(f'web/assets/{name}.webp', f, [cv2.IMWRITE_WEBP_QUALITY, 90])
    out[name] = os.path.getsize(f'web/assets/{name}.webp')

# ---- geometry for the page (F px): the phone window, horizon, paw row
win_cols = np.array([[0, 0, 1], [info['photo_size'][0], info['photo_size'][1], 1]], np.float64) @ compose(M2F, Aph).T
px0, py0 = win_cols[0]; px1, py1 = win_cols[1]
cxw, cyw = (px0 + px1) / 2, (py0 + py1) / 2
ww = min(FW - 2 * 95, px1 - px0)                # leave ~10 % parallax margin on both sides
wh = ww / ((px1 - px0) / (py1 - py0))
cxw = min(max(cxw, 95 + ww / 2), FW - 95 - ww / 2)
geo = {'size': [FW, FH], 'window': [cxw - ww / 2, cyw - wh / 2, ww, wh], 'photo': [px0, py0, px1 - px0, py1 - py0],
       'horizon': HZ * K, 'paw': PAW * K, 'stretch': SX}
json.dump(geo, open('web/assets/layers.json', 'w'), indent=1)
print('F', FW, FH, 'window', [round(v) for v in geo['window']], 'webp KB', {k: v // 1024 for k, v in out.items()})

# ---- breakdown sheet: each layer on a checkerboard + the recomposed result
def checker(h, w, s=24):
    yy2, xx2 = np.mgrid[0:h, 0:w]; c = ((yy2 // s + xx2 // s) % 2).astype(np.float32)
    return np.dstack([200 + 40 * c] * 3)
tiles = []
comp = np.zeros((FH, FW, 3), np.float32)
for name in ('sky', 'trees', 'house', 'pool', 'dog'):
    f = cv2.imread(f'layers/{name}.png', cv2.IMREAD_UNCHANGED).astype(np.float32)
    a = f[:, :, 3:4] / 255
    tiles.append(f[:, :, :3] * a + checker(FH, FW) * (1 - a))
    comp = f[:, :, :3] * a + comp * (1 - a)
x, y, w, h = [round(v) for v in geo['window']]
cv2.rectangle(comp, (x, y), (x + w, y + h), (0, 0, 255), 4)
tiles.append(comp)
sheet = np.hstack([cv2.resize(t, (FW // 3, FH // 3), interpolation=cv2.INTER_AREA) for t in tiles]).astype(np.uint8)
labels = ['1 sky', '2 trees', '3 house', '4 pool+shadow', '5 dog', 'recomposed']
for i, t in enumerate(labels):
    cv2.putText(sheet, t, (i * (FW // 3) + 10, 34), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 0), 4)
    cv2.putText(sheet, t, (i * (FW // 3) + 10, 34), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)
cv2.imwrite('layers/_sheet.jpg', sheet, [cv2.IMWRITE_JPEG_QUALITY, 88])
