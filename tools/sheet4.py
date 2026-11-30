import sys
from PIL import Image
G = 'D:/ai/gemini/phone-wallpaper/plates/'
names = sys.argv[2:]
ims = [Image.open(G + n + '.png').convert('RGB') for n in names]
h = 900
ims = [im.resize((round(im.width * h / im.height), h), Image.LANCZOS) for im in ims]
W = sum(im.width for im in ims) + 12 * (len(ims) - 1)
s = Image.new('RGB', (W, h), 'white'); x = 0
for im in ims: s.paste(im, (x, 0)); x += im.width + 12
s.save(sys.argv[1], quality=86)
print([im.size for im in ims])
