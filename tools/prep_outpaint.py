"""Pad a 880x1920 plate onto a bigger grey canvas for Klein outpainting; the phone's rounded bezel corners and
the punch-hole camera are greyed too so they get filled. Writes the canvas and the 'valid' mask (white = keep)."""
import sys
from PIL import Image, ImageDraw, ImageFilter
src, out_canvas, out_mask = sys.argv[1], sys.argv[2], sys.argv[3]
L, T = int(sys.argv[4]), int(sys.argv[5])         # margins
R_CORNER, INSET = 128, 4                           # bezel corner radius at 880 px width (measured on the zoom)
HOLE = (440, 60, 30)                               # punch-hole centre x, y, radius (+ ring)
im = Image.open(src).convert('RGB')
w, h = im.size
valid = Image.new('L', (w, h), 0)
d = ImageDraw.Draw(valid)
d.rounded_rectangle((INSET, INSET, w - 1 - INSET, h - 1 - INSET), R_CORNER, fill=255)
x, y, r = HOLE
d.ellipse((x - r, y - r, x + r, y + r), fill=0)
W, H = w + 2 * L, h + 2 * T
canvas = Image.new('RGB', (W, H), (128, 128, 128))
grey = Image.new('RGB', (w, h), (128, 128, 128))
canvas.paste(Image.composite(im, grey, valid), (L, T))
m = Image.new('L', (W, H), 0); m.paste(valid, (L, T))
canvas.save(out_canvas); m.save(out_mask)
print(canvas.size)
