"""把逐帧截图与总览拼图按「招式」重新归类（硬链接，不复制数据、不改动原目录）。
目录结构：
  <qa>/按招式分类/
    SP1_烈焰波动弹/
      默认距离_第1页.jpg        (该招式的各场景总览拼图)
      默认距离/                 (该场景的逐帧原图 frame_00.jpg... 与 _frames.json)
    ...
用法：python tools/qa/group_by_move.py "qa-review/全帧截图_最新"
"""
import json
import os
import shutil
import sys

qa = os.path.abspath(sys.argv[1])
out = os.path.join(qa, '按招式分类')
summary = json.load(open(os.path.join(qa, '_summary.json'), encoding='utf-8'))
summary = [r for r in summary if not r.get('error')]

names = {
    'LP': '轻拳', 'HP': '重拳', 'LK': '轻脚', 'HK': '重脚', '2LP': '蹲轻拳', '2HK': '蹲重脚',
    'JHP': '跳跃重拳', 'THROW': '背负炎投', 'SP1': '烈焰波动弹', 'SP1_EX': 'EX爆炎巨波',
    'SP2': '炽炎升龙拳', 'SP2_EX': 'EX龙炎冲天', 'SP3': '爆炎突进肘', 'SP3_EX': 'EX流星爆炎击',
    'SUPER': '烈焰崩天拳',
}
order = list(names.keys())


def mkey(name):
    base = name.split(' ')[0]
    return order.index(base) if base in order else 999


def link(src, dst):
    try:
        if os.path.exists(dst) and os.path.samefile(src, dst):
            return
    except OSError:
        pass
    try:
        os.link(src, dst)
        return
    except OSError:
        pass
    try:
        if os.path.exists(dst):
            os.remove(dst)
    except OSError:
        pass
    try:
        os.link(src, dst)
    except OSError:
        try:
            shutil.copy2(src, dst)
        except OSError:
            pass


os.makedirs(out, exist_ok=True)

move_dirs = {}
for r in summary:
    mv = r['move']
    cn = names.get(mv, '')
    if mv.endswith('_EX') and cn.startswith('EX'):
        cn = cn[2:]
    mv_name = f"{mv}_{cn}".rstrip('_')
    md = os.path.join(out, mv_name)
    os.makedirs(md, exist_ok=True)
    move_dirs.setdefault(mv, mv_name)

    sd = os.path.join(md, r['folder'])
    os.makedirs(sd, exist_ok=True)
    src_dir = os.path.join(qa, r['folder'], mv)
    for fn in sorted(os.listdir(src_dir)):
        if fn.startswith('frame_') and fn.lower().endswith(('.jpg', '.png')) or fn == '_frames.json':
            link(os.path.join(src_dir, fn), os.path.join(sd, fn))

# 总览拼图按「<场景>_<招式>_第N页.jpg」匹配，改名成「<场景>_第N页.jpg」放到招式根目录
mont_src = os.path.join(qa, '_总览拼图')
mont_cnt = 0
if os.path.isdir(mont_src):
    known_folders = sorted({r['folder'] for r in summary}, key=lambda x: -len(x))
    for fn in sorted(os.listdir(mont_src)):
        if not fn.lower().endswith('.jpg'):
            continue
        matched = False
        for mv in sorted(names.keys(), key=lambda x: -len(x)):
            for fd in known_folders:
                prefix = f"{fd}_{mv}"
                if fn == prefix + '.jpg' or (fn.startswith(prefix + '_') and fn[len(prefix) + 1:-4].startswith('第')):
                    rest = fn[len(prefix):]
                    dst = os.path.join(out, move_dirs.get(mv, mv), fd + rest)
                    link(os.path.join(mont_src, fn), dst)
                    mont_cnt += 1
                    matched = True
                    break
            if matched:
                break

# 按目录顺序重排说明
readme = [
    '按招式分类目录说明',
    '',
    '每个招式一个文件夹，里面：',
    '  1. 直接散放的 JPG：这一招在各个场景下的总览拼图（每张 24 格，标了帧号/对手HP/顿帧）。',
    '  2. 同名场景子文件夹：这一招在这个场景下的逐帧原图 frame_00.jpg ... 和 _frames.json（每帧数值记录）。',
    '',
    '注意：所有文件都是原目录（默认距离/、贴身150px/ 等）的硬链接，不占用额外磁盘空间；',
    '删改这里的链接不会影响原目录原图，反之亦然。源文件移动/改名会让另一处路径失效。',
    '',
    '招式代码对照：' + '、'.join(f"{k}={v}" for k, v in names.items()),
]
with open(os.path.join(out, '说明.txt'), 'w', encoding='utf-8') as f:
    f.write('\n'.join(readme))

moves_with = sorted(move_dirs.keys(), key=mkey)
print('招式文件夹数:', len(move_dirs), '链接的总览拼图数:', mont_cnt)
for mv in moves_with:
    d = os.path.join(out, move_dirs[mv])
    monts = [x for x in os.listdir(d) if x.endswith('.jpg')]
    subs = [x for x in os.listdir(d) if os.path.isdir(os.path.join(d, x))]
    frames = sum(len([f for f in os.listdir(os.path.join(d, s)) if f.startswith('frame_')]) for s in subs)
    print(f"  {move_dirs[mv]}: 拼图{len(monts)}张, 场景{subs}, 原图共{frames}张")
