r"""柴犬（D:\ai\shiba-phone 的 H3 動作）→ Dock 圓環裡的小圖集。
  py tools/build_shiba.py [clip ...]
每一段：去背（底是平的淺灰：跟底色的差 → 從外面灌水，白色的胸口不會被挖掉；邊緣的底色減掉）→ 照圓環的大小裁（圓環 = 100 單位的圖示，1 單位 = q 個來源 px）→ 縮成 160×176 的格子
→ 動得少的格子合併（同一格停久一點）→ 一張透明 WebP + 一份 manifest.json。
格子上面比圖示多 10 單位：頭跟尾巴可以從圓環上緣探出來。
"""
import json, os, sys, cv2, numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
import imageio_ffmpeg
SRC, HERE = r'D:\ai\shiba-phone\out', os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'web', 'assets', 'shiba')
CW, CH, COLS, U = 160, 176, 12, 1.6                        # 格子、每列幾格、1 單位幾 px
R_IN, R_CLIP = 40, 43.5                                    # 圓環的洞、身體裁到環的底下
# 鏡頭：[格, 圓心 x, 圓心 y, q]，中間平滑內插；頭尾一定是同一個位置（每段的第一格＝最後一格）
HOME = (245, 415, 5.0)
CAM = json.load(open(os.path.join(HERE, 'shiba_cam.json')))          # 跟著頭走，洞的左右界不超出畫面（狗在畫面邊緣被切掉的地方不會露出來）

def frames(p):
    g = imageio_ffmpeg.read_frames(p, pix_fmt='rgb24'); w, h = next(g)['size']
    return np.stack([np.frombuffer(f, np.uint8).reshape(h, w, 3) for f in g])

def camera(key, n):
    ks = [(0, *HOME)] + CAM[key] + [(n - 1, *HOME)]
    t = np.array([k[0] for k in ks], float); out = []
    for c in range(1, 4):
        v = np.array([k[c] for k in ks], float); i = np.clip(np.searchsorted(t, np.arange(n), 'right') - 1, 0, len(t) - 2)
        s = (np.arange(n) - t[i]) / (t[i + 1] - t[i]); s = s * s * (3 - 2 * s); out.append(v[i] + (v[i + 1] - v[i]) * s)
    return np.stack(out, 1)

def matte(f):
    """狗的遮罩 0…1：底色是每一格自己量的（H3 的底會飄一點點）"""
    g = cv2.GaussianBlur(f.astype(np.float32), (0, 0), 1.1)
    bg = np.median(np.concatenate([g[:60, :60].reshape(-1, 3), g[-60:, :60].reshape(-1, 3)]), 0)
    d = np.abs(g - bg).max(-1); core = cv2.morphologyEx((d > 7).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    n, l, st, _ = cv2.connectedComponentsWithStats(core); core = np.isin(l, [i for i in range(1, n) if st[i, 4] > 1500]).astype(np.uint8)
    ff = cv2.copyMakeBorder(core, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=0); cv2.floodFill(ff, np.zeros((ff.shape[0] + 2, ff.shape[1] + 2), np.uint8), (0, 0), 2)
    m = (ff[1:-1, 1:-1] != 2).astype(np.uint8)
    tail = np.zeros_like(m); tail[:360, 250:] = 1; tail[:470, 290:] = 1                                               # 尾巴跟背中間那個洞：那一帶沒有白毛，可以放心挖
    n, l, st, _ = cv2.connectedComponentsWithStats(((d < np.where(tail, 8, 4)) & (m > 0)).astype(np.uint8))        # 圍在裡面的底（兩條腿中間）：跟底色一樣、而且很平
    for i in range(1, n):
        low, tl = st[i, 1] >= 560, tail[l == i].all()
        if st[i, 4] > (30 if tl else 50 if low else 110) and (tl or g[l == i].std(0).max() < (1.5 if low else 1.0)): m[l == i] = 0
    m = cv2.erode(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)), borderValue=1)        # 收掉淺灰的一圈
    return cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.3), bg / 255

def cut(rgb):
    """premultiplied float：半透明的邊把底色減掉"""
    a, bg = matte(rgb); f = rgb.astype(np.float32) / 255
    fg = np.clip((f - bg * (1 - a[..., None])) / np.maximum(a[..., None], 0.35), 0, 1)
    return np.dstack([fg * a[..., None], a])

yy, xx = np.mgrid[0:CH, 0:CW]; ux, uy = (xx + .5) / U - 50, (yy + .5) / U - 60            # 單位座標，圓心 0,0
rr, ang = np.hypot(ux, uy), np.degrees(np.arctan2(ux, -uy))      # 角度：0 = 正上方，負 = 左
# 身體裁在環底下；只有頭那一邊（左上到正上）可以伸到環外面，尾巴留在環裡
KEEP = np.clip(R_CLIP + .5 - rr, 0, 1)
KEEP = np.maximum(KEEP, np.clip((ang + 68) / 4, 0, 1) * np.clip((26 - ang) / 4, 0, 1) * (rr > 10))[..., None]

def cell(pm, cx, cy, q):
    s = q / U; x0, y0 = cx - 50 * q, cy - 60 * q                                          # 格子左上角在來源裡的位置
    chans = [Image.fromarray(pm[..., i]).transform((CW * 3, CH * 3), Image.AFFINE, (s / 3, 0, x0, 0, s / 3, y0), Image.BICUBIC).resize((CW, CH), Image.BOX) for i in range(4)]
    sx = x0 + (xx + .5) * s; edge = np.clip(np.minimum(sx, pm.shape[1] - sx) / 16, 0, 1)             # 環外面：來源畫面的邊緣淡掉，不留一刀直的
    return np.clip(np.dstack([np.asarray(c) for c in chans]), 0, 1) * KEEP * np.where(rr > R_IN, edge, 1)[..., None]

def side_cut(m, cx, cy, q):
    """洞裡面看得到畫面邊緣的切口嗎：洞的左右界比畫面寬、而且狗碰到那一邊 → 幾個單位高"""
    bad = 0
    for side, x in ((0, 2), (1, m.shape[1] - 3)):
        y = np.arange(m.shape[0]); half = np.sqrt(np.maximum((R_IN * q) ** 2 - (y - cy) ** 2, 0))
        inside = (np.abs(y - cy) < R_IN * q) & ((cx - half < -2) if side == 0 else (cx + half > m.shape[1] + 2))
        bad += (inside & (m[:, x] > 128)).sum() / q
    return bad

def build(key):
    v = frames(os.path.join(SRC, 'emo-%s.webm' % key)); n = len(v) - 1; cam = camera(key, n + 1)          # 最後一格＝第一格，不要
    cells, cuts = [], []
    for i in range(n): c = cut(v[i]); cuts.append(side_cut(c[..., 3] * 255, *cam[i])); cells.append(cell(c, *cam[i]))
    soft = [cv2.blur(c, (3, 3)) for c in cells]; keep, hold = [0], [1]
    for i in range(1, n):
        big = np.sort(np.abs(soft[i] - soft[keep[-1]]).max(-1).ravel())[-200:].mean()                      # 最會動的 200 個像素
        if big > 0.1 or hold[-1] >= 4: keep.append(i); hold.append(1)
        else: hold[-1] += 1
    rows = -(-len(keep) // COLS); sheet = np.zeros((rows * CH, COLS * CW, 4), np.float32)
    for j, i in enumerate(keep): r, c = divmod(j, COLS); sheet[r * CH:(r + 1) * CH, c * CW:(c + 1) * CW] = cells[i]
    a = sheet[..., 3:]; rgb = np.where(a > 1 / 255, sheet[..., :3] / np.maximum(a, 1 / 255), 0); p = os.path.join(OUT, key + '.webp')
    Image.fromarray((np.dstack([np.clip(rgb, 0, 1), a]) * 255).round().astype(np.uint8), 'RGBA').save(p, quality=72, alpha_quality=80, method=6)
    kb = round(os.path.getsize(p) / 1024); print('%-8s %3d 格 → %3d，%4d KB，切口最多 %.1f 單位（第 %d 格）' % (key, n, len(keep), kb, max(cuts), int(np.argmax(cuts))), flush=True)
    return {'hold': ''.join(map(str, hold)), 'kb': kb}

if __name__ == '__main__':
    keys = sys.argv[1:] or list(CAM); os.makedirs(OUT, exist_ok=True)
    mf = os.path.join(OUT, 'manifest.json'); man = json.load(open(mf)) if os.path.exists(mf) else {}
    man.update(cell=[CW, CH], cols=COLS, fps=24); man.setdefault('clips', {})
    with ProcessPoolExecutor(4) as ex: man['clips'].update(zip(keys, ex.map(build, keys)))
    json.dump(man, open(mf, 'w'), separators=(',', ':')); print('全部 %d KB' % sum(c['kb'] for c in man['clips'].values()))
