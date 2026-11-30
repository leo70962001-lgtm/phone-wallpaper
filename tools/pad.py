"""Pad an image with flat grey (Klein outpainting input). py tools/pad.py src out L T R B [grey-mask rounded corners r]"""
import sys
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
L, T, R, B = map(int, sys.argv[3:7])
r = int(sys.argv[7]) if len(sys.argv) > 7 else 0
im = Image.open(src).convert('RGB')
if r:
    m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle((4, 4, im.width - 5, im.height - 5), r, fill=255)
    ImageDraw.Draw(m).ellipse((410, 30, 470, 90), fill=0)
    im = Image.composite(im, Image.new('RGB', im.size, (128, 128, 128)), m)
can = Image.new('RGB', (im.width + L + R, im.height + T + B), (128, 128, 128)); can.paste(im, (L, T)); can.save(out)
print(out, can.size, 'at', L, T)
