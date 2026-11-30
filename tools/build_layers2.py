"""v2 layers from the extended plate chain (work/klein/e1_*.png = the Gemini clean plate outpainted ~28 % each side
by Klein, then the house / trees / pool removed by Klein edits on that same picture, so all four share one layout).
Layers (frame F2, RGBA):
  sky     clear blue gradient (2-D polynomial fitted to cloud-free sky pixels, extrapolated wide)
  clouds  e1_sky minus the clear sky → alpha + unpremultiplied colour, faded out near the card edges
  trees   e1_nohouse where it differs from e1_notrees (pines, leafy trees, grass strip)
  house   e1_clean from the straight-fitted roofline down to the far pool edge
  water   e1_clean below the far edge, saturated cyan (the coping edge to the deck is a fitted straight line)
  deck    e1_clean below the far edge minus the water (coping, deck, drain, wet tiles) + the dog's shadow
  dog     BiRefNet cut of the reference photo, registered onto the plates
Gemini drew its plates ~6.4 % wider than the photo; F2 squeezes everything back (SX) so the dog keeps its shape.
Writes layers2/<name>.png, web/assets/<name>.webp, web/assets/layers.json, layers2/_sheet.jpg."""
import json, os
import cv2, numpy as np

E = {n: cv2.imread(f'work/klein/e1_{n}.png') for n in ('clean', 'nohouse', 'notrees', 'sky')}
EH, EW = E['clean'].shape[:2]
f32 = lambda im: im.astype(np.float32)
info = json.load(open('work/aligned/warps.json'))
Aph = np.array(info['warps']['photo'], np.float64)          # photo px -> master px
Acl = np.array(info['warps']['clean'], np.float64)          # Gemini clean px -> master px
SX = Aph[0, 0] / Aph[1, 1]
h3 = lambda A: np.vstack([A, [0, 0, 1]])

# ---- Gemini clean -> E (ECC, starting from where the clean plate sat in the padded canvas)
gclean = cv2.imread('D:/ai/gemini/phone-wallpaper/plates/clean.png')
sx0, sy0 = EW / 1176, EH / 1524
init = np.array([[sx0, 0, 210 * sx0], [0, sy0, 90 * sy0]], np.float32)
g0 = cv2.warpAffine(gclean, init, (EW, EH), flags=cv2.INTER_LINEAR)
valid = cv2.warpAffine(np.full(gclean.shape[:2], 255, np.uint8), init, (EW, EH), flags=cv2.INTER_NEAREST)
valid = cv2.erode(valid, np.ones((15, 15), np.uint8))
gray = lambda im: cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (5, 5), 0).astype(np.float32) / 255
R = np.eye(2, 3, dtype=np.float32)
cc, R = cv2.findTransformECC(gray(E['clean']), gray(g0), R, cv2.MOTION_AFFINE,
                             (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-6), valid, 5)
C2E = (np.linalg.inv(h3(R)) @ h3(init))[:2]                 # Gemini clean px -> E px
P2E = (h3(C2E) @ np.linalg.inv(h3(Acl)) @ h3(Aph))[:2]      # photo px -> E px
print('clean->E cc %.3f' % cc)

# ---- output frame F2: E squeezed by SX, scaled K
K = 1.25
FW, FH = round(EW / SX * K), round(EH * K)
E2F = np.array([[K / SX, 0, 0], [0, K, 0]], np.float64)
def to_f(img, interp=cv2.INTER_LANCZOS4, border=cv2.BORDER_REPLICATE, val=0):
    return cv2.warpAffine(img, E2F, (FW, FH), flags=interp, borderMode=border, borderValue=val)

clean = E['clean']
b, g, r = [f32(clean[:, :, i]) for i in range(3)]
lum = (r + g + b) / 3; mx = np.maximum(np.maximum(r, g), b); mn = np.minimum(np.minimum(r, g), b)
sat = (mx - mn) / np.maximum(mx, 1)
yy, xx = np.mgrid[0:EH, 0:EW]

# ---- far pool edge (horizon): first row that is mostly pool water in the no-trees plate
# (clean plate: the house sits right on the far edge, so going down the centre columns it is house rows, then water)
wat0 = (b > 185) & (g > 150) & (b - r > 55) & (sat > 0.3)
rows = wat0[:, int(EW * .3):int(EW * .7)].mean(1)
HZ = int(next(y for y in range(EH // 3, EH - 8) if rows[y] > 0.5 and rows[y - 14:y - 6].max() < 0.15))
print('horizon (E px)', HZ)

def clean_mask(m, close=5, min_area=300, fill=True):
    m = m.astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((close, close), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    keep = np.zeros_like(m)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] >= min_area: keep[lab == i] = 255
    if fill:
        n, lab = cv2.connectedComponents(cv2.bitwise_not(keep))
        border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
        keep[np.isin(lab, [i for i in range(1, n) if i not in border])] = 255
    return keep

def dist(a, b_):
    a = cv2.GaussianBlur(f32(a), (5, 5), 0); b_ = cv2.GaussianBlur(f32(b_), (5, 5), 0)
    return np.sqrt(((a - b_) ** 2).sum(2))

# ---- trees: nohouse vs notrees above the far edge (no hole filling: gaps between pines are sky)
tm = dist(E['nohouse'], E['notrees']) > 38; tm[HZ + 3:] = False
trees_m = clean_mask(tm, 5, 250, fill=False)
# grass under the water: the trees card sits behind the far pool edge, so when the eye moves up it slides up and would
# open a gap of sky between grass and water. Repeat the last grass row 80 px down (hidden by the water at rest).
trees_rgb = E['nohouse'].copy()
src_row = HZ - 3
cols = trees_m[src_row] > 0
for y in range(src_row + 1, min(EH, HZ + 80)):
    trees_rgb[y, cols] = E['nohouse'][src_row, cols]
    trees_m[y, cols] = 255

# ---- house: roof top = first run of >= 8 warm-grey shingle rows from above; straight lines for main roof + gable
roofgrey = (sat < 0.26) & (lum > 80) & (lum < 175) & (r >= b + 2) & (r >= g - 4)
dh = dist(clean, E['nohouse'])
roof = np.full(EW, -1, int)
for x in range(EW):
    col = roofgrey[HZ - 260:HZ, x]; run = 0
    for i, v in enumerate(col):
        run = run + 1 if v else 0
        if run >= 8: roof[x] = HZ - 260 + i - 7; break
# only columns where the house really is (clean differs from nohouse just above the far edge)
has = np.array([dh[HZ - 40:HZ - 4, x].mean() > 30 for x in range(EW)])
roof[~has] = -1
xs_h = np.where(roof >= 0)[0]
x0h, x1h = int(np.percentile(xs_h, 0.5)), int(np.percentile(xs_h, 99.5))
ok = np.where(roof >= 0)[0]
roof = np.interp(np.arange(EW), ok, roof[ok]).astype(int)
roof = np.array([int(np.median(roof[max(0, x - 4):x + 5])) for x in range(EW)])
seg = roof[x0h:x1h + 1]
brk = x0h + int(np.argmax(seg[len(seg) // 2: len(seg) - 10])) + len(seg) // 2
for xa, xb in ((x0h, brk), (brk, x1h)):
    if xb - xa < 20: continue
    xs = np.arange(xa, xb); keep = np.ones(len(xs), bool)
    for _ in range(4):
        k = np.polyfit(xs[keep], roof[xa:xb][keep], 1); keep = np.abs(np.polyval(k, xs) - roof[xa:xb]) < 6
    line = np.polyval(k, xs)
    roof[xa:xb] = np.where(np.abs(line - roof[xa:xb]) < 6, np.round(line), roof[xa:xb])
    print('roof line x %d-%d: y = %.4f x + %.1f' % (xa, xb, k[0], k[1]))
house_m = ((yy >= roof[None, :]) & (yy < HZ + 2) & (xx >= x0h) & (xx <= x1h)).astype(np.uint8) * 255
house_m[(dh < 16) & (yy < HZ - 10)] = 0
house_m = clean_mask(house_m > 0, 5, 1500)
print('house x %d-%d, roof median %d' % (x0h, x1h, int(np.median(roof[x0h:x1h]))))

# ---- water vs deck below the far edge: saturated cyan = water; the coping edge is one straight line
below = yy >= HZ - 1
wat = below & (b > 175) & (b - r > 55) & (sat > 0.32)
wat = clean_mask(wat, 9, 4000)
# coping line: for each column, the lowest water pixel (water ends where the deck starts); fit y = a x + c robustly
lowest = np.array([np.max(np.where(wat[:, x])[0]) if wat[:, x].any() else -1 for x in range(EW)])
xs = np.where((lowest > HZ + 20) & (lowest < EH - 3))[0]
keep = np.ones(len(xs), bool)
for _ in range(6):
    k = np.polyfit(xs[keep], lowest[xs][keep], 1); res = lowest[xs] - np.polyval(k, xs)
    keep = np.abs(res) < max(4, np.percentile(np.abs(res[keep]), 70))
COP = (float(k[0]), float(k[1]))
print('coping line: y = %.4f x + %.1f' % COP)
water_m = (below & (yy < COP[0] * xx + COP[1]) & (wat > 0 | (yy < HZ + 30))).astype(np.uint8) * 255
water_m = ((yy >= HZ - 1) & (yy < COP[0] * xx + COP[1])).astype(np.uint8) * 255
# left of the pool corner the far-edge rows are deck, not water: keep only rows that hold water somewhere left of x
deck_left = np.zeros((EH, EW), bool)
for y in range(HZ, EH):
    w = np.where(wat[y])[0]
    if len(w): deck_left[y, :max(0, w.min() - 2)] = True
water_m[deck_left] = 0
deck_m = (below & (water_m == 0)).astype(np.uint8) * 255

# ---- dog (photo -> E) and its shadow on the deck
photo = cv2.imread('work/klein/dogclean.png')
dog_src = cv2.imread('work/cut/dogclean.png', cv2.IMREAD_UNCHANGED)
dog = cv2.warpAffine(dog_src, P2E, (EW, EH), flags=cv2.INTER_LANCZOS4, borderValue=(0, 0, 0, 0))
photo_e = cv2.warpAffine(photo, P2E, (EW, EH), flags=cv2.INTER_LANCZOS4)
pvalid = cv2.warpAffine(np.full(photo.shape[:2], 255, np.uint8), P2E, (EW, EH), flags=cv2.INTER_NEAREST)
dog_a = dog[:, :, 3]
PAW = int(np.where(dog_a.max(1) > 128)[0].max()) - 6
lp = cv2.GaussianBlur(cv2.cvtColor(photo_e, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 7)
lc = cv2.GaussianBlur(cv2.cvtColor(clean, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 7)
ratio = np.clip(lp / np.maximum(lc, 1), 0.35, 1.0)
x0d, x1d = np.where(dog_a.max(0) > 128)[0][[0, -1]]
zone = np.zeros((EH, EW), np.float32)
cv2.rectangle(zone, (int(x0d) - 40, PAW - 230), (int(x1d) + 60, min(EH - 1, PAW + 60)), 1, -1)
zone *= cv2.erode(pvalid, np.ones((31, 31), np.uint8)).astype(np.float32) / 255
zone *= (deck_m > 0)
zone = cv2.GaussianBlur(zone, (0, 0), 18)
shade = np.where(ratio < 0.93, 1 - (1 - ratio) * zone, 1.0).astype(np.float32)
dogd = cv2.dilate(dog_a, np.ones((9, 9), np.uint8))
shade = cv2.inpaint((shade * 255).astype(np.uint8), (dogd > 128).astype(np.uint8), 9, cv2.INPAINT_TELEA).astype(np.float32) / 255
shade = cv2.GaussianBlur(shade, (0, 0), 2.5)
deck_rgb = (f32(clean) * shade[:, :, None]).clip(0, 255).astype(np.uint8)
print('paw row (E)', PAW, 'shadow min %.2f' % shade.min())

# ---- clear sky: per-row median of cloud-free sky pixels in e1_sky (the sky gets lighter towards the horizon),
# smoothed; rows without clear sky are interpolated; outside the frame the end rows are held. Clouds = what is left.
sk = f32(E['sky']); sb, sg, sr = sk[:, :, 0], sk[:, :, 1], sk[:, :, 2]
s_mx = np.maximum(np.maximum(sr, sg), sb); s_sat = (s_mx - np.minimum(np.minimum(sr, sg), sb)) / np.maximum(s_mx, 1)
clear = (s_sat > 0.26) & (sb - sr > 45)
clear = cv2.erode(clear.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
prof = np.full((EH, 3), np.nan, np.float32)
for y in range(EH):
    m_ = clear[y]
    if m_.mean() > 0.04: prof[y] = np.median(sk[y][m_], axis=0)
ok_ = ~np.isnan(prof[:, 0]); ys_ = np.arange(EH)
for c in range(3): prof[:, c] = np.interp(ys_, ys_[ok_], prof[ok_, c])
prof = cv2.GaussianBlur(prof.reshape(EH, 1, 3), (1, 0), sigmaX=0, sigmaY=12).reshape(EH, 3)
clear_e = np.repeat(prof[:, None, :], EW, 1)
p_mx = clear_e.max(2); p_sat = (p_mx - clear_e.min(2)) / np.maximum(p_mx, 1)
# cloud alpha: loss of the sky's blue saturation (clouds are neutral), or getting brighter than the sky
# JPEG chroma blocks (8x8) live in the saturation: use a blurred saturation for the "lost blue" cue, sharp luma for detail
s_sat_b = cv2.GaussianBlur(s_sat.astype(np.float32), (0, 0), 3.0)
ds = 1 - s_sat_b / np.maximum(p_sat, 1e-3)
dl = (sk.mean(2) - clear_e.mean(2)) / np.maximum(250 - clear_e.mean(2), 1)
alpha = np.clip(np.maximum(ds * 1.05, dl), 0, 1)
alpha = np.where(alpha < 0.08, 0, (alpha - 0.08) / 0.92)
alpha = cv2.GaussianBlur(alpha.astype(np.float32), (0, 0), 0.7)
# cloud colour: neutral grey from the (sharp) luminance, a touch of the sky's blue in the shadows
L_un = (sk.mean(2) - (1 - alpha) * clear_e.mean(2)) / np.maximum(alpha, 0.05)
L_un = np.clip(L_un, 150, 255)
tint = np.array([1.0, 0.985, 0.955], np.float32)          # BGR: slightly blue-white
col = (L_un[:, :, None] * tint[None, None, :]).clip(0, 255)
col = np.where(alpha[:, :, None] > 0.02, col, 255)
edge = np.minimum(yy, EH - 1 - yy).astype(np.float32)
alpha *= np.clip(edge / 90.0, 0, 1)                      # fade at the top and bottom (sideways the layer tiles: it drifts)
clouds = np.dstack([col.astype(np.uint8), (alpha * 255).astype(np.uint8)])

# sky card: 3x the frame, a vertical gradient (stored small: it is smooth); rows beyond the frame hold the end colours
SW, SH = 3 * FW // 4, 3 * FH // 2
vy = np.clip(((np.arange(SH) + 0.5) / SH * 3 - 1.0) * EH, 0, EH - 1).astype(int)
sky_wide = np.repeat(prof[vy][:, None, :], SW, 1).clip(0, 255).astype(np.uint8)

def rgba(rgb, a): return np.dstack([rgb, a])
def feather(m, px=1.0): return cv2.GaussianBlur(m, (0, 0), px)
os.makedirs('layers2', exist_ok=True); os.makedirs('web/assets', exist_ok=True)
out = {}
def save(name, img):
    cv2.imwrite(f'layers2/{name}.png', img)
    cv2.imwrite(f'web/assets/{name}.webp', img, [cv2.IMWRITE_WEBP_QUALITY, 90])
    out[name] = os.path.getsize(f'web/assets/{name}.webp') // 1024
save('sky', sky_wide)
# clouds drift sideways for ever: make the layer periodic. Cross-fade a band B at the left with what lies one period on,
# so column P-1 runs straight into column 0. The window lies right of B, so the opening view is unchanged.
cf = to_f(clouds, border=cv2.BORDER_CONSTANT).astype(np.float32)
B = 260; P = FW - B
pm = cf.copy(); pm[:, :, :3] *= pm[:, :, 3:4] / 255             # premultiplied for the blend
tile = pm[:, :P].copy()
w = (np.arange(B, dtype=np.float32) / B)[None, :, None]
tile[:, :B] = pm[:, :B] * w + pm[:, P:P + B] * (1 - w)
a_ = tile[:, :, 3:4]
tile[:, :, :3] = np.where(a_ > 0.5, tile[:, :, :3] * 255 / np.maximum(a_, 1e-3), 255)
tile = tile.clip(0, 255).astype(np.uint8)
CLOUD_P = P
# ---- real drift: a cloud moves with the wind at its height (WMO cloud atlas). Fair-weather cumulus: base ~1.2 km
# (Met Office 370-1980 m), crosswind ~7 m/s. Seen from the ground at elevation θ the slant range is h/sinθ, so the
# apparent angular speed is v·sinθ/h: higher clouds drift faster on screen and are nearer (more parallax).
# Whole clouds stay together: each cloud (connected blob) goes into one of three bands by its base elevation.
VH2 = HZ * K
PH2 = (np.array([[0, 0, 1], [0, photo.shape[0], 1]], np.float64) @ (h3(E2F) @ h3(P2E))[:2].T)[:, 1]; PH2 = float(PH2[1] - PH2[0])
RAD_PX = np.radians(70.0) / PH2                     # phone main camera, portrait: ~70 deg over the photo height
WIND, BASE = 7.0, 1200.0
col_a = tile[:, :, 3].astype(np.float32).sum(0); c0 = int(np.argmin(col_a))    # cut where there is least cloud
dbl = np.concatenate([tile, tile], 1)[:, c0:c0 + P]
# below the far pool edge the clouds are always behind trees / house / water: keep only a short fade-out under it
cut = int(VH2 + 70)
dbl[cut:, :, 3] = 0
dbl[cut - 50:cut, :, 3] = (dbl[cut - 50:cut, :, 3].astype(np.float32) * np.linspace(1, 0, 50)[:, None]).astype(np.uint8)
blob = cv2.dilate((dbl[:, :, 3] > 18).astype(np.uint8), np.ones((5, 5), np.uint8))
nb, lab, st, _ = cv2.connectedComponentsWithStats(blob)
EDGES = [np.radians(12), np.radians(26)]            # far < 12 deg <= mid < 26 deg <= near
band_of = np.zeros(nb, int)
thetas = [[], [], []]
aw = dbl[:, :, 3].astype(np.float64)
rows_ = np.arange(aw.shape[0])[:, None]
for i in range(1, nb):
    m_i = lab == i
    wsum = aw[m_i].sum()
    if wsum <= 0: continue
    cy_ = float((aw * m_i * rows_).sum() / wsum)              # alpha-weighted centre row of this cloud
    th = max(np.radians(2), (VH2 - cy_) * RAD_PX)
    k_ = 0 if th < EDGES[0] else 1 if th < EDGES[1] else 2
    band_of[i] = k_; thetas[k_].append((th, wsum))
bands = []
for k_ in range(3):
    m_ = np.isin(lab, np.where(band_of == k_)[0]) & (lab > 0)
    img = dbl.copy(); img[~m_, 3] = 0
    img = np.roll(img, c0, axis=1)                  # back to tile columns
    name = f'clouds{k_}'
    save(name, img)
    if thetas[k_]:
        w_ = np.array([a for _, a in thetas[k_]], np.float64); th_ = np.array([t for t, _ in thetas[k_]])
        th_m = float((th_ * w_).sum() / w_.sum())
    else:
        th_m = float(np.mean([[0.12, 0.33, 0.56][k_]]))
    speed = WIND * np.sin(th_m) / BASE / RAD_PX     # F2 px per second
    bands.append({'name': name, 'theta': round(np.degrees(th_m), 1), 'speed': round(float(speed), 3),
                  'depthRel': round(float(np.sin(np.radians(19)) / np.sin(th_m)), 3)})
print('cloud bands', bands, 'deg/px %.4f' % np.degrees(RAD_PX))
for name, rgb, m, fe in (('trees', trees_rgb, trees_m, 1.0), ('house', clean, house_m, 0.8),
                         ('water', clean, water_m, 0.8), ('deck', deck_rgb, deck_m, 0.8)):
    f = to_f(rgba(rgb, feather(m, fe)))
    f[:, :, 3] = cv2.warpAffine(feather(m, fe), E2F, (FW, FH), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    save(name, f)
save('dog', to_f(dog, border=cv2.BORDER_CONSTANT, val=(0, 0, 0, 0)))

# ---- geometry (F2 px)
pw, ph = photo.shape[1], photo.shape[0]
corners = np.array([[0, 0, 1], [pw, ph, 1]], np.float64) @ (h3(E2F) @ h3(P2E))[:2].T
(px0, py0), (px1, py1) = corners
geo = {'size': [FW, FH], 'photo': [px0, py0, px1 - px0, py1 - py0], 'horizon': HZ * K, 'paw': PAW * K,
       'coping': [COP[0] * SX, COP[1] * K], 'skyCard': [SW, SH, 3.0], 'cloudPeriod': CLOUD_P, 'cloudBands': bands, 'radPerPx': RAD_PX, 'wind': WIND, 'cloudBase': BASE, 'stretch': SX, 'version': 2}
# the phone window: the photo frame, pulled in a little on the left (the dog's body is cut at the photo's left edge)
ww = (px1 - px0) * 0.94; wh = ww / ((px1 - px0) / (py1 - py0))
geo['window'] = [px1 - ww - (px1 - px0) * 0.01, (py0 + py1) / 2 - wh / 2, ww, wh]
json.dump(geo, open('web/assets/layers.json', 'w'), indent=1)
print('F2', FW, FH, 'window', [round(v_) for v_ in geo['window']], 'webp KB', out)

# ---- breakdown sheet
def checker(h, w, s=24):
    a_, b_ = np.mgrid[0:h, 0:w]; c = ((a_ // s + b_ // s) % 2).astype(np.float32)
    return np.dstack([200 + 40 * c] * 3)
names = ['clouds0', 'clouds1', 'clouds2', 'trees', 'house', 'water', 'deck', 'dog']
tiles = []
skyF = cv2.resize(cv2.imread('layers2/sky.png'), None, fx=2 / 3 * 0 + 1, fy=1)
# sky card covers 3x; crop its centre third for the sheet
sc = cv2.imread('layers2/sky.png'); sc = cv2.resize(sc[SH // 3: 2 * SH // 3], (FW, FH))
comp = sc.astype(np.float32); tiles.append(comp.copy())
for n in names:
    f = cv2.imread(f'layers2/{n}.png', cv2.IMREAD_UNCHANGED).astype(np.float32)
    if f.shape[1] < FW: f = np.concatenate([f, f[:, :FW - f.shape[1]]], 1)
    a = f[:, :, 3:4] / 255
    tiles.append(f[:, :, :3] * a + checker(FH, FW) * (1 - a)); comp = f[:, :, :3] * a + comp * (1 - a)
x, y, w, h = [round(v_) for v_ in geo['window']]
cv2.rectangle(comp, (x, y), (x + w, y + h), (0, 0, 255), 4); tiles.append(comp)
sheet = np.hstack([cv2.resize(t, (FW // 4, FH // 4), interpolation=cv2.INTER_AREA) for t in tiles]).astype(np.uint8)
for i, t in enumerate(['sky'] + names + ['all']):
    cv2.putText(sheet, t, (i * (FW // 4) + 8, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 4)
    cv2.putText(sheet, t, (i * (FW // 4) + 8, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
cv2.imwrite('layers2/_sheet.jpg', sheet, [cv2.IMWRITE_JPEG_QUALITY, 86])
