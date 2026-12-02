"""小獵犬那張：把 Gemini 板子做出來的圖層顏色對齊參考鎖屏照片（使用者：「做到一樣」）。
做法：work/snaps/lid_0..N.png = 只開前 i 層的渲染 → 每層「最上面看得到」的範圍；排除時鐘、狗、UI 字。
每層在那個範圍裡：我們的渲染 vs 參考圖（同一個座標），每個通道做分位數對應（2..98 %，單調 LUT），
套到這層的貼圖（layers2/<name>.png → web/assets/<name>.webp）。原檔備份在 layers2/_orig/（每次都從原檔算）。
雲：參考圖的雲形狀跟我們的不一樣（clouds2 的位置參考圖是天空）→ 三層雲都用 clouds1（雲對雲）的對應。
  py tools/match_pool_colors.py [strength=1.0]"""
import os, sys, shutil
import cv2, numpy as np
sys.path.insert(0, 'work')
from _refmap import ref_in_snap

STR = float(sys.argv[1]) if len(sys.argv) > 1 else 1.0
names = ['sky', 'clouds0', 'clouds1', 'clouds2', 'trees', 'house', 'water', 'deck', 'dog']
S = [cv2.imread(f'work/snaps/lid_{i}.png').astype(np.int16) for i in range(len(names) + 1)]
H, W = S[0].shape[:2]
ref = ref_in_snap(S[0].shape).astype(np.float32)
clock = cv2.dilate((cv2.imread('work/snaps/m_mask.png', cv2.IMREAD_GRAYSCALE) > 128).astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
yy = np.mgrid[0:H, 0:W][0] / H
ui = (yy < 0.2) & (np.abs(np.mgrid[0:H, 0:W][1] / W - 0.5) < 0.25)       # 鎖頭／日期／農曆
ui |= (yy < 0.035) | (yy > 0.9)                                          # 狀態列、下面兩顆鍵
final = S[-1]
top = np.full((H, W), -1, np.int16)
for i in range(1, len(S)):
    changed = np.abs(S[i] - S[i - 1]).max(2) > 6
    same_final = np.abs(S[i] - final).max(2) <= 6
    top[changed & same_final] = i - 1

os.makedirs('layers2/_orig', exist_ok=True)


def apply_luts(n, luts):
    src, bak = f'layers2/{n}.png', f'layers2/_orig/{n}.png'
    if not os.path.exists(bak): shutil.copy(src, bak)
    im = cv2.imread(bak, cv2.IMREAD_UNCHANGED)
    for c in range(3):
        im[:, :, c] = luts[c][im[:, :, c]].astype(np.uint8)
    cv2.imwrite(src, im)
    ok, buf = cv2.imencode('.webp', im, [cv2.IMWRITE_WEBP_QUALITY, 90])
    open(f'web/assets/{n}.webp', 'wb').write(buf.tobytes())


def fit_luts(ours, theirs):
    """每個通道一條直線（增益＋偏移），用 5..95 % 分位數配對擬合 → 平滑、範圍外不會亂（之前的自由曲線讓雲邊變綠、地平線變粉紅）"""
    qs = np.linspace(5, 95, 19); x = np.arange(256, dtype=np.float32); luts = []
    for c in range(3):
        a = np.percentile(ours[:, c], qs); b = np.percentile(theirs[:, c], qs)
        g, o = np.polyfit(a, b, 1)
        g = float(np.clip(g, 0.5, 1.6))
        o = float(np.mean(b - g * a))
        luts.append(np.clip(x + ((g * x + o) - x) * STR, 0, 255))
    return luts


LUTS = {}
for n in ['sky', 'clouds1', 'trees', 'house', 'water', 'deck', 'clouds0', 'clouds2']:
    if n in ('clouds0', 'clouds2'):
        apply_luts(n, LUTS['clouds1']); print(n, 'uses clouds1'); continue
    i = names.index(n)
    m = cv2.erode(((top == i) & ~clock & ~ui).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    ours, theirs = final[m].astype(np.float32), ref[m]
    if n == 'clouds1':
        # 雲：只用兩邊都是亮雲的像素（形狀不一樣，混到天空會把雲調藍）
        both = (ours.mean(1) > 190) & (theirs.mean(1) > 190)
        ours, theirs = ours[both], theirs[both]
    LUTS[n] = fit_luts(ours, theirs)
    apply_luts(n, LUTS[n])
    print(n, 'n=%d ours %s -> ref %s' % (m.sum(), np.round(ours.mean(0)[::-1]).astype(int).tolist(), np.round(theirs.mean(0)[::-1]).astype(int).tolist()))

vis = np.zeros((H, W, 3), np.uint8)
cols = [(255, 128, 0), (255, 255, 255), (200, 200, 200), (150, 150, 150), (0, 160, 0), (0, 0, 220), (255, 255, 0), (0, 200, 255), (0, 128, 255)]
for i in range(len(names)): vis[top == i] = cols[i]
cv2.imwrite('work/_layer_id.png', cv2.resize(vis, None, fx=0.4, fy=0.4, interpolation=cv2.INTER_NEAREST))
