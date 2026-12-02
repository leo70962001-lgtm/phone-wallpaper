"""Shared helpers for splitting a Klein plate chain into wallpaper layers (tools/build_<scene>.py).
Every plate is one Klein edit of the same Gemini picture (work/scenes/<id>/k/<plate>.png, all the same size), so they
are already close to aligned; ECC refines each one onto 'base'. Layers are cut from the differences between plates."""
import json, os
import cv2, numpy as np

f32 = lambda im: im.astype(np.float32)


def load_plates(sid, names):
    P = {n: cv2.imread(f'work/scenes/{sid}/k/{n}.png') for n in names}
    for n, im in P.items():
        assert im is not None, n
    return P


def gray(im):
    return cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (5, 5), 0).astype(np.float32) / 255


def align(P, ref='base', masks=None, motion=cv2.MOTION_AFFINE):
    """ECC every plate onto P[ref] (in place). masks[name] = uint8 mask (ref px) of where the two should agree."""
    H, W = P[ref].shape[:2]
    out = {}
    for n, im in P.items():
        if n == ref:
            continue
        m = masks.get(n) if masks else None
        R = np.eye(2, 3, dtype=np.float32)
        try:
            cc, R = cv2.findTransformECC(gray(P[ref]), gray(im), R, motion,
                                         (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), m, 5)
        except cv2.error:
            cc = -1
        P[n] = cv2.warpAffine(im, R, (W, H), flags=cv2.INTER_LANCZOS4 | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
        out[n] = (round(float(cc), 4), np.round(R, 4).tolist())
    return out


def dist(a, b, blur=5):
    a = cv2.GaussianBlur(f32(a), (blur, blur), 0); b = cv2.GaussianBlur(f32(b), (blur, blur), 0)
    return np.sqrt(((a - b) ** 2).sum(2))


def clean_mask(m, close=5, min_area=300, fill=True, open_=3):
    m = (m > 0).astype(np.uint8) * 255
    if open_:
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((open_, open_), np.uint8))
    if close:
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((close, close), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    keep = np.zeros_like(m)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] >= min_area:
            keep[lab == i] = 255
    if fill:
        n, lab = cv2.connectedComponents(cv2.bitwise_not(keep))
        border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
        keep[np.isin(lab, [i for i in range(1, n) if i not in border])] = 255
    return keep


def feather(mask, r=2):
    """uint8 hard mask -> float alpha 0..1 with a soft r-px edge."""
    a = f32(mask) / 255
    if r > 0:
        a = cv2.GaussianBlur(a, (0, 0), r)
    return np.clip(a, 0, 1)


def poly_fit(img, mask, deg=(3, 3), iters=4, clip_above=None):
    """2-D polynomial per channel fitted to img where mask; robust (drops pixels far above the fit, e.g. clouds).
    Returns a function (xs, ys) -> BGR float array, coordinates in px of img."""
    H, W = img.shape[:2]
    ys, xs = np.nonzero(mask)
    if len(xs) > 60000:
        sel = np.random.default_rng(1).choice(len(xs), 60000, replace=False); xs, ys = xs[sel], ys[sel]
    X, Y = xs / W, ys / H
    def basis(X, Y):
        return np.stack([X ** i * Y ** j for i in range(deg[0] + 1) for j in range(deg[1] + 1) if i + j <= max(deg)], 1)
    B = basis(X, Y)
    V = f32(img[ys, xs])
    keep = np.ones(len(xs), bool)
    for _ in range(iters):
        C, *_ = np.linalg.lstsq(B[keep], V[keep], rcond=None)
        r = (V - B @ C).mean(1)
        s = np.std(r[keep]) + 1e-3
        keep = r < (clip_above if clip_above is not None else 1.5 * s)
        keep &= r > -3 * s
    def ev(xx, yy):
        sh = np.shape(xx)
        return (basis(np.ravel(xx) / W, np.ravel(yy) / H) @ C).reshape(*sh, 3)
    return ev


def unpremultiply(I, S, a, eps=0.04):
    """colour of a layer with alpha a over background S that gives image I."""
    a3 = np.maximum(a, eps)[..., None]
    return np.clip((f32(I) - (1 - a3) * f32(S)) / a3, 0, 255)


def periodic(img, ov):
    """Make an RGBA strip horizontally periodic (period W - ov) by cross-fading its two ends."""
    H, W = img.shape[:2]
    P = W - ov
    out = img[:, :P].astype(np.float32).copy()
    w = np.linspace(0, 1, ov, dtype=np.float32)[None, :, None]
    out[:, :ov] = img[:, :ov] * w + img[:, P:P + ov] * (1 - w)
    return out, P


def save_layer(sid, name, rgb, alpha, out_dirs, q=88):
    """rgb BGR float/uint8, alpha 0..1 (None = opaque) -> layers PNG + web webp."""
    rgba = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8),
                      (np.full(rgb.shape[:2], 255, np.uint8) if alpha is None else np.clip(alpha * 255, 0, 255).astype(np.uint8))])
    png_dir, web_dir = out_dirs
    os.makedirs(png_dir, exist_ok=True); os.makedirs(web_dir, exist_ok=True)
    cv2.imwrite(f'{png_dir}/{name}.png', rgba)
    # webp keeps alpha; colour under alpha 0 bleeds the nearest colour so mip-mapped edges don't go dark
    if alpha is not None:
        a = rgba[:, :, 3]
        if (a < 8).any() and (a >= 8).any():
            m = (a < 8).astype(np.uint8)
            bled = cv2.inpaint(cv2.resize(rgba[:, :, :3], None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA),
                               cv2.resize(m, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_NEAREST), 3, cv2.INPAINT_TELEA)
            bled = cv2.resize(bled, (rgba.shape[1], rgba.shape[0]), interpolation=cv2.INTER_LINEAR)
            rgba[:, :, :3] = np.where(m[..., None] > 0, bled, rgba[:, :, :3])
    ok, buf = cv2.imencode('.webp', rgba, [cv2.IMWRITE_WEBP_QUALITY, q])
    open(f'{web_dir}/{name}.webp', 'wb').write(buf.tobytes())
    return rgba


def edges_of(alpha, thr=0.3):
    """which card edges the layer's content touches: 'l','r','t','b'."""
    s = ''
    if (alpha[:, :3] > thr).any(): s += 'l'
    if (alpha[:, -3:] > thr).any(): s += 'r'
    if (alpha[:3] > thr).any(): s += 't'
    if (alpha[-3:] > thr).any(): s += 'b'
    return s


def sheet(rgba_list, names, path, h=520):
    """checkerboard sheet of layers."""
    tiles = []
    for im, n in zip(rgba_list, names):
        s = h / im.shape[0]
        t = cv2.resize(im, (int(im.shape[1] * s), h), interpolation=cv2.INTER_AREA)
        yy, xx = np.mgrid[0:h, 0:t.shape[1]]
        chk = np.where(((yy // 12 + xx // 12) % 2)[..., None] == 0, 90, 140).astype(np.float32) * np.ones(3)
        a = t[:, :, 3:4] / 255.0
        comp = (t[:, :, :3] * a + chk * (1 - a)).astype(np.uint8)
        cv2.putText(comp, n, (6, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
        tiles.append(comp)
    cv2.imwrite(path, np.hstack(tiles), [cv2.IMWRITE_JPEG_QUALITY, 85])
