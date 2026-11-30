"""Side-by-side: the reference lock screen warped into the canvas frame | our neutral render (canvas snap).
  py tools/compare_ref.py work/snaps/neutral.png out.jpg [vwF vhF]"""
import json, sys
from PIL import Image
geo = json.load(open('web/assets/layers.json'))
snap = Image.open(sys.argv[1]).convert('RGB'); Wc, Hc = snap.size
wx, wy, ww, wh = geo['window']; cx, cy = wx + ww / 2, wy + wh / 2
a = Wc / Hc
vwF = wh * a if a <= ww / wh else ww; vhF = vwF / a
PX, PY, PW, PH = geo['photo']
ref = Image.open('ref/screen.png').convert('RGB')
# reference px -> F -> canvas px
sx = Wc / vwF
x0F, y0F = cx - vwF / 2, cy - vhF / 2
L, T = (PX - x0F) * sx, (PY - y0F) * sx
ref_c = ref.resize((round(PW * sx), round(PH * sx)), Image.LANCZOS)
canvas = Image.new('RGB', (Wc, Hc)); canvas.paste(ref_c, (round(L), round(T)))
box = (0, 0, Wc, round(Hc * 0.62))
pair = Image.new('RGB', (Wc * 2 + 16, box[3]), 'white')
pair.paste(canvas.crop(box), (0, 0)); pair.paste(snap.crop(box), (Wc + 16, 0))
pair.thumbnail((1400, 1400)); pair.save(sys.argv[2], quality=88)
print(pair.size)
