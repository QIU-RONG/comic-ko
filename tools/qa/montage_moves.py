# 攻击状态（出招）逐帧截图的合并大图：
#   1) 每组（招式 × 场景）的所有帧合成唯一一张完整大图（不拆页，最多 8 列，帧数少自动收窄）
#   2) 每个角色一张 15 招总览（默认距离 + 贴身150px 两个场景的代表帧）
#   3) 每个招式一张「默认距离 + 贴身150px」同帧号并排对照大图（左默认、右贴身）
#   4) 每个必杀技一张「普通技能 + EX 技能」同帧号并排对照大图（左普通、右 EX）
# 用法：python tools/qa/montage_moves.py "qa-review/攻击状态截图"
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

MOVE_ORDER = ['LP', 'HP', 'LK', 'HK', '2LP', '2HK', 'JHP', 'THROW', 'SP1', 'SP1_EX', 'SP2', 'SP2_EX', 'SP3', 'SP3_EX', 'SUPER']
MOVE_RANK = {k: i for i, k in enumerate(MOVE_ORDER)}
SCENE_ORDER = ['默认距离', '贴身150px', '贴身60px', '贴身90px', '跳跃出招_距150px', '跳跃出招_距60px']
SCENE_RANK = {k: i for i, k in enumerate(SCENE_ORDER)}

# ---------- 1) 每组逐帧合成唯一一张完整大图 ----------
COLS = 8
CELL_W = 320
CELL_H = 180
BAR = 26

# 清掉旧的合并图（只动 _总览拼图 目录下我们自己生成的 jpg）
for dp, dn, fn in os.walk(out_dir, topdown=False):
    for f in fn:
        if f.lower().endswith('.jpg'):
            os.remove(os.path.join(dp, f))

made = 0
chars = []
scene_meta = {}   # (char_zh, code, scene) -> (move_zh, sdir, frames)
for char_zh in sorted(os.listdir(root)):
    cdir = os.path.join(root, char_zh)
    if not os.path.isdir(cdir) or char_zh.startswith('_'):
        continue
    chars.append(char_zh)
    for move_zh in sorted(os.listdir(cdir)):
        mdir = os.path.join(cdir, move_zh)
        if not os.path.isdir(mdir):
            continue
        for scene in sorted(os.listdir(mdir)):
            sdir = os.path.join(mdir, scene)
            meta_path = os.path.join(sdir, '_frames.json')
            if not os.path.isfile(meta_path):
                continue
            meta = json.load(open(meta_path, encoding='utf-8'))
            frames = meta['frames']
            if not frames:
                continue
            scene_meta.setdefault((char_zh, meta.get('move', move_zh), scene), (move_zh, sdir, frames))
            cols = min(COLS, len(frames))
            rows = (len(frames) + cols - 1) // cols
            sheet = Image.new('RGB', (CELL_W * cols, (CELL_H + BAR) * rows), (21, 23, 28))
            draw = ImageDraw.Draw(sheet)
            hp0 = frames[0]['info'].get('p2Hp')
            for i, fr in enumerate(frames):
                r, c = divmod(i, cols)
                x0, y0 = c * CELL_W, r * (CELL_H + BAR)
                info = fr.get('info') or {}
                bits = [f"{move_zh} · 第{fr['frame']}帧"]
                hp = info.get('p2Hp')
                if hp is not None and hp0 is not None and hp < hp0:
                    bits.append(f"HP:{hp}")
                if info.get('hitstopFrames'):
                    bits.append(f"顿帧:{info['hitstopFrames']}")
                draw.rectangle([x0, y0, x0 + CELL_W - 1, y0 + BAR - 1], fill=(32, 35, 42))
                draw.text((x0 + 6, y0 + 3), '  '.join(bits), fill=(243, 241, 236), font=font)
                img = Image.open(os.path.join(sdir, fr['file'])).convert('RGB').resize((CELL_W, CELL_H), Image.LANCZOS)
                sheet.paste(img, (x0, y0 + BAR))
            out_move = os.path.join(out_dir, char_zh, move_zh)
            os.makedirs(out_move, exist_ok=True)
            sheet.save(os.path.join(out_move, f'{scene}.jpg'), quality=90)
            made += 1

# ---------- 2) 每名角色一张 15 招总览（默认距离 + 贴身150px 各挑一张代表帧） ----------
OV_COLS = 6
OV_W = 400
OV_H = 225
OV_BAR = 30
OV_SCENES = ['默认距离', '贴身150px']


def pick_rep(frames):
    """代表帧：优先首次命中（对手掉血）那一帧，未命中则取招式动作中段。"""
    hp0 = frames[0]['info'].get('p2Hp')
    for fr in frames:
        hp = fr['info'].get('p2Hp')
        if hp is not None and hp0 is not None and hp < hp0:
            return fr, True
    atk = [fr for fr in frames if fr['info'].get('p1State') == 'attack']
    pool = atk or frames
    return pool[len(pool) // 2], False


ov_made = 0
for char_zh in chars:
    cdir = os.path.join(root, char_zh)
    entries = []
    for move_zh in os.listdir(cdir):
        mdir = os.path.join(cdir, move_zh)
        if not os.path.isdir(mdir):
            continue
        for scene in OV_SCENES:
            meta_path = os.path.join(mdir, scene, '_frames.json')
            if not os.path.isfile(meta_path):
                continue
            meta = json.load(open(meta_path, encoding='utf-8'))
            frames = meta['frames']
            if not frames:
                continue
            rep, hit = pick_rep(frames)
            entries.append((meta.get('move', ''), SCENE_RANK.get(scene, 99), scene, move_zh, rep, hit, os.path.join(mdir, scene)))
    entries.sort(key=lambda e: (MOVE_RANK.get(e[0], 99), e[1]))
    if not entries:
        continue
    rows = (len(entries) + OV_COLS - 1) // OV_COLS
    sheet = Image.new('RGB', (OV_W * OV_COLS, (OV_H + OV_BAR) * rows), (21, 23, 28))
    draw = ImageDraw.Draw(sheet)
    for i, (code, _sr, scene, move_zh, rep, hit, sdir) in enumerate(entries):
        r, c = divmod(i, OV_COLS)
        x0, y0 = c * OV_W, r * (OV_H + OV_BAR)
        draw.rectangle([x0, y0, x0 + OV_W - 1, y0 + OV_BAR - 1], fill=(32, 35, 42))
        tag = '命中' if hit else '未命中'
        draw.text((x0 + 6, y0 + 5), f"{move_zh} · {scene} · 第{rep['frame']}帧 · {tag}", fill=(243, 241, 236), font=font_big)
        img = Image.open(os.path.join(sdir, rep['file'])).convert('RGB').resize((OV_W, OV_H), Image.LANCZOS)
        sheet.paste(img, (x0, y0 + OV_BAR))
    sheet.save(os.path.join(out_dir, f'总览_{char_zh}_出招.jpg'), quality=90)
    ov_made += 1

print(f'montage moves done -> {out_dir}  per-group sheets={made}  overviews={ov_made}')

# ---------- 3) 每个招式一张：默认距离 + 贴身150px 同帧号左右并排对照 ----------
PAIR_COLS = 4          # 每行 4 组对照（每组 = 左默认 + 右贴身，共 8 格宽）
PAIR_GAP = 8           # 组与组之间的分隔宽
TITLE_H = 38           # 顶部标题条
DUAL_NAME = '默认距离+贴身150px.jpg'
try:
    font_sm = ImageFont.truetype('C:/Windows/Fonts/msyhbd.ttc', 13)
except Exception:
    font_sm = font

dual_made = 0
for char_zh in chars:
    cdir = os.path.join(root, char_zh)
    for move_zh in sorted(os.listdir(cdir)):
        mdir = os.path.join(cdir, move_zh)
        if not os.path.isdir(mdir):
            continue
        metas = {}
        for scene in SCENE_ORDER:
            mp = os.path.join(mdir, scene, '_frames.json')
            if os.path.isfile(mp):
                mm = json.load(open(mp, encoding='utf-8'))
                if mm.get('frames'):
                    metas[scene] = mm['frames']
        if '默认距离' in metas and '贴身150px' in metas:
            sa, sb = '默认距离', '贴身150px'
        else:
            avail = [s for s in SCENE_ORDER if s in metas]
            if len(avail) < 2:
                continue
            sa, sb = avail[0], avail[1]
        fa, fb = metas[sa], metas[sb]
        tagA = '默认' if sa == '默认距离' else sa.replace('跳跃出招_', '')
        tagB = '贴身150px' if sb == '贴身150px' else sb.replace('跳跃出招_', '')
        n = max(len(fa), len(fb))
        groups_row = (n + PAIR_COLS - 1) // PAIR_COLS
        W = PAIR_COLS * (2 * CELL_W) + (PAIR_COLS - 1) * PAIR_GAP
        H = TITLE_H + groups_row * (CELL_H + BAR)
        sheet = Image.new('RGB', (W, H), (21, 23, 28))
        draw = ImageDraw.Draw(sheet)
        draw.rectangle([0, 0, W - 1, TITLE_H - 1], fill=(32, 35, 42))
        draw.text((10, 8), f"{move_zh}  ·  左：{sa}（{len(fa)}帧）　右：{sb}（{len(fb)}帧）  ·  同帧号左右并排对照", fill=(255, 212, 59), font=font_big)
        for i in range(n):
            pr, pc = divmod(i, PAIR_COLS)
            pair_x = pc * (2 * CELL_W + PAIR_GAP)
            y0 = TITLE_H + pr * (CELL_H + BAR)
            for s, (tag, fs, sd) in enumerate(((tagA, fa, os.path.join(mdir, sa)), (tagB, fb, os.path.join(mdir, sb)))):
                x0 = pair_x + s * CELL_W
                draw.rectangle([x0, y0, x0 + CELL_W - 1, y0 + BAR - 1], fill=(38, 42, 52) if s == 0 else (44, 40, 34))
                if i < len(fs):
                    fr = fs[i]
                    info = fr.get('info') or {}
                    bits = [f"{tag} 第{fr['frame']}帧"]
                    hp0 = fs[0]['info'].get('p2Hp')
                    hp = info.get('p2Hp')
                    if hp is not None and hp0 is not None and hp < hp0:
                        bits.append(f"HP:{hp}")
                    if info.get('hitstopFrames'):
                        bits.append(f"顿帧:{info['hitstopFrames']}")
                    txt = '  '.join(bits)
                    fnt = font
                    if draw.textlength(txt, font=font) > CELL_W - 10:
                        fnt = font_sm
                    draw.text((x0 + 5, y0 + 4), txt, fill=(243, 241, 236) if s == 0 else (255, 224, 150), font=fnt)
                    img = Image.open(os.path.join(sd, fr['file'])).convert('RGB').resize((CELL_W, CELL_H), Image.LANCZOS)
                    sheet.paste(img, (x0, y0 + BAR))
                else:
                    draw.rectangle([x0, y0 + BAR, x0 + CELL_W - 1, y0 + BAR + CELL_H - 1], fill=(14, 15, 19))
                    draw.text((x0 + 70, y0 + BAR + CELL_H // 2 - 8), '（本场景已结束）', fill=(110, 115, 125), font=font)
        out_move = os.path.join(out_dir, char_zh, move_zh)
        os.makedirs(out_move, exist_ok=True)
        sheet.save(os.path.join(out_move, f'{sa}+{sb}.jpg'), quality=90)
        dual_made += 1

print(f'dual-scene sheets={dual_made}')

# ---------- 4/5) 两张表：普通技能 vs EX 技能；轻重技 & 蹲技 同帧号左右并排对照 ----------
PAIR_DIR = '_技能与EX对照'
NORMAL_DIR = '_轻重与蹲技对照'
SKILL_PAIRS = [('SP1', 'SP1_EX', '技能1', 'EX技能1'), ('SP2', 'SP2_EX', '技能2', 'EX技能2'), ('SP3', 'SP3_EX', '技能3', 'EX技能3')]
NORMAL_PAIRS = [('LP', 'HP', '轻拳', '重拳'), ('LK', 'HK', '轻脚', '重脚'), ('2LP', '2HK', '蹲轻拳', '蹲重脚')]


def make_pair(char_zh, left_code, right_code, ltag, rtag, scene, subdir):
    """左 = left_code（ltag），右 = right_code（rtag），同帧号并排；返回是否生成。"""
    ma = scene_meta.get((char_zh, left_code, scene))
    mb = scene_meta.get((char_zh, right_code, scene))
    if not ma or not mb:
        return False
    l_zh, sa_dir, fa = ma
    r_zh, sb_dir, fb = mb
    n = max(len(fa), len(fb))
    groups_row = (n + PAIR_COLS - 1) // PAIR_COLS
    W = PAIR_COLS * (2 * CELL_W) + (PAIR_COLS - 1) * PAIR_GAP
    H = TITLE_H + groups_row * (CELL_H + BAR)
    sheet = Image.new('RGB', (W, H), (21, 23, 28))
    draw = ImageDraw.Draw(sheet)
    draw.rectangle([0, 0, W - 1, TITLE_H - 1], fill=(32, 42, 66))
    draw.text((10, 8), f"{l_zh}（左，{len(fa)}帧）  vs  {r_zh}（右，{len(fb)}帧）  ·  {scene}  ·  同帧号左右并排对照", fill=(255, 212, 59), font=font_big)
    for i in range(n):
        pr, pc = divmod(i, PAIR_COLS)
        pair_x = pc * (2 * CELL_W + PAIR_GAP)
        y0 = TITLE_H + pr * (CELL_H + BAR)
        for s, (stag, fs, sd) in enumerate(((ltag, fa, sa_dir), (rtag, fb, sb_dir))):
            x0 = pair_x + s * CELL_W
            draw.rectangle([x0, y0, x0 + CELL_W - 1, y0 + BAR - 1], fill=(38, 42, 52) if s == 0 else (58, 44, 36))
            if i < len(fs):
                fr = fs[i]
                info = fr.get('info') or {}
                bits = [f"{stag} 第{fr['frame']}帧"]
                hp0 = fs[0]['info'].get('p2Hp')
                hp = info.get('p2Hp')
                if hp is not None and hp0 is not None and hp < hp0:
                    bits.append(f"HP:{hp}")
                if info.get('hitstopFrames'):
                    bits.append(f"顿帧:{info['hitstopFrames']}")
                txt = '  '.join(bits)
                fnt = font
                if draw.textlength(txt, font=font) > CELL_W - 10:
                    fnt = font_sm
                draw.text((x0 + 5, y0 + 4), txt, fill=(243, 241, 236) if s == 0 else (255, 224, 150), font=fnt)
                img = Image.open(os.path.join(sd, fr['file'])).convert('RGB').resize((CELL_W, CELL_H), Image.LANCZOS)
                sheet.paste(img, (x0, y0 + BAR))
            else:
                draw.rectangle([x0, y0 + BAR, x0 + CELL_W - 1, y0 + BAR + CELL_H - 1], fill=(14, 15, 19))
                draw.text((x0 + 70, y0 + BAR + CELL_H // 2 - 8), '（本场景已结束）', fill=(110, 115, 125), font=font)
    out_dir2 = os.path.join(out_dir, char_zh, subdir)
    os.makedirs(out_dir2, exist_ok=True)
    sheet.save(os.path.join(out_dir2, f'{l_zh}+{r_zh}_{scene}.jpg'), quality=90)
    return True


pair_made = 0
for char_zh in chars:
    for lc, rc, lt, rt in SKILL_PAIRS:
        for scene in OV_SCENES:
            if make_pair(char_zh, lc, rc, lt, rt, scene, PAIR_DIR):
                pair_made += 1
print(f'skill-vs-EX sheets={pair_made}')

normal_made = 0
for char_zh in chars:
    for lc, rc, lt, rt in NORMAL_PAIRS:
        for scene in OV_SCENES:
            if make_pair(char_zh, lc, rc, lt, rt, scene, NORMAL_DIR):
                normal_made += 1
print(f'normal light/heavy & crouch sheets={normal_made}')