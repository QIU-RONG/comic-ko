"""根据非攻击状态截图目录生成「逐帧浏览.html」。
用法：python tools/qa/build_states_viewer.py "qa-review/非攻击状态截图"
特点：
- 整页视口固定（100vh overflow hidden），主图框固定 16:9，切帧/播放不抖动、不滚页面；
- 支持单角色浏览（角色下拉 + 状态分类按钮 + 状态快捷按钮）与四角色同状态 2x2 并排对比；
- 地址栏 hash 记录 #mode=single&char=blaze&state=walk&f=6 或 #mode=compare&state=grabbed&f=5，可收藏直达。
"""
import json
import os
import sys

qa = sys.argv[1]
root = os.path.abspath(qa)
summary_path = os.path.join(root, '_summary.json')
meta = json.load(open(summary_path, encoding='utf-8')) if os.path.isfile(summary_path) else {}

STATE_ORDER = [
    ('idle', '待机', '基础移动'), ('walk', '前进', '基础移动'), ('walkback', '后退', '基础移动'),
    ('crouch', '下蹲', '基础移动'), ('jumpsquat', '起跳预备', '跳跃与冲刺'), ('jump', '滞空', '跳跃与冲刺'),
    ('landing', '落地缓冲', '跳跃与冲刺'), ('dash', '前冲', '跳跃与冲刺'), ('backdash', '疾退', '跳跃与冲刺'),
    ('roll', '翻滚', '跳跃与冲刺'), ('blockstun', '防御硬直', '防御与受击'), ('guardBreak', '破防硬直', '防御与受击'),
    ('hitstun', '受击硬直', '防御与受击'), ('launch', '击飞', '防御与受击'), ('knockdown', '倒地', '倒地与终结'),
    ('wakeup', '起身', '倒地与终结'), ('grabbed', '被抓', '倒地与终结'), ('ko', 'KO', '倒地与终结'),
    ('victory', '胜利', '倒地与终结'),
]
CATS = ['基础移动', '跳跃与冲刺', '防御与受击', '倒地与终结']

CHARS = []
for ch_dir in sorted(os.listdir(root)):
    cpath = os.path.join(root, ch_dir)
    if not os.path.isdir(cpath) or ch_dir.startswith('_'):
        continue
    st_dirs = [d for d in os.listdir(cpath) if os.path.isfile(os.path.join(cpath, d, '_frames.json'))]
    if st_dirs:
        # 取第一个状态的中文名作为角色显示名
        first_meta = json.load(open(os.path.join(cpath, st_dirs[0], '_frames.json'), encoding='utf-8'))
        cid = first_meta['char']
        CHARS.append({'id': cid, 'zh': ch_dir, 'dir': ch_dir})
order_c = ['blaze', 'vexa', 'titan', 'kage']
CHARS.sort(key=lambda c: order_c.index(c['id']) if c['id'] in order_c else 99)

GROUPS = []
for ch in CHARS:
    for st, zh, cat in STATE_ORDER:
        st_dir = zh if os.path.isdir(os.path.join(root, ch['dir'], zh)) else st
        mpath = os.path.join(root, ch['dir'], st_dir, '_frames.json')
        if not os.path.isfile(mpath):
            continue
        m = json.load(open(mpath, encoding='utf-8'))
        frames = []
        for fr in m['frames']:
            info = fr.get('info') or {}
            frames.append({
                'f': fr['frame'],
                'src': f"{ch['dir']}/{st_dir}/{fr['file']}",
                'st': info.get('p1StateFrame'),
                'state': info.get('p1State'),
                'p2': info.get('p2State'),
            })
        if frames:
            GROUPS.append({'key': f"{ch['id']}|{st}", 'char': ch['id'], 'charZh': ch['zh'], 'state': st, 'zh': zh, 'cat': cat, 'frames': frames})

meta_states = []
for st, zh, cat in STATE_ORDER:
    if any(g['state'] == st for g in GROUPS):
        meta_states.append({'key': st, 'zh': zh, 'cat': cat})

# 合并大图（每状态一张完整合成图 + 每角色 19 状态总览图）
SHEETS = {}
for g in GROUPS:
    rel = f"_总览拼图/{g['charZh']}/{g['zh']}.jpg"
    if os.path.isfile(os.path.join(root, rel)):
        SHEETS[g['key']] = rel
OV_SHEETS = {}
for ch in CHARS:
    rel = f"_总览拼图/总览_{ch['zh']}.jpg"
    if os.path.isfile(os.path.join(root, rel)):
        OV_SHEETS[ch['id']] = rel
print('montage sheets:', len(SHEETS), 'overview sheets:', len(OV_SHEETS))

total = sum(len(g['frames']) for g in GROUPS)

TPL = r'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>非攻击状态逐帧浏览</title>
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
.cmpGrid{display:none;width:min(76vw, calc((100vh - 250px) * 16 / 9));aspect-ratio:16/9;background:#0d0e12;border:1px solid #444;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:2px;flex:none}
.cmpCell{position:relative;background:#000;overflow:hidden;min-height:0;min-height:0}
.cmpCell img{width:100%;height:100%;object-fit:contain;display:block}
.cmpCell span{position:absolute;left:6px;top:4px;background:rgba(0,0,0,.65);color:#ffd43b;font-size:12px;padding:1px 6px;border-radius:3px}
.meta{width:230px;flex:none;font-size:13px;color:#cfd4dc;line-height:1.65}
.meta b{color:#ffd43b;font-size:19px}
.tabs{display:flex;flex-wrap:wrap;gap:4px;flex:none}
.tabs button{padding:2px 8px;font-size:12px}
.grid{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;display:grid;grid-template-columns:repeat(auto-fill,minmax(152px,1fr));gap:6px;align-content:start;padding-right:4px}
.cell{background:#1d2028;border:1px solid #333;border-radius:4px;padding:3px;cursor:pointer}
.cell.cur{border-color:#e8590c;box-shadow:0 0 0 1px #e8590c}
.cell img{width:100%;aspect-ratio:16/9;object-fit:cover;display:block;background:#000}
.cell div{font-size:11px;color:#bbb;padding-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dim{color:#9aa2b1;font-size:13px}
body.cmp .viewBox{display:none}
body.cmp .cmpGrid{display:grid}
</style></head><body>
<header>
 <div class="row">
  <b style="font-size:16px">非攻击状态逐帧浏览</b>
  <span class="dim">__NG__ 组 / __NT__ 张 · 炎刃逐帧，其余三人关键帧</span>
  <button id="sheetBtn" title="查看多帧合成的一张完整大图">合并图</button>
  <button id="cmpBtn">四角色对比</button>
  <span style="width:6px"></span>
  <button data-cat="" class="catbtn on">全部状态</button>
  <button data-cat="基础移动" class="catbtn">基础移动</button>
  <button data-cat="跳跃与冲刺" class="catbtn">跳跃与冲刺</button>
  <button data-cat="防御与受击" class="catbtn">防御与受击</button>
  <button data-cat="倒地与终结" class="catbtn">倒地与终结</button>
 </div>
 <div class="row">
  <label id="charLbl">角色 <select id="charSel"></select></label>
  <label>状态 <select id="stateSel"></select></label>
  <button id="prevSt" title="上一状态（快捷键 [ ）">⇤ 状态</button>
  <button id="prev" title="上一帧（←）">← 上一帧</button><button id="play">播放</button><button id="next" title="下一帧（→）">下一帧 →</button><button id="nextSt" title="下一状态（快捷键 ] ）">状态 ⇥</button>
  <select id="speed"><option value="16.67">60fps 原速</option><option value="50">20fps</option><option value="100" selected>10fps 慢放</option><option value="200">5fps 极慢</option></select>
  <span id="count"></span>
 </div>
</header>
<div id="main">
 <div class="stage">
  <div class="viewBox"><img id="view" alt=""></div>
  <div class="cmpGrid" id="cmpGrid">
   <div class="cmpCell"><img data-ci="0" alt=""><span></span></div>
   <div class="cmpCell"><img data-ci="1" alt=""><span></span></div>
   <div class="cmpCell"><img data-ci="2" alt=""><span></span></div>
   <div class="cmpCell"><img data-ci="3" alt=""><span></span></div>
  </div>
  <div class="meta" id="meta"></div>
 </div>
 <div class="tabs" id="stateTabs"></div>
 <div class="grid" id="grid"></div>
</div>
<script>
const CHARS = __CHARS__;
const STATES = __STATES__;
const GROUPS = __GROUPS__;
const SHEETS = __SHEETS__;
const OV_SHEETS = __OV_SHEETS__;
const GMAP = {};
GROUPS.forEach(g => { GMAP[g.key] = g; });
let curChar = 'blaze', curState = 'idle', fi = 0, curCat = '', cmp = false, sheetMode = false, sheetCur = '__overview__', timer = null;
const $ = (id) => document.getElementById(id);

function preloaded(src) { const im = new Image(); im.src = src; }
function groupOf(c, s) { return GMAP[c + '|' + s]; }
function visibleStates() {
  return STATES.filter(s => (curCat === '' || s.cat === curCat) && groupOf(curChar, s.key));
}
function sheetList() {
  const out = [];
  if (OV_SHEETS[curChar]) out.push({ key: '__overview__', zh: '19状态总览', src: OV_SHEETS[curChar], count: 19 });
  visibleStates().forEach(s => {
    const src = SHEETS[curChar + '|' + s.key];
    if (src) out.push({ key: s.key, zh: s.zh, src, count: groupOf(curChar, s.key).frames.length });
  });
  return out;
}

function applyHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const mode = h.get('mode');
  cmp = mode === 'compare';
  sheetMode = mode === 'sheet';
  const c = h.get('char'), s = h.get('state'), f = Number(h.get('f') || 0);
  if (c && CHARS.some(x => x.id === c)) curChar = c;
  if (s === '__overview__' && sheetMode) {
    sheetCur = '__overview__';
  } else if (s) {
    const hit = STATES.find(x => x.key === s || x.zh === s);
    if (hit) { curState = hit.key; sheetCur = hit.key; }
  }
  const g = groupOf(curChar, curState) || GROUPS[0];
  curChar = g.char; curState = g.state;
  if (!sheetMode) sheetCur = curState;
  fi = Math.max(0, Math.min(g.frames.length - 1, f));
  if (!visibleStates().some(s2 => s2.key === curState)) { curCat = ''; }
}
applyHash();

function fillCharSel() {
  const sel = $('charSel'); sel.innerHTML = '';
  CHARS.forEach(c => { const o = document.createElement('option'); o.value = c.id; o.textContent = c.zh; sel.appendChild(o); });
  sel.value = curChar;
}
function fillStateSel() {
  const sel = $('stateSel'); sel.innerHTML = '';
  const vis = visibleStates();
  if (!vis.some(s => s.key === curState)) curState = vis[0].key;
  if (curCat !== '') {
    vis.forEach(s => { const o = document.createElement('option'); o.value = s.key; o.textContent = s.zh; sel.appendChild(o); });
  } else {
    new Set(STATES.map(s => s.cat)).forEach(cat => {
      const items = vis.filter(s => s.cat === cat);
      if (!items.length) return;
      const og = document.createElement('optgroup'); og.label = cat;
      items.forEach(s => { const o = document.createElement('option'); o.value = s.key; o.textContent = s.zh; og.appendChild(o); });
      sel.appendChild(og);
    });
  }
  sel.value = curState;
}
function fillTabs() {
  const box = $('stateTabs'); box.innerHTML = '';
  visibleStates().forEach(s => {
    const g = groupOf(curChar, s.key);
    const b = document.createElement('button');
    b.textContent = `${s.zh}(${g.frames.length})`;
    if (s.key === curState && !sheetMode) b.className = 'on';
    if (sheetMode && s.key === sheetCur) b.className = 'on';
    b.onclick = () => { curState = s.key; sheetCur = s.key; fi = 0; $('stateSel').value = curState; fillTabs(); sync(); };
    box.appendChild(b);
  });
}
function markCatBtns() {
  document.querySelectorAll('.catbtn').forEach(b => b.classList.toggle('on', b.dataset.cat === curCat));
  $('cmpBtn').classList.toggle('on', cmp);
  $('sheetBtn').classList.toggle('on', sheetMode);
  document.body.classList.toggle('cmp', cmp);
  document.body.classList.toggle('sheet', sheetMode);
  $('prev').textContent = sheetMode ? '← 上一张' : '← 上一帧';
  $('next').textContent = sheetMode ? '下一张 →' : '下一帧 →';
  $('play').textContent = timer ? '暂停' : '播放';
  $('play').classList.toggle('on', !!timer);
  $('charLbl').style.opacity = cmp ? '0.4' : '1';
  $('view').style.cursor = sheetMode ? 'zoom-in' : 'default';
  $('view').title = sheetMode ? '点击在新标签页打开原始分辨率大图' : '';
}
function buildGrid() {
  const grid = $('grid'); grid.innerHTML = '';
  if (sheetMode) {
    sheetList().forEach(it => {
      const c = document.createElement('div');
      c.className = 'cell' + (it.key === sheetCur ? ' cur' : '');
      c.innerHTML = `<img loading="lazy" src="${it.src}"><div>${it.zh} 合并图（${it.count}帧）</div>`;
      c.onclick = () => { sheetCur = it.key; if (it.key !== '__overview__') { curState = it.key; $('stateSel').value = curState; } fillTabs(); show(); };
      grid.appendChild(c);
    });
    return;
  }
  if (cmp) {
    const list = visibleStates();
    list.forEach(s => {
      const g = groupOf('blaze', s.key) || GROUPS.find(x => x.state === s.key);
      const c = document.createElement('div');
      c.className = 'cell' + (s.key === curState ? ' cur' : '');
      c.innerHTML = `<img loading="lazy" src="${g.frames[Math.min(fi, g.frames.length-1)].src}"><div>${s.zh} · 点选切换</div>`;
      c.onclick = () => { curState = s.key; fi = 0; $('stateSel').value = curState; fillTabs(); show(); };
      grid.appendChild(c);
    });
    return;
  }
  const g = groupOf(curChar, curState);
  g.frames.forEach((fr, i) => {
    const c = document.createElement('div'); c.className = 'cell' + (i === fi ? ' cur' : '');
    c.innerHTML = `<img loading="lazy" src="${fr.src}"><div>第 ${fr.f} 帧 · sf ${fr.st}</div>`;
    c.onclick = () => { fi = i; show(); };
    grid.appendChild(c);
  });
}
function cmpFrame(st) { return null; }
function show() {
  const vis = visibleStates();
  const idx = vis.findIndex(s => s.key === curState);
  if (idx < 0) return;
  const g = groupOf(curChar, curState);
  if (sheetMode) {
    const list = sheetList();
    let si = list.findIndex(it => it.key === sheetCur);
    if (si < 0) { si = 0; sheetCur = list[0].key; }
    const it = list[si];
    $('count').textContent = `合并图 ${si + 1} / ${list.length}`;
    $('view').src = it.src;
    const chZh = CHARS.find(c => c.id === curChar).zh;
    $('meta').innerHTML = `<div>模式：<b>合并大图</b></div><div>角色：${chZh}</div><div>内容：${it.zh}</div><div>包含：<b>${it.count}</b> ${it.key === '__overview__' ? '个状态代表帧' : '帧连续画面'}</div><div style="margin-top:8px"><a href="${it.src}" target="_blank" style="display:inline-block;background:#e8590c;color:#fff;text-decoration:none;padding:4px 10px;border-radius:5px">在新标签页打开原图 ↗</a></div><div style="margin-top:6px" class="dim">点击左侧大图也可放大查看；底部可切换其它状态合并图。</div><div style="margin-top:8px" class="dim">← / → 切换合并图<br>[ / ] 上一/下一状态合并图<br>空格 自动轮播合并图</div>`;
    document.querySelectorAll('#grid .cell').forEach((el, i) => el.classList.toggle('cur', i === si));
    const cur = $('grid').children[si];
    if (cur) {
      if (cur.offsetTop < $('grid').scrollTop) $('grid').scrollTop = cur.offsetTop - 4;
      else if (cur.offsetTop + cur.offsetHeight > $('grid').scrollTop + $('grid').clientHeight) $('grid').scrollTop = cur.offsetTop + cur.offsetHeight - $('grid').clientHeight + 4;
    }
    history.replaceState(null, '', `#mode=sheet&char=${curChar}&state=${it.key}`);
    return;
  }
  if (fi >= g.frames.length) fi = g.frames.length - 1;
  $('count').textContent = cmp ? `状态 ${idx + 1} / ${vis.length}` : `第 ${fi + 1} / ${g.frames.length} 张`;
  if (cmp) {
    const cells = document.querySelectorAll('#cmpGrid .cmpCell');
    cells.forEach((cell, i) => {
      const ch = CHARS[i];
      const cg = groupOf(ch.id, curState);
      const fr = cg ? cg.frames[Math.min(fi, cg.frames.length - 1)] : null;
      const im = cell.querySelector('img');
      if (fr) { im.src = fr.src; im.style.display = ''; } else { im.style.display = 'none'; }
      cell.querySelector('span').textContent = `${ch.zh} · 第 ${fr ? fr.f : '-'} 帧`;
    });
    const first = groupOf(CHARS[0].id, curState).frames[fi];
    $('meta').innerHTML = `<div>模式：<b>四角色同状态</b></div><div>状态：${STATES.find(s => s.key === curState).zh}</div><div>状态帧序号：第 ${first.f} 帧</div><div style="margin-top:6px" class="dim">各角色帧序列长度不同时按末尾对齐；切到单角色可看精确帧。</div><div style="margin-top:8px">← / → 切状态<br>[ / ] 或 1–4 切角色<br>空格 自动播放状态</div>`;
  } else {
    const fr = g.frames[fi];
    $('view').src = fr.src;
    const stZh = STATES.find(s => s.key === curState).zh;
    const zhOf = (k) => (STATES.find(s => s.key === k) || {}).zh || k;
    $('meta').innerHTML = `<div>角色：${g.charZh}</div><div>状态：${stZh}</div><div>目录：${g.charZh}/${stZh}/</div><div>文件名：frame_${String(fr.f).padStart(2,'0')}.jpg</div><div>当前帧：<b>${fr.f}</b></div><div>角色状态帧：第 ${fr.st} 帧</div><div>画面状态：${zhOf(fr.state)}</div><div>对手状态：${zhOf(fr.p2)}</div><div style="margin-top:8px" class="dim">← / → 逐帧移动<br>[ / ] 上一/下一状态<br>空格 播放/暂停<br>地址栏 hash 可直达本帧</div>`;
    // 预加载前后帧，播放不闪黑
    if (g.frames[fi + 1]) preloaded(g.frames[fi + 1].src);
    if (g.frames[fi - 1]) preloaded(g.frames[fi - 1].src);
  }
  document.querySelectorAll('#grid .cell').forEach((el, i) => {
    el.classList.toggle('cur', cmp ? visibleStates()[i] && visibleStates()[i].key === curState : i === fi);
  });
  const grid = $('grid');
  if (!cmp) {
    const cur = grid.children[fi];
    if (cur) {
      if (cur.offsetTop < grid.scrollTop) grid.scrollTop = cur.offsetTop - 4;
      else if (cur.offsetTop + cur.offsetHeight > grid.scrollTop + grid.clientHeight) grid.scrollTop = cur.offsetTop + cur.offsetHeight - grid.clientHeight + 4;
    }
  }
  history.replaceState(null, '', `#mode=${cmp ? 'compare' : 'single'}&char=${curChar}&state=${curState}&f=${fi}`);
}
function sync() { markCatBtns(); fillCharSel(); fillStateSel(); fillTabs(); buildGrid(); show(); }
function stepFrame(d) {
  if (sheetMode) {
    const list = sheetList(); if (!list.length) return;
    const si = Math.max(0, list.findIndex(it => it.key === sheetCur));
    const next = list[(si + d + list.length) % list.length];
    sheetCur = next.key;
    if (next.key !== '__overview__') { curState = next.key; $('stateSel').value = curState; }
    fillTabs(); buildGrid(); show();
    return;
  }
  const g = groupOf(curChar, curState); if (!g) return;
  fi = (fi + d + g.frames.length) % g.frames.length;
  if (cmp) buildGrid();
  show();
}
function stepState(d) {
  if (sheetMode) {
    stepFrame(d);
    return;
  }
  const vis = visibleStates(); if (!vis.length) return;
  const i = vis.findIndex(s => s.key === curState);
  curState = vis[(i + d + vis.length) % vis.length].key;
  fi = 0;
  fillStateSel(); fillTabs(); buildGrid(); show();
}
function togglePlay() {
  if (timer) { clearInterval(timer); timer = null; $('play').textContent = '播放'; $('play').classList.remove('on'); return; }
  $('play').textContent = '暂停'; $('play').classList.add('on');
  timer = setInterval(() => { if (cmp || sheetMode) stepFrame(1); else stepFrame(1); }, sheetMode ? Math.max(1200, Number($('speed').value)) : Number($('speed').value));
}
document.querySelectorAll('button').forEach(b => b.addEventListener('click', () => b.blur()));
document.querySelectorAll('.catbtn').forEach(b => b.onclick = () => {
  curCat = b.dataset.cat;
  if (!visibleStates().some(s => s.key === curState)) { curState = visibleStates()[0].key; fi = 0; }
  sync();
});
$('sheetBtn').onclick = () => { sheetMode = !sheetMode; if (sheetMode) { cmp = false; sheetCur = curState; } else { if (timer) togglePlay(); } sync(); };
$('cmpBtn').onclick = () => { cmp = !cmp; if (cmp) { sheetMode = false; if (timer) togglePlay(); } if (!cmp) fi = Math.min(fi, groupOf(curChar, curState).frames.length - 1); else fi = 0; sync(); };
$('charSel').onchange = () => { curChar = $('charSel').value; fi = 0; if (!groupOf(curChar, curState)) curState = visibleStates()[0].key; if (sheetMode && sheetCur !== '__overview__') sheetCur = curState; sync(); };
$('stateSel').onchange = () => { curState = $('stateSel').value; sheetCur = curState; fi = 0; fillTabs(); buildGrid(); show(); };
$('view').onclick = () => { if (sheetMode) window.open($('view').src, '_blank'); };
$('prev').onclick = () => stepFrame(-1);
$('next').onclick = () => stepFrame(1);
$('prevSt').onclick = () => stepState(-1);
$('nextSt').onclick = () => stepState(1);
$('play').onclick = togglePlay;
$('speed').onchange = () => { if (timer) { togglePlay(); togglePlay(); } };
window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'SELECT') return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); if (cmp) stepState(-1); else stepFrame(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); if (cmp) stepState(1); else stepFrame(1); }
  if (e.key === 'm' || e.key === 'M') { $('sheetBtn').click(); }
  if (e.key === '[') { e.preventDefault(); stepState(-1); }
  if (e.key === ']') { e.preventDefault(); stepState(1); }
  if (e.key === ' ') { e.preventDefault(); if (!e.repeat) togglePlay(); }
  if (e.key >= '1' && e.key <= '4') { const ch = CHARS[Number(e.key) - 1]; if (ch && groupOf(ch.id, curState)) { curChar = ch.id; cmp = false; fi = 0; sync(); } }
});
window.addEventListener('hashchange', () => { applyHash(); sync(); });
sync();
</script></body></html>'''

html = (TPL.replace('__NG__', str(len(GROUPS)))
        .replace('__NT__', str(total))
        .replace('__CHARS__', json.dumps(CHARS, ensure_ascii=False))
        .replace('__STATES__', json.dumps(meta_states, ensure_ascii=False))
        .replace('__GROUPS__', json.dumps(GROUPS, ensure_ascii=False))
        .replace('__SHEETS__', json.dumps(SHEETS, ensure_ascii=False))
        .replace('__OV_SHEETS__', json.dumps(OV_SHEETS, ensure_ascii=False)))

out_file = os.path.join(root, '逐帧浏览.html')
with open(out_file, 'w', encoding='utf-8') as f:
    f.write(html)
print('OK', out_file, len(GROUPS), total)