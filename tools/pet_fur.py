from pathlib import Path
import cv2, numpy as np, json

def restore_fur(key,i,c,a,raw):
    """Restore enclosed highlights in white fur from the uncompressed H3 frame."""
    h,w=a.shape
    close=key=='tilt' or (key=='bonk' and i>=6) or (key=='charge' and 19<=i<=34)
    solid=np.uint8(a>=128)
    n,lab,stats,_=cv2.connectedComponentsWithStats(1-solid)
    eligible=np.ones(n,bool)
    eligible[0]=False
    eligible[np.unique(np.r_[lab[0],lab[-1],lab[:,0],lab[:,-1]])]=False
    prone=key in ('doze','listen','pant') or (key=='sorrow1' and 17<=i<=41)
    bg=np.median(raw[:10,::8].reshape(-1,3),axis=0)
    near=np.max(np.abs(raw.astype(np.int16)-bg),axis=2)<=6
    plate=np.bincount(lab[near],minlength=n)
    for j in np.flatnonzero(eligible):
        x,y,dx,dy,area=stats[j]
        face=close or prone and x+dx*.5<w*.47 and y+dy*.5<h*.81
        if not face and (area>450*(h/384)**2 or plate[j]>.36*area or y>h*.62):eligible[j]=False
    if eligible.any():
        repair=cv2.dilate(np.uint8(eligible[lab]),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))>0
        repair &= (solid>0)|eligible[lab]
        c[repair]=raw[repair]
        a[repair]=255
    return c,a

def refine(root,key):
    folder=root/'rgba'/key
    info=json.loads((folder/'done.json').read_text())
    if info.get('fur_fix')==1:return
    for i,f in enumerate(info['raw'][1:-1],1):
        raw=cv2.imread(str(root/'comfy/output'/f['subfolder']/f['filename']))
        path=folder/f'{i:04}.png'
        im=cv2.imread(str(path),cv2.IMREAD_UNCHANGED)
        if key in ('tilt','bonk') or (key=='charge' and i>=12):
            from shiba_matte import separate
            c,a=separate(raw,closeup=True,stride=(key=='bonk' and i<7 or key=='charge' and i<19),plate=(233,236,236))
            c,a=restore_fur(key,i,c,np.uint8(np.rint(a*255)),raw)
        else:
            c,a=restore_fur(key,i,im[:,:,:3],im[:,:,3],raw)
        cv2.imwrite(str(path),np.dstack((c,a)),[cv2.IMWRITE_PNG_COMPRESSION,1])
    info['fur_fix']=1
    (folder/'done.json').write_text(json.dumps(info))
