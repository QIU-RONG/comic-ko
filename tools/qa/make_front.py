import json
import os
from PIL import Image, ImageDraw, ImageFont

root = r'D:\ui\comic-ko\qa-review\全帧截图_最新'
out_dir = os.path.join(root, '_前段放大')
os.makedirs(out_dir, exist_ok=True)
font = ImageFont.truetype('C:/Windows/Fonts/msyhbd.ttc', 18)


def make(folder, move, f0, f1, box, name):
    meta = json.load(open(os.path.join(root, folder, move, '_frames.json'), encoding='utf-8'))
    frames = {f['frame']: f for f in meta['frames']}
    nums = list(range(f0, f1 + 1))
    cols = 4
    cw, ch = box[2], box[3]
    tw = 480
    th = round(tw * ch / cw)
    bar = 32
    rows = (len(nums) + cols - 1) // cols
    sheet = Image.new('RGB', (tw * cols, (th + bar) * rows), (20, 22, 27))
    draw = ImageDraw.Draw(sheet)
    for i, n in enumerate(nums):
        r, c = divmod(i, cols)
        x0, y0 = c * tw, r * (th + bar)
        rec = frames.get(n, {})
        info = rec.get('info', {})
        fname = rec.get('file', f'frame_{n:02d}.jpg')
        label = f"第{n:02d}帧  招内{info.get('p1StateFrame')}  HP{info.get('p2Hp')}"
        if info.get('hitstopFrames'):
            label += f"  顿{info['hitstopFrames']}"
        draw.rectangle([x0, y0, x0 + tw - 1, y0 + bar - 1], fill=(34, 37, 45))
        draw.text((x0 + 8, y0 + 4), label, fill=(244, 242, 236), font=font)
        src = os.path.join(root, folder, move, fname)
        img = Image.open(src).convert('RGB').crop((box[0], box[1], box[0] + cw, box[1] + ch)).resize((tw, th), Image.LANCZOS)
        sheet.paste(img, (x0, y0 + bar))
    path = os.path.join(out_dir, name)
    sheet.save(path, quality=92)
    print(path, sheet.size)


for move in ['SP1', 'SP1_EX']:
    make('默认距离', move, 0, 13, (300, 290, 830, 390), f'{move}_默认距离_帧00-13.jpg')
    make('默认距离', move, 14, 27, (300, 290, 830, 390), f'{move}_默认距离_帧14-27.jpg')
make('贴身150px', 'SP1', 10, 25, (350, 230, 880, 450), 'SP1_贴身150px_帧10-25.jpg')