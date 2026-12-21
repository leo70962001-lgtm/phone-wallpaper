"""Package original photo and ComfyUI matte as existing scene textures."""
import json,sys
from pathlib import Path
from PIL import Image,ImageFilter,ImageOps
import numpy as np
top=Path(__file__).resolve().parents[1]
root=top/'work/pet/calico'
out=top/'web/scenes/calico'
out.mkdir(exist_ok=True)
photo=Image.open(root/'source.png').convert('RGB')
cat=Image.open(root/'master.png')
w,h=cat.size
def web(im,name):im.save(out/(name+'.webp'),quality=94,method=5)
web(ImageOps.fit(photo,(520,520)),'card')
web(ImageOps.fit(cat.crop((96,15,491,410)),(192,192)),'portrait')
# Extend the unobstructed warm wall and blanket, retaining the original colours.
wall=photo.crop((0,0,w,29)).resize((1100,1120))
wall=wall.filter(ImageFilter.GaussianBlur(30))
floor=photo.crop((0,h-10,w,h)).resize((1100,720)).filter(ImageFilter.GaussianBlur(11))
bg=Image.new('RGB',(1100,1800))
bg.paste(wall)
bg.paste(floor,(0,1080))
bg=bg.filter(ImageFilter.GaussianBlur(27))
web(bg,'room')

# Feather transitions on the original carpet, never on the paws.
a=np.array(cat.getchannel('A'))
yy,xx=np.mgrid[:h,:w]
ground=np.clip((yy-548+np.maximum(xx-365,0)*.30)/58,0,1)
ground*=np.minimum(np.clip(xx/29,0,1),np.clip((h-yy-1)/13,0,1))
layer=photo.copy()
layer.putalpha(Image.fromarray(np.maximum(a,(ground*255).astype('uint8'))))
web(layer,'subject')
geo={'size':[1100,1800],'window':[183,262,610,1080],'layers':[{'name':'room','edges':'lrtb'},{'name':'subject','ext':[205,663,205+w,663+h],'edges':'r'}]}
(out/'scene.json').write_text(json.dumps(geo))
bg.paste(layer,(205,663),layer)
web(bg.crop((248,250,764,1370)).resize((258,560)),'thumb')
bg.crop((248,250,764,1370)).resize((258,560)).save(root/'preview.jpg')
