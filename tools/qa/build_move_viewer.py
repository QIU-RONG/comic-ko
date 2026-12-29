"""根据「攻击状态截图」目录生成 逐帧浏览.html 与 说明.md（支持多角色）。
目录结构：<root>/<角色中文>/<招式目录名>/<场景>/frame_XX.jpg + _frames.json
用法：python tools/qa/build_move_viewer.py "qa-review/攻击状态截图"

浏览页特点（与 build_states_viewer.py 同一套固定视口规范）：
- 整页视口固定（100vh overflow hidden），主图框固定 16:9，切帧/播放不滚页面；
- 顶部可切换角色（岚 / 铁岳 / 夜鸦），按大类（拳脚普通技 / 跳跃与投技 / 必杀技 / 超必杀）过滤；
- 支持单帧模式（招式 + 场景 + 逐帧播放）与「合并图」模式（M 键，看 _总览拼图 下的整张合成大图，
  含 15 招总览、每招 默认距离+贴身150px 对照、技能 vs EX 对照、轻重与蹲技对照、单场景整图）；
- 地址栏 hash：#mode=single&char=vexa&move=SP1&scene=默认距离&f=12 / #mode=sheet&char=vexa&move=SP1&scene=默认距离
  / #mode=sheet&char=vexa&move=SP1&dual=1 / #mode=sheet&char=vexa&move=SP1&pair=默认距离
  move 可写招式代码（SP1）或中文目录名（技能1·疾风月牙刃）；省略 char 时默认岚（vexa）。
"""
import json
import os
import sys
import urllib.parse

root = os.path.abspath(sys.argv[1])
CATS = [
    ('拳脚普通技', ['LP', 'HP', 'LK', 'HK', '2LP', '2HK']),
    ('跳跃与投技', ['JHP', 'THROW']),
    ('必杀技', ['SP1', 'SP1_EX', 'SP2', 'SP2_EX', 'SP3', 'SP3_EX']),
    ('超必杀', ['SUPER']),
]
MOVE_ORDER = [m for _c, ms in CATS for m in ms]
MOVE_CAT = {m: ci for ci, (_c, ms) in enumerate(CATS) for m in ms}
SCENE_ORDER = ['默认距离', '贴身150px', '贴身60px', '贴身90px', '跳跃出招_距150px', '跳跃出招_距60px']
ORDER_C = ['vexa', 'titan', 'kage', 'blaze']
PAIR_DIRS = ['_技能与EX对照', '_轻重与蹲技对照']   # 文件名 <左目录名>+<右目录名>_<场景>.jpg，同帧号左A右B

CHARS = []
MOVES_BY = {}    # cid -> [{code, zh, name, catIdx, cat}]
GROUPS = []
SHEETS = {}      # "cid|code|scene" -> 相对路径
OVERVIEWS = {}   # cid -> 相对路径

for char_zh in sorted(os.listdir(root)):
    cdir = os.path.join(root, char_zh)
    if not os.path.isdir(cdir) or char_zh.startswith('_'):
        continue
    groups_c = []
    moves_c = {}
    for move_zh in sorted(os.listdir(cdir)):
        mdir = os.path.join(cdir, move_zh)
        if not os.path.isdir(mdir):
            continue
        for scene in sorted(os.listdir(mdir)):
            sdir = os.path.join(mdir, scene)
            meta_path = os.path.join(sdir, '_frames.json')
            if not os.path.isfile(meta_path):
                continue
            m = json.load(open(meta_path, encoding='utf-8'))
            frames = []
            for fr in m['frames']:
                info = fr.get('info') or {}
                frames.append({
                    'f': fr['frame'],
                    'src': f"{char_zh}/{move_zh}/{scene}/{fr['file']}",
                    'st': info.get('p1StateFrame'),
                    'state': info.get('p1State'),
                    'hp': info.get('p2Hp'),
                    'hs': info.get('hitstopFrames') or 0,
                })
            if not frames:
                continue
            code = m.get('move', move_zh)
            hp0 = frames[0].get('hp')
            hp_vals = [f['hp'] for f in frames if f.get('hp') is not None]
            min_hp = min(hp_vals) if hp_vals else hp0
            hit = (hp0 is not None and min_hp is not None and min_hp < hp0)
            groups_c.append({
                'key': f"{m.get('charId', char_zh)}|{code}|{scene}",
                'move': code, 'moveZh': move_zh, 'moveName': m.get('moveName', move_zh),
                'scene': scene, 'cat': MOVE_CAT.get(code, 0),
                'hp0': hp0, 'minHp': min_hp, 'hit': hit, 'endFrame': m.get('endFrame'),
                'frames': frames,
            })
            if code not in moves_c:
                moves_c[code] = {'code': code, 'zh': move_zh, 'name': m.get('moveName', move_zh),
                                 'catIdx': MOVE_CAT.get(code, 0), 'cat': CATS[MOVE_CAT.get(code, 0)][0]}
    if not groups_c:
        continue
    cid = None
    try:
        cid = json.load(open(os.path.join(cdir, groups_c[0]['moveZh'], groups_c[0]['scene'], '_frames.json'), encoding='utf-8')).get('charId')
    except Exception:
        pass
    cid = cid or char_zh
    CHARS.append({'id': cid, 'zh': char_zh})
    MOVES_BY[cid] = [moves_c[c] for c in MOVE_ORDER if c in moves_c] + [v for k, v in moves_c.items() if k not in MOVE_ORDER]
    for g in groups_c:
        g['char'] = cid
        g['key'] = f"{cid}|{g['move']}|{g['scene']}"
        GROUPS.append(g)
        sheet = f"_总览拼图/{char_zh}/{g['moveZh']}/{g['scene']}.jpg"
        if os.path.isfile(os.path.join(root, sheet)):
            SHEETS[f"{cid}|{g['move']}|{g['scene']}"] = sheet
    ov = f"_总览拼图/总览_{char_zh}_出招.jpg"
    if os.path.isfile(os.path.join(root, ov)):
        OVERVIEWS[cid] = ov

CHARS.sort(key=lambda c: ORDER_C.index(c['id']) if c['id'] in ORDER_C else 99)
SCENE_RANK = {s: i for i, s in enumerate(SCENE_ORDER)}
GROUPS.sort(key=lambda g: (ORDER_C.index(g['char']) if g['char'] in ORDER_C else 99, MOVE_ORDER.index(g['move']) if g['move'] in MOVE_ORDER else 99, SCENE_RANK.get(g['scene'], 99)))

# 每角色用到的场景与合并图映射
SCENES_BY = {c['id']: [s for s in SCENE_ORDER if any(g['char'] == c['id'] and g['scene'] == s for g in GROUPS)] for c in CHARS}
DUALS = {}   # "cid|code" -> 对照图相对路径（文件名 <场景A>+<场景B>.jpg，同帧号左A右B）
for c in CHARS:
    for _mv in MOVES_BY.get(c['id'], []):
        _d = os.path.join(root, '_总览拼图', c['zh'], _mv['zh'])
        if not os.path.isdir(_d):
            continue
        for _f in sorted(os.listdir(_d)):
            if _f.endswith('.jpg') and '+' in _f:
                DUALS[f"{c['id']}|{_mv['code']}"] = f"_总览拼图/{c['zh']}/{_mv['zh']}/{_f}"
                break

PAIRS = {}   # "cid|左招式代码|scene" -> {src, a: 左目录名, b: 右目录名}
for c in CHARS:
    _zh2code = {_mv['zh']: _mv['code'] for _mv in MOVES_BY.get(c['id'], [])}
    for _dir in PAIR_DIRS:
        _pd = os.path.join(root, '_总览拼图', c['zh'], _dir)
        if not os.path.isdir(_pd):
            continue
        for _f in sorted(os.listdir(_pd)):
            if not _f.endswith('.jpg') or '+' not in _f:
                continue
            _rest, _sc = _f[:-4].rsplit('_', 1)
            _azh, _bzh = _rest.split('+', 1)
            if _azh in _zh2code and _bzh in _zh2code:
                PAIRS[f"{c['id']}|{_zh2code[_azh]}|{_sc}"] = {'src': f"_总览拼图/{c['zh']}/{_dir}/{_f}", 'a': _azh, 'b': _bzh}

total = sum(len(g['frames']) for g in GROUPS)
print('chars:', [(c['id'], c['zh'], len(MOVES_BY.get(c['id'], []))) for c in CHARS], 'groups:', len(GROUPS), 'frames:', total,
      'sheets:', len(SHEETS), 'overviews:', len(OVERVIEWS), 'duals:', len(DUALS), 'pairs:', len(PAIRS))

CAT_BTNS = ''.join(
    f'  <button data-cat="{ci}" class="catbtn">{(c)}</button>' for ci, (c, _ms) in enumerate(CATS)
)
CHAR_BTNS = ''.join(
    f'<button data-char="{c["id"]}" class="charbtn">{c["zh"]}</button>' for c in CHARS
)

TPL = r'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>__TITLE__</title>
<style>
*{box-sizing:border-box}
html,body{margin:0;height:100%;overflow:hidden;background:#14161b;color:#eee;font:14px/1.5 system-ui,"Microsoft YaHei",sans-serif}
body{display:flex;flex-direction:column}
header{flex:none;padding:7px 14px;background:#1d2028;border-bottom:1px solid #333;display:flex;flex-direction:column;gap:5px}
.row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
select,button{font:inherit}
select,button{background:#2b303b;color:#eee;border:1px solid #4a5060;border-radius:5px;padding:3px 9px;cursor:pointer}
button.on{background:#e8590c;border-color:#e8590c}
#main{flex:1;min-height:0;padding:8px 14px;display:flex;flex-direction:column;gap:6px}
.stage{flex:none;display:flex;gap:14px;align-items:flex-start;justify-content:flex-start}
.viewBox{width:min(76vw, calc((100vh - 250px) * 16 / 9));aspect-ratio:16/9;background:#000;border:1px solid #444;position:relative;overflow:hidden;flex:none}
.viewBox img{width:100%;height:100%;object-fit:contain;display:block}
.meta{width:250px;flex:none;font-size:13px;color:#cfd4dc;line-height:1.65}
.meta b{color:#ffd43b;font-size:19px}
.meta a{display:inline-block;background:#e8590c;color:#fff;text-decoration:none;padding:4px 10px;border-radius:5px}
.tabs{display:flex;flex-wrap:wrap;gap:4px;flex:none}
.tabs button{padding:2px 8px;font-size:12px}
.grid{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;display:grid;grid-template-columns:repeat(auto-fill,minmax(152px,1fr));gap:6px;align-content:start;padding-right:4px}
.cell{background:#1d2028;border:1px solid #333;border-radius:4px;padding:3px;cursor:pointer}
.cell.cur{border-color:#e8590c;box-shadow:0 0 0 1px #e8590c}
.cell img{width:100%;aspect-ratio:16/9;object-fit:cover;display:block;background:#000}
.cell div{font-size:11px;color:#bbb;padding-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dim{color:#9aa2b1;font-size:13px}
</style></head><body>
<header>
 <div class="row">
  <b style="font-size:16px">__TITLE__</b>
  <span class="dim">__NCH__ 角色 · __NG__ 组 / __NT__ 张 · 中文目录 · 招式 × 场景</span>
  <button id="sheetBtn" title="查看多帧合成的一张完整大图（快捷键 M）">合并图</button>
  <span style="width:6px"></span>
  <span class="dim">角色</span>
  __CHARBTNS__
  <span style="width:6px"></span>
  <button data-cat="" class="catbtn on">全部</button>
__CATBTNS__
 </div>
 <div class="row">
  <label>招式 <select id="moveSel"></select></label>
  <label>场景 <select id="sceneSel"></select></label>
  <button id="prevSt" title="上一招（快捷键 [ ）">⇤ 招式</button>
  <button id="prev" title="上一帧（←）">← 上一帧</button><button id="play">播放</button><button id="next" title="下一帧（→）">下一帧 →</button><button id="nextSt" title="下一招（快捷键 ] ）">招式 ⇥</button>
  <select id="speed"><option value="16.67">60fps 原速</option><option value="50">20fps</option><option value="100" selected>10fps 慢放</option><option value="200">5fps 极慢</option></select>
  <span id="count"></span>
 </div>
</header>
<div id="main">
 <div class="stage">
  <div class="viewBox"><img id="view" alt=""></div>
  <div class="meta" id="meta"></div>
 </div>
 <div class="tabs" id="sceneTabs"></div>
 <div class="grid" id="grid"></div>
</div>
<script>
const CHARS = __CHARS__;
const MOVES_BY = __MOVES_BY__;
const SCENES_BY = __SCENES_BY__;
const GROUPS = __GROUPS__;
const SHEETS = __SHEETS__;
const OVERVIEWS = __OVERVIEWS__;
const DUALS = __DUALS__;
const PAIRS = __PAIRS__;
const GMAP = {};
GROUPS.forEach(g => { GMAP[g.key] = g; });
const MMAP_BY = {}, ZMAP_BY = {};
CHARS.forEach(c => {
  const mm = {}, zm = {};
  (MOVES_BY[c.id] || []).forEach(m => { mm[m.code] = m; mm[m.zh] = m; zm[m.zh] = m.code; });
  MMAP_BY[c.id] = mm; ZMAP_BY[c.id] = zm;
});
let curChar = CHARS[0].id, curMove = (MOVES_BY[curChar] || [])[0].code, curScene = (SCENES_BY[curChar] || [])[0] || '',
    fi = 0, curCat = '', sheetMode = false, sheetKey = '__overview__', timer = null;
const $ = (id) => document.getElementById(id);

function gkey(move, scene) { return move + '|' + scene; }
function groupOf(move, scene) { return GMAP[curChar + '|' + move + '|' + scene]; }
function scenesOfMove(move) { return (SCENES_BY[curChar] || []).filter(sc => groupOf(move, sc)); }
function visibleMoves() { return (MOVES_BY[curChar] || []).filter(m => curCat === '' || String(m.catIdx) === curCat); }
function preloaded(src) { const im = new Image(); im.src = src; }
function charZh() { return (CHARS.find(c => c.id === curChar) || {}).zh || curChar; }
function sheetList() {
  const out = [];
  if (OVERVIEWS[curChar]) out.push({ key: '__overview__', label: '15 招总览', sub: '默认距离 + 贴身150px 代表帧', src: OVERVIEWS[curChar], count: GROUPS.filter(g => g.char === curChar && (g.scene === '默认距离' || g.scene === '贴身150px')).length });
  (MOVES_BY[curChar] || []).forEach(m => {
    const dk = curChar + '|' + m.code;
    if (DUALS[dk]) {
      const parts = DUALS[dk].split('/').pop().slice(0, -4).split('+');
      const ga = groupOf(m.code, parts[0]), gb = groupOf(m.code, parts[1]);
      if (ga && gb) out.push({ key: 'dual|' + m.code, move: m.code, dual: true, label: `${m.zh} · ${parts[0]} + ${parts[1]}`, sub: `${m.code} / 左 ${parts[0]} · 右 ${parts[1]}（同帧号并排对照）`, src: DUALS[dk], dualA: ga.frames.length, dualB: gb.frames.length, la: parts[0], lb: parts[1] });
    }
    (SCENES_BY[curChar] || []).forEach(sc => {
      const pa = PAIRS[curChar + '|' + m.code + '|' + sc];
      if (pa) {
        const ga = groupOf(m.code, sc), gb = groupOf(ZMAP_BY[curChar][pa.b], sc);
        if (ga && gb) out.push({ key: 'pair|' + m.code + '|' + sc, move: m.code, scene: sc, pair: true, label: `${pa.a} vs ${pa.b} · ${sc}`, sub: `${m.code} → ${ZMAP_BY[curChar][pa.b]} / 左 ${pa.a} · 右 ${pa.b}（同帧号并排对照）`, src: pa.src, dualA: ga.frames.length, dualB: gb.frames.length, la: pa.a, lb: pa.b });
      }
    });
    (SCENES_BY[curChar] || []).forEach(sc => {
      const g = groupOf(m.code, sc);
      const key = curChar + '|' + gkey(m.code, sc);
      if (g && SHEETS[key]) out.push({ key, move: m.code, scene: sc, label: `${m.zh} · ${sc}`, sub: `${m.code} / ${sc}`, src: SHEETS[key], count: g.frames.length });
    });
  });
  return out;
}
function applyHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  sheetMode = h.get('mode') === 'sheet';
  const chRaw = h.get('char');
  if (chRaw) { const c = CHARS.find(x => x.id === chRaw || x.zh === chRaw); if (c) curChar = c.id; }
  const mm = MMAP_BY[curChar] || {};
  const mvRaw = h.get('move');
  const mv = mvRaw && mm[mvRaw] ? mm[mvRaw].code : curMove;
  const scenes = mv ? scenesOfMove(mv) : [];
  if (scenes.length) {
    curMove = mv;
    const scRaw = h.get('scene');
    if (scRaw && scenes.includes(scRaw)) curScene = scRaw;
    else if (!scenes.includes(curScene)) curScene = scenes.includes('默认距离') ? '默认距离' : scenes[0];
  }
  const g = (mv && groupOf(curMove, curScene)) || GROUPS.find(x => x.char === curChar) || GROUPS[0];
  curChar = g.char; curMove = g.move; curScene = g.scene;
  if (!sheetMode) fi = Math.max(0, Math.min(g.frames.length - 1, Number(h.get('f') || 0)));
  if (h.get('overview') === '1') sheetKey = '__overview__';
  else if (sheetMode) {
    const psc = h.get('pair');
    if (h.get('dual') === '1' && DUALS[curChar + '|' + curMove]) sheetKey = 'dual|' + curMove;
    else if (psc && PAIRS[curChar + '|' + curMove + '|' + psc]) sheetKey = 'pair|' + curMove + '|' + psc;
    else sheetKey = curChar + '|' + gkey(curMove, curScene);
  }
}
applyHash();

function fillMoveSel() {
  const sel = $('moveSel'); sel.innerHTML = '';
  const vis = visibleMoves();
  if (!vis.some(m => m.code === curMove)) {
    curMove = vis[0].code;
    const sc = scenesOfMove(curMove);
    if (!sc.includes(curScene)) curScene = sc.includes('默认距离') ? '默认距离' : sc[0];
    if (sheetMode) sheetKey = curChar + '|' + gkey(curMove, curScene);
  }
  new Set(vis.map(m => m.cat)).forEach(cat => {
    const items = vis.filter(m => m.cat === cat);
    if (!items.length) return;
    const og = document.createElement('optgroup'); og.label = cat;
    items.forEach(m => { const o = document.createElement('option'); o.value = m.code; o.textContent = `${m.zh}（${m.code}）`; og.appendChild(o); });
    sel.appendChild(og);
  });
  if (sel.options.length) sel.value = curMove;
}
function fillSceneSel() {
  const sel = $('sceneSel'); sel.innerHTML = '';
  scenesOfMove(curMove).forEach(sc => {
    const g = groupOf(curMove, sc);
    const hitTxt = g.hit ? `命中，最低HP ${g.minHp}` : '未命中';
    const o = document.createElement('option'); o.value = sc; o.textContent = `${sc} · 0~${g.frames.length - 1}帧（${hitTxt}）`; sel.appendChild(o);
  });
  sel.value = curScene;
}
function fillTabs() {
  const box = $('sceneTabs'); box.innerHTML = '';
  scenesOfMove(curMove).forEach(sc => {
    const g = groupOf(curMove, sc);
    const b = document.createElement('button');
    b.textContent = `${sc}(${g.frames.length}帧)`;
    if (sc === curScene) b.className = 'on';
    b.onclick = () => { curScene = sc; fi = 0; if (sheetMode) sheetKey = curChar + '|' + gkey(curMove, curScene); $('sceneSel').value = curScene; fillTabs(); buildGrid(); show(); };
    box.appendChild(b);
  });
}
function markBtns() {
  document.querySelectorAll('.catbtn').forEach(b => b.classList.toggle('on', b.dataset.cat === curCat));
  document.querySelectorAll('.charbtn').forEach(b => b.classList.toggle('on', b.dataset.char === curChar));
  $('sheetBtn').classList.toggle('on', sheetMode);
  $('prev').textContent = sheetMode ? '← 上一张' : '← 上一帧';
  $('next').textContent = sheetMode ? '下一张 →' : '下一帧 →';
  $('play').textContent = timer ? '暂停' : '播放';
  $('play').classList.toggle('on', !!timer);
  $('view').style.cursor = sheetMode ? 'zoom-in' : 'default';
  $('view').title = sheetMode ? '点击在新标签页打开原始分辨率大图' : '';
  $('sceneSel').disabled = false;
}
function buildGrid() {
  const grid = $('grid'); grid.innerHTML = '';
  if (sheetMode) {
    const list = sheetList();
    list.forEach(it => {
      const c = document.createElement('div');
      c.className = 'cell' + (it.key === sheetKey ? ' cur' : '');
      c.innerHTML = `<img loading="lazy" src="${it.src}"><div>${it.label}（${(it.dual || it.pair) ? it.dualA + '+' + it.dualB + '帧' : it.count + '帧'}）</div>`;
      c.onclick = () => { selectSheet(it); };
      grid.appendChild(c);
    });
    return;
  }
  const g = groupOf(curMove, curScene);
  g.frames.forEach((fr, i) => {
    const c = document.createElement('div'); c.className = 'cell' + (i === fi ? ' cur' : '');
    c.innerHTML = `<img loading="lazy" src="${fr.src}"><div>第 ${fr.f} 帧 · 招内 ${fr.st} · HP ${fr.hp}</div>`;
    c.onclick = () => { fi = i; show(); };
    grid.appendChild(c);
  });
}
function selectSheet(it) {
  sheetKey = it.key;
  if (it.move) {
    curMove = it.move; if (it.scene) curScene = it.scene; else if (!groupOf(curMove, curScene)) curScene = '默认距离';
    fillMoveSel(); fillSceneSel(); fillTabs();
  }
  show();
}
function show() {
  if (sheetMode) {
    const list = sheetList();
    if (!list.length) return;
    let si = list.findIndex(it => it.key === sheetKey);
    if (si < 0) { si = 0; sheetKey = list[0].key; }
    const it = list[si];
    $('count').textContent = `合并图 ${si + 1} / ${list.length}`;
    $('view').src = it.src;
    $('meta').innerHTML = `<div>模式：<b>合并大图</b></div><div>角色：${charZh()}</div><div>内容：${it.label}</div><div style="margin-top:4px" class="dim">${it.sub || ''}</div>${(it.dual || it.pair) ? `<div>对照：左 ${it.la} <b>${it.dualA}</b> 帧　右 ${it.lb} <b>${it.dualB}</b> 帧（同帧号并排）</div>` : `<div>包含：<b>${it.count}</b> 帧连续画面</div>`}<div style="margin-top:8px"><a href="${it.src}" target="_blank">在新标签页打开原图 ↗</a></div><div style="margin-top:6px" class="dim">点击左侧大图也可放大查看；底部缩略图可切换各合并图。</div><div style="margin-top:8px" class="dim">← / → 切换合并图（或 M 返回逐帧）<br>[ / ] 切换招式　, / . 切换场景<br>空格 自动轮播合并图</div>`;
    document.querySelectorAll('#grid .cell').forEach((el, i) => el.classList.toggle('cur', i === si));
    const cur = $('grid').children[si];
    if (cur) {
      if (cur.offsetTop < $('grid').scrollTop) $('grid').scrollTop = cur.offsetTop - 4;
      else if (cur.offsetTop + cur.offsetHeight > $('grid').scrollTop + $('grid').clientHeight) $('grid').scrollTop = cur.offsetTop + cur.offsetHeight - $('grid').clientHeight + 4;
    }
    const h = it.pair ? `#mode=sheet&char=${curChar}&move=${it.move}&pair=${encodeURIComponent(it.scene)}` : it.dual ? `#mode=sheet&char=${curChar}&move=${it.move}&dual=1` : it.move ? `#mode=sheet&char=${curChar}&move=${it.move}&scene=${encodeURIComponent(it.scene)}` : `#mode=sheet&char=${curChar}&overview=1`;
    history.replaceState(null, '', h);
    return;
  }
  const g = groupOf(curMove, curScene);
  if (!g) return;
  if (fi >= g.frames.length) fi = g.frames.length - 1;
  const fr = g.frames[fi];
  $('view').src = fr.src;
  $('count').textContent = `第 ${fi + 1} / ${g.frames.length} 张`;
  const hitTxt = g.hit ? `命中（对手 ${g.hp0} → ${g.minHp} HP）` : '未命中';
  $('meta').innerHTML = `<div>角色：${charZh()}</div><div>招式：${g.moveZh}（${g.move}）</div><div>场景：${g.scene}</div><div>结果：${hitTxt}</div><div>目录：${charZh()}/${g.moveZh}/${g.scene}/</div><div>文件名：frame_${String(fr.f).padStart(2, '0')}.jpg</div><div>当前帧：<b>${fr.f}</b></div><div>招式内部帧：${fr.st}</div><div>角色状态：${fr.state === 'attack' ? '出招' : fr.state}</div><div>对手 HP：${fr.hp}</div><div>顿帧剩余：${fr.hs}</div><div style="margin-top:8px" class="dim">← / → 逐帧移动<br>[ / ] 上一/下一招　, / . 上一/下一场景<br>空格 播放/暂停　M 合并图<br>地址栏 hash 可直达本帧</div>`;
  if (g.frames[fi + 1]) preloaded(g.frames[fi + 1].src);
  if (g.frames[fi - 1]) preloaded(g.frames[fi - 1].src);
  document.querySelectorAll('#grid .cell').forEach((el, i) => el.classList.toggle('cur', i === fi));
  const grid = $('grid');
  const cur = grid.children[fi];
  if (cur) {
    if (cur.offsetTop < grid.scrollTop) grid.scrollTop = cur.offsetTop - 4;
    else if (cur.offsetTop + cur.offsetHeight > grid.scrollTop + grid.clientHeight) grid.scrollTop = cur.offsetTop + cur.offsetHeight - grid.clientHeight + 4;
  }
  history.replaceState(null, '', `#mode=single&char=${curChar}&move=${g.move}&scene=${encodeURIComponent(g.scene)}&f=${fr.f}`);
}
function sync() { markBtns(); fillMoveSel(); fillSceneSel(); fillTabs(); buildGrid(); show(); }
function setChar(cid) {
  if (cid === curChar) return;
  curChar = cid;
  const vis = visibleMoves();
  curMove = vis.length ? vis[0].code : ((MOVES_BY[curChar] || [])[0] || {}).code;
  const sc = scenesOfMove(curMove);
  curScene = sc.includes('默认距离') ? '默认距离' : (sc[0] || '');
  fi = 0;
  if (sheetMode) sheetKey = OVERVIEWS[curChar] ? '__overview__' : (curChar + '|' + gkey(curMove, curScene));
  sync();
}
function stepFrame(d) {
  if (sheetMode) { stepSheet(d); return; }
  const g = groupOf(curMove, curScene); if (!g) return;
  fi = (fi + d + g.frames.length) % g.frames.length;
  show();
}
function stepSheet(d) {
  const list = sheetList(); if (!list.length) return;
  let si = list.findIndex(it => it.key === sheetKey);
  if (si < 0) si = 0;
  const it = list[(si + d + list.length) % list.length];
  selectSheet(it);
}
function stepMove(d) {
  const vis = visibleMoves(); if (!vis.length) return;
  let i = vis.findIndex(m => m.code === curMove);
  if (i < 0) i = 0;
  curMove = vis[(i + d + vis.length) % vis.length].code;
  const sc = scenesOfMove(curMove);
  if (!sc.includes(curScene)) curScene = sc.includes('默认距离') ? '默认距离' : sc[0];
  fi = 0;
  if (sheetMode) sheetKey = curChar + '|' + gkey(curMove, curScene);
  fillMoveSel(); fillSceneSel(); fillTabs();
  if (!sheetMode) buildGrid();
  show();
}
function stepScene(d) {
  const sc = scenesOfMove(curMove); if (sc.length < 2) return;
  const i = sc.indexOf(curScene);
  curScene = sc[(i + d + sc.length) % sc.length];
  fi = 0;
  if (sheetMode) sheetKey = curChar + '|' + gkey(curMove, curScene);
  fillSceneSel(); fillTabs();
  if (!sheetMode) buildGrid();
  show();
}
function togglePlay() {
  if (timer) { clearInterval(timer); timer = null; markBtns(); return; }
  timer = setInterval(() => { if (sheetMode) stepSheet(1); else stepFrame(1); }, sheetMode ? Math.max(1200, Number($('speed').value)) : Number($('speed').value));
  markBtns();
}
document.querySelectorAll('button').forEach(b => b.addEventListener('click', () => b.blur()));
document.querySelectorAll('.charbtn').forEach(b => b.onclick = () => { setChar(b.dataset.char); });
document.querySelectorAll('.catbtn').forEach(b => b.onclick = () => {
  curCat = b.dataset.cat;
  const vis = visibleMoves();
  if (!vis.some(m => m.code === curMove)) {
    curMove = vis[0].code; fi = 0;
    const sc = scenesOfMove(curMove);
    if (!sc.includes(curScene)) curScene = sc.includes('默认距离') ? '默认距离' : sc[0];
  }
  if (sheetMode) sheetKey = curChar + '|' + gkey(curMove, curScene);
  sync();
});
$('sheetBtn').onclick = () => {
  sheetMode = !sheetMode;
  if (timer) { clearInterval(timer); timer = null; }
  if (sheetMode) { sheetKey = OVERVIEWS[curChar] ? '__overview__' : (curChar + '|' + gkey(curMove, curScene)); }
  else { fi = 0; }
  sync();
};
$('moveSel').onchange = () => { curMove = $('moveSel').value; const sc = scenesOfMove(curMove); if (!sc.includes(curScene)) curScene = sc.includes('默认距离') ? '默认距离' : sc[0]; fi = 0; if (sheetMode) sheetKey = curChar + '|' + gkey(curMove, curScene); fillSceneSel(); fillTabs(); if (!sheetMode) buildGrid(); show(); };
$('sceneSel').onchange = () => { curScene = $('sceneSel').value; fi = 0; if (sheetMode) sheetKey = curChar + '|' + gkey(curMove, curScene); fillTabs(); if (!sheetMode) buildGrid(); show(); };
$('prev').onclick = () => stepFrame(-1);
$('next').onclick = () => stepFrame(1);
$('prevSt').onclick = () => stepMove(-1);
$('nextSt').onclick = () => stepMove(1);
$('play').onclick = togglePlay;
$('speed').onchange = () => { if (timer) { togglePlay(); togglePlay(); } };
$('view').onclick = () => { if (sheetMode) window.open($('view').src, '_blank'); };
window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'SELECT') return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); stepFrame(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); stepFrame(1); }
  if (e.key === '[') { e.preventDefault(); stepMove(-1); }
  if (e.key === ']') { e.preventDefault(); stepMove(1); }
  if (e.key === ',') { e.preventDefault(); stepScene(-1); }
  if (e.key === '.') { e.preventDefault(); stepScene(1); }
  if (e.key === ' ') { e.preventDefault(); if (!e.repeat) togglePlay(); }
  if (e.key === 'm' || e.key === 'M') { $('sheetBtn').click(); }
});
window.addEventListener('hashchange', () => { applyHash(); sync(); });
sync();
</script></body></html>'''

CHAR_NAMES = ' / '.join(c['zh'] for c in CHARS)
TITLE = f'{CHAR_NAMES} 出招逐帧浏览'
html = (TPL.replace('__TITLE__', TITLE)
        .replace('__CATBTNS__', CAT_BTNS)
        .replace('__CHARBTNS__', CHAR_BTNS)
        .replace('__NCH__', str(len(CHARS)))
        .replace('__NG__', str(len(GROUPS)))
        .replace('__NT__', str(total))
        .replace('__CHARS__', json.dumps(CHARS, ensure_ascii=False))
        .replace('__MOVES_BY__', json.dumps(MOVES_BY, ensure_ascii=False))
        .replace('__SCENES_BY__', json.dumps(SCENES_BY, ensure_ascii=False))
        .replace('__GROUPS__', json.dumps(GROUPS, ensure_ascii=False))
        .replace('__SHEETS__', json.dumps(SHEETS, ensure_ascii=False))
        .replace('__OVERVIEWS__', json.dumps(OVERVIEWS, ensure_ascii=False))
        .replace('__DUALS__', json.dumps(DUALS, ensure_ascii=False))
        .replace('__PAIRS__', json.dumps(PAIRS, ensure_ascii=False)))

with open(os.path.join(root, '逐帧浏览.html'), 'w', encoding='utf-8') as f:
    f.write(html)

# ---------- 说明.md ----------
summary = []
summary_path = os.path.join(root, '_summary.json')
if os.path.isfile(summary_path):
    try:
        s = json.load(open(summary_path, encoding='utf-8'))
        summary = s if isinstance(s, list) else []
    except Exception:
        summary = []

def sum_for(cid):
    return [r for r in summary if r.get('charId') == cid]

lines = [
    '# 出招（攻击状态）逐帧截图说明', '',
    f'- 覆盖角色：{"、".join(c["zh"] + "（" + c["id"] + "）" for c in CHARS)}，共 **{len(CHARS)} 个角色、{len(GROUPS)} 组（每角色 15 个招式 × 场景组合）、{total} 张**逐帧原图（1280×720 JPEG 质量 95）。',
    '- 每组从 `frame_00.jpg`（招式第 0 帧）连续截到角色回到站立 `idle` 且飞行道具结束后再加 10 帧（贴身60px 投技加 45 帧看抓取与倒地）。',
    '- 截图对手为炎刃（出招角色在左、炎刃在右），`frame_NN` 编号与 QA 参数 `frame=NN` 一一对应。',
    '- 截图任务清单：' + '、'.join(f'`tools/qa/jobs-{c["id"]}-32.json`' for c in CHARS) + '；重跑命令见末尾。', '',
]
for c in CHARS:
    gg = [g for g in GROUPS if g['char'] == c['id']]
    rr = sum_for(c['id'])
    errs_c = sum(len(r.get('errors') or []) for r in rr)
    lines.append(f'- **{c["zh"]}**（`{c["id"]}`）：{len(gg)} 组 / {sum(len(g["frames"]) for g in gg)} 帧，控制台报错 {errs_c if rr else "—"} 条。')
lines += [
    '', '## 浏览器逐帧浏览页（推荐）', '',
    '`qa-review/攻击状态截图/逐帧浏览.html` —— 双击离线打开即可，或本地服务运行时访问：', '',
    'http://127.0.0.1:4173/qa-review/' + urllib.parse.quote('攻击状态截图') + '/' + urllib.parse.quote('逐帧浏览.html'), '',
    '- 顶部「角色」按钮切换 岚 / 铁岳 / 夜鸦；「全部」与大类按钮（拳脚普通技 / 跳跃与投技 / 必杀技 / 超必杀）过滤招式；「招式」「场景」下拉选择后，下方是这一招这一场景的逐帧缩略图。',
    '- 快捷键：`←`/`→` 逐帧，`[` `]` 切换招式，`,` `.` 切换场景，`空格` 播放/暂停，`M` 切换「合并图」模式。',
    '- 「合并图」模式直接看 `_总览拼图/` 下的整张合成大图（15 招总览、每招的 默认距离+贴身150px 对照、技能 vs EX 对照、轻重与蹲技对照、每组单场景整图）；点大图或右侧按钮可在新标签页打开原始分辨率。',
    '- 地址栏 hash 定位（省略 `char` 时默认岚）：`#mode=single&char=vexa&move=SP1&scene=默认距离&f=12`（`char` 可写 `vexa/titan/kage` 或中文名，`move` 可写代码或中文目录名，如 `move=技能1·疾风月牙刃`）；`#mode=sheet&char=vexa&move=SP1&scene=默认距离`；`#mode=sheet&char=vexa&move=SP1&dual=1`（默认距离 + 贴身150px 并排对照图）；`#mode=sheet&char=vexa&move=SP1&pair=默认距离`（两两对照图：技能 vs EX，或轻/重、蹲轻/蹲重）。',
    '- 视口固定：切帧、播放、切角色/招式/场景/合并图时整页不滚动，主图框不位移。', '',
    '## 目录结构', '',
    '- `<角色中文>/<招式目录名>/<场景>/`：逐帧原图 `frame_XX.jpg` + `_frames.json`（每帧角色状态、招式内部帧、对手 HP、顿帧等）。',
    f'- `_总览拼图/<角色>/<招式目录名>/<场景>.jpg`（{len(SHEETS)} 张，每角色 32 张）：**每组所有帧合成唯一一张完整大图**（最多 8 列，不拆页，标注招式、帧号、命中后对手 HP 与顿帧）。',
    f'- `_总览拼图/<角色>/<招式目录名>/默认距离+贴身150px.jpg`（{len(DUALS)} 张，每角色 15 张）：**同一招的默认距离与贴身150px 放在同一张图里**，按帧号左右并排对照（每组左=默认距离、右=贴身150px，每行 4 组；某一侧先结束时该格显示「本场景已结束」）。「跳重拳·JHP」只有空中两距，对应文件为 `跳跃出招_距150px+跳跃出招_距60px.jpg`。',
    f'- `_总览拼图/<角色>/_技能与EX对照/<普通技能目录名>+<EX技能目录名>_<场景>.jpg`（{sum(1 for v in PAIRS.values() if "_技能与EX对照" in v["src"])} 张，每角色 6 张）：**每个必杀技一张，普通技能与 EX 技能放在同一张图里**（左普通技能、右 EX 技能，同帧号并排，场景为 默认距离 / 贴身150px）。',
    f'- `_总览拼图/<角色>/_轻重与蹲技对照/<左招式目录名>+<右招式目录名>_<场景>.jpg`（{sum(1 for v in PAIRS.values() if "_轻重与蹲技对照" in v["src"])} 张，每角色 6 张）：**轻重技 / 蹲技成对并排**——轻拳+重拳、轻脚+重脚、蹲轻拳+蹲重脚，各含 默认距离 / 贴身150px（左边轻技/蹲轻技，右边重技/蹲重技，同帧号并排）。',
    f'- `_总览拼图/总览_<角色>_出招.jpg`（{len(OVERVIEWS)} 张）：15 个招式在 默认距离 / 贴身150px 两个场景的代表帧合成一张总览（命中帧优先，未命中取动作中段）。',
    '- 场景：`默认距离`（相距约 460px，远程看完整动作与飞行道具）、`贴身150px`（`gap=150`，多数招式命中）、`贴身60px`（投技 THROW）、`贴身90px`（蹲轻拳 2LP）、`跳跃出招_距150px`/`跳跃出招_距60px`（跳重拳 JHP 空中 `air=1`）。', '',
    '## 命名规则与招式对照（目录名 = 按键/类别前缀 · 招式名）', '',
    '- 命名规则：普通技用 `轻拳/重拳/轻脚/重脚/蹲轻拳/蹲重脚/跳重拳` 前缀，投技用 `投技`，必杀用 `技能1/技能2/技能3`（EX 版加 `EX`），超必杀用 `超必杀`，避免招式本名相近时混在一起。', '',
]
for c in CHARS:
    lines.append(f'### {c["zh"]}（{c["id"]}，对手炎刃）')
    lines.append('')
    for m in MOVES_BY.get(c['id'], []):
        lines.append(f'- `{m["zh"]}` — `{m["code"]}`（招式本名：{m["name"]}）')
    lines.append('')
lines += [
    '## 在浏览器里实时打开某一帧', '',
    '先启动本地服务：`node server.mjs`（http://127.0.0.1:4173/）。URL 里只能有一个问号；出招角色用 `p1=`、对手用 `p2=`，例如：', '```',
]
for c in CHARS:
    lines.append('http://127.0.0.1:4173/?qa=1&move=SP1&frame=12&p1=' + c['id'] + '&p2=blaze')
lines += ['```', '', '## 重跑命令（在项目根目录执行，先启动 server.mjs）', '', '```bash']
for c in CHARS:
    lines.append(f'node tools/qa/capture-all-frames.mjs "qa-review/攻击状态截图" tools/qa/jobs-{c["id"]}-32.json 6')
lines += [
    'python tools/qa/montage_moves.py "qa-review/攻击状态截图"',
    'python tools/qa/build_move_viewer.py "qa-review/攻击状态截图"',
    '```', '',
    '注意：`capture-all-frames.mjs` 每次只把当前角色任务结果写进 `_summary.json`，多角色采集后需手工把各角色结果合并成一个列表（合并后各角色 `errors` 已为 0）。', '',
    '## 关联改动', '',
    '- `src/game.js` 的 QA 专用 `runQaScenario` 支持可选 `p1Id/p2Id`（默认仍为 `blaze/vexa`，与之前行为一致）；`src/main.js` 的 `?qa=1&move=...` 分支支持 `p1`/`p2` 参数。正常对局逻辑与数值未改动。', '',
]
with open(os.path.join(root, '说明.md'), 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines))
print('OK viewer + 说明.md written')