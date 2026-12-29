"""根据截图根目录的 _summary.json / _frames.json 生成逐帧浏览.html 和 说明.md。
用法：python tools/qa/build_viewer.py "qa-review/全帧截图_最新"
"""
import json
import os
import sys

qa = sys.argv[1]
out_name = sys.argv[2] if len(sys.argv) > 2 else '炎刃全动作逐帧'
summary = json.load(open(os.path.join(qa, '_summary.json'), encoding='utf-8'))

order = {m: i for i, m in enumerate(['LP', 'HP', 'LK', 'HK', '2LP', '2HK', 'JHP', 'THROW', 'SP1', 'SP1_EX', 'SP2', 'SP2_EX', 'SP3', 'SP3_EX', 'SUPER'])}
folder_order = ['默认距离', '贴身150px', '贴身60px', '贴身90px', '跳跃出招_距60px', '跳跃出招_距150px']


def fkey(name):
    return folder_order.index(name) if name in folder_order else 99


summary = [r for r in summary if not r.get('error')]
summary.sort(key=lambda r: (fkey(r['folder']), order.get(r['move'], 99)))

names = {'LP': '轻拳', 'HP': '重拳', 'LK': '轻脚', 'HK': '重脚', '2LP': '蹲轻拳', '2HK': '蹲重脚', 'JHP': '跳跃重拳',
         'THROW': '背负炎投', 'SP1': '烈焰波动弹', 'SP1_EX': 'EX爆炎巨波', 'SP2': '炽炎升龙拳', 'SP2_EX': 'EX龙炎冲天',
         'SP3': '爆炎突进肘', 'SP3_EX': 'EX流星爆炎击', 'SUPER': '烈焰崩天拳'}

cats = [
    ('拳脚普通技', ['LP', 'HP', 'LK', 'HK', '2LP', '2HK']),
    ('跳跃与投技', ['JHP', 'THROW']),
    ('必杀技', ['SP1', 'SP1_EX', 'SP2', 'SP2_EX', 'SP3', 'SP3_EX']),
    ('超必杀', ['SUPER']),
]

moves = []
for label, mlist in cats:
    items = []
    for mv in mlist:
        recs = [r for r in summary if r['move'] == mv]
        if not recs:
            continue
        items.append({'move': mv, 'label': f"{mv} {names.get(mv, mv)}", 'scenes': [{'folder': r['folder'], 'endFrame': r['endFrame']} for r in recs]})
    if items:
        moves.append({'label': label, 'items': items})

groups = []
for r in summary:
    m = json.load(open(os.path.join(qa, r['folder'], r['move'], '_frames.json'), encoding='utf-8'))
    hp_vals = [f['info']['p2Hp'] for f in m['frames'] if f['info'].get('p2Hp') is not None]
    hp0 = m['frames'][0]['info']['p2Hp']
    min_hp = min(hp_vals) if hp_vals else hp0
    groups.append({
        'label': f"{r['folder']} / {r['move']} {names.get(r['move'], r['move'])}" + (f"（命中，对手剩余 {min_hp} HP）" if min_hp < hp0 else '（未命中）'),
        'folder': r['folder'], 'move': r['move'], 'air': bool(r.get('air')),
        'endFrame': r['endFrame'], 'minHp': min_hp, 'hp0': hp0,
        'frames': [{'f': fr['frame'], 'src': f"{r['folder']}/{r['move']}/{fr['file']}", 'st': fr['info']['p1StateFrame'], 'state': fr['info']['p1State'], 'hp': fr['info']['p2Hp'], 'hs': fr['info'].get('hitstopFrames') or 0} for fr in m['frames']],
    })

total = sum(len(g['frames']) for g in groups)
pages = sum((len(g['frames']) + 23) // 24 for g in groups)
ext = os.path.splitext(groups[0]['frames'][0]['src'])[1] if groups else '.jpg'

TPL = r'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>__TITLE__</title>
<style>
body{margin:0;height:100vh;overflow:hidden;background:#14161b;color:#eee;font:14px/1.5 system-ui,"Microsoft YaHei",sans-serif;display:flex;flex-direction:column}
header{flex:none;padding:8px 16px;background:#1d2028;border-bottom:1px solid #333;display:flex;flex-direction:column;gap:6px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
select,button{font:inherit}
select,button{background:#2b303b;color:#eee;border:1px solid #4a5060;border-radius:5px;padding:4px 10px;cursor:pointer}
button.on{background:#e8590c;border-color:#e8590c}
#main{flex:1;min-height:0;padding:8px 16px;display:flex;flex-direction:column}
.stage{flex:none;display:flex;gap:14px;align-items:flex-start}
img.view{max-width:76vw;max-height:calc(100vh - 250px);width:auto;height:auto;background:#000;border:1px solid #444}
.meta{min-width:220px;font-size:13px;color:#cfd4dc}.meta b{color:#ffd43b;font-size:18px}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 8px;flex:none}
.tabs button{padding:3px 9px;font-size:13px}
.grid{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;align-content:start;padding-right:4px}
.cell{background:#1d2028;border:1px solid #333;border-radius:4px;padding:4px;cursor:pointer}
.cell.cur{border-color:#e8590c;box-shadow:0 0 0 1px #e8590c}
.cell img{width:100%;display:block}
.cell div{font-size:11px;color:#bbb;padding-top:3px}
.dim{color:#9aa2b1;font-size:13px}
</style></head><body>
<header>
 <div class="row">
  <b style="font-size:16px">__TITLE__</b>
  <span class="dim">共 __NG__ 组 / __NT__ 张</span>
  <button data-cat="" class="catbtn on">全部</button>
  <button data-cat="0" class="catbtn">拳脚普通技</button>
  <button data-cat="1" class="catbtn">跳跃与投技</button>
  <button data-cat="2" class="catbtn">必杀技</button>
  <button data-cat="3" class="catbtn">超必杀</button>
 </div>
 <div class="row">
  <label>招式 <select id="moveSel"></select></label>
  <label>场景 <select id="sceneSel"></select></label>
  <button id="prev">← 上一帧</button><button id="play">播放</button><button id="next">下一帧 →</button>
  <select id="speed"><option value="16.67">60fps 原速</option><option value="50">20fps</option><option value="100">10fps 慢放</option><option value="200">5fps 极慢</option></select>
  <span id="count"></span>
 </div>
</header>
<div id="main">
 <div class="stage">
  <img id="view" class="view" alt="">
  <div class="meta" id="meta"></div>
 </div>
 <div class="tabs" id="sceneTabs"></div>
 <div class="grid" id="grid"></div>
</div>
<script>
const MOVES = __MOVES__;
const GROUPS = __GROUPS__;
const NAMEMAP = {};
MOVES.forEach(c => c.items.forEach(it => { NAMEMAP[it.move] = it; }));
const GMAP = {};
GROUPS.forEach((g, i) => { GMAP[g.move + '|' + g.folder] = i; });
let gi = 0, fi = 0, timer = null;
const $ = (id) => document.getElementById(id);

function defaultScene(mv) {
  const it = NAMEMAP[mv]; if (!it) return null;
  const pref = it.scenes.find(s => s.folder === '默认距离') || it.scenes[0];
  return pref.folder;
}
function applyHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const mv = h.get('move');
  if (mv && NAMEMAP[mv]) {
    const fd = h.get('folder') || defaultScene(mv);
    const k = GMAP[mv + '|' + fd];
    if (k !== undefined) { gi = k; fi = Number(h.get('f') || 0); }
  }
}
applyHash();

let curCat = '';
function fillMoveSel() {
  const sel = $('moveSel'); sel.innerHTML = '';
  MOVES.forEach((cat, ci) => {
    if (curCat !== '' && Number(curCat) !== ci) return;
    const og = document.createElement('optgroup'); og.label = cat.label;
    cat.items.forEach(it => { const o = document.createElement('option'); o.value = it.move; o.textContent = `${it.move} · ${it.label.split(' ').slice(1).join(' ')}`; og.appendChild(o); });
    sel.appendChild(og);
  });
  const curMove = GROUPS[gi].move;
  sel.value = NAMEMAP[curMove] && (curCat === '' || curCat === String(catIndexOf(curMove))) ? curMove : sel.options[0].value;
}
function catIndexOf(mv) {
  for (let i = 0; i < MOVES.length; i++) if (MOVES[i].items.some(it => it.move === mv)) return i;
  return 0;
}
function fillSceneSel(preferFolder) {
  const mv = $('moveSel').value;
  const it = NAMEMAP[mv];
  const sel = $('sceneSel'); sel.innerHTML = '';
  it.scenes.forEach(s => {
    const gi2 = GMAP[mv + '|' + s.folder];
    const g = GROUPS[gi2];
    const hitTxt = g.minHp < g.hp0 ? `命中，最低HP ${g.minHp}` : '未命中';
    const o = document.createElement('option'); o.value = s.folder; o.textContent = `${s.folder} · 0~${s.endFrame}帧（${hitTxt}）`; sel.appendChild(o);
  });
  const want = preferFolder && it.scenes.some(s => s.folder === preferFolder) ? preferFolder : defaultScene(mv);
  sel.value = want;
  fillSceneTabs();
}
function fillSceneTabs() {
  const it = NAMEMAP[$('moveSel').value];
  const box = $('sceneTabs'); box.innerHTML = '';
  it.scenes.forEach(s => {
    const b = document.createElement('button'); b.textContent = s.folder;
    if (s.folder === $('sceneSel').value) b.className = 'on';
    b.onclick = () => { $('sceneSel').value = s.folder; gi = GMAP[$('moveSel').value + '|' + s.folder]; fi = 0; sync(); };
    box.appendChild(b);
  });
}
function selectGroup(idx, keepFi) {
  gi = idx; if (!keepFi) fi = 0;
  const g = GROUPS[gi];
  const ci = String(catIndexOf(g.move));
  if (curCat !== '' && curCat !== ci) { curCat = ''; markCatBtns(); }
  fillMoveSel(); $('moveSel').value = g.move;
  fillSceneSel(g.folder);
  sync();
}
function markCatBtns() { document.querySelectorAll('.catbtn').forEach(b => b.classList.toggle('on', b.dataset.cat === curCat)); }

function buildGrid() {
  const grid = $('grid'); grid.innerHTML = '';
  GROUPS[gi].frames.forEach((fr, i) => {
    const c = document.createElement('div'); c.className = 'cell' + (i === fi ? ' cur' : '');
    c.innerHTML = `<img loading="lazy" src="${fr.src}"><div>第 ${fr.f} 帧 · 招内 ${fr.st} · HP ${fr.hp}</div>`;
    c.onclick = () => { fi = i; show(); };
    grid.appendChild(c);
  });
}
function show() {
  const g = GROUPS[gi], fr = g.frames[fi];
  $('view').src = fr.src;
  $('count').textContent = `第 ${fi+1} / ${g.frames.length} 张`;
  $('meta').innerHTML = `<div>分类：${MOVES[catIndexOf(g.move)].label}</div><div>招式：${g.move}</div><div>场景：${g.folder}</div><div>文件名：frame_${String(fr.f).padStart(2,'0')}__EXT__</div><div>当前帧：<b>${fr.f}</b></div><div>招式内部帧：${fr.st}</div><div>角色状态：${fr.state}</div><div>对手 HP：${fr.hp}</div><div>顿帧剩余：${fr.hs}</div><div style="margin-top:8px">键盘 ← / → 逐帧移动，空格播放/暂停</div>`;
  document.querySelectorAll('.cell').forEach((el, i) => el.classList.toggle('cur', i === fi));
  const grid = $('grid');
  const cur = grid.children[fi];
  if (cur) {
    if (cur.offsetTop < grid.scrollTop) grid.scrollTop = cur.offsetTop - 4;
    else if (cur.offsetTop + cur.offsetHeight > grid.scrollTop + grid.clientHeight) grid.scrollTop = cur.offsetTop + cur.offsetHeight - grid.clientHeight + 4;
  }
  history.replaceState(null, '', `#move=${encodeURIComponent(g.move)}&folder=${encodeURIComponent(g.folder)}&f=${fr.f}`);
}
function sync() { buildGrid(); show(); }
function togglePlay() {
  if (timer) { clearInterval(timer); timer = null; $('play').textContent = '播放'; $('play').classList.remove('on'); return; }
  $('play').textContent = '暂停'; $('play').classList.add('on');
  timer = setInterval(() => { const n = GROUPS[gi].frames.length; fi = (fi + 1) % n; show(); }, Number($('speed').value));
}
document.querySelectorAll('button').forEach(b => b.addEventListener('click', () => b.blur()));
document.querySelectorAll('.catbtn').forEach(b => b.onclick = () => { curCat = b.dataset.cat; markCatBtns(); fillMoveSel(); fillSceneSel(); gi = GMAP[$('moveSel').value + '|' + $('sceneSel').value]; fi = 0; sync(); });
$('moveSel').onchange = () => { gi = GMAP[$('moveSel').value + '|' + $('sceneSel').value]; if (gi === undefined) { fillSceneSel(); gi = GMAP[$('moveSel').value + '|' + $('sceneSel').value]; } fi = 0; fillSceneTabs(); sync(); $('moveSel').blur(); };
$('sceneSel').onchange = () => { gi = GMAP[$('moveSel').value + '|' + $('sceneSel').value]; fi = 0; fillSceneTabs(); sync(); $('sceneSel').blur(); };
$('prev').onclick = () => { fi = (fi - 1 + GROUPS[gi].frames.length) % GROUPS[gi].frames.length; show(); };
$('next').onclick = () => { fi = (fi + 1) % GROUPS[gi].frames.length; show(); };
$('play').onclick = togglePlay;
$('speed').onchange = () => { if (timer) { togglePlay(); togglePlay(); } };
window.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); $('prev').click(); } if (e.key === 'ArrowRight') { e.preventDefault(); $('next').click(); } if (e.key === ' ') { e.preventDefault(); if (!e.repeat) togglePlay(); } });
window.addEventListener('hashchange', () => { applyHash(); selectGroup(gi, true); });
fillMoveSel(); fillSceneSel(GROUPS[gi].folder); gi = GMAP[$('moveSel').value + '|' + $('sceneSel').value]; sync();
</script></body></html>'''

html = (TPL.replace('__TITLE__', out_name)
        .replace('__NG__', str(len(groups)))
        .replace('__NT__', str(total))
        .replace('__MOVES__', json.dumps(moves, ensure_ascii=False))
        .replace('__GROUPS__', json.dumps(groups, ensure_ascii=False))
        .replace('__EXT__', ext))

with open(os.path.join(qa, '逐帧浏览.html'), 'w', encoding='utf-8') as f:
    f.write(html)

errs = [e for r in json.load(open(os.path.join(qa, '_summary.json'), encoding='utf-8')) for e in (r.get('errors') or [])]
lines = [
    '# 炎刃全动作逐帧截图说明', '',
    f'- 共 **{len(groups)} 组、{total} 张**原图（JPEG 质量 95，1280×720），控制台报错 {len(errs)} 条。',
    '- 每组从 `frame_00' + ext + '`（刚出招的瞬间）连续截到角色回到站立 `idle` 且火球/火浪/消散余波结束后再加 10 帧。',
    '- `frame_NN` 的编号与浏览器 QA 参数 `frame=NN` 一一对应。',
    '- 截图任务参数见 `tools/qa/jobs-all-32.json`，重跑命令见本文末尾。', '',
    '## 逐帧浏览页（按招式分类）', '',
    '- 顶部按钮可按大类过滤：拳脚普通技 / 跳跃与投技 / 必杀技 / 超必杀。',
    '- 「招式」下拉按上述四类分组列出全部招式；「场景」下拉只显示这一招实际录过的场景（也支持下方的场景快捷按钮切换）。',
    '- 地址栏会带上 `#move=SP1&folder=默认距离&f=24`，收藏或分享即可直达某一招某一场景的某一帧。', '',
    '## 目录结构', '',
    '- `默认距离/`：炎刃 x=610、对手岚 x=1070（相距约 460px），15 个招式全录（远程距离下升龙/突进/投技打空，能看完整招式动作与飞行道具全过程）。',
    '- `贴身150px/`：两人中心相距 150px（`gap=150`），15 个招式全录（升龙、突进、重脚、超必杀等大部分招式命中）。',
    '- `贴身60px/`：投技（THROW）与跳跃重拳（JHP）在 60px 的完整过程。',
    '- `贴身90px/`：蹲轻拳（2LP）距离 90px 命中的全过程。',
    '- `跳跃出招_距60px/`、`跳跃出招_距150px/`：跳跃重拳（JHP）真实起跳滞空后的完整过程（含空中命中、下落、落地硬直），使用 QA 专用参数 `air=1`。',
    f'- `_总览拼图/`：把每组逐帧图按 24 格一页拼好的总览图（共 {pages} 页，标注帧号、对手 HP 和顿帧），适合一眼扫完。',
    '- `逐帧浏览.html`：本地离线播放器，浏览器直接打开即可 60fps 原速 / 慢放 / 键盘 ← → 逐帧查看。', '',
    '## 在浏览器里实时打开某一帧', '',
    '先启动本地服务：`node server.mjs`（默认 http://127.0.0.1:4173/）。注意 URL 里**只能有一个问号**：', '```',
    'http://127.0.0.1:4173/?qa=1&move=SP2&frame=13',
    'http://127.0.0.1:4173/?qa=1&move=SP2&frame=13&gap=150',
    'http://127.0.0.1:4173/?qa=1&move=JHP&frame=12&air=1&gap=60',
    '```', '',
    f'也可以在服务模式下用 http://127.0.0.1:4173/qa-review/ 加本目录名访问 `逐帧浏览.html`。', '',
    '## 招式代码对照', '',
    'LP 轻拳、HP 重拳、LK 轻脚、HK 重脚、2LP 蹲轻拳、2HK 蹲重脚、JHP 跳跃重拳、THROW 背负炎投（投技）、SP1 烈焰波动弹、SP1_EX EX 爆炎巨波、SP2 炽炎升龙拳、SP2_EX EX 龙炎冲天、SP3 爆炎突进肘、SP3_EX EX 流星爆炎击、SUPER 烈焰崩天拳（超必杀）。', '',
    '## 重跑命令（在项目根目录执行，先启动 server.mjs）', '', '```bash',
    'node tools/qa/capture-all-frames.mjs "qa-review/<输出目录>" tools/qa/jobs-all-32.json 6',
    'python tools/qa/montage_dir.py "qa-review/<输出目录>"',
    'python tools/qa/build_viewer.py "qa-review/<输出目录>"',
    '```', '',
]
with open(os.path.join(qa, '说明.md'), 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines))

print('OK', len(groups), total, 'pages=', pages, 'errors=', len(errs))
