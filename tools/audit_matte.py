"""Inspect the exact alpha decoded by the phone and collect worst-case previews."""
from build_full import OUT, KEYS, POSES, WORK, W, H, ff, cv2, np
from pathlib import Path
import base64,json
DEST=WORK.parent/'matte-review'
DEST.mkdir(exist_ok=True)
cv2.setNumThreads(1)

def inspect(key):
    s=ff.read_frames(str(OUT/f'{key}.mp4'))
    info=next(s)
    peaks=[(-1,0)]*7
    worst=[None]*7
    light=edges=0
    for i,frame in enumerate(s):
        f=np.frombuffer(frame,np.uint8).reshape(H,2*W,3)
        a=f[:,W:,0].copy()
        cross=np.zeros((7,7),np.uint8)
        cross[3,[0,3,6]]=cross[[0,6],3]=1
        a[(a>=238)|(cv2.erode(a,cross)>128)]=255
        rgb=f[:,:W]
        solid=np.uint8(a>128)
        edge=(solid>0)&(cv2.erode(a,np.ones((7,7),np.uint8))<100)
        bright=int(np.sum(rgb[edge].min(axis=1)>220))
        edges+=int(edge.sum())
        light+=bright
        n,labels,stats,_=cv2.connectedComponentsWithStats(solid)
        islands=sorted(stats[1:,4],reverse=True)
        loose=int(sum(islands[1:]))
        # Flood exterior; only fully enclosed transparent regions remain.
        fill=np.pad(solid,1)
        cv2.floodFill(fill,None,(0,0),1)
        holes=int(np.count_nonzero(fill==0))
        # Pale low-saturation rims include some real white fur.
        rim=(a>=40)&(a<=185)
        flat=int(np.sum(rgb[rim].min(axis=1)>204))
        # Detect white studio patches inside the silhouette, even if no edge exists.
        patch=np.uint8((rgb[550:810].min(axis=2)>212) & (a[550:810]>145))
        feet=int(cv2.boxFilter(patch,cv2.CV_32F,(21,41),normalize=False).max())
        if key=='dash' and 38<=i<158: feet=0
        # Flag enclosed holes above the forelegs to catch lost muzzle fur.
        head=int(np.count_nonzero(fill[1:540]==0))
        interior=cv2.erode(solid,np.ones((11,11),np.uint8))
        leak=int(np.count_nonzero((interior>0)&(a<255)))
        for j,v in enumerate((bright,loose,holes,flat,feet,head,leak)):
            if v>peaks[j][0]:
                peaks[j]=(v,i)
                worst[j]=f.copy()
                worst[j][:,W:,0]=a
    for j,pic in enumerate(worst):
        alpha=pic[:,W:,0].astype(np.float32)/255
        alpha[alpha<8/255]=0
        alpha[alpha>=238/255]=1
        c=pic[:,:W].astype(np.float32)
        y,x=np.where(alpha>.13)
        top=max(0,y.min()-15) if y.size else 0
        bottom=min(H,y.max()+16) if y.size else H
        tiles=[]
        for bg in [[12,14,23],[185,12,151]]:
            preview=c*alpha[:,:,None]+(1-alpha[:,:,None])*np.float32(bg)
            tiles.append(preview[top:bottom])
        cv2.imwrite(str(DEST/f'{key}-{j}.jpg'),np.uint8(np.hstack(tiles))[:,:,::-1],[cv2.IMWRITE_JPEG_QUALITY,94])
    print(key,i+1,light,edges,peaks,flush=True)
    return dict(key=key,n=i+1,light=light,edges=edges,peaks=peaks)

if __name__=='__main__':
    rows=[]
    keys=['dash']+KEYS+['lap','curious','cheeky','lie','rise','doze','listen','pant']
    for k in keys+[f'{key}-{part}' for key in POSES for part in ('in','hold','out')]:
        rows.append(inspect(k))
        (DEST/'audit.json').write_text(json.dumps(rows))

def report():
    rows=json.loads((DEST/'audit.json').read_text())
    names='衝撞滑落 待機 聞地 揮手 伸懶腰 拜託 吃圖示 長嚎 微笑 跳躍 趴下 垂耳 回頭看 哈欠 齜牙 吠叫 走出去 走回來 繞一圈 歪頭 吐舌 趴下銜接 撐起站立 趴下哈欠 趴下聆聽 趴著喘氣'.split()
    labels=dict(zip(['dash']+KEYS+['lap','curious'],names))
    names.extend(labels[k]+suffix for k in POSES for suffix in ('進場','停留','收尾'))
    total=sum(r['n'] for r in rows)
    light=sum(r['light'] for r in rows)
    edges=sum(r['edges'] for r in rows)
    print(total,light,edges,light/edges)
    page="""<!doctype html><html lang="zh-Hant"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>柴犬去背檢測</title>
<style>body{font:16px/1.65 system-ui;background:#101620;color:#eff4ff;margin:4% auto;width:min(920px,92%)}p{color:#b3c5dd}b{color:#71e6cb}details{border-bottom:1px solid #40516a;padding:12px}summary{cursor:pointer}img{width:100%;max-width:896px}progress{width:100%;accent-color:#71e6cb}h1{margin-bottom:0}</style><h1>柴犬去背檢測</h1>"""
    page+=f'<b>已檢測 {len(rows)} / {len(names)} 段，共 {total:,} 幀</b><progress value="{len(rows)}" max="{len(names)}"></progress>'
    page+=f'<p>檢查播放檔解碼後的透明度。輪廓帶共 {edges:,} 個像素，其中 {light:,} 個偏亮（{light/edges:.4%}）。另檢查距輪廓至少 5 像素處的半透明像素，單幀最高 {max(r["peaks"][6][0] for r in rows)} 個。亮邊包含白毛，透明區可能是腿間空隙。數值用來找出值得檢查的畫格，不能視為瑕疵數。</p><p>展開每段可比較深色和紫紅色底。幀號從 0 開始。</p>'
    for r,name in zip(rows,names):
        page+=f'<details><summary><b>{name}</b>　{r["n"]} 幀　亮邊比例 {r["light"]/r["edges"]:.4%}</summary>'
        for j,(v,i) in enumerate(r['peaks']):
            if not v and j:continue
            title=['偏亮輪廓','不相連的區塊','封閉透明區','半透明淺色邊緣','腳部亮色密集區（21 × 41 像素）','上半身封閉透明區','距輪廓至少 5 像素的半透明區'][j]
            page+=f'<p>{title}　峰值 {v:,} 像素 · 第 {i} 幀</p><img loading=lazy src="{r["key"]}-{j}.jpg">'
        page+='</details>'
    (DEST/'index.html').write_text(page,encoding='utf8')

if __name__=='__main__': report()
