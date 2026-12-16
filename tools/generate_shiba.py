"""重做柴犬小屋的 MiniMax H3 片段。本機 ComfyUI 需先載入原專案模型。
python tools/generate_shiba.py beg howl
原片留在 work/pet/out，挑過後才轉成網頁素材。
"""
from pathlib import Path
import argparse
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / 'shiba-phone'
WORK = ROOT / 'work' / 'pet'
PROMPTS = {
    'bite': 'The same red Shiba Inu standing in place looks up eagerly, follows an imaginary treat with its eyes, raises its muzzle and opens its mouth wide to catch the invisible treat midair with one playful snap. Then it chews, licks its lips and returns to its original pose. Nothing is visible except the dog. Four paws planted. Absolutely plain uniform light grey seamless studio, no floor line, no shadows, no props, no food. Static locked camera, same framing, realistic detailed fur and natural canine movement.',
    'walkout': 'The red Shiba Inu turns its head to the left edge of the picture, then walks briskly sideways toward screen LEFT in profile with alternating natural paw steps, out of the shot. Its hindquarters and curled tail are the last to leave through the left edge. The dog completely exits, leaving only the empty plain light grey seamless studio background. Static locked camera, fixed framing, no pan or zoom, realistic motion, constant scale, no other objects.',
    'return': 'Empty plain light grey seamless studio. From the RIGHT edge a red Shiba Inu walks naturally into the picture heading left in profile. Its nose appears first, then its head, front legs, body and curled tail. It stops and looks at the viewer, ears up, standing on all fours. Static locked camera, fixed framing, no pan or zoom, realistic paw steps, soft studio lighting, no other objects.',
    'beg': 'The same red shiba inu looks eagerly at the camera, sits back onto its haunches, raises both front paws together to its chest and holds them up in a cute begging pose, balances briefly, then lowers both paws and stands back up in the starting stance. The entire dog stays facing the viewer, curled tail wagging. Static camera, plain light grey seamless background with nothing else in it, soft studio lighting, photorealistic, smooth natural motion.',
    'howl': 'The same shiba inu dog stands in place, sniffs the air, then tips its muzzle straight up and gives one long expressive wolf howl, mouth forming a small O, throat stretching, eyes gently closing, then lowers its muzzle and looks straight at the camera in its starting stance. All four paws remain planted. Static camera, plain light grey seamless background with nothing else in it, soft studio lighting, photorealistic, smooth natural motion.',
}


def generate(key):
    WORK.mkdir(parents=True, exist_ok=True)
    if (WORK / 'out' / f'emo-{key}.webm').exists():
        print(f'{key} already exists, skipping')
        return
    # gen.py 以自己的目錄為輸出基準，複製一份避免寫入原專案。
    shutil.copyfile(SOURCE / 'gen.py', WORK / 'gen.py')
    prompt = WORK / f'{key}.txt'
    prompt.write_text(PROMPTS[key], encoding='utf-8')
    first, last = SOURCE / 'dog0-448.png', []
    if key in ('walkout', 'return'):
        from PIL import Image
        empty = WORK / 'empty.png'
        Image.new('RGB', (448, 960), (243, 243, 241)).save(empty)
        first, last = (first, [empty]) if key == 'walkout' else (empty, [first])
    subprocess.run([sys.executable, WORK / 'gen.py', first,
                    '0,0,448,960', f'emo-{key}', prompt, '3.7', '1', '448', '960', *last],
                   cwd=WORK, check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('keys', choices=PROMPTS, nargs='+')
    for key in parser.parse_args().keys:
        generate(key)
