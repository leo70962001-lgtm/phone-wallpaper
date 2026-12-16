"""Animate the actual impact frame into a facial reaction using ComfyUI H3."""
from pet_rgba import cutout_clip
import subprocess,sys
from generate_shiba import WORK
import imageio_ffmpeg as ff
from PIL import Image

def render(key,index,seconds,seed,description,last=None):
    frames=ff.read_frames(str(WORK/'out/full-charge.webm'))
    w,h=next(frames)['size']
    for i,data in enumerate(frames):
        if i==index: break
    frames.close()
    first=WORK/f'{key}.png'
    Image.frombytes('RGB',(w,h),data).save(first)
    prompt=WORK/f'{key}.txt'
    prompt.write_text(description,encoding='utf8')
    subprocess.run([sys.executable,WORK/'gen.py',first,f'0,0,{w},{h}',f'full-{key}',prompt,seconds,seed,'384','384',*([last] if last else [])],cwd=WORK,check=True)
    cutout_clip(WORK/f'out/full-{key}.webm')

if __name__=='__main__':
    render('cute',22,'1.55','31','This exact Shiba Inu presses its soft round muzzle against clear invisible glass. An irresistibly cute silly happy squished puppy expression. Both eyes squeeze shut into tiny smiling crescent lines, fluffy cheeks puff out sideways against the pane, ears fold sideways, tiny tip of its pink tongue peeks out between closed lips in a sweet little blep, no visible teeth. Keep that adorable closed eye expression with the tiny pink tongue sticking out for a long beat. The black nose stays facing straight at the lens. Front view, head level, no head movement, fixed distance and camera, photorealistic fur, same light gray empty studio. No objects or reflections.')
    render('tilt',22,'1.55','42','Same adorable real Shiba Inu playfully smooshes ONE fluffy cheek and the side of its black nose hard against a clear invisible window, with a pronounced cute sideways head tilt to the right. Head tilted at thirty degrees, one ear high and the other low. Both eyes squeezed shut with a happy smile, round puffy cheeks, tiny pink tongue tip pokes sideways out of closed lips. The cheek spreads and flattens against the pane. Hold the squashed tilted sleepy puppy expression for a full second. Keep eyes closed. Fixed camera distance, no zoom. Light gray empty studio. Soft photoreal fur, no teeth, no objects or text.')

def approach():
    # Finish the head tilt during the stride. The last frame is the first
    # pressed-cheek pose, so the glass hit cannot trigger another turn.
    src=ff.read_frames(str(WORK/'out/full-tilt.webm'))
    w,h=next(src)['size']
    for i,frame in enumerate(src):
        if i==12: break
    src.close()
    end=WORK/'lean-end.png'
    Image.frombytes('RGB',(w,h),frame).save(end)
    render('lean',12,'.90','53','Same Shiba Inu continues its run toward the lens in a fluid bounding stride. Immediately banks its head clockwise, left ear high, right ear low, while still several feet away. Approaches fast cheek first, head already tilted throughout the approach. At the very end the soft cheek squishes against the invisible glass, eyes squeeze closed, pink tongue tip peeking out. No turning after contact. Natural motion, fixed camera, uniform light gray studio background, no objects.',end)

if __name__=='__main__': approach()
def final_stride():
    # Start with the real frontal gallop, end on our held cheek pose.
    render('bonk',17,'.90','37','A Shiba Inu bounds straight toward the stationary camera in one last fast leap. Its gaze and head stay level, ears bouncing, eyes open, nose coming directly at the lens fast. A sudden harmless nose-first impact against an invisible clear pane stops the muzzle instantly. The rest of its weight compresses into the glass, eyes reflexively squeezed shut, one cheek flattens sideways and ears flop forward. Single continuous shot of a surprise, no posing, no anticipation, no looking around, no slow motion, no cracks or objects. Photorealistic dog, flat light gray studio.',WORK/'lean-end.png')

if __name__=='__main__': final_stride()
