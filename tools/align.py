"""Register every plate into one master frame (Gemini's 768x1376 'nohouse' frame) with OpenCV ECC (affine).
Writes work/aligned/<name>.png and work/aligned/warps.json (2x3 matrices mapping source px -> master px)."""
import json, os
import cv2, numpy as np
G = 'D:/ai/gemini/phone-wallpaper/plates/'
OUT = 'work/aligned'; os.makedirs(OUT, exist_ok=True)
master = cv2.imread(G + 'nohouse.png'); H, W = master.shape[:2]

def gray(im): return cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (5, 5), 0).astype(np.float32) / 255

def ecc(src, init, mask_src=None, region=None):
    """A (2x3, src px -> master px): first the rough init warp, then ECC refines it in master coordinates."""
    I3 = np.vstack([init, [0, 0, 1]])
    src0 = cv2.warpAffine(src, init.astype(np.float32), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    m = np.ones((H, W), np.uint8) * 255
    if region is not None: m[:] = 0; y0, y1 = region; m[y0:y1] = 255
    if mask_src is not None:
        m = cv2.bitwise_and(m, cv2.warpAffine(mask_src, init.astype(np.float32), (W, H), flags=cv2.INTER_NEAREST))
    crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-6)
    R = np.eye(2, 3, dtype=np.float32)          # maps master coords -> src0 coords
    cc, R = cv2.findTransformECC(gray(master), gray(src0), R, cv2.MOTION_AFFINE, crit, m, 5)
    A = np.linalg.inv(np.vstack([R, [0, 0, 1]])) @ I3
    return cc, A[:2]

warps = {}
for name in ('notrees', 'sky', 'clean'):
    src = cv2.imread(G + name + '.png'); h, w = src.shape[:2]
    init = np.array([[W / w, 0, 0], [0, H / h, 0]], np.float64)
    # the sky plate only shares the upper sky with the others
    cc, A = ecc(src, init, region=(0, int(H * (0.42 if name == 'sky' else 0.98))))
    warps[name] = A.tolist()
    cv2.imwrite(f'{OUT}/{name}.png', cv2.warpAffine(src, A, (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE))
    print(name, 'cc %.4f' % cc, np.round(A, 4).tolist())
cv2.imwrite(f'{OUT}/nohouse.png', master); warps['nohouse'] = [[1, 0, 0], [0, 1, 0]]

# the photo with the dog (Klein's UI-free copy of the reference, 880x1920) -> master, ignoring the dog and bezel corners
src = cv2.imread('work/klein/dogclean.png'); h, w = src.shape[:2]
dog = cv2.imread('work/cut/dogclean.png', cv2.IMREAD_UNCHANGED)[:, :, 3]
valid = np.where(dog > 8, 0, 255).astype(np.uint8)
valid = cv2.erode(valid, np.ones((25, 25), np.uint8))
cv2.rectangle(valid, (0, 0), (w, 140), 0, -1)                  # top corners + punch hole
cv2.rectangle(valid, (0, h - 140), (w, h), 0, -1)              # bottom corners
s = H / h
init = np.array([[s, 0, (W - w * s) / 2], [0, s, 0]], np.float64)
cc, A = ecc(src, init, mask_src=valid)
warps['photo'] = A.tolist()
print('photo cc %.4f' % cc, np.round(A, 4).tolist())
# where the reference photo (the phone window) sits in the master frame
corners = np.array([[0, 0, 1], [w, 0, 1], [0, h, 1], [w, h, 1]], np.float64) @ np.array(A).T
print('window corners in master', np.round(corners, 1).tolist())
json.dump({'master': [W, H], 'warps': warps, 'photo_size': [w, h], 'window': corners.tolist()}, open(f'{OUT}/warps.json', 'w'), indent=1)
