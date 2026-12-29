"""只重截指定招式（如 SP1 或 SP1,SP1_EX），安全合并回最新截图目录并刷新全部派生视图。
不覆盖其它招式的 _summary.json 记录；对同名文件直接覆盖写入（不预删），避开 Windows 文件删除挂起锁。
用法：python tools/qa/recapture-move.py SP1
"""
import json
import os
import shutil
import subprocess
import sys

PROJ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
qa_dir = sys.argv[2] if len(sys.argv) > 2 else os.path.join(PROJ, 'qa-review', '全帧截图_最新')
moves = sys.argv[1].split(',')
qa_dir = os.path.abspath(qa_dir)

jobs_all = json.load(open(os.path.join(PROJ, 'tools', 'qa', 'jobs-all-32.json'), encoding='utf-8'))
jobs = [j for j in jobs_all if j['move'] in moves]
missing = set(moves) - {j['move'] for j in jobs}
if missing:
    raise SystemExit(f'jobs-all-32.json 里找不到招式: {missing}')

staging = os.path.join(os.path.dirname(qa_dir), '_staging_' + '_'.join(moves))
if os.path.exists(staging):
    shutil.rmtree(staging, ignore_errors=True)
os.makedirs(staging, exist_ok=True)
jf = os.path.join(staging, 'jobs.json')
json.dump(jobs, open(jf, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

env = os.environ.copy()
env['PYTHONIOENCODING'] = 'utf-8'
print(f'开始截图 {len(jobs)} 组 -> {staging}')
subprocess.run(['node', os.path.join(PROJ, 'tools', 'qa', 'capture-all-frames.mjs'), staging, jf, str(min(4, len(jobs)))], check=True)

s_new = json.load(open(os.path.join(staging, '_summary.json'), encoding='utf-8'))
bad_run = [r for r in s_new if r.get('error') or r.get('errors')]
if len(s_new) != len(jobs) or bad_run:
    raise SystemExit(f'截图存在失败或控制台报错，未合并！staging 保留在 {staging}；详情: {bad_run}')

for r in s_new:
    f, m = r['folder'], r['move']
    src_d = os.path.join(staging, f, m)
    dst_d = os.path.join(qa_dir, f, m)
    os.makedirs(dst_d, exist_ok=True)
    meta = json.load(open(os.path.join(src_d, '_frames.json'), encoding='utf-8'))
    used = set()
    renamed = []
    for fr in meta['frames']:
        old_fn = fr['file']
        new_fn = old_fn
        ok = False
        try:
            shutil.copyfile(os.path.join(src_d, old_fn), os.path.join(dst_d, old_fn))
            ok = os.path.getsize(os.path.join(dst_d, old_fn)) == os.path.getsize(os.path.join(src_d, old_fn))
        except OSError:
            ok = False
        if not ok:
            base, ext = os.path.splitext(old_fn)
            cand = f'{base}b{ext}'
            k = 2
            while os.path.exists(os.path.join(dst_d, cand)) and cand in used:
                cand = f'{base}b{k}{ext}'
                k += 1
            shutil.copyfile(os.path.join(src_d, old_fn), os.path.join(dst_d, cand))
            new_fn = cand
            fr['file'] = new_fn
            renamed.append((old_fn, new_fn))
        used.add(new_fn)
    # 清理已不被引用的旧 frame 文件（含上轮遗留的 b 后缀文件；锁住的忽略）
    for fn in list(os.listdir(dst_d)):
        if fn.startswith('frame_') and fn.lower().endswith(('.jpg', '.png')) and fn not in used:
            try:
                os.remove(os.path.join(dst_d, fn))
            except OSError:
                pass
    json.dump(meta, open(os.path.join(dst_d, '_frames.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    # 汇总打印命中情况
    hp0 = meta['frames'][0]['info']['p2Hp']
    hits = [(fr['frame'], fr['info']['p2Hp']) for fr in meta['frames'] if fr['info']['p2Hp'] < hp0]
    print(f"{f}/{m}: endFrame={r['endFrame']} 张数={r['count']} 首次扣血={hits[0] if hits else '未命中'} 改名={renamed or '无'}")

s_path = os.path.join(qa_dir, '_summary.json')
s_old = json.load(open(s_path, encoding='utf-8'))
keys = {(r['folder'], r['move']) for r in s_new}
merged = [r for r in s_old if (r['folder'], r['move']) not in keys] + s_new
json.dump(merged, open(s_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

subprocess.run([sys.executable, os.path.join(PROJ, 'tools', 'qa', 'montage_dir.py'), qa_dir], check=True, stdout=subprocess.DEVNULL)
subprocess.run([sys.executable, os.path.join(PROJ, 'tools', 'qa', 'group_by_move.py'), qa_dir], check=True, stdout=subprocess.DEVNULL)
subprocess.run([sys.executable, os.path.join(PROJ, 'tools', 'qa', 'build_viewer.py'), qa_dir, '炎刃全动作逐帧（2026-12-28 最新）'], check=True)
subprocess.run([sys.executable, os.path.join(PROJ, 'tools', 'qa', 'make_front.py')], check=True)

shutil.rmtree(staging, ignore_errors=True)
print('完成：已合并并刷新 总览拼图 / 按招式分类 / 逐帧浏览.html / 前段放大 拼图')
