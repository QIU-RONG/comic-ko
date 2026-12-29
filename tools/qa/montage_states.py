# 非攻击状态截图的总览拼图：每个状态逐帧拼图 + 每名角色一张总览
# 用法：python tools/qa/montage_states.py "qa-review/非攻击状态截图"
import json
import os
import sys
from PIL import Image, ImageDraw, ImageFont

root = sys.argv[1]
out_dir = os.path.join(root, '_总览拼图')
os.makedirs(out_dir, exist_ok=True)

try:
    font = ImageFont.truetype('C:/Windows/Fonts/msyhbd.ttc', 15)
    font_big = ImageFont.truetype('C:/Windows/Fonts/msyhbd.ttc', 16)
except Exception:
    font = ImageFont.load_default()
    font_big = font

# 状态顺序、中文名与总览选帧（与 capture-states.mjs 保持一致）
STATES = [
    ('idle', '待机', 'idle', 6),
    ('walk', '前进', 'walk', 6),
    ('walkback', '后退', 'walk(back)', 4),
    ('crouch', '下蹲', 'crouch', 2),
    ('jumpsquat', '起跳预备', 'jumpsquat', 1),
    ('jump', '滞空', 'jump', 14),
    ('landing', '落地缓冲', 'landing', 1),
    ('dash', '前冲', 'dash', 8),
    ('backdash', '疾退', 'backdash', 6),
    ('roll', '翻滚', 'roll', 10),
    ('blockstun', '防御硬直', 'blockstun', 3),
    ('guardBreak', '破防硬直', 'guardBreak', 4),
    ('hitstun', '受击硬直', 'hitstun', 2),
    ('launch', '击飞', 'launch', 8),
    ('knockdown', '倒地', 'knockdown', 3),
    ('wakeup', '起身', 'wakeup', 5),
    ('grabbed', '被抓', 'grabbed', 5),
    ('ko', 'KO', 'ko', 24),
    ('victory', '胜利', 'victory', 5),
]
ORDER = {k: i for i, (k, *_rest) in enumerate(STATES)}
HERO = {k: h for (k, _zh, _en, h) in STATES}
ZH = {k: zh for (k, zh, _en, _h) in STATES}
EN = {k: en for (k, _zh, en, _h) in STATES}
ZH_TO_KEY = {zh: k for k, zh in ZH.items()}

def resolve_state_dir(cdir, st_key):
    """状态子目录优先用中文名（如 待机），兼容旧的英文名（如 idle）。"""
    zh_dir = os.path.join(cdir, ZH[st_key])
    if os.path.isdir(zh_dir):
        return ZH[st_key], zh_dir
    en_dir = os.path.join(cdir, st_key)
    if os.path.isdir(en_dir):
        return st_key, en_dir
    return None, None

# ---------- 1) 每个状态合并成一张完整大图（不拆页，每格标注中文状态与帧号） ----------
COLS = 7
CELL_W = 320
CELL_H = 180
BAR = 26

for char_zh in sorted(os.listdir(root)):
    cdir = os.path.join(root, char_zh)
    if not os.path.isdir(cdir) or char_zh.startswith('_'):
        continue
    out_char = os.path.join(out_dir, char_zh)
    os.makedirs(out_char, exist_ok=True)
    for old_name in os.listdir(out_char):
        if old_name.lower().endswith('.jpg'):
            os.remove(os.path.join(out_char, old_name))
    st_items = []
    for zh in ZH.values():
        for st_key, st_zh in [(k, z) for k, z, *_ in STATES if z == zh]:
            dir_name, dir_path = resolve_state_dir(cdir, st_key)
            if dir_name is not None and os.path.isfile(os.path.join(dir_path, '_frames.json')):
                st_items.append((st_key, st_zh, dir_name, dir_path))
    for st, st_zh, dir_name, dir_path in st_items:
        meta = json.load(open(os.path.join(dir_path, '_frames.json'), encoding='utf-8'))
        frames = meta['frames']
        if not frames:
            continue
        cols = min(COLS, len(frames))
        rows = (len(frames) + cols - 1) // cols
        sheet = Image.new('RGB', (CELL_W * cols, (CELL_H + BAR) * rows), (21, 23, 28))
        draw = ImageDraw.Draw(sheet)
        for i, fr in enumerate(frames):
            r, c = divmod(i, cols)
            x0, y0 = c * CELL_W, r * (CELL_H + BAR)
            info = fr.get('info') or {}
            draw.rectangle([x0, y0, x0 + CELL_W - 1, y0 + BAR - 1], fill=(32, 35, 42))
            draw.text((x0 + 6, y0 + 3), f"{st_zh} · 第{fr['frame']}帧  (stateFrame={info.get('p1StateFrame')})", fill=(243, 241, 236), font=font)
            img = Image.open(os.path.join(dir_path, fr['file'])).convert('RGB').resize((CELL_W, CELL_H), Image.LANCZOS)
            sheet.paste(img, (x0, y0 + BAR))
        sheet.save(os.path.join(out_char, f'{st_zh}.jpg'), quality=90)

# ---------- 2) 每名角色一张总览图（4 列，每个状态一格） ----------
OV_COLS = 4
OV_W = 400
OV_H = 225
OV_BAR = 30

for char_zh in sorted(os.listdir(root)):
    cdir = os.path.join(root, char_zh)
    if not os.path.isdir(cdir) or char_zh.startswith('_'):
        continue
    cells = []
    for st, zh, en, hero in STATES:
        dir_name, dir_path = resolve_state_dir(cdir, st)
        if dir_path is None:
            continue
        meta_path = os.path.join(dir_path, '_frames.json')
        if not os.path.isfile(meta_path):
            continue
        frames = json.load(open(meta_path, encoding='utf-8'))['frames']
        if not frames:
            continue
        chosen = min(frames, key=lambda fr: abs(fr['frame'] - hero))
        cells.append((dir_path, zh, en, chosen))
    if not cells:
        continue
    rows = (len(cells) + OV_COLS - 1) // OV_COLS
    sheet = Image.new('RGB', (OV_W * OV_COLS, (OV_H + OV_BAR) * rows), (21, 23, 28))
    draw = ImageDraw.Draw(sheet)
    for i, (dir_path, zh, en, fr) in enumerate(cells):
        r, c = divmod(i, OV_COLS)
        x0, y0 = c * OV_W, r * (OV_H + OV_BAR)
        draw.rectangle([x0, y0, x0 + OV_W - 1, y0 + OV_BAR - 1], fill=(32, 35, 42))
        draw.text((x0 + 6, y0 + 5), f"{zh}   第{fr['frame']}帧", fill=(243, 241, 236), font=font_big)
        img = Image.open(os.path.join(dir_path, fr['file'])).convert('RGB').resize((OV_W, OV_H), Image.LANCZOS)
        sheet.paste(img, (x0, y0 + OV_BAR))
    sheet.save(os.path.join(out_dir, f'总览_{char_zh}.jpg'), quality=90)

print('montage done ->', out_dir)