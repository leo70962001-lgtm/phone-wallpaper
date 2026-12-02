r"""Depth Anything 3（本機 ComfyUI，depth_anything_3_mono_large）→ 深度圖。
  py tools/da3.py <out-dir> <image> [<image> ...]
每張存成 <out-dir>/<name>_depth.png（16-bit，min-max 正規化；DA3 Render 的「depth」）和 <name>_sky.png（天空機率）。"""
import io, json, os, sys, time, uuid, urllib.parse, urllib.request
from PIL import Image
URL = 'http://127.0.0.1:8000'
out, imgs = sys.argv[1], sys.argv[2:]

def post(path, data, ctype):
    return json.loads(urllib.request.urlopen(urllib.request.Request(URL + path, data=data, headers={'Content-Type': ctype})).read())

def upload(path):
    b = uuid.uuid4().hex
    fn = 'da3-' + os.path.basename(os.path.dirname(path)) + '-' + os.path.basename(path)
    body = (('--%s\r\nContent-Disposition: form-data; name="image"; filename="%s"\r\nContent-Type: image/png\r\n\r\n' % (b, fn)).encode()
            + open(path, 'rb').read() + ('\r\n--%s\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--%s--\r\n' % (b, b)).encode())
    return post('/upload/image', body, 'multipart/form-data; boundary=' + b)['name']

g = {'model': {'class_type': 'LoadDA3Model', 'inputs': {'model_name': 'depth_anything_3_mono_large.safetensors', 'weight_dtype': 'default'}}}
for i, p in enumerate(imgs):
    g['load%d' % i] = {'class_type': 'LoadImage', 'inputs': {'image': upload(p)}}
    g['inf%d' % i] = {'class_type': 'DA3Inference', 'inputs': {'da3_model': ['model', 0], 'image': ['load%d' % i, 0], 'resolution': 1008,
                                                              'resize_method': 'upper_bound_resize', 'mode': 'mono'}}
    g['dep%d' % i] = {'class_type': 'DA3Render', 'inputs': {'da3_geometry': ['inf%d' % i, 0], 'output': 'depth',
                                                          'output.normalization': 'min_max', 'output.apply_sky_clip': True}}
    g['sky%d' % i] = {'class_type': 'DA3Render', 'inputs': {'da3_geometry': ['inf%d' % i, 0], 'output': 'sky_mask'}}
    g['save%d' % i] = {'class_type': 'SaveImage', 'inputs': {'images': ['dep%d' % i, 0], 'filename_prefix': 'wallpaper/da3-depth-%d' % i}}
    g['savesky%d' % i] = {'class_type': 'SaveImage', 'inputs': {'images': ['sky%d' % i, 0], 'filename_prefix': 'wallpaper/da3-sky-%d' % i}}
try:
    pid = post('/prompt', json.dumps({'prompt': g, 'client_id': 'wallpaper'}).encode(), 'application/json')['prompt_id']
except urllib.error.HTTPError as e:
    print('ERROR', e.read().decode()[:3000]); sys.exit(1)
print('queued', pid, len(imgs), flush=True)
while True:
    time.sleep(3)
    h = json.loads(urllib.request.urlopen(URL + '/history/' + pid).read())
    if pid not in h: continue
    st = h[pid].get('status', {})
    if st.get('status_str') == 'error':
        print('ERROR', json.dumps(st.get('messages', []))[-3000:]); sys.exit(1)
    os.makedirs(out, exist_ok=True)
    for i, p in enumerate(imgs):
        name = os.path.splitext(os.path.basename(p))[0]
        for key, suf in (('save%d' % i, 'depth'), ('savesky%d' % i, 'sky')):
            if key not in h[pid]['outputs']: continue      # 天空遮罩不一定有輸出
            f = h[pid]['outputs'][key]['images'][0]
            q = urllib.parse.urlencode({'filename': f['filename'], 'subfolder': f.get('subfolder', ''), 'type': 'output'})
            im = Image.open(io.BytesIO(urllib.request.urlopen(URL + '/view?' + q).read())).convert('L')
            im.save(os.path.join(out, '%s_%s.png' % (name, suf)))
        print('done', p)
    sys.exit(0)
