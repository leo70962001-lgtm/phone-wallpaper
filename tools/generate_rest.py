"""Extend the exact chin-on-paws pose, looping back to the same transition."""
from pet_rgba import cutout_clip
from generate_slide import WORK, ff, Image, subprocess, sys

def render_rest(key,action,seed):
    src=ff.read_frames(str(WORK/'out/full-sorrow1.webm'))
    w,h=next(src)['size']
    for i,frame in enumerate(src):
        if i==28:break
    src.close()
    first=WORK/'rest-start.png'
    Image.frombytes('RGB',(w,h),frame).save(first)
    prompt=WORK/f'{key}.txt'
    prompt.write_text('The same Shiba Inu stays lying down with its belly and legs resting on the floor the entire shot. '+action+' Then rests its chin back on its front paws in exactly the starting pose. All paws stay in place. Natural weight and breathing. Full body in frame, static locked camera, uniform light gray empty background, no other objects or shadows.',encoding='utf8')
    subprocess.run([sys.executable,WORK/'gen.py',first,f'0,0,{w},{h}','full-'+key,prompt,'2.3',seed,'384','384'],cwd=WORK,check=True)
    cutout_clip(WORK/f'out/full-{key}.webm')

if __name__=='__main__':
    render_rest('doze','The sleepy dog slowly lifts just its chin a little, opens its mouth for a huge long sleepy yawn, pink tongue curls up, closes its mouth and slowly shuts its eyes.','12')
    render_rest('listen','It suddenly hears a sound. The ears perk up first, then it lifts its head and turns its head to look at us, tilts its head with curiosity and gently wags its tail.','33')
    render_rest('pant','It lifts its chin very slightly above its front paws and gently pants with a relaxed open mouth, pink tongue bobbing rhythmically with each breath. Its ribs and shoulders rise and fall in a relaxed breathing rhythm. Keep the chest down, stay still in the lying position.','51')
