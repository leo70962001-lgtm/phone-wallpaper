# 桌面「建議」卡片的方形圖（沒有時鐘的整張桌布裁一塊）。
# 先在預覽（?snap&ui=home）把每張存成 work/snaps/card_<id>.png（時鐘藏起來、眼睛在正中），再跑這支 → web/…/card.webp
from PIL import Image
TOP = dict(pool=110, cat=200, lane=222, sunset=188, bike=150, meadow=142, beach=104, wall=226)      # 裁切的上緣（畫面寬 = 230 時）
for n, y in TOP.items():
    im = Image.open(f'work/snaps/card_{n}.png').convert('RGB'); w = im.size[0]; t = round(y * w / 230)
    p = ('web/assets' if n == 'pool' else f'web/scenes/{n}') + '/card.webp'
    im.crop((0, t, w, t + w)).resize((520, 520), Image.LANCZOS).save(p, quality=84, method=6); print(p)
