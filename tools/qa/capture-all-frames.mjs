import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE = 'http://127.0.0.1:4173/';
const outRoot = process.argv[2];
const jobsFile = process.argv[3];
const WORKERS = Number(process.argv[4] || 4);

fs.mkdirSync(outRoot, { recursive: true });
const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function makeWorker(idx) {
  const port = 19400 + idx;
  const userDataDir = path.join(process.env.TEMP, `comic-ko-all-${process.pid}-${idx}`);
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
  await send('Page.navigate', { url: BASE + '?qa=1&move=SP1&frame=0' });
  for (let i = 0; i < 150; i++) {
    let ready = false;
    try { ready = await evalJs(`document.body && document.body.dataset.qaReady === '1'`); } catch { ready = false; }
    if (ready) break;
    await sleep(150);
  }

  return { chrome, send, evalJs, errors, port, userDataDir };
}

async function runTask(w, job) {
  // 每个 task 内连续在同一个页面里步进，不刷新页面
  // 新结构（job.moveZh 存在）：<outRoot>/<角色中文>/<招式中文>/<场景>/
  const folder = job.moveZh
    ? path.join(outRoot, job.charZh || '炎刃', job.moveZh, job.folder)
    : path.join(outRoot, job.folder, job.move);
  fs.mkdirSync(folder, { recursive: true });
  const p1Id = job.charId || 'blaze';
  const p2Id = job.p2Id || (p1Id === 'vexa' ? 'blaze' : 'vexa');

  // 先求终止帧：持续步进直到不再处于 attack 状态（投射技额外等火球命中/飞完，最多 maxFrame）
  const probe = await w.evalJs(`(() => {
    const api = window.__COMIC_KO__;
    const move = ${JSON.stringify(job.move)};
    const gap = ${JSON.stringify(job.gap)};
    const maxFrame = ${job.maxFrame};
    const tail = ${job.tail};
    const p1Id = ${JSON.stringify(p1Id)};
    const p2Id = ${JSON.stringify(p2Id)};
    let endFrame = maxFrame;
    let info = null;
    for (let f = 0; f <= maxFrame; f++) {
      info = api.runQaScenario({ move, frame: f, hitAfter: null, gap, air: ${job.air ? 'true' : 'false'}, p1Id, p2Id });
      // 回到站立 idle 且所有弹道已消失/飞出，再往后录 tail 帧余波
      if (f > 3 && info.p1State === 'idle' && (info.projCount || 0) === 0) {
        endFrame = Math.min(maxFrame, f + tail);
        break;
      }
    }
    return { endFrame, tailInfo: info };
  })()`);

  const endFrame = probe.endFrame;
  const frames = [];
  for (let f = 0; f <= endFrame; f++) {
    const item = await w.evalJs(`(() => {
      const api = window.__COMIC_KO__;
      const info = api.runQaScenario({ move: ${JSON.stringify(job.move)}, frame: ${f}, hitAfter: null, gap: ${JSON.stringify(job.gap)}, air: ${JSON.stringify(!!job.air)}, p1Id: ${JSON.stringify(p1Id)}, p2Id: ${JSON.stringify(p2Id)} });
      const c = document.getElementById('game-canvas');
      return {
        frame: ${f},
        dataUrl: c.toDataURL('image/jpeg', 0.95),
        info: {
          p1State: info.p1State, p1StateFrame: info.p1StateFrame, p2Hp: info.p2Hp,
          hitstopFrames: info.hitstopFrames, projCount: info.projCount, projAge: info.projAge,
          chargeAges: info.chargeAges, burstAges: info.burstAges, impactAges: info.impactAges,
          dissolveAges: info.dissolveAges, segmentAges: info.segmentAges, streamAges: info.streamAges,
        },
      };
    })()`);
    const fname = `frame_${String(f).padStart(2, '0')}.jpg`;
    fs.writeFileSync(path.join(folder, fname), Buffer.from(item.dataUrl.split(',')[1], 'base64'));
    frames.push({ frame: f, file: fname, info: item.info });
  }

  fs.writeFileSync(path.join(folder, '_frames.json'), JSON.stringify({ ...job, endFrame, frames, errors: [...w.errors] }, null, 2));
  return { ...job, endFrame, count: frames.length, errors: [...w.errors] };
}

const queue = [...jobs];
const results = [];
async function workerLoop(idx) {
  const w = await makeWorker(idx);
  try {
    while (queue.length) {
      const job = queue.shift();
      try {
        results.push(await runTask(w, job));
      } catch (err) {
        results.push({ ...job, error: String(err && err.message ? err.message : err) });
      }
    }
  } finally {
    try { w.chrome.kill('SIGKILL'); } catch {}
    await new Promise((res) => {
      const t = setTimeout(res, 2000);
      try { w.chrome.once('exit', () => { clearTimeout(t); res(); }); } catch { clearTimeout(t); res(); }
    });
    await sleep(300);
    try { fs.rmSync(w.userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); } catch {}
  }
}

const t0 = Date.now();
const n = Math.min(WORKERS, jobs.length);
await Promise.all(Array.from({ length: n }, (_, i) => workerLoop(i)));
results.sort((a, b) => jobs.indexOf(a) - jobs.indexOf(b));
fs.writeFileSync(path.join(outRoot, '_summary.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify({
  seconds: Math.round((Date.now() - t0) / 1000),
  tasks: results.length,
  totalFrames: results.reduce((s, r) => s + (r.count || 0), 0),
  failures: results.filter((r) => r.error).map((r) => ({ folder: r.folder, move: r.move, error: r.error })),
  nonEmptyErrors: results.filter((r) => r.errors && r.errors.length).map((r) => ({ move: r.move, folder: r.folder, errors: r.errors })),
}, null, 2));

