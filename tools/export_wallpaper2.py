"""Static phone wallpapers from the v2 layers (neutral view, no clock/text — the phone draws its own):
  layers2/wallpaper_1080x2340.png, layers2/wallpaper_subject_1080x2340.png (the dog only, same framing)"""
import json
from PIL import Image
geo = json.load(open('web/assets/layers.json'))
FW, FH = geo['size']; x, y, w, h = geo['window']
OW, OH = 1080, 2340; a = OW / OH
cw, ch = (h * a, h) if w / h > a else (w, w / a)
cx, cy = x + w / 2, y + h / 2
box = tuple(round(v) for v in (cx - cw / 2, cy - ch / 2, cx + cw / 2, cy + ch / 2))
sky = Image.open('layers2/sky.png').convert('RGBA'); SW, SH = sky.size
comp = sky.crop((SW // 3, SH // 3, 2 * SW // 3, 2 * SH // 3)).resize((FW, FH), Image.LANCZOS)
for n in ('clouds', 'trees', 'house', 'water', 'deck', 'dog'):
    comp = Image.alpha_composite(comp, Image.open(f'layers2/{n}.png').convert('RGBA'))
comp.crop(box).resize((OW, OH), Image.LANCZOS).convert('RGB').save('layers2/wallpaper_1080x2340.png')
Image.open('layers2/dog.png').convert('RGBA').crop(box).resize((OW, OH), Image.LANCZOS).save('layers2/wallpaper_subject_1080x2340.png')
print('crop', box)
