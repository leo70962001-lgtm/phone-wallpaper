"""Separate the H3 studio plate from the Shiba. Returns straight RGB and coverage."""
import cv2
import numpy as np


K5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))


def separate(rgb):
    # The top and bottom of the studio frame remain empty even in the walk clips.
    bg = np.median(np.vstack((rgb[:24:2, ::3], rgb[-24::2, ::3])).reshape(-1, 3), axis=0).astype(np.float32)
    delta = cv2.absdiff(rgb, tuple(map(float, bg)))
    r, g, b = cv2.split(delta)
    dist = cv2.max(cv2.max(r, g), b).astype(np.float32)
    smooth = cv2.GaussianBlur(dist, (5, 5), .8)
    # Reject VP9 noise and disconnected flecks, but retain isolated paws at the frame boundary.
    mask = (smooth >= 11).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
    keep = stats[:, cv2.CC_STAT_AREA] >= 100
    keep[0] = False
    mask = keep[labels].astype(np.uint8)
    if not mask.any():
        return np.zeros_like(rgb), np.zeros(mask.shape, np.float32)
    # Only fill tiny enclosed gaps. Do not bridge legs, curled tails or armpits.
    _, holes, sizes, _ = cv2.connectedComponentsWithStats(1-mask)
    fill = sizes[:, cv2.CC_STAT_AREA] < 80
    fill[0] = False
    mask[fill[holes]] = 1
    core = cv2.erode(mask, K5, iterations=2)
    # Sample uncontaminated fur just inside each boundary. No hard outline erosion.
    rim = (cv2.dilate(mask, K5, iterations=2) != core)
    support = cv2.erode(mask, K5, iterations=3) * (smooth > 35)
    if not support.any():
        support = mask
    _, nearest = cv2.distanceTransformWithLabels(1-support, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    idx = np.empty(int(nearest.max())+1, np.int32)
    refs = np.flatnonzero(support)
    idx[nearest.ravel()[refs]] = refs
    near = idx[nearest[rim]]
    fg = rgb.reshape(-1,3)[near].astype(np.float32)
    sample = rgb[rim].astype(np.float32)
    # Project source colour onto the local background-to-fur colour line.
    diff = bg - fg
    den = np.maximum(np.sum(diff*diff, axis=1), 24**2)
    ratio = np.sum((bg-sample)*diff, axis=1)/den
    # Distinct saturated hairs can differ from their nearest neighbour.
    strength = np.maximum(ratio, dist[rim]/np.maximum(smooth.ravel()[near], 35))
    local = cv2.dilate(dist, K5, iterations=2)[rim]
    strength = np.minimum(strength, dist[rim]/np.maximum(.80*local, 30))
    a = np.clip((strength-.10)/.87, 0, 1)
    a *= np.clip((dist[rim]-5)/9, 0, 1)
    alpha = core.astype(np.float32)
    alpha[rim] = a * mask[rim]
    alpha = cv2.GaussianBlur(alpha, (3,3), .52)
    # Unmix the old plate at soft edges and extend nearby fur into the hidden
    # guard band. Chroma subsampling must never blend against the old white.
    color = rgb.copy()
    aa = np.maximum(a[:,None], .25)
    clean = bg + (sample-bg)/aa
    weight = np.clip((a[:,None]-.25)/.7,0,1)
    color[rim] = np.clip(fg + weight*(clean-fg),0,255).astype(np.uint8)
    color[cv2.dilate(mask,K5,iterations=2)==0] = 0
    return color, alpha
