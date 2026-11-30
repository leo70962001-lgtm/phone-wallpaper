r"""Cut-outs with BiRefNet in the local ComfyUI: python comfy_cutout.py <out-dir> <image> [<image> ...] | <folder>
Each picture goes through RemoveBackground; the mask comes back as a picture and is applied here as the alpha of the
original (full size, untouched colours), written as <out-dir>/<name>.png."""
import io, json, os, sys, time, uuid, urllib.parse, urllib.request
from PIL import Image, ImageOps
URL = 'http://127.0.0.1:8000'
out, imgs = sys.argv[1], sys.argv[2:]
# a folder stands for every picture in it (eyecheck.png, the eye-check sheet, is not one of hers)
if len(imgs) == 1 and os.path.isdir(imgs[0]):
    d = imgs[0]
    imgs = [os.path.join(d, f) for f in sorted(os.listdir(d)) if f.endswith('.png') and f != 'eyecheck.png']

def post(path, data, ctype):
    return json.loads(urllib.request.urlopen(urllib.request.Request(URL + path, data=data, headers={'Content-Type': ctype})).read())

def upload(path):
    b = uuid.uuid4().hex
    fn = 'cut-' + os.path.basename(os.path.dirname(path)) + '-' + os.path.basename(path)
    body = (('--%s\r\nContent-Disposition: form-data; name="image"; filename="%s"\r\nContent-Type: image/png\r\n\r\n' % (b, fn)).encode()
            + open(path, 'rb').read() + ('\r\n--%s\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--%s--\r\n' % (b, b)).encode())
    return post('/upload/image', body, 'multipart/form-data; boundary=' + b)['name']

g = {'model': {'class_type': 'LoadBackgroundRemovalModel', 'inputs': {'bg_removal_name': 'birefnet.safetensors'}}}
for i, p in enumerate(imgs):
    g['load%d' % i] = {'class_type': 'LoadImage', 'inputs': {'image': upload(p)}}
    g['rm%d' % i] = {'class_type': 'RemoveBackground', 'inputs': {'bg_removal_model': ['model', 0], 'image': ['load%d' % i, 0]}}
    g['m2i%d' % i] = {'class_type': 'MaskToImage', 'inputs': {'mask': ['rm%d' % i, 0]}}
    g['save%d' % i] = {'class_type': 'SaveImage', 'inputs': {'images': ['m2i%d' % i, 0], 'filename_prefix': 'wallpaper/mask-%d' % i}}
pid = post('/prompt', json.dumps({'prompt': g, 'client_id': 'wallpaper'}).encode(), 'application/json')['prompt_id']
print('queued', pid, len(imgs), 'pictures', flush=True)
while True:
    time.sleep(3)
    h = json.loads(urllib.request.urlopen(URL + '/history/' + pid).read())
    if pid not in h: continue
    st = h[pid].get('status', {})
    if st.get('status_str') == 'error':
        print('ERROR', json.dumps(st.get('messages', []))[-2000:]); sys.exit(1)
    os.makedirs(out, exist_ok=True)
    for i, p in enumerate(imgs):
        f = h[pid]['outputs']['save%d' % i]['images'][0]
        q = urllib.parse.urlencode({'filename': f['filename'], 'subfolder': f.get('subfolder', ''), 'type': 'output'})
        mask = Image.open(io.BytesIO(urllib.request.urlopen(URL + '/view?' + q).read())).convert('L')
        src = Image.open(p).convert('RGB')
        # the mask is white on her (checked on the first run); flip it if the corners came out white
        if sum(mask.getpixel(c) for c in [(0, 0), (mask.width - 1, 0)]) > 255:
            mask = ImageOps.invert(mask)
        src.putalpha(mask.resize(src.size))
        src.save(os.path.join(out, os.path.splitext(os.path.basename(p))[0] + '.png'))
        print('cut', p)
    sys.exit(0)
