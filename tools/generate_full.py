"""Render full-body, uncropped loops in the local ComfyUI instance. No web credentials."""
from pet_rgba import cutout_clip
from pathlib import Path
import sys, subprocess, shutil

from generate_shiba import WORK, SOURCE
from PIL import Image

ACTIONS = {
    'curious':'keeps its paws planted, perks both ears and tilts its head very noticeably to one side as if listening to a strange sound, eyes bright and curious, holds the adorable tilt, blinks and slowly straightens its head',
    'cheeky':'keeps its paws planted and looks directly into the lens, squints its eyes into a joyful grin, sticks out its small pink tongue, curls the tongue up over its black nose in a quick playful lick, and gives a happy blink',
    'charge':'bounds straight forward toward the lens in two quick running strides, nose first, abruptly stops as if it bumps the invisible glass screen with its nose. Ears wobble, then it hops backwards into the original position. Keep its entire body in frame even at closest approach, no cropping, no visible glass',
    'fun1':'sits and playfully raises its right paw to wave twice at the camera',
    'bite':'looks up, opens its mouth wide and snaps once at an invisible treat, then licks its lips',
    'idle1':'breathes gently, its ears twitch, it blinks twice',
    'anger2':'barks twice, head bobbing and forepaws stamping',
    'walkout':'turns and walks away to the left, taking several natural walking steps, leaving the shot completely through the left border',
    'return':'enters the empty picture from the right edge and walks left to the center, then stops to look at us',
    'beg':'sits upright on its haunches and raises both front paws together to beg for food',
    'joy2':'perks its ears and smiles happily, wagging its curly tail and dancing in place',
    'sorrow1':'bends its front legs to lie down and rests its chin on its front paws',
    'howl':'tips its muzzle up and gives a long howl',
    'fun2':'reaches forward with its front paws, bows down in a deep playful stretch with its hind legs standing',
    'meh1':'keeps all four paws planted and glances over its shoulder at its curled tail, then looks back at the viewer',
    'idle2':'sniffs the ground in front of its feet and looks up again',
    'meh2':'slowly opens its mouth very wide to yawn sleepily with its eyes closed',
    'anger1':'bares its teeth and growls, then stamps both forepaws down on the ground',
    'sorrow2':'looks sad, droops both ears and lowers the head',
    'hype1':'jumps up and lands on all four paws',
}
def run(key):
    if (WORK/f'out/full-{key}.webm').exists(): return cutout_clip(WORK/f'out/full-{key}.webm')
    WORK.mkdir(parents=True,exist_ok=True)
    if not (WORK/'gen.py').exists(): shutil.copyfile(SOURCE/'gen.py',WORK/'gen.py')
    path=Path(__file__).with_name('shiba-full.png')
    size=Image.open(path).width
    walk=key in ('walkout','return')
    text='Full body shot. The same red Shiba Inu '+ACTIONS[key]+'. '
    if not walk: text+='Then returns to the initial stance. Whole dog visible throughout, with space around its ears, paws and tail. Remains centered. '
    text+='Static locked camera, no zoom. Photorealistic canine movement, soft studio light, plain even light gray seamless background. No other objects, no floor shadows.'
    if walk: text+=' Shift weight onto the supporting legs before each paw lifts. Keep each loaded paw stationary on the ground until toe-off. Shoulders and hips roll subtly in counterpoint, ears and tail follow with a small delay.'
    resolution='448' if key=='hype1' else '384'
    if key=='hype1': text='Full body shot. The Shiba Inu looks at the viewer and bounces straight up in place, lifting its four paws off the ground, then lands on all four paws with a soft bounce, its tail wagging, and returns to the initial stance. Whole dog always visible from ears to paws including the curled tail, lots of empty space on all sides, stationary camera, uniform featureless light gray studio background. Natural realistic motion. No objects.'
    prompt=WORK/f'full-{key}.txt'
    prompt.write_text(text,encoding='utf8')
    empty=WORK/'empty-full.png'
    if walk and not empty.exists(): Image.new('RGB',(size,size),(242,241,239)).save(empty)
    last=[path if key=='return' else empty] if walk else []
    subprocess.run([sys.executable,WORK/'gen.py',empty if key=='return' else path,f'0,0,{size},{size}',f'full-{key}',prompt,'2.3','1',resolution,resolution,*last],cwd=WORK,check=True)
    cutout_clip(WORK/f'out/full-{key}.webm')
if __name__=='__main__':
    for k in sys.argv[1:] or ACTIONS: run(k)
