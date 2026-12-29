// 非攻击状态逐帧截图：idle / walk / crouch / jump / dash / roll / 受击 / 倒地 / 被抓 等
// 用法：node tools/qa/capture-states.mjs "qa-review/非攻击状态截图" [blaze|all] [workers]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE = 'http://127.0.0.1:4173/';
const outRoot = process.argv[2] || 'qa-review/非攻击状态截图';
const scope = process.argv[3] || 'blaze';
const WORKERS = Number(process.argv[4] || 2);

const CHARS = [
  { id: 'blaze', zh: '炎刃', p2: 'vexa' },
  { id: 'vexa', zh: '岚', p2: 'blaze' },
  { id: 'titan', zh: '铁岳', p2: 'blaze' },
  { id: 'kage', zh: '夜鸦', p2: 'blaze' },
];

// 非攻击状态清单（顺序即总览顺序）；max = 逐帧截到的最大 stateFrame，auto = 一直截到离开该状态
const STATES = [
  { key: 'idle', zh: '待机', en: 'idle', max: 15, pick: [2, 7, 13], hero: 6 },
  { key: 'walk', zh: '前进', en: 'walk', max: 17, pick: [0, 3, 6, 9, 12, 15], hero: 6 },
  { key: 'walkback', zh: '后退', en: 'walk(back)', max: 11, pick: [0, 4, 8], hero: 4 },
  { key: 'crouch', zh: '下蹲', en: 'crouch', max: 3, pick: [1, 3], hero: 2 },
  { key: 'jumpsquat', zh: '起跳预备', en: 'jumpsquat', max: 2, pick: [0, 2], hero: 1 },
  { key: 'jump', zh: '滞空', en: 'jump', auto: true, pick: [0, 6, 12, 18, 24, 30, 36], hero: 14 },
  { key: 'landing', zh: '落地缓冲', en: 'landing', max: 3, pick: [0, 2], hero: 1 },
  { key: 'dash', zh: '前冲', en: 'dash', max: 17, pick: [0, 4, 8, 12, 16], hero: 8 },
  { key: 'backdash', zh: '疾退', en: 'backdash', auto: true, pick: [0, 4, 8, 12, 16, 20], hero: 6 },
  { key: 'roll', zh: '翻滚', en: 'roll', max: 23, pick: [0, 6, 12, 18, 23], hero: 10 },
  { key: 'blockstun', zh: '防御硬直', en: 'blockstun', max: 15, pick: [0, 5], hero: 3 },
  { key: 'guardBreak', zh: '破防硬直', en: 'guardBreak', max: 19, pick: [0, 4, 8], hero: 4 },
  { key: 'hitstun', zh: '受击硬直', en: 'hitstun', max: 13, pick: [0, 3, 8], hero: 2 },
  { key: 'launch', zh: '击飞', en: 'launch', auto: true, pick: [0, 5, 10, 15], hero: 8 },
  { key: 'knockdown', zh: '倒地', en: 'knockdown', max: 25, pick: [0, 2, 6], hero: 3 },
  { key: 'wakeup', zh: '起身', en: 'wakeup', max: 9, pick: [0, 5], hero: 5 },
  { key: 'grabbed', zh: '被抓', en: 'grabbed', max: 11, gap: 60, pick: [0, 5, 11], hero: 5 },
  { key: 'ko', zh: 'KO', en: 'ko', max: 39, pick: [0, 6, 12, 20, 30, 39], hero: 24 },
  { key: 'victory', zh: '胜利', en: 'victory', max: 11, pick: [0, 5, 11], hero: 5 },
];

fs.mkdirSync(outRoot, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function makeWorker(idx) {
  const port = 19420 + idx;
  const userDataDir = path.join(process.env.TEMP, `comic-ko-states-${process.pid}-${idx}`);
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--force-device-scale-factor=1',
    `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`,
    '--window-size=1280,720', 'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(200);
  }
  if (!wsUrl) { chrome.kill('SIGKILL'); throw new Error(`CDP not ready on ${port}`); }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      errors.push('EXCEPTION: ' + (d?.exception?.description || d?.text || ''));
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push('CONSOLE: ' + msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + '?qa=1&state=idle&frame=0' });
  for (let i = 0; i < 150; i++) {
    let ready = false;
    try { ready = await evalJs(`document.body && document.body.dataset.qaReady === '1'`); } catch { ready = false; }
    if (ready) break;
    await sleep(150);
  }

  return { chrome, send, evalJs, errors, port, userDataDir };
}

const chars = scope === 'all' ? CHARS : CHARS.filter((c) => c.id === scope);
const jobs = [];
for (const ch of chars) {
  for (const st of STATES) {
    jobs.push({
      ch, st,
      frames: scope === 'all' && ch.id !== 'blaze' ? st.pick : null,
    });
  }
}

const queue = [...jobs];
const summary = [];
let totalFrames = 0;
let totalSkipped = 0;

async function workerLoop(idx) {
  const w = await makeWorker(idx);
  try {
    while (queue.length) {
      const job = queue.shift();
      const { ch, st } = job;
      const folder = path.join(outRoot, ch.zh, st.zh);
      fs.mkdirSync(folder, { recursive: true });
      const frames = [];
      const gap = st.gap ?? null;

      if (job.frames) {
        // 指定抽样帧
        for (const f of job.frames) {
          const r = await w.evalJs(`(() => {
            const api = window.__COMIC_KO__;
            const info = api.runQaStateScenario({ state: ${JSON.stringify(st.key)}, frame: ${f}, p1Id: ${JSON.stringify(ch.id)}, p2Id: ${JSON.stringify(ch.p2)}, gap: ${gap === null ? 'null' : gap} });
            return { info, dataUrl: document.getElementById('game-canvas').toDataURL('image/jpeg', 0.95) };
          })()`);
          if (!r.info.reached) { totalSkipped++; continue; }
          const fname = `frame_${String(f).padStart(2, '0')}.jpg`;
          fs.writeFileSync(path.join(folder, fname), Buffer.from(r.dataUrl.split(',')[1], 'base64'));
          frames.push({ frame: f, file: fname, info: r.info });
        }
      } else {
        // 逐帧：从 0 一直到离开该状态（或到 max）
        const limit = st.auto ? 400 : st.max;
        for (let f = 0; f <= limit; f++) {
          const r = await w.evalJs(`(() => {
            const api = window.__COMIC_KO__;
            const info = api.runQaStateScenario({ state: ${JSON.stringify(st.key)}, frame: ${f}, p1Id: ${JSON.stringify(ch.id)}, p2Id: ${JSON.stringify(ch.p2)}, gap: ${gap === null ? 'null' : gap} });
            return { info, dataUrl: document.getElementById('game-canvas').toDataURL('image/jpeg', 0.95) };
          })()`);
          if (!r.info.reached) {
            if (st.auto && f > 0) break;
            totalSkipped++;
            if (st.auto) break;
            continue;
          }
          const fname = `frame_${String(f).padStart(2, '0')}.jpg`;
          fs.writeFileSync(path.join(folder, fname), Buffer.from(r.dataUrl.split(',')[1], 'base64'));
          frames.push({ frame: f, file: fname, info: r.info });
        }
      }

      fs.writeFileSync(path.join(folder, '_frames.json'), JSON.stringify({
        char: ch.id, charZh: ch.zh, state: st.key, stateDir: st.zh, label: st.zh, frames,
      }, null, 2));
      totalFrames += frames.length;
      summary.push({ char: ch.id, charZh: ch.zh, state: st.key, count: frames.length, lastFrame: frames.length ? frames[frames.length - 1].frame : null });
      console.log(`[${ch.id}/${st.key}] ${frames.length} frames`);
    }
  } finally {
    try { w.chrome.kill('SIGKILL'); } catch {}
    await new Promise((res) => {
      const t = setTimeout(res, 2000);
      try { w.chrome.once('exit', () => { clearTimeout(t); res(); }); } catch { clearTimeout(t); res(); }
    });
    await sleep(200);
    try { fs.rmSync(w.userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); } catch {}
  }
}

const t0 = Date.now();
await Promise.all(Array.from({ length: Math.min(WORKERS, jobs.length) }, (_, i) => workerLoop(i)));
fs.writeFileSync(path.join(outRoot, '_summary.json'), JSON.stringify({
  scope, chars: chars.map((c) => c.id), states: STATES.map((s) => ({ key: s.key, zh: s.zh, en: s.en })),
  totalFrames, skipped: totalSkipped, seconds: Math.round((Date.now() - t0) / 1000), jobs: summary,
}, null, 2));
console.log(JSON.stringify({ seconds: Math.round((Date.now() - t0) / 1000), totalFrames, skipped: totalSkipped }, null, 2));