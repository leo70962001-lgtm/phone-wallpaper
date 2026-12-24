"""Separate the H3 studio plate from the Shiba. Returns straight RGB and coverage."""
import cv2
import numpy as np


K5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))

def clear_studio_gaps(mask,dist):
    # Work before alpha feathering. Where two contours touch, the blurred
    # mask can bridge the studio even when its original colour survives.
    candidate=np.uint8((dist<=23)&(mask>0))
    n,regions,stats,_=cv2.connectedComponentsWithStats(candidate)
    seeds=np.bincount(regions[dist<=13],minlength=n)
    gaps=(seeds>=3)&(stats[:,cv2.CC_STAT_AREA]>=6)
    gaps[0]=False
    # White muzzle fur can match the studio. In the upper body require
    # opposing contour edges across the gap, or an opening to the exterior.
    near=cv2.dilate(np.uint8(mask==0),K5,iterations=2)>0
    edge=np.uint8(dist>42)
    kernels=[np.ones((1,9),np.uint8),np.ones((9,1),np.uint8)]
    bounded=np.zeros_like(mask)
    for kernel in kernels:
        h,w=kernel.shape
        bounded|=cv2.dilate(edge,kernel,anchor=(0,0)) & cv2.dilate(edge,kernel,anchor=(w-1,h-1))
    contacts=np.bincount(regions[near | (bounded>0)],minlength=n)
    below=stats[:,cv2.CC_STAT_TOP]>=mask.shape[0]*.48
    exterior=np.bincount(regions[near],minlength=n)
    plate=np.bincount(regions[dist<=7],minlength=n)
    area=stats[:,cv2.CC_STAT_AREA]
    supported=below | ((exterior>=area*.35) | ((contacts>=area*.45) & (plate>=area*.20)))
    mask[(gaps & supported)[regions]]=0


def separate(rgb, *, closeup=False, stride=False, plate=None):
    # The top and bottom of the studio frame remain empty even in the walk clips.
    bg = np.median(np.vstack((rgb[:24:2, ::3], rgb[-24::2, ::3])).reshape(-1, 3), axis=0).astype(np.float32)
    if closeup:
        # The raised ear crosses the centre. Sample the uncovered corners.
        bg=np.median(np.hstack((rgb[:8,:24],rgb[:8,-24:])).reshape(-1,3),axis=0).astype(np.float32)
    if plate is not None: bg=np.asarray(plate,np.float32)
    delta = cv2.absdiff(rgb, tuple(map(float, bg)))
    r, g, b = cv2.split(delta)
    dist = cv2.max(cv2.max(r, g), b).astype(np.float32)
    smooth = cv2.GaussianBlur(dist, (5, 5), .8)
    # Reject VP9 noise and disconnected flecks, but retain isolated paws at the frame boundary.
    mask = (smooth >= 11).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
    area = (rgb.shape[0] / 384) ** 2            # thresholds were tuned on 384 px frames
    keep = stats[:, cv2.CC_STAT_AREA] >= 100 * area
    keep[0] = False
    mask = keep[labels].astype(np.uint8)
    if not mask.any():
        return np.zeros_like(rgb), np.zeros(mask.shape, np.float32)
    # Only fill tiny enclosed gaps. Do not bridge legs, curled tails or armpits.
    _, holes, sizes, _ = cv2.connectedComponentsWithStats(1-mask)
    fill = sizes[:, cv2.CC_STAT_AREA] < 80 * area
    fill[0] = False
    mask[fill[holes]] = 1
    if not closeup or stride:
        clear_studio_gaps(mask,dist)
    # Protect small enclosed white-fur highlights, without sealing wide gaps
    # between legs or the open space under the muzzle.
    n,holes,stats,_=cv2.connectedComponentsWithStats(1-mask)
    small=stats[:,cv2.CC_STAT_AREA]<=24*area
    small[0]=False
    small[np.unique(np.r_[holes[0],holes[-1],holes[:,0],holes[:,-1]])]=False
    protected=small[holes]
    mask[protected]=1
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
    # Preserve fractional coverage only at the silhouette, not in pale fur.
    inside=cv2.erode(mask,K5)>0
    alpha[inside | protected]=1
    alpha = cv2.GaussianBlur(alpha, (3,3), .52)
    # Unmix the old plate at soft edges and extend nearby fur into the hidden
    # guard band. Chroma subsampling must never blend against the old white.
    color = rgb.copy()
    aa = np.maximum(a[:,None], .25)
    clean = bg + (sample-bg)/aa
    weight = np.clip((a[:,None]-.25)/.7,0,1)
    color[rim] = np.clip(fg + weight*(clean-fg),0,255).astype(np.uint8)
    color[inside | protected]=rgb[inside | protected]
    color[cv2.dilate(mask,K5,iterations=2)==0] = 0
    return color, alpha
