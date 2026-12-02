"""每一層加上「立體起伏」：用 Depth Anything 3 的深度圖（work/da3/out/<id>_depth.png，亮 = 近）在每一層自己的範圍裡
排出遠近，換算到我們給這層的深度區間 [近, 遠]（視窗高為單位）→ 深度格子寫進 web/scenes/<id>/scene.json（layers[].grid）。
  py tools/relief.py [id ...]
這樣一層不再是一張平板：貓的身體有圓度、小鎮遠的屋頂比近的深、河面和沙灘一路往遠處退、樹枝有前後。
（層跟層之間的前後順序還是由區間決定，所以時鐘夾在中間的關係不會亂。）"""
import json, sys
import cv2, numpy as np

# 每張桌布：層 → (近, 遠, 格子 nx, ny)
CFG = {
    'cat': {'town': (0.30, 0.95, 32, 56), 'cat': (-0.065, -0.03, 16, 28), 'plants': (-0.04, -0.012, 16, 24)},
    'lane': {'town': (-0.03, 0.9, 32, 64)},
    'sunset': {'skyline': (0.8, 1.0, 24, 16), 'water': (0.12, 0.9, 16, 48), 'embank': (-0.05, 0.16, 16, 32), 'branch': (-0.17, -0.07, 24, 28)},
    'beach': {'sea': (0.15, 0.95, 16, 48), 'shore': (-0.05, 0.2, 16, 32)},
    'wall': {'floor': (-0.05, 0.1, 8, 16), 'vase': (-0.05, -0.015, 12, 24)},
    'bike': {'ground': (0.03, 0.6, 16, 40), 'rider': (-0.06, -0.015, 16, 32)},
    'meadow': {'trees': (0.85, 1.15, 24, 32), 'grass': (0.0, 0.9, 16, 48), 'fence': (0.12, 0.6, 32, 24),
               'legs': (0.02, 0.07, 12, 20), 'girl': (0.02, 0.07, 16, 16)},
}


def fill_empty(grid, have):
    """沒有內容的格子：用最近有內容的格子補（一圈一圈往外擴）"""
    g = grid.copy(); h = have.copy()
    for _ in range(200):
        if h.all(): break
        acc = np.zeros_like(g); cnt = np.zeros_like(g)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            sh = np.roll(np.roll(g * h, dy, 0), dx, 1); sc = np.roll(np.roll(h.astype(np.float32), dy, 0), dx, 1)
            if dy == 1: sh[0] = 0; sc[0] = 0
            if dy == -1: sh[-1] = 0; sc[-1] = 0
            if dx == 1: sh[:, 0] = 0; sc[:, 0] = 0
            if dx == -1: sh[:, -1] = 0; sc[:, -1] = 0
            acc += sh; cnt += sc
        new = (~h) & (cnt > 0)
        g[new] = acc[new] / cnt[new]; h = h | new
    return g


def relief(sid):
    path = f'web/scenes/{sid}/scene.json'
    geo = json.load(open(path, encoding='utf8'))
    FW, FH = geo['size']
    disp = cv2.imread(f'work/da3/out/{sid}_depth.png', cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255
    disp = cv2.resize(disp, (FW, FH), interpolation=cv2.INTER_LINEAR)
    disp = cv2.GaussianBlur(disp, (0, 0), 3)
    for gl in geo['layers']:
        if gl['name'] not in CFG.get(sid, {}): continue
        near, far, nx, ny = CFG[sid][gl['name']]
        rgba = cv2.imread(f'layers3/{sid}/{gl["name"]}.png', cv2.IMREAD_UNCHANGED)
        a = rgba[:, :, 3].astype(np.float32) / 255
        x0, y0, x1, y1 = gl.get('ext', [0, 0, FW, FH])
        # 層的貼圖可能比 F 大（左右鏡射補邊）：貼圖座標 → F 座標
        lh, lw = a.shape
        ys, xs = np.mgrid[0:lh, 0:lw]
        fx = x0 + (xs + 0.5) / lw * (x1 - x0); fy = y0 + (ys + 0.5) / lh * (y1 - y0)
        inside = (fx >= 0) & (fx < FW) & (fy >= 0) & (fy < FH)
        d = np.zeros_like(a)
        d[inside] = disp[np.clip(fy[inside].astype(int), 0, FH - 1), np.clip(fx[inside].astype(int), 0, FW - 1)]
        m = (a > 0.5) & inside
        if m.sum() < 50: print(sid, gl['name'], 'empty'); continue
        lo, hi = np.percentile(d[m], 3), np.percentile(d[m], 97)
        p = np.clip((d - lo) / max(hi - lo, 1e-3), 0, 1)              # 0 = 這層最遠、1 = 最近
        dep = far + (near - far) * p
        # 格子（頂點在格線上）：每個頂點取周圍一格內有內容的平均
        gw, gh = nx + 1, ny + 1
        grid = np.zeros((gh, gw), np.float32); have = np.zeros((gh, gw), bool)
        cw, ch = lw / nx, lh / ny
        for j in range(gh):
            for i in range(gw):
                ya, yb = int(max(0, (j - 0.5) * ch)), int(min(lh, (j + 0.5) * ch)); xa, xb = int(max(0, (i - 0.5) * cw)), int(min(lw, (i + 0.5) * cw))
                mm = m[ya:yb, xa:xb]
                if mm.sum() > 3: grid[j, i] = float(dep[ya:yb, xa:xb][mm].mean()); have[j, i] = True
        grid = fill_empty(grid, have)
        grid = cv2.GaussianBlur(grid, (3, 3), 0.7)
        gl['grid'] = {'nx': nx, 'ny': ny, 'd': np.round(grid, 4).tolist()}
        print(sid, gl['name'], 'relief %.3f..%.3f' % (grid.min(), grid.max()))
    json.dump(geo, open(path, 'w', encoding='utf8'))


for sid in (sys.argv[1:] or CFG):
    relief(sid)
