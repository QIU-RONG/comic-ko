import json
import os
import sys
from PIL import Image, ImageDraw, ImageFont

root = sys.argv[1]
out_dir = os.path.join(root, '_总览拼图')
os.makedirs(out_dir, exist_ok=True)

try:
    font = ImageFont.truetype('C:/Windows/Fonts/msyhbd.ttc', 15)
except Exception:
    font = ImageFont.load_default()

COLS = 6
PER_PAGE = 24
CELL_W = 320
CELL_H = 180
BAR = 26

summary = []
for folder in sorted(os.listdir(root)):
    fpath = os.path.join(root, folder)
    if not os.path.isdir(fpath) or folder.startswith('_') or folder == '按招式分类':
        continue
    for move in sorted(os.listdir(fpath)):
        mpath = os.path.join(fpath, move)
        meta_path = os.path.join(mpath, '_frames.json')
        if not os.path.isfile(meta_path):
            continue
        meta = json.load(open(meta_path, encoding='utf-8'))
        frames = meta['frames']
        pages = (len(frames) + PER_PAGE - 1) // PER_PAGE
        for p in range(pages):
            chunk = frames[p * PER_PAGE:(p + 1) * PER_PAGE]
            rows = (len(chunk) + COLS - 1) // COLS
            sheet = Image.new('RGB', (CELL_W * COLS, (CELL_H + BAR) * rows), (21, 23, 28))
            draw = ImageDraw.Draw(sheet)
            for i, fr in enumerate(chunk):
                r, c = divmod(i, COLS)
                x0, y0 = c * CELL_W, r * (CELL_H + BAR)
                info = fr.get('info') or {}
                bits = [f"第{fr['frame']}帧"]
                if info.get('p2Hp') is not None and info['p2Hp'] < 1000:
                    bits.append(f"HP:{info['p2Hp']}")
                if info.get('hitstopFrames'):
                    bits.append(f"顿帧:{info['hitstopFrames']}")
                draw.rectangle([x0, y0, x0 + CELL_W - 1, y0 + BAR - 1], fill=(32, 35, 42))
                draw.text((x0 + 5, y0 + 3), '  '.join(bits), fill=(243, 241, 236), font=font)
                img = Image.open(os.path.join(mpath, fr['file'])).convert('RGB').resize((CELL_W, CELL_H), Image.LANCZOS)
                sheet.paste(img, (x0, y0 + BAR))
            suffix = f'_第{p+1}页' if pages > 1 else ''
            out_name = f"{folder}_{move}{suffix}.jpg"
            sheet.save(os.path.join(out_dir, out_name), quality=90)
        summary.append({'folder': folder, 'move': move, 'endFrame': meta['endFrame'], 'pages': pages, 'files': len(frames)})

json.dump(summary, open(os.path.join(out_dir, '_index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print(json.dumps(summary, ensure_ascii=False))
