#!/usr/bin/env node
/**
 * 零第三方依赖 WebP Sprite Atlas 打包工具
 * -----------------------------------------
 * 使用 Node.js 内置模块 + 本地临时 HTTP 服务 + 无头 Chrome CDP
 * 读取 src/spriteMeta.js 中的 SPRITE_META.fighters 与 SPRITE_META.vfx，
 * 按角色与 VFX 分组进行 2D 装箱（高度降序 Shelf First-Fit，2px 透明间距，上限 4096×4096），
 * 收缩至最小包络尺寸并导出 WebP 图集与 src/atlasMeta.js。
 *
 * 用法：
 *   node tools/build_atlases.mjs
 *   node tools/build_atlases.mjs --quality=0.88 --max-size=4096 --padding=2
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT_DIR, 'assets');
const ATLAS_DIR = path.join(ASSETS_DIR, 'atlases');
const SPRITE_META_PATH = path.join(ROOT_DIR, 'src', 'spriteMeta.js');
const ATLAS_META_PATH = path.join(ROOT_DIR, 'src', 'atlasMeta.js');

const DEFAULT_CHROME_PATHS = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

// 解析 CLI 参数
function parseArgs(argv) {
  const opts = {
    quality: 0.88,
    maxSize: 4096,
    padding: 2,
    userDataDir: '',
  };
  for (const arg of argv) {
    if (arg.startsWith('--quality=')) {
      opts.quality = Number(arg.slice('--quality='.length));
    } else if (arg.startsWith('--max-size=')) {
      opts.maxSize = Number(arg.slice('--max-size='.length));
    } else if (arg.startsWith('--padding=')) {
      opts.padding = Number(arg.slice('--padding='.length));
    } else if (arg.startsWith('--user-data-dir=')) {
      opts.userDataDir = arg.slice('--user-data-dir='.length);
    } else if (arg === '--help' || arg === '-h') {
      console.log('用法: node tools/build_atlases.mjs [--quality=0.88] [--max-size=4096] [--padding=2] [--user-data-dir=...]');
      process.exit(0);
    }
  }
  if (!Number.isFinite(opts.quality) || opts.quality <= 0 || opts.quality > 1) {
    throw new Error(`无效的 --quality 参数: ${opts.quality} (范围 (0, 1])`);
  }
  if (!Number.isInteger(opts.maxSize) || opts.maxSize < 256 || opts.maxSize > 16384) {
    throw new Error(`无效的 --max-size 参数: ${opts.maxSize}`);
  }
  if (!Number.isInteger(opts.padding) || opts.padding < 0 || opts.padding > 64) {
    throw new Error(`无效的 --padding 参数: ${opts.padding}`);
  }
  return opts;
}

function findChrome() {
  for (const p of DEFAULT_CHROME_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`未找到 Chrome 可执行文件，请设置环境变量 CHROME_PATH。已检查: ${DEFAULT_CHROME_PATHS.join(', ')}`);
}

// 构造打包页面 HTML（包含高度降序 Shelf First-Fit 装箱与 WebP 导出逻辑）
const PACKER_HTML = `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>WebP Sprite Atlas Packer</title></head>
<body>
<script>
async function loadImages(entries, concurrency = 12) {
  const results = new Array(entries.length);
  let cursor = 0;
  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= entries.length) return;
      const item = entries[idx];
      const img = new Image();
      img.decoding = 'async';
      img.src = item.url;
      await img.decode();
      results[idx] = {
        key: item.key,
        img,
        w: img.naturalWidth,
        h: img.naturalHeight,
      };
    }
  }
  const count = Math.min(concurrency, Math.max(1, entries.length));
  await Promise.all(Array.from({ length: count }, () => worker()));
  return results;
}

// 高度降序 Shelf First-Fit 装箱：优先复用已有且高度够用的货架以提升填充率
function packShelves(items, maxSize, padding) {
  const sorted = [...items].sort((a, b) => {
    if (b.h !== a.h) return b.h - a.h;
    if (b.w !== a.w) return b.w - a.w;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });

  const pages = [];
  for (const item of sorted) {
    if (item.w + padding * 2 > maxSize || item.h + padding * 2 > maxSize) {
      throw new Error(
        \`帧 "\${item.key}" 尺寸 \${item.w}x\${item.h} 加上 \${padding}px 间距后超过图集上限 \${maxSize}x\${maxSize}\`
      );
    }

    let placed = false;
    // 尝试放入现有页面的某条货架（优先选择剩余宽度最合适 / 最早可容纳的货架）
    for (let pi = 0; pi < pages.length && !placed; pi++) {
      const page = pages[pi];
      for (const shelf of page.shelves) {
        if (item.h <= shelf.h && shelf.cursorX + item.w + padding <= maxSize) {
          page.placements.push({
            key: item.key,
            img: item.img,
            x: shelf.cursorX,
            y: shelf.y,
            w: item.w,
            h: item.h,
          });
          shelf.cursorX += item.w + padding;
          if (shelf.cursorX > page.usedW) page.usedW = shelf.cursorX;
          placed = true;
          break;
        }
      }
      // 尝试在当前页面新开一条货架
      if (!placed && page.cursorY + item.h + padding <= maxSize) {
        const shelf = {
          y: page.cursorY,
          h: item.h,
          cursorX: padding + item.w + padding,
        };
        page.shelves.push(shelf);
        page.placements.push({
          key: item.key,
          img: item.img,
          x: padding,
          y: shelf.y,
          w: item.w,
          h: item.h,
        });
        page.cursorY += item.h + padding;
        if (shelf.cursorX > page.usedW) page.usedW = shelf.cursorX;
        if (page.cursorY > page.usedH) page.usedH = page.cursorY;
        placed = true;
      }
    }

    // 所有现有页面放不下，新建一页
    if (!placed) {
      const shelf = {
        y: padding,
        h: item.h,
        cursorX: padding + item.w + padding,
      };
      pages.push({
        shelves: [shelf],
        cursorY: padding + item.h + padding,
        usedW: shelf.cursorX,
        usedH: padding + item.h + padding,
        placements: [
          {
            key: item.key,
            img: item.img,
            x: padding,
            y: padding,
            w: item.w,
            h: item.h,
          },
        ],
      });
    }
  }

  return pages.map((page) => ({
    width: Math.max(1, Math.min(maxSize, page.usedW)),
    height: Math.max(1, Math.min(maxSize, page.usedH)),
    placements: page.placements,
  }));
}

window.__packGroup = async function (spec) {
  const { prefix, entries, maxSize, padding, quality } = spec;
  const loaded = await loadImages(entries, 12);
  const pages = packShelves(loaded, maxSize, padding);

  const pageMeta = [];
  const framesMap = {};
  const keyOrder = entries.map((e) => e.key);
  const rawFrames = new Map();

  for (let p = 0; p < pages.length; p++) {
    const page = pages[p];
    const canvas = document.createElement('canvas');
    canvas.width = page.width;
    canvas.height = page.height;
    const ctx = canvas.getContext('2d', { alpha: true });
    ctx.clearRect(0, 0, page.width, page.height);

    for (const pl of page.placements) {
      ctx.drawImage(pl.img, pl.x, pl.y, pl.w, pl.h);
      rawFrames.set(pl.key, {
        p,
        x: pl.x,
        y: pl.y,
        w: pl.w,
        h: pl.h,
      });
    }

    const dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp;base64,')) {
      throw new Error('浏览器未输出 WebP Data URL: ' + dataUrl.slice(0, 40));
    }

    const fileName = \`\${prefix}_\${p}.webp\`;
    const saveRes = await fetch('/__save?name=' + encodeURIComponent(fileName), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: dataUrl,
    });
    if (!saveRes.ok) {
      throw new Error(\`保存 \${fileName} 失败: HTTP \${saveRes.status}\`);
    }
    const savedInfo = await saveRes.json();

    // 及时释放画布内存
    canvas.width = 0;
    canvas.height = 0;

    pageMeta.push({
      file: fileName,
      width: page.width,
      height: page.height,
      bytes: savedInfo.bytes,
      frameCount: page.placements.length,
    });
  }

  // 释放图片引用
  for (const item of loaded) {
    item.img.src = '';
    item.img = null;
  }

  // 按源元数据顺序输出 frames
  for (const k of keyOrder) {
    framesMap[k] = rawFrames.get(k);
  }

  return {
    pages: pageMeta,
    frames: framesMap,
  };
};
</script>
</body>
</html>`;

// 启动本地临时静态服务 + 保存端点
function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');

        if (reqUrl.pathname === '/' || reqUrl.pathname === '/index.html') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(PACKER_HTML);
          return;
        }

        if (reqUrl.pathname === '/__save' && req.method === 'POST') {
          const name = path.basename(reqUrl.searchParams.get('name') || '');
          if (!/^[a-z0-9_.-]+\.webp$/i.test(name)) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'invalid filename' }));
            return;
          }
          const chunks = [];
          req.on('data', (chunk) => chunks.push(chunk));
          req.on('end', () => {
            try {
              const dataUrl = Buffer.concat(chunks).toString('utf8');
              const marker = 'data:image/webp;base64,';
              if (!dataUrl.startsWith(marker)) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'not a webp data URL' }));
                return;
              }
              const buf = Buffer.from(dataUrl.slice(marker.length), 'base64');
              const outPath = path.join(ATLAS_DIR, name);
              fs.writeFileSync(outPath, buf);
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: true, bytes: buf.length }));
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: String(err) }));
            }
          });
          return;
        }

        if (reqUrl.pathname.startsWith('/assets/')) {
          const rel = decodeURIComponent(reqUrl.pathname.slice('/assets/'.length));
          const resolved = path.resolve(ASSETS_DIR, rel);
          if (!resolved.startsWith(ASSETS_DIR + path.sep) && resolved !== ASSETS_DIR) {
            res.writeHead(403);
            res.end('Forbidden');
            return;
          }
          if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
            res.writeHead(404);
            res.end('Not found');
            return;
          }
          const ext = path.extname(resolved).toLowerCase();
          const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'application/octet-stream';
          res.writeHead(200, { 'Content-Type': mime });
          fs.createReadStream(resolved).pipe(res);
          return;
        }

        res.writeHead(404);
        res.end('Not found');
      } catch (err) {
        res.writeHead(500);
        res.end(String(err));
      }
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

// 启动无头 Chrome 并获取 CDP 端口
function launchChrome(chromePath, userDataDir, startUrl) {
  return new Promise((resolve, reject) => {
    const args = [
      '--headless=new',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-sync',
      '--no-first-run',
      '--mute-audio',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      startUrl,
    ];

    const proc = spawn(chromePath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderrBuf = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        proc.kill();
        reject(new Error(`启动无头 Chrome 超时。stderr:\n${stderrBuf}`));
      }
    }, 20000);

    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderrBuf += text;
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)\/[^\s]+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ proc, debugPort: Number(match[2]), browserWsUrl: match[1] });
      }
    });

    proc.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    proc.on('exit', (code, signal) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`无头 Chrome 提前退出 (code=${code}, signal=${signal})。stderr:\n${stderrBuf}`));
      }
    });
  });
}

async function waitForPageTarget(debugPort, expectedHost, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.url && t.url.includes(expectedHost));
        if (page && page.webSocketDebuggerUrl) {
          return page.webSocketDebuggerUrl;
        }
      }
    } catch {
      // ignore retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('未能获取无头 Chrome 页面 CDP WebSocket 地址');
}

// 极简 CDP 客户端（基于 Node 24 原生 WebSocket）
class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.ws = null;
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve(), { once: true });
      ws.addEventListener('error', (ev) => reject(new Error(`CDP WebSocket 连接失败: ${ev.message || ev}`)), { once: true });
      ws.addEventListener('message', (ev) => {
        let msg;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) {
            rej(new Error(`CDP 错误: ${JSON.stringify(msg.error)}`));
          } else {
            res(msg.result);
          }
        }
      });
      ws.addEventListener('close', () => {
        for (const { reject: rej } of this.pending.values()) {
          rej(new Error('CDP 连接已关闭'));
        }
        this.pending.clear();
      });
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'JS 执行异常';
      throw new Error(detail);
    }
    return result.result?.value;
  }

  close() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
    }
  }
}

// 格式化生成 src/atlasMeta.js 内容（紧凑易读）
function formatAtlasMetaJs(atlasMeta) {
  const lines = [
    '// 自动生成：由 tools/build_atlases.mjs 打包的 WebP Sprite Atlas 清单',
    'export const ATLAS_META = {',
    '  fighters: {',
  ];

  const fighterIds = Object.keys(atlasMeta.fighters);
  fighterIds.forEach((cid, fIdx) => {
    const f = atlasMeta.fighters[cid];
    lines.push(`    ${JSON.stringify(cid)}: {`);
    lines.push(`      pages: [${f.pages.map((p) => JSON.stringify(p)).join(', ')}],`);
    lines.push('      frames: {');
    const frameKeys = Object.keys(f.frames);
    frameKeys.forEach((fk, kIdx) => {
      const r = f.frames[fk];
      const comma = kIdx < frameKeys.length - 1 ? ',' : '';
      lines.push(`        ${JSON.stringify(fk)}: { p: ${r.p}, x: ${r.x}, y: ${r.y}, w: ${r.w}, h: ${r.h} }${comma}`);
    });
    lines.push('      }');
    lines.push(`    }${fIdx < fighterIds.length - 1 ? ',' : ''}`);
  });

  lines.push('  },');
  lines.push('  vfx: {');
  lines.push(`    pages: [${atlasMeta.vfx.pages.map((p) => JSON.stringify(p)).join(', ')}],`);
  lines.push('    frames: {');
  const vfxKeys = Object.keys(atlasMeta.vfx.frames);
  vfxKeys.forEach((vk, vIdx) => {
    const r = atlasMeta.vfx.frames[vk];
    const comma = vIdx < vfxKeys.length - 1 ? ',' : '';
    lines.push(`      ${JSON.stringify(vk)}: { p: ${r.p}, x: ${r.x}, y: ${r.y}, w: ${r.w}, h: ${r.h} }${comma}`);
  });
  lines.push('    }');
  lines.push('  }');
  lines.push('};');
  lines.push('');
  return lines.join('\n');
}

function mb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const chromePath = findChrome();

  // 导入 SPRITE_META
  const { SPRITE_META } = await import(pathToFileURL(SPRITE_META_PATH).href);
  if (!SPRITE_META || !SPRITE_META.fighters || !SPRITE_META.vfx) {
    throw new Error('src/spriteMeta.js 缺少 SPRITE_META.fighters 或 SPRITE_META.vfx');
  }

  // 准备输出目录并清理旧图集文件（绝不触碰 assets/sprites 与 assets/vfx）
  fs.mkdirSync(ATLAS_DIR, { recursive: true });
  for (const name of fs.readdirSync(ATLAS_DIR)) {
    if (/^(fighter_.+|vfx)_\d+\.webp$/i.test(name)) {
      fs.unlinkSync(path.join(ATLAS_DIR, name));
    }
  }

  // 构建待打包分组列表
  const groups = [];
  let totalSrcFrames = 0;
  let totalSrcBytes = 0;

  for (const [cid, data] of Object.entries(SPRITE_META.fighters)) {
    const entries = Object.keys(data.frames).map((key) => {
      const diskPath = path.join(ASSETS_DIR, 'sprites', cid, `${key}.png`);
      if (!fs.existsSync(diskPath)) {
        throw new Error(`缺失源图片: ${diskPath}`);
      }
      const bytes = fs.statSync(diskPath).size;
      totalSrcBytes += bytes;
      totalSrcFrames++;
      return {
        key,
        url: `/assets/sprites/${encodeURIComponent(cid)}/${encodeURIComponent(key)}.png`,
        srcBytes: bytes,
      };
    });
    groups.push({ type: 'fighter', id: cid, prefix: `fighter_${cid}`, entries });
  }

  const vfxEntries = Object.keys(SPRITE_META.vfx).map((key) => {
    const diskPath = path.join(ASSETS_DIR, 'vfx', `${key}.png`);
    if (!fs.existsSync(diskPath)) {
      throw new Error(`缺失源图片: ${diskPath}`);
    }
    const bytes = fs.statSync(diskPath).size;
    totalSrcBytes += bytes;
    totalSrcFrames++;
    return {
      key,
      url: `/assets/vfx/${encodeURIComponent(key)}.png`,
      srcBytes: bytes,
    };
  });
  groups.push({ type: 'vfx', id: 'vfx', prefix: 'vfx', entries: vfxEntries });

  const ownTempDir = !opts.userDataDir;
  const userDataDir = opts.userDataDir || path.join(os.tmpdir(), `atlas-chrome-${process.pid}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  console.log(`开始打包 WebP Sprite Atlas (quality=${opts.quality}, maxSize=${opts.maxSize}, padding=${opts.padding}px)...`);
  console.log(`源帧总数: ${totalSrcFrames} 帧 (${mb(totalSrcBytes)} MB)`);

  const { server, port } = await startServer();
  const startUrl = `http://127.0.0.1:${port}/`;
  let chromeProc = null;
  let cdp = null;

  try {
    const launched = await launchChrome(chromePath, userDataDir, startUrl);
    chromeProc = launched.proc;

    const wsUrl = await waitForPageTarget(launched.debugPort, `127.0.0.1:${port}`);
    cdp = new CdpClient(wsUrl);
    await cdp.connect();
    await cdp.send('Runtime.enable');

    // 等待页面脚本就绪
    for (let i = 0; i < 50; i++) {
      const ready = await cdp.evaluate('typeof window.__packGroup === "function"');
      if (ready) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    const atlasMeta = {
      fighters: {},
      vfx: { pages: [], frames: {} },
    };

    let totalOutPages = 0;
    let totalOutBytes = 0;

    for (const group of groups) {
      const groupSrcBytes = group.entries.reduce((sum, e) => sum + e.srcBytes, 0);
      const spec = {
        prefix: group.prefix,
        entries: group.entries.map((e) => ({ key: e.key, url: e.url })),
        maxSize: opts.maxSize,
        padding: opts.padding,
        quality: opts.quality,
      };

      const res = await cdp.evaluate(`window.__packGroup(${JSON.stringify(spec)})`);
      const pagePaths = res.pages.map((p) => `assets/atlases/${p.file}`);
      const groupOutBytes = res.pages.reduce((sum, p) => sum + p.bytes, 0);
      totalOutPages += res.pages.length;
      totalOutBytes += groupOutBytes;

      if (group.type === 'fighter') {
        atlasMeta.fighters[group.id] = { pages: pagePaths, frames: res.frames };
      } else {
        atlasMeta.vfx = { pages: pagePaths, frames: res.frames };
      }

      const ratio = ((1 - groupOutBytes / groupSrcBytes) * 100).toFixed(1);
      console.log(
        `[${group.prefix}] ${group.entries.length} 帧 -> ${res.pages.length} 张图集 | ` +
        `${mb(groupSrcBytes)} MB -> ${mb(groupOutBytes)} MB (节省 ${ratio}%)`
      );
      for (const p of res.pages) {
        console.log(`   - assets/atlases/${p.file} (${p.width}×${p.height}, ${p.frameCount} 帧, ${mb(p.bytes)} MB)`);
      }
    }

    fs.writeFileSync(ATLAS_META_PATH, formatAtlasMetaJs(atlasMeta), 'utf8');
    const totalSaved = ((1 - totalOutBytes / totalSrcBytes) * 100).toFixed(1);
    console.log('------------------------------------------------------------');
    console.log(`已写入元数据: ${path.relative(ROOT_DIR, ATLAS_META_PATH)}`);
    console.log(
      `总计: ${totalSrcFrames} 帧 (${mb(totalSrcBytes)} MB) -> ${totalOutPages} 张 WebP 图集 (${mb(totalOutBytes)} MB), 节省 ${totalSaved}%`
    );
  } finally {
    if (cdp) cdp.close();
    if (chromeProc) {
      chromeProc.kill();
    }
    server.close();
    if (ownTempDir) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        // Windows 下 Chrome 退出时可能短暂占用锁文件，忽略清理失败
      }
    }
  }
}

main().catch((err) => {
  console.error('打包失败:', err);
  process.exit(1);
});
