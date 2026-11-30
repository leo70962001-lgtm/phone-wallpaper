"""Static phone wallpaper from the layers (neutral view, no clock/text — the phone draws its own):
  layers/wallpaper_1080x2340.png  (sky+trees+house+pool+dog, cropped to the phone window, cover-fit)
  layers/wallpaper_subject_1080x2340.png  (the dog alone on transparency, same framing — for depth-effect lock screens)"""
import json
from PIL import Image
geo = json.load(open('web/assets/layers.json'))
x, y, w, h = geo['window']
OW, OH = 1080, 2340
a = OW / OH
cw, ch = (h * a, h) if w / h > a else (w, w / a)
cx, cy = x + w / 2, y + h / 2
box = tuple(round(v) for v in (cx - cw / 2, cy - ch / 2, cx + cw / 2, cy + ch / 2))
comp = None
for n in ('sky', 'trees', 'house', 'pool', 'dog'):
    im = Image.open(f'layers/{n}.png').convert('RGBA')
    comp = im if comp is None else Image.alpha_composite(comp, im)
comp.crop(box).resize((OW, OH), Image.LANCZOS).convert('RGB').save('layers/wallpaper_1080x2340.png')
Image.open('layers/dog.png').convert('RGBA').crop(box).resize((OW, OH), Image.LANCZOS).save('layers/wallpaper_subject_1080x2340.png')
print('crop', box)
