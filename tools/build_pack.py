"""Build only from the current H3 pack. Run with --watch while rendering."""
import sys, time, traceback, json, hashlib
from pathlib import Path
import build_full as full
from pet_fur import refine
import build_shiba as ring
from build_full import PACK, WORK, OUT, cv2, np, KEYS, POSES, studio, read_rgba
from audit_matte import inspect, DEST, report
cv2.setNumThreads(1)
dock=Path(ring.OUT)
dock.mkdir(exist_ok=True,parents=True)
keys=['dash']+KEYS+['lap','curious','cheeky','lie','rise','doze','listen','pant']
names=keys+[f'{key}-{part}' for key in POSES for part in ('in','hold','out')]
source=list(json.loads(Path(__file__).with_name('shiba_actions.json').read_text()))
def review(key):
    files=studio(key)
    cells=[]
    for idx in np.linspace(0,len(files)-1,9).round().astype(int):
        c,a=read_rgba(files[idx])
        im=np.uint8(c*(a[...,None]/255)+np.array([32,72,116])*(1-a[...,None]/255))
        cells.append(cv2.resize(im,(144,144),interpolation=cv2.INTER_AREA))
    row=np.hstack(cells)[:,:,::-1].copy()
    cv2.putText(row,key,(4,16),0,.48,(255,255,255),1,cv2.LINE_AA)
    cv2.imwrite(str(PACK/(key+'.jpg')),row)
    return row
def write_progress(done,errors):
    lines=['<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">','<title>柴犬重算檢查</title><style>body{background:#101824;color:#edf5ff;font:16px system-ui;max-width:1296px;margin:3% auto;padding:1em}progress,img{width:100%}img{margin:4px 0}progress{accent-color:#75dfcb}</style>']
    if len(done)<len(source):lines.append('<meta http-equiv="refresh" content="30">')
    lines.append(f'<h1>柴犬重算檢查　{len(done)} / {len(source)}</h1><progress value="{len(done)}" max="{len(source)}"></progress>')
    lines.extend(f'<img src="{k}.jpg" alt="{k}">' for k in done)
    if errors:lines.append('<p>需檢查　'+'、'.join(errors)+'</p>')
    if (DEST/'index.html').exists(): lines.append('<a href="matte-review/index.html">去背檢查</a>')
    (PACK/'index.html').write_text('\n'.join(lines),encoding='utf8')
def main():
    done=[];errors=[];rows={}
    manifest={'cell':[ring.CW,ring.CH],'cols':ring.COLS,'fps':16,'unit':ring.U,'clips':{}}
    tasks={k:[k] for k in KEYS+['curious','cheeky','doze','listen','pant']}
    tasks['sorrow1']+=['lie','rise']
    tasks['bonk']=['dash']
    write_progress(done,errors)
    while len(done)<len(source):
        for key in source:
            if key in done or not (WORK/key/'done.json').exists():continue
            done.append(key)
            try:
                refine(PACK,key)
                review(key)
                if key in ring.CAM:
                    manifest['clips'][key]=ring.build(key)
                    (dock/'manifest.json').write_text(json.dumps(manifest))
                for clip in tasks.get(key,[]):
                    full.build(clip)
                    for k in [clip]+([clip+'-'+p for p in ['in','hold','out']] if clip in POSES else []):
                        rows[k]=inspect(k)
            except Exception:
                traceback.print_exc()
                errors.append(key)
            write_progress(done,errors)
        if len(done)<len(source):
            if '--watch' not in sys.argv:raise RuntimeError('Incomplete source pack')
            time.sleep(10)
    if errors:raise RuntimeError(errors)
    full.build('lap')
    rows['lap']=inspect('lap')
    assert len(rows)==50 and len(manifest['clips'])==13
    (DEST/'audit.json').write_text(json.dumps([rows[k] for k in names]))
    report()
    write_progress(done,errors)
    print('PACK READY',flush=True)
if __name__=='__main__':main()
