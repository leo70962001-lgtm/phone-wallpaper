"""Pack the same transparent master sequences into the home screen ring."""
import json, os, sys, cv2, numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image


HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', '..', 'shiba-phone', 'out')
OUT = os.path.join(HERE, '..', 'work','pet','pack01','assets','shiba')
CW, CH, COLS, U = 160, 176, 12, 1.6                        # 格子、每列幾格、1 單位幾 px
R_IN, R_CLIP = 40, 43.5                                    # 圓環的洞、身體裁到環的底下
CAM = 'idle1 idle2 joy2 fun1 fun2 anger1 anger2 sorrow1 sorrow2 meh1 meh2 beg howl'.split()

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
    from build_full import studio
    from pet_rgba import read_rgba
    cv2.setNumThreads(1)
    cells,cuts=[],[]
    files=studio(key)
    n=len(files)-1
    for f in files[:n]:
        c,a=read_rgba(f)
        h,w=a.shape
        # Same camera and contact plane for every ring clip.
        cam=(w*.5,h*.53,w/120)
        alpha=a.astype(np.float32)/255
        pm=np.dstack((c*(alpha[...,None]/255),alpha))
        cuts.append(side_cut(a,*cam))
        cells.append(cell(pm,*cam))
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
    man.update(cell=[CW, CH], cols=COLS, fps=16); man.setdefault('clips', {})
    with ProcessPoolExecutor(4) as ex: man['clips'].update(zip(keys, ex.map(build, keys)))
    json.dump(man, open(mf, 'w'), separators=(',', ':')); print('全部 %d KB' % sum(c['kb'] for c in man['clips'].values()))
