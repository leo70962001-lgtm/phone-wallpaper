"""Check shared anchors and the decoded pack, then install only a complete set."""
import json, hashlib, shutil
from pathlib import Path
from PIL import Image
import numpy as np
from build_pack import PACK, WORK, OUT, DEST, dock, names, ring, source, studio, full
from check_shiba import inspect

def verify():
    master=Image.open(PACK/'master.png').convert('RGBA')
    def pixels(path):return np.asarray(Image.open(path).convert('RGBA'))
    frames=0
    for key in source:
        files=studio(key)
        frames+=len(files)
        meta=json.loads((WORK/key/'done.json').read_text())
        assert meta['fur_fix']==1,key
        size=pixels(files[1]).shape[0]                    # 384 或 --size 重算的大小
        start=end=np.asarray(master.resize((size,size),Image.Resampling.LANCZOS))
        if key=='return':start=np.zeros_like(start)
        if key=='walkout':end=np.zeros_like(start)
        if key in ('pant','doze','listen'):start=end=pixels(studio('sorrow1')[28])
        if key=='tilt':start=end=pixels(studio('charge')[20])
        if key=='bonk':start,end=pixels(studio('charge')[17]),pixels(studio('tilt')[12])
        assert np.array_equal(pixels(files[0]),start),key+' start'
        assert np.array_equal(pixels(files[-1]),end),key+' end'
    man=json.loads((dock/'manifest.json').read_text())
    assert set(man['clips'])==set(ring.CAM)
    for key,clip in man['clips'].items():
        assert sum(map(int,clip['hold']))==len(studio(key))-1
        sheet=Image.open(dock/(key+'.webp'))
        assert sheet.mode=='RGBA' and sheet.size==(ring.COLS*ring.CW,ring.CH*((len(clip['hold'])+ring.COLS-1)//ring.COLS))
        sheet.verify()
    results=json.loads((DEST/'audit.json').read_text())
    assert set(r['key'] for r in results)==set(names)
    assert all(r['peaks'][6][0]==0 for r in results)
    total=sum(inspect(OUT/(k+'.mp4'))[0] for k in names)
    assert total==sum(r['n'] for r in results)
    print('verified',len(source),frames,len(names),total,len(man['clips']))
    return [OUT/(k+'.mp4') for k in names]+[OUT/'stand.png',dock/'manifest.json']+[dock/(k+'.webp') for k in ring.CAM]

if __name__=='__main__':
    import sys
    files=verify()
    if '--install' in sys.argv:
        for file in files:
            target=full.ROOT/'web/assets'/file.parent.name/file.name
            shutil.copyfile(file,target)
            assert target.read_bytes()==file.read_bytes()
        print('Installed',len(files))
