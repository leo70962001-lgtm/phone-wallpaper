r"""Edit one picture with FLUX.2 [klein] 4B (local ComfyUI, Apache-2.0): same character, new expression/pose/outfit.
  python comfy_klein_edit.py <source.png> <out-dir> <jobs.json> [seed=1] [steps=4] [style.png]
An optional second picture is added as a second reference ("image 2" in the instructions), e.g. for its art style.
jobs.json: [["key", "edit instruction"], ...]. Every job edits the source picture (the reference latent), so her
head size, proportions, framing and colours follow it. Writes <out-dir>/<key>.png at Klein's output size (~1 MP, the source's aspect)."""
import io, json, os, sys, time, uuid, urllib.parse, urllib.request
from PIL import Image
URL = 'http://127.0.0.1:8000'
src, out, jobs = sys.argv[1], sys.argv[2], json.load(open(sys.argv[3], encoding='utf8'))
seed = int(sys.argv[4]) if len(sys.argv) > 4 else 1
steps = int(sys.argv[5]) if len(sys.argv) > 5 else 4
style = sys.argv[6] if len(sys.argv) > 6 and sys.argv[6] != '-' else None
MP = float(sys.argv[7]) if len(sys.argv) > 7 else 1.0

def post(path, data, ctype):
    return json.loads(urllib.request.urlopen(urllib.request.Request(URL + path, data=data, headers={'Content-Type': ctype})).read())

def upload(path, tag):
    # transparent pictures go on white first
    im = Image.open(path)
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA'); white = Image.new('RGB', im.size, (255, 255, 255)); white.paste(im, (0, 0), im); im = white
    buf = io.BytesIO(); im.convert('RGB').save(buf, 'PNG')
    b = uuid.uuid4().hex
    name = 'klein-%s-%s.png' % (tag, os.path.splitext(os.path.basename(path))[0])
    body = (('--%s\r\nContent-Disposition: form-data; name="image"; filename="%s"\r\nContent-Type: image/png\r\n\r\n' % (b, name)).encode()
            + buf.getvalue() + ('\r\n--%s\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--%s--\r\n' % (b, b)).encode())
    return post('/upload/image', body, 'multipart/form-data; boundary=' + b)['name']

up = upload(src, 'src')

g = {
  'unet': {'class_type': 'UNETLoader', 'inputs': {'unet_name': 'flux-2-klein-4b-fp8.safetensors', 'weight_dtype': 'default'}},
  'clip': {'class_type': 'CLIPLoader', 'inputs': {'clip_name': 'qwen_3_4b.safetensors', 'type': 'flux2', 'device': 'default'}},
  'vae': {'class_type': 'VAELoader', 'inputs': {'vae_name': 'flux2-vae.safetensors'}},
  'load': {'class_type': 'LoadImage', 'inputs': {'image': up}},
  'scale': {'class_type': 'ImageScaleToTotalPixels', 'inputs': {'image': ['load', 0], 'upscale_method': 'lanczos', 'megapixels': MP, 'resolution_steps': 16}},
  'size': {'class_type': 'GetImageSize', 'inputs': {'image': ['scale', 0]}},
  'enc': {'class_type': 'VAEEncode', 'inputs': {'pixels': ['scale', 0], 'vae': ['vae', 0]}},
  'sampler': {'class_type': 'KSamplerSelect', 'inputs': {'sampler_name': 'euler'}},
  'sigmas': {'class_type': 'Flux2Scheduler', 'inputs': {'steps': steps, 'width': ['size', 0], 'height': ['size', 1]}},
  'empty': {'class_type': 'EmptyFlux2LatentImage', 'inputs': {'width': ['size', 0], 'height': ['size', 1], 'batch_size': 1}},
}
if style:
    g['load2'] = {'class_type': 'LoadImage', 'inputs': {'image': upload(style, 'style')}}
    g['scale2'] = {'class_type': 'ImageScaleToTotalPixels', 'inputs': {'image': ['load2', 0], 'upscale_method': 'lanczos', 'megapixels': MP, 'resolution_steps': 16}}
    g['enc2'] = {'class_type': 'VAEEncode', 'inputs': {'pixels': ['scale2', 0], 'vae': ['vae', 0]}}
for i, (key, text) in enumerate(jobs):
    g['txt%d' % i] = {'class_type': 'CLIPTextEncode', 'inputs': {'text': text, 'clip': ['clip', 0]}}
    g['zero%d' % i] = {'class_type': 'ConditioningZeroOut', 'inputs': {'conditioning': ['txt%d' % i, 0]}}
    g['pos%d' % i] = {'class_type': 'ReferenceLatent', 'inputs': {'conditioning': ['txt%d' % i, 0], 'latent': ['enc', 0]}}
    g['neg%d' % i] = {'class_type': 'ReferenceLatent', 'inputs': {'conditioning': ['zero%d' % i, 0], 'latent': ['enc', 0]}}
    if style:
        g['pos%db' % i] = {'class_type': 'ReferenceLatent', 'inputs': {'conditioning': ['pos%d' % i, 0], 'latent': ['enc2', 0]}}
        g['neg%db' % i] = {'class_type': 'ReferenceLatent', 'inputs': {'conditioning': ['neg%d' % i, 0], 'latent': ['enc2', 0]}}
    g['guide%d' % i] = {'class_type': 'CFGGuider', 'inputs': {'model': ['unet', 0], 'positive': [('pos%db' if style else 'pos%d') % i, 0], 'negative': [('neg%db' if style else 'neg%d') % i, 0], 'cfg': 1.0}}
    g['noise%d' % i] = {'class_type': 'RandomNoise', 'inputs': {'noise_seed': seed + i}}
    g['sample%d' % i] = {'class_type': 'SamplerCustomAdvanced', 'inputs': {'noise': ['noise%d' % i, 0], 'guider': ['guide%d' % i, 0], 'sampler': ['sampler', 0], 'sigmas': ['sigmas', 0], 'latent_image': ['empty', 0]}}
    g['dec%d' % i] = {'class_type': 'VAEDecode', 'inputs': {'samples': ['sample%d' % i, 0], 'vae': ['vae', 0]}}
    g['save%d' % i] = {'class_type': 'SaveImage', 'inputs': {'images': ['dec%d' % i, 0], 'filename_prefix': 'wallpaper/klein-' + key}}
pid = post('/prompt', json.dumps({'prompt': g, 'client_id': 'wallpaper'}).encode(), 'application/json')['prompt_id']
print('queued', pid, len(jobs), 'edits', flush=True)
t0 = time.time()
while True:
    time.sleep(4)
    h = json.loads(urllib.request.urlopen(URL + '/history/' + pid).read())
    if pid not in h: continue
    st = h[pid].get('status', {})
    if st.get('status_str') == 'error':
        print('ERROR', json.dumps(st.get('messages', []))[-2000:]); sys.exit(1)
    os.makedirs(out, exist_ok=True)
    for i, (key, _) in enumerate(jobs):
        f = h[pid]['outputs']['save%d' % i]['images'][0]
        q = urllib.parse.urlencode({'filename': f['filename'], 'subfolder': f.get('subfolder', ''), 'type': 'output'})
        im = Image.open(io.BytesIO(urllib.request.urlopen(URL + '/view?' + q).read())).convert('RGB')
        im.save(os.path.join(out, key + '.png'))  # kept at Klein's own ~1 MP size (a small source must not shrink it)
        print('saved', key, im.size)
    print('after %ds' % (time.time() - t0))
    sys.exit(0)
