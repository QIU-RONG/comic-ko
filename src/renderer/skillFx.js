import { GROUND_Y } from '../constants.js';
import { getAttackTipWorld } from '../spriteTuning.js';
import { SKILL_FX_CLIPS, getSkillFxDef } from './skillFxDefs.js';
import { drawSprite, getSpriteSize } from './spriteDraw.js';

function hash2d(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise2d(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy);
  const b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1);
  const d = hash2d(ix + 1, iy + 1);
  return a + (b - a) * (1 - ux) * (1 - uy) + c * ux * (1 - uy) + d * ux * uy;
}

function fbm2d(x, y) {
  return (
    smoothNoise2d(x, y) * 0.56 +
    smoothNoise2d(x * 2.03 + 11.7, y * 2.07 + 3.1) * 0.28 +
    smoothNoise2d(x * 4.11 + 29.3, y * 4.17 + 7.9) * 0.16
  );
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function extractCleanSource(img, width) {
  const { w: srcW, h: srcH } = getSpriteSize(img);
  const ratio = srcH / Math.max(1, srcW);
  const w = width;
  const h = Math.max(1, Math.round(w * ratio));
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  drawSprite(g, img, 0, 0, w, h);
  const imageData = g.getImageData(0, 0, w, h);
  const d = imageData.data;

  // 清理边缘残余绿/灰杂边
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const gv = d[i + 1];
    const b = d[i + 2];
    const a = d[i + 3];
    if (a < 28) {
      d[i + 3] = 0;
      continue;
    }
    const maxRB = Math.max(r, b);
    if (gv > maxRB + 4) {
      d[i + 1] = maxRB;
    }
  }
  return { w, h, data: d };
}

function sampleBilinear(src, w, h, x, y, out, outIdx) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  if (x1 < 0 || y1 < 0 || x0 >= w || y0 >= h) {
    out[outIdx] = 0;
    out[outIdx + 1] = 0;
    out[outIdx + 2] = 0;
    out[outIdx + 3] = 0;
    return;
  }
  const fx = x - x0;
  const fy = y - y0;
  const get = (cx, cy, ch) => (cx < 0 || cy < 0 || cx >= w || cy >= h ? 0 : src[(cy * w + cx) * 4 + ch]);
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  const a00 = get(x0, y0, 3);
  const a10 = get(x1, y0, 3);
  const a01 = get(x0, y1, 3);
  const a11 = get(x1, y1, 3);
  const alpha = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
  if (alpha <= 1) {
    out[outIdx] = 0;
    out[outIdx + 1] = 0;
    out[outIdx + 2] = 0;
    out[outIdx + 3] = 0;
    return;
  }
  for (let ch = 0; ch < 3; ch++) {
    const num =
      get(x0, y0, ch) * a00 * w00 +
      get(x1, y0, ch) * a10 * w10 +
      get(x0, y1, ch) * a01 * w01 +
      get(x1, y1, ch) * a11 * w11;
    out[outIdx + ch] = Math.round(num / alpha);
  }
  out[outIdx + 3] = Math.round(alpha);
}

/** 保留供后续非手绘序列技能复用的流动帧烘焙函数 */
export function bakeFlow(img, { width = 288, frames = 8, amp = 10, anchor = [0.84, 0.5] } = {}) {
  const { w, h, data: src } = extractCleanSource(img, width);
  const out = [];
  for (let f = 0; f < frames; f++) {
    const phase = (f / frames) * Math.PI * 2;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const dstImg = g.createImageData(w, h);
    const dst = dstImg.data;
    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const k = Math.min(1, Math.hypot((u - anchor[0]) * 1.15, (v - anchor[1]) * 1.35) * 1.4);
        const dy = Math.sin(u * Math.PI * 3.2 - phase) * amp * k + Math.cos(u * Math.PI * 5.2 + phase * 2) * amp * 0.28 * k;
        const dx = Math.cos(v * Math.PI * 4.0 + phase) * amp * 0.34 * k;
        sampleBilinear(src, w, h, x + dx, y + dy, dst, (y * w + x) * 4);
      }
    }
    g.putImageData(dstImg, 0, 0);
    out.push(c);
  }
  return out;
}

/** 保留供后续非手绘序列技能复用的破碎消散烘焙函数 */
export function bakeDissolve(img, { width = 288, frames = 6, anchor = [0.84, 0.5] } = {}) {
  const { w, h, data: src } = extractCleanSource(img, width);
  const origMask = new Uint8Array(w * h);
  const noiseField = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = y * w + x;
      origMask[idx] = src[idx * 4 + 3] > 120 ? 1 : 0;
      const dist = Math.min(1, Math.hypot((u - anchor[0]) * 1.15, (v - anchor[1]) * 1.35));
      noiseField[idx] = fbm2d(u * 9.5 + 1.3, v * 5.6 + 2.7) * 0.56 + dist * 0.44;
    }
  }
  const thresholds = [0.76, 0.62, 0.48, 0.34, 0.22, 0.11];
  const out = [];
  for (let f = 0; f < frames; f++) {
    const th = thresholds[Math.min(f, thresholds.length - 1)];
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const dstImg = g.createImageData(w, h);
    const dst = dstImg.data;
    const keptMask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (origMask[i] && noiseField[i] < th) {
        keptMask[i] = 1;
        dst[i * 4] = src[i * 4];
        dst[i * 4 + 1] = src[i * 4 + 1];
        dst[i * 4 + 2] = src[i * 4 + 2];
        dst[i * 4 + 3] = src[i * 4 + 3];
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (!keptMask[idx]) continue;
        let nearCut = false;
        for (let oy = -2; oy <= 2 && !nearCut; oy++) {
          const ny = y + oy;
          if (ny < 0 || ny >= h) continue;
          for (let ox = -2; ox <= 2; ox++) {
            if (ox * ox + oy * oy > 5) continue;
            const nx = x + ox;
            if (nx < 0 || nx >= w) continue;
            const nIdx = ny * w + nx;
            if (origMask[nIdx] && !keptMask[nIdx]) {
              nearCut = true;
              break;
            }
          }
        }
        if (nearCut) {
          dst[idx * 4] = 21;
          dst[idx * 4 + 1] = 23;
          dst[idx * 4 + 2] = 28;
          dst[idx * 4 + 3] = 255;
        }
      }
    }
    g.putImageData(dstImg, 0, 0);
    out.push(c);
  }
  return out;
}

/**
 * 从手绘破碎帧通过像素连通域预拆分出独立带墨线碎块画布。
 */
function extractHandDrawnShards(img, meta) {
  const { w, h } = getSpriteSize(img);
  if (!img || !w || !h) return [];
  const ax = meta?.ax ?? w * 0.5;
  const ay = meta?.ay ?? h * 0.5;

  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  drawSprite(g, img, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h).data;

  const visited = new Uint8Array(w * h);
  const comps = [];
  const stack = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (visited[start] || data[start * 4 + 3] < 40) continue;
      visited[start] = 1;
      stack.length = 0;
      stack.push(start);

      const pixels = [];
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;

      while (stack.length) {
        const idx = stack.pop();
        pixels.push(idx);
        const py = Math.floor(idx / w);
        const px = idx - py * w;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;

        if (py > 0) {
          const ni = idx - w;
          if (!visited[ni] && data[ni * 4 + 3] >= 40) { visited[ni] = 1; stack.push(ni); }
        }
        if (py + 1 < h) {
          const ni = idx + w;
          if (!visited[ni] && data[ni * 4 + 3] >= 40) { visited[ni] = 1; stack.push(ni); }
        }
        if (px > 0) {
          const ni = idx - 1;
          if (!visited[ni] && data[ni * 4 + 3] >= 40) { visited[ni] = 1; stack.push(ni); }
        }
        if (px + 1 < w) {
          const ni = idx + 1;
          if (!visited[ni] && data[ni * 4 + 3] >= 40) { visited[ni] = 1; stack.push(ni); }
        }
      }

      if (pixels.length < 36) continue;
      comps.push({ pixels, minX, maxX, minY, maxY, area: pixels.length });
    }
  }

  // 保留面积最大的 9 块真实手绘带墨线碎块
  comps.sort((a, b) => b.area - a.area);
  return comps.slice(0, 9).map((comp) => {
    const pad = 2;
    const x0 = Math.max(0, comp.minX - pad);
    const y0 = Math.max(0, comp.minY - pad);
    const x1 = Math.min(w - 1, comp.maxX + pad);
    const y1 = Math.min(h - 1, comp.maxY + pad);
    const sw = x1 - x0 + 1;
    const sh = y1 - y0 + 1;
    const sc = makeCanvas(sw, sh);
    const sg = sc.getContext('2d');
    const outImg = sg.createImageData(sw, sh);
    const out = outImg.data;
    for (let i = 0; i < comp.pixels.length; i++) {
      const idx = comp.pixels[i];
      const py = Math.floor(idx / w);
      const px = idx - py * w;
      const dst = ((py - y0) * sw + (px - x0)) * 4;
      const src = idx * 4;
      out[dst] = data[src];
      out[dst + 1] = data[src + 1];
      out[dst + 2] = data[src + 2];
      out[dst + 3] = data[src + 3];
    }
    sg.putImageData(outImg, 0, 0);
    const cx = (comp.minX + comp.maxX) * 0.5;
    const cy = (comp.minY + comp.maxY) * 0.5;
    return {
      canvas: sc,
      w: sw,
      h: sh,
      ox: cx - ax,
      oy: cy - ay,
      area: comp.area,
    };
  });
}

function makeSeqEntry(vfxSprites, vfxMeta, key) {
  const img = vfxSprites?.[key];
  const { w: iw, h: ih } = getSpriteSize(img);
  if (!img || !iw || !ih) return null;
  const m = vfxMeta?.[key] || {};
  return {
    img,
    w: m.w || iw,
    h: m.h || ih,
    ax: m.ax ?? (m.w || iw) * 0.5,
    ay: m.ay ?? (m.h || ih) * 0.5,
  };
}

/** 量出图片不透明内容的包围盒与中心，用于把整张图按内容中心对齐到指定坐标 */
function measureContent(img) {
  const { w, h } = getSpriteSize(img);
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  drawSprite(g, img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { cx: w * 0.5, cy: h * 0.5, bw: w, bh: h, minX: 0, maxX: w - 1, minY: 0, maxY: h - 1 };
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    bw: maxX - minX + 1,
    bh: maxY - minY + 1,
    minX,
    maxX,
    minY,
    maxY,
  };
}

/** 量出指定列的不透明竖向跨度，用来估算飞行帧里球头的直径 */
function columnSpan(img, x) {
  const { w, h } = getSpriteSize(img);
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  drawSprite(g, img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const cx = Math.max(0, Math.min(w - 1, Math.round(x)));
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    if (d[(y * w + cx) * 4 + 3] > 40) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return maxY < 0 ? 0 : maxY - minY + 1;
}

/**
 * 按 skillFxDefs.js 的片段配方装配手绘序列帧片段（通用，不写死任何角色或招式）。
 * 返回 { clips: { 片段名: { frames, content, shards, ball, flyScale } }, _stats }
 */
export function bakeSkillClips(vfxSprites, vfxMeta = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const clips = {};
  let frameCount = 0;
  let shardCount = 0;
  let totalPixels = 0;

  for (const [name, recipe] of Object.entries(SKILL_FX_CLIPS)) {
    const frames = [];
    for (let i = 0; i < recipe.count; i++) {
      frames.push(makeSeqEntry(vfxSprites, vfxMeta, `${recipe.prefix}_${i}`));
    }
    if (frames.some((f) => !f)) {
      console.warn(`[COMIC KO] SkillFX warning: ${recipe.prefix}_0..${recipe.count - 1} incomplete`);
      continue;
    }

    const content = {};
    const measure = (i) => {
      if (content[i] === undefined) content[i] = measureContent(frames[i].img);
      return content[i];
    };

    const clip = { name, frames, content, shards: [], ball: null, flyScale: recipe.flyScale ?? 0.76 };

    // 每帧「尾焰尖端 → 锚点（球头中心）」的水平距离：尾焰按距离逐档展开，绝不压回出招者手上
    clip.tailDist = {};
    for (let i = 0; i < frames.length; i++) {
      clip.tailDist[i] = Math.max(0, frames[i].ax - measure(i).minX);
    }

    if (recipe.shardFrame !== undefined) {
      clip.shards = extractHandDrawnShards(frames[recipe.shardFrame].img, frames[recipe.shardFrame]);
    }
    if (recipe.ringFrame !== undefined) measure(recipe.ringFrame);
    if (recipe.ballFrame !== undefined && recipe.flyFrames?.length) {
      // 掌心膨胀阶段用的完整圆形火球：按内容中心对齐，并缩放到与飞行帧球头同样大小
      const ballContent = measure(recipe.ballFrame);
      const spans = recipe.flyFrames.map((i) => columnSpan(frames[i].img, frames[i].ax)).filter((v) => v > 0);
      const flyDiam = spans.length ? spans.reduce((a, b) => a + b, 0) / spans.length : 140;
      clip.ball = {
        frame: recipe.ballFrame,
        cx: ballContent.cx,
        cy: ballContent.cy,
        scale: (flyDiam * clip.flyScale) / Math.max(1, ballContent.bh),
      };
    }

    clips[name] = clip;
    frameCount += frames.length;
    shardCount += clip.shards.length;
    for (const f of frames) totalPixels += f.w * f.h;
    for (const s of clip.shards) totalPixels += s.w * s.h;
  }

  const bakeMs = typeof performance !== 'undefined' ? Math.round(performance.now() - t0) : 0;
  const approxMB = Number(((totalPixels * 4) / (1024 * 1024)).toFixed(2));
  console.log(
    `[COMIC KO] SkillFX clips ready: ${Object.keys(clips).length} clips / ${frameCount} hand-drawn frames + ${shardCount} shards, ~${approxMB} MB in ${bakeMs}ms`
  );
  return { clips, _stats: { bakeMs, clipCount: Object.keys(clips).length, seqFrames: frameCount, shardCount, approxMB } };
}

/**
 * 通用技能特效播放器。
 * 只实现阶段推进、跟手、碎块物理、分层绘制和受光；角色/招式差异全部来自 skillFxDefs.js 的数据。
 * game.js 只通过 onMoveStart / onMoveFrame / onProjectileSpawn / onProjectileContact / onProjectileEnd 驱动，
 * 不再出现任何"炎刃 SP1"之类的写死逻辑。
 */
export class SkillFxManager {
  constructor() {
    this.effects = [];
    this.trailShards = [];
    // 由 game.js 每帧同步：顿帧期间隐藏"已经命中过、仍在场上的"火球本体，避免与命中冲击叠成两张大图
    this.hitstopActive = false;
  }

  clear() {
    this.effects.length = 0;
    this.trailShards.length = 0;
  }

  _def(fighter, moveKey) {
    return getSkillFxDef(fighter?.charId || fighter?.data?.id, moveKey);
  }

  _clip(ctx, fx) {
    return ctx?.baked?.clips?.[fx.clipName] || null;
  }

  _tip(fighter, pose, spriteMeta) {
    if (!pose || pose === 'offset') return null;
    return getAttackTipWorld(fighter, spriteMeta, pose);
  }

  _exMul(fx) {
    return fx.isEx ? fx.def?.ex?.scale ?? 1 : 1;
  }

  // ===================== 生命周期钩子（game.js 只调这些） =====================

  hasDef(fighter, moveKey) {
    return Boolean(this._def(fighter, moveKey));
  }

  /** 招式开始：蓄力 + 火带发射器 + 升龙月牙弧 */
  onMoveStart(fighter, moveKey, move, ctx = {}) {
    const def = this._def(fighter, moveKey);
    if (!def) return false;
    if (def.charge) this._spawnCharge(fighter, moveKey, move, def, ctx);
    if (def.trail) this._spawnEmitter(fighter, moveKey, move, def, ctx, 'trail');
    if (def.arc) this._spawnArc(fighter, moveKey, move, def, ctx);
    return true;
  }

  /** 招式每一帧：起手爆发 + 火浪发射器（只在主动帧首帧触发一次） */
  onMoveFrame(fighter, moveKey, move, ctx = {}) {
    const def = this._def(fighter, moveKey);
    if (!def || fighter.stateFrame !== move.startup) return;
    if (def.burst && def.burst.when !== 'projectile') {
      if (def.burst.atGround) {
        const gy = GROUND_Y + (def.burst.groundYOffset ?? -18);
        this._spawnBurst(fighter.x, gy, fighter.facing, Boolean(move.isEx), def, fighter, ctx);
      } else {
        const tip = this._tip(fighter, def.burst.tip, ctx.spriteMeta);
        if (tip) this._spawnBurst(tip.x, tip.y, fighter.facing, Boolean(move.isEx), def, fighter, ctx);
      }
    }
    if (def.arc) {
      const arc = this.effects.find((e) => e.phase === 'arc' && e.fighter === fighter && e.moveKey === moveKey);
      if (arc && !arc.started) {
        const a = def.arc;
        const [ox, oy] = a.offset || [0, 0];
        const tip = this._tip(fighter, a.tip, ctx.spriteMeta);
        if (tip) {
          arc.x = tip.x + fighter.facing * ox;
          arc.y = tip.y + oy;
          arc.facing = fighter.facing;
        }
        arc.started = true;
      }
    }
    if (def.stream && !this.effects.some((e) => e.phase === 'stream' && e.fighter === fighter && e.moveKey === moveKey)) {
      this._removeCharge(fighter.facing, fighter);
      this._spawnEmitter(fighter, moveKey, move, def, ctx, 'stream');
    }
  }

  /** 飞行道具出手：爆发图（掌心） */
  onProjectileSpawn(proj, fighter, moveKey, ctx = {}) {
    const def = this._def(fighter, moveKey);
    if (!def) return false;
    proj.skillFxDef = def;
    proj.skillFxOwner = fighter;
    proj.skillFxClip = def.clip;
    // 第二段（EX 多段）：出手即记录掌心坐标，贴身一击命中时也能排上「掌心聚气 → 重新发射」
    if (def.projectile?.recharge) {
      proj._palm = { x: proj.visualStartX, y: proj.visualStartY };
    }
    if (def.burst) {
      this._spawnBurst(proj.visualStartX, proj.visualStartY, proj.facing, Boolean(proj.isEx), def, fighter, ctx);
    }
    return true;
  }

  /** 飞行道具接触对手：命中冲击 / 防御时只结束爆发图 */
  onProjectileContact(proj, x, y, blocked, ctx = {}) {
    const def = proj.skillFxDef;
    if (!def) return false;
    this._endBurst(proj.facing, proj.skillFxOwner);
    const vp = proj.getVisualPos ? proj.getVisualPos() : { x: proj.x, y: proj.y };
    this._setupRelaunch(proj, def, vp, x);
    if (blocked) {
      if (!proj.alive && def.dissolve) {
        proj._dissolved = true;
        this._spawnDissolve(vp.x, vp.y, proj.facing, proj.isEx, def, ctx);
      }
      return true;
    }
    if (def.impact) this._spawnImpact(x, y, proj.facing, proj.isEx, def, proj.skillFxOwner, ctx);
    if (!proj.alive) proj._dissolved = true;
    return true;
  }

  /**
   * EX 多段：还有下一段时，火球改为「掌心聚气 → 顿帧结束从掌心重新发射」。
   * 只登记画面起点（掌心）与命中瞬间的画面差，逻辑弹道 / 伤害 / 判定 / 时序一律不动：
   * 火球本体每帧按 hitCooldown 从掌心追到逻辑位置，hitCooldown 归零后画面与逻辑完全重合。
   */
  _setupRelaunch(proj, def, vp, contactX) {
    const rc = def.projectile?.recharge;
    const palm = proj._palm;
    if (!rc || !palm || !proj.alive || proj.hitsLeft <= 0) return;
    proj._relaunch = {
      palmX: palm.x,
      palmY: palm.y,
      lagX: vp.x - palm.x,
      lagY: vp.y - palm.y,
      cooldown: Math.max(1, proj.hitCooldown),
      // 贴身与默认距离保持一致：由配置 minClear 控制是否允许顿帧期间在掌心显示第二发聚气球
      clearOk: Math.abs(palm.x - contactX) >= (rc.minClear ?? 0),
    };
    proj._tailStartAge = undefined; // 第二发重新长尾焰
    proj._flyStartAge = undefined;
  }

  /** 飞行道具自然消失 / 互抵：原地消散 */
  onProjectileEnd(proj, ctx = {}, vp = null) {
    const def = proj.skillFxDef;
    if (!def?.dissolve || proj._dissolved) return false;
    proj._dissolved = true;
    const pos = vp || (proj.getVisualPos ? proj.getVisualPos() : { x: proj.x, y: proj.y });
    this._spawnDissolve(pos.x, pos.y, proj.facing, proj.isEx, def, ctx);
    return true;
  }

  // ===================== 生成 =====================

  _spawnCharge(fighter, moveKey, move, def, ctx) {
    const c = def.charge;
    const duration = c.duration === 'startup' ? Math.max(1, move.startup || 11) : c.duration;
    const fx = {
      phase: 'charge',
      attach: 'hand',
      fighter,
      moveKey,
      def,
      clipName: def.clip,
      isEx: Boolean(move.isEx),
      spriteMeta: ctx.spriteMeta,
      age: 0,
      duration,
      x: fighter.x,
      y: fighter.y,
      facing: fighter.facing,
      layer: c.layer || 'front',
    };
    const pos = this._chargePos(fx);
    fx.x = pos.x;
    fx.y = pos.y;
    this.effects.push(fx);
  }

  /**
   * 蓄力光点跟手：
   * - 前摇（stateFrame < startup-1）：对准 tip.before 指定的手部坐标，并按 offset 让开面部
   * - 判定前 1 帧起（角色已切到出招图）：立即对准 tip.last 的出招手部坐标（含该帧拉伸）
   */
  _chargePos(fx) {
    const f = fx.fighter;
    const c = fx.def.charge;
    const st = Math.max(1, fx.duration);
    const switchAt = c.holdBeforeUntilActive ? st : st - 1;
    if (f.stateFrame < switchAt) {
      const ox = c.offset?.[0] ?? 0;
      const oy = c.offset?.[1] ?? 0;
      let stageKey = c.tip.before;
      if (c.tip.charge && c.tip.push) {
        const pushStart = Math.max(1, st - 2);
        const chargeStart = Math.max(1, Math.floor(pushStart * 0.6));
        if (f.stateFrame >= pushStart) stageKey = c.tip.push;
        else if (f.stateFrame >= chargeStart) stageKey = c.tip.charge;
      }
      const tip = stageKey === 'offset' ? null : getAttackTipWorld(f, fx.spriteMeta, stageKey);
      if (tip) return { x: tip.x + f.facing * ox, y: tip.y + oy };
      return { x: f.x + f.facing * c.fallback[0], y: f.y + c.fallback[1] };
    }
    const stretch = f.stateFrame === st - 1 ? c.lastStretch : null;
    const tip = getAttackTipWorld(
      f,
      fx.spriteMeta,
      c.tip.last,
      stretch ? { sx: stretch.sx, sy: stretch.sy } : { sx: 1.0, sy: 1.0 }
    );
    if (tip) return tip;
    return { x: f.x + f.facing * c.lastFallback[0], y: f.y + c.lastFallback[1] };
  }

  _removeCharge(facing, fighter = null) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      if (e.phase !== 'charge') continue;
      if (fighter ? e.fighter === fighter : e.facing === facing) this.effects.splice(i, 1);
    }
  }

  _spawnBurst(x, y, facing, isEx, def, fighter, ctx) {
    this._removeCharge(facing, fighter);
    const b = def.burst;
    this.effects.push({
      phase: 'burst',
      attach: 'none',
      fighter,
      def,
      clipName: def.clip,
      x,
      y,
      facing: facing || 1,
      isEx: Boolean(isEx),
      age: 0,
      duration: b.ages,
      layer: b.layer || def.layer || 'front',
    });
    if (b.dim) ctx.vfx?.triggerCastDim?.(b.dim[0], b.dim[1]);
  }

  _makeShardStates(clip, opts, facing) {
    const shards = clip?.shards || [];
    return shards.map((s, idx) => {
      const len = Math.max(1, Math.hypot(s.ox, s.oy));
      const nx = s.ox / len;
      const ny = s.oy / len;
      const spd = opts.speed + (idx % 3) * opts.speedStep;
      return {
        shard: s,
        x: s.ox * opts.spread,
        y: s.oy * opts.spread,
        vx: nx * spd + facing * opts.driftX,
        vy: ny * spd + opts.lift,
        rot: 0,
        vrot: (idx % 2 === 0 ? 1 : -1) * (opts.rotBase + (idx % 3) * opts.rotStep),
      };
    });
  }

  _spawnImpact(x, y, facing, isEx, def, fighter, ctx) {
    this._endBurst(facing, fighter);
    const clip = ctx?.baked?.clips?.[def.clip];
    const imp = def.impact;
    const dir = facing || 1;
    this.effects.push({
      phase: 'impact',
      attach: 'none',
      def,
      clipName: def.clip,
      x,
      y,
      facing: dir,
      isEx: Boolean(isEx),
      age: 0,
      duration: imp.head.ages + imp.ring.ages + imp.shards.ages,
      shards: this._makeShardStates(clip, imp.shards, dir),
      layer: imp.layer || def.layer || 'front',
    });
  }

  _spawnDissolve(x, y, facing, isEx, def, ctx, scaleMul = 1) {
    const clip = ctx?.baked?.clips?.[def.clip];
    const dis = def.dissolve;
    if (!dis) return;
    const dir = facing || 1;
    const lastFrame = dis.frames[dis.frames.length - 1];
    this.effects.push({
      phase: 'dissolve',
      attach: 'none',
      def,
      clipName: def.clip,
      x,
      y,
      facing: dir,
      isEx: Boolean(isEx),
      age: 0,
      duration: dis.shardsFrom + dis.shards.ages,
      shards: this._makeShardStates(clip, dis.shards, dir),
      shardsFrom: dis.shardsFrom,
      scaleMul,
      lastFrameUntil: lastFrame ? lastFrame.until : 0,
      layer: dis.layer || def.layer || 'front',
    });
  }

  /** 立即结束爆发图（命中/接触时调用），只保留命中效果 */
  _endBurst(facing, fighter = null) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      if (e.phase !== 'burst') continue;
      if (fighter ? e.fighter === fighter : e.facing === facing) {
        this.effects.splice(i, 1);
      }
    }
  }

  _spawnEmitter(fighter, moveKey, move, def, ctx, phase) {
    const cfg = phase === 'trail' ? def.trail : def.stream;
    // 生成当帧就对准出招拳头，避免首帧画在脚底
    const tip = this._tip(fighter, cfg.tip, ctx.spriteMeta);
    const offsetX = phase === 'stream' ? cfg.offsetX || 0 : 0;
    this.effects.push({
      phase,
      attach: 'hand',
      fighter,
      moveKey,
      def,
      clipName: def.clip,
      isEx: Boolean(move.isEx),
      spriteMeta: ctx.spriteMeta,
      age: 0,
      x: tip ? tip.x + fighter.facing * offsetX : fighter.x,
      y: tip ? tip.y : fighter.y,
      facing: fighter.facing,
      layer: cfg.layer || def.layer || 'front',
      lastTip: tip ? { x: tip.x, y: tip.y } : null,
      emitted: 0,
    });
  }

  _spawnArc(fighter, moveKey, move, def, ctx) {
    const a = def.arc;
    const tip = this._tip(fighter, a.tip, ctx.spriteMeta);
    const [ox, oy] = a.offset || [0, 0];
    this.effects.push({
      phase: 'arc',
      attach: 'hand',
      fighter,
      moveKey,
      def,
      clipName: def.clip,
      isEx: Boolean(move.isEx),
      spriteMeta: ctx.spriteMeta,
      age: 0,
      riseAge: 0,
      burnoutAge: 0,
      started: false,
      detached: false,
      x: tip ? tip.x + fighter.facing * ox : fighter.x,
      y: tip ? tip.y + oy : fighter.y,
      facing: fighter.facing,
      layer: a.layer || def.layer || 'front',
    });
  }

  _spawnSegment(fx, x, y, facing, angle, ctx) {
    const t = fx.def.trail;
    const clip = this._clip(ctx, fx);
    const frames = t.frames;
    const frameIdx = frames[Math.floor(fx.emitted / Math.max(1, t.frameEvery || 1)) % frames.length];
    const breakCount = Math.min(t.breakCount || 3, clip?.shards?.length || 0);
    const shards = (clip?.shards || []).slice(0, breakCount).map((s, idx) => {
      const len = Math.max(1, Math.hypot(s.ox, s.oy));
      const spd = (t.breakSpeed ?? 2.2) + (idx % 3) * 0.8;
      return {
        shard: s,
        x: s.ox * 0.5,
        y: s.oy * 0.5,
        vx: (s.ox / len) * spd,
        vy: (s.oy / len) * spd - 0.6,
        rot: 0,
        vrot: (idx % 2 === 0 ? 1 : -1) * 0.07,
      };
    });
    this.effects.push({
      phase: 'segment',
      attach: 'none',
      def: fx.def,
      clipName: fx.clipName,
      fighter: fx.fighter,
      x,
      y,
      facing,
      angle,
      frame: frameIdx,
      isEx: fx.isEx,
      age: 0,
      duration: t.life,
      breakAt: t.breakAt ?? t.life,
      scaleFrom: t.scale[0],
      scaleTo: t.scale[1],
      shards,
      layer: t.layer || fx.layer,
    });
  }

  // ===================== 推进 =====================

  _advanceShards(fx, from, opts) {
    if (!fx.shards || fx.age < from) return;
    for (let k = 0; k < fx.shards.length; k++) {
      const s = fx.shards[k];
      s.x += s.vx;
      s.y += s.vy;
      s.vx *= opts.damping;
      s.vy = s.vy * opts.damping + opts.gravity;
      s.rot += s.vrot;
    }
  }

  /** 按阶段推进单个特效（爆发 / 命中冲击 / 消散 / 火带段） */
  _advanceFx(fx) {
    if (fx.phase === 'dissolve') {
      fx.age++;
      this._advanceShards(fx, fx.def.dissolve.shards.moveFrom ?? 2, fx.def.dissolve.shards);
    } else if (fx.phase === 'impact') {
      fx.age++;
      const imp = fx.def.impact;
      this._advanceShards(fx, imp.head.ages + imp.ring.ages + 1, imp.shards);
    } else if (fx.phase === 'segment') {
      fx.age++;
      if (fx.age > fx.breakAt) {
        for (const s of fx.shards) {
          s.x += s.vx;
          s.y += s.vy;
          s.vx *= 0.93;
          s.vy = s.vy * 0.93 - 0.05;
          s.rot += s.vrot;
        }
      }
    } else {
      fx.age++;
    }
  }

  /**
   * 顿帧（Hitstop）期间仍按真实渲染帧推进：爆发图、命中冲击、消散、火带段与火浪。
   * 蓄力与火带发射器跟手，顿帧期间不动；火浪只推进帧龄（避免纯白冲击帧被顿帧卡住盖住对手）。
   */
  tickHitstop() {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      if (fx.phase === 'charge' || fx.phase === 'trail' || fx.phase === 'arc') continue;
      if (fx.phase === 'stream') {
        fx.age++;
        continue;
      }
      this._advanceFx(fx);
      if (fx.age >= fx.duration) this.effects.splice(i, 1);
    }
    this._advanceTrailShards();
  }

  /** 兼容旧调用名 */
  tickDissolveOnly() {
    this.tickHitstop();
  }

  update(projectiles, ctx = {}) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      if (fx.phase === 'charge') {
        const f = fx.fighter;
        if (!f || f.state !== 'attack' || f.currentMoveKey !== fx.moveKey) {
          this.effects.splice(i, 1);
          continue;
        }
        const pos = this._chargePos(fx);
        fx.x = pos.x;
        fx.y = pos.y;
        fx.facing = f.facing;
        fx.age++;
        if (fx.age >= fx.duration) this.effects.splice(i, 1);
      } else if (fx.phase === 'trail') {
        if (this._updateTrail(fx, ctx)) this.effects.splice(i, 1);
      } else if (fx.phase === 'arc') {
        if (this._updateArc(fx, ctx)) this.effects.splice(i, 1);
      } else if (fx.phase === 'stream') {
        if (this._updateStream(fx, ctx)) this.effects.splice(i, 1);
      } else {
        this._advanceFx(fx);
        if (fx.age >= fx.duration) this.effects.splice(i, 1);
      }
    }

    // 尾焰渐生 / 飞行帧起点按逻辑帧记录（与渲染次数无关，QA 逐帧步进与实机连续播放结果一致）
    if (projectiles) {
      for (const proj of projectiles) {
        const def = proj.skillFxDef;
        if (!def?.projectile || !proj.alive) continue;
        const clip = ctx?.baked?.clips?.[proj.skillFxClip];
        if (clip) this._trackTail(proj, def, clip);
      }
    }

    // 第二段（EX 多段）：命中前在掌心聚气，逐帧记录出招者掌心坐标
    if (projectiles) {
      for (const proj of projectiles) {
        const def = proj.skillFxDef;
        const rc = def?.projectile?.recharge;
        if (!def || !rc || !proj.alive || proj.hitsLeft <= 1 || proj._relaunch) continue;
        const f = proj.skillFxOwner;
        if (!f) continue;
        // 只在出招者仍处于本招式出招姿态时跟随手部；收招后保持最后一次记录的掌心，避免聚气火球跟着人跑
        if (f.state !== 'attack' || f.currentMoveKey !== proj.moveKey) continue;
        const tip = this._tip(f, 'hadoken', ctx.spriteMeta);
        const fb = def.charge?.lastFallback ?? [138, -210];
        proj._palm = tip ? { x: tip.x, y: tip.y } : { x: f.x + proj.facing * fb[0], y: f.y + fb[1] };
      }
    }

    // 飞行期离手后按 def.projectile.trailShard 周期在尾端脱落 1 块真实手绘带墨线小碎火块
    if (projectiles) {
      for (const proj of projectiles) {
        const def = proj.skillFxDef;
        const ts = def?.projectile?.trailShard;
        if (!def || !ts || !proj.alive) continue;
        // 第二段从掌心追到逻辑弹道期间画面不在逻辑位置上，暂不脱落碎片，避免碎片落回掌心
        if (proj._relaunch && proj.hitCooldown > 0) continue;
        const clip = ctx?.baked?.clips?.[proj.skillFxClip];
        const shards = clip?.shards;
        if (!shards || shards.length === 0) continue;
        if (proj.age < def.burst.ages) continue;
        const vp = proj.getVisualPos ? proj.getVisualPos() : { x: proj.x, y: proj.y, caughtUp: true, distFromHand: 60 };
        if (!vp.caughtUp || vp.distFromHand < ts.minDist) continue;
        if (proj.age % ts.every === 0) {
          const exBoost = proj.isEx ? def.ex?.scale ?? 1 : 1;
          const pick = shards[(Math.floor(proj.age / ts.every) + 1) % Math.min(shards.length, 6)];
          const tailOffset = Math.min(92 * exBoost, 28 + vp.distFromHand * 0.65);
          this._pushTrailShard({
            shard: pick,
            x: vp.x - proj.facing * tailOffset,
            y: vp.y + ((proj.age / ts.every) % 2 === 0 ? -1 : 1) * 6 * exBoost,
            vx: -proj.facing * 1.4,
            vy: -0.9,
            rot: ((proj.age % 3) - 1) * 0.35,
            vrot: -proj.facing * 0.08,
            scale: ts.scale * exBoost,
            facing: proj.facing,
            life: ts.life,
            maxLife: ts.life,
          });
        }
      }
    }

    this._advanceTrailShards();
  }

  _pushTrailShard(item) {
    if (this.trailShards.length >= 24) this.trailShards.shift();
    this.trailShards.push(item);
  }

  _advanceTrailShards() {
    for (let i = this.trailShards.length - 1; i >= 0; i--) {
      const ts = this.trailShards[i];
      ts.x += ts.vx;
      ts.y += ts.vy;
      ts.rot += ts.vrot;
      ts.life--;
      if (ts.life <= 0) this.trailShards.splice(i, 1);
    }
  }

  /** 火带发射器：主动帧窗口内每隔 every 帧在出招手部坐标落一段世界坐标火带 */
  _updateTrail(fx, ctx) {
    const f = fx.fighter;
    const t = fx.def.trail;
    const move = f?.currentMove;
    if (!f || f.state !== 'attack' || f.currentMoveKey !== fx.moveKey || !move) return true;
    const st = Math.max(1, move.startup || 5);
    const total = st + Math.max(1, move.active || 4) + Math.max(0, move.recovery || 0);
    const from = t.from === 'startup' ? st : t.from;
    const to = t.to === 'activeEnd' ? st + Math.max(1, move.active || 4) - 1 : t.to === 'moveEnd' ? total : t.to;
    const tip = this._tip(f, t.tip, fx.spriteMeta);
    if (!tip) return true;
    fx.x = tip.x;
    fx.y = tip.y;
    fx.facing = f.facing;
    if (f.stateFrame >= from && f.stateFrame <= to) {
      const k = f.stateFrame - from;
      // onlyRising：只在拳头还在上行时留下火带，人开始下落就不再生成，火留在空中散掉
      const rising = !t.onlyRising || !fx.lastTip || tip.y < fx.lastTip.y - 0.5;
      if (rising && k % Math.max(1, t.every) === 0) {
        let angle = t.angle ?? 0;
        if (t.rotate !== false && fx.lastTip) {
          const dx = (tip.x - fx.lastTip.x) * f.facing;
          const dy = tip.y - fx.lastTip.y;
          if (Math.hypot(dx, dy) > 0.5) angle = Math.atan2(dy, dx);
        }
        this._spawnSegment(fx, tip.x, tip.y, f.facing, angle, ctx);
        fx.emitted++;
      }
    }
    fx.lastTip = { x: tip.x, y: tip.y };
    fx.age++;
    return false;
  }

  /** 升龙月牙火弧：起跳到顶点期间紧贴升龙拳锋，转下落即在顶点脱手燃尽消散 */
  _updateArc(fx) {
    const f = fx.fighter;
    const a = fx.def.arc;
    const [ox, oy] = a.offset || [0, 0];
    if (!fx.detached) {
      const move = f?.currentMove;
      if (!f || f.state !== 'attack' || f.currentMoveKey !== fx.moveKey || !move) {
        if (!fx.started) return true;
        fx.detached = true;
        fx.burnoutAge = 0;
      } else {
        const st = Math.max(1, move.startup || 5);
        const from = a.from === 'startup' ? st : (a.from ?? st);
        if (f.stateFrame < from) {
          fx.age++;
          return false;
        }
        fx.started = true;
        const tip = this._tip(f, a.tip, fx.spriteMeta);
        if (tip) {
          fx.x = tip.x + f.facing * ox;
          fx.y = tip.y + oy;
          fx.facing = f.facing;
        }
        const ac = Math.max(1, move.active || 4);
        const keepActive = a.followMove === 'active'
          ? f.stateFrame < st + ac
          : (f.vy < 0 || f.stateFrame <= from + 1);
        if (!keepActive) {
          fx.detached = true;
          fx.burnoutAge = 0;
        } else {
          fx.riseAge++;
        }
      }
    }
    if (fx.detached) {
      fx.x += fx.facing * (a.burnoutVx ?? 0);
      fx.y += a.burnoutVy ?? -1.6;
      fx.burnoutAge++;
      if (fx.burnoutAge >= (a.burnoutAges ?? 6)) return true;
    }
    fx.age++;
    return false;
  }

  /** 火浪发射器：跟住出招拳头，主动帧结束（+hold）后就地消散 */
  _updateStream(fx, ctx) {
    const f = fx.fighter;
    const s = fx.def.stream;
    const move = f?.currentMove;
    const st = Math.max(1, move?.startup || 5);
    const activeEnd = st + Math.max(1, move?.active || 4) - 1;
    const endAt = s.endAt === 'activeEnd' ? activeEnd + (s.hold || 0) : Infinity;
    if (!f || f.state !== 'attack' || f.currentMoveKey !== fx.moveKey || !move || f.stateFrame > endAt) {
      // 火浪收束：靠前的几层就地碎成手绘碎块散掉
      if (s.endDissolve && fx.def.dissolve) {
        const from = Math.max(0, s.endDissolve.from ?? s.layers.length - 3);
        for (let i = from; i < s.layers.length; i++) {
          const layer = s.layers[i];
          this._spawnDissolve(
            fx.x + fx.facing * layer.dist,
            fx.y,
            fx.facing,
            fx.isEx,
            fx.def,
            ctx,
            layer.scale / (s.endDissolve.scaleBase || 0.56)
          );
        }
      }
      return true;
    }
    const tip = this._tip(f, s.tip, fx.spriteMeta);
    if (tip) {
      fx.x = tip.x + f.facing * (s.offsetX || 0);
      fx.y = tip.y;
    }
    fx.facing = f.facing;
    if (fx.age === 0 && s.dim) ctx.vfx?.triggerCastDim?.(s.dim[0], s.dim[1]);
    fx.age++;
    return false;
  }

  // ===================== 受光 =====================

  _light(fx, phase, t) {
    const L = fx.def?.light?.[phase];
    if (!L) return null;
    const isEx = Boolean(fx.isEx);
    const radius = isEx ? L.exRadius ?? L.radius : L.radius;
    let power = L.power;
    if (Array.isArray(power)) {
      const k = L.frames ? Math.min(1, fx.age / L.frames) : t;
      power = power[0] + (power[1] - power[0]) * k;
    } else if (isEx && L.exPower !== undefined) {
      power = L.exPower;
    }
    if (power <= 0) return null;
    return {
      x: fx.x,
      y: fx.y,
      color: isEx ? L.exColor ?? L.color : L.color,
      radius,
      power,
    };
  }

  getActiveLights(projectiles) {
    const lights = [];
    for (const fx of this.effects) {
      const t = Math.min(1, fx.age / Math.max(1, fx.duration || 1));
      if (fx.phase === 'charge') {
        const pos = this._chargePos(fx);
        const light = this._light({ ...fx, x: pos.x, y: pos.y }, 'charge', t);
        if (light) lights.push(light);
      } else if (fx.phase === 'burst') {
        const light = this._light(fx, 'burst', t);
        if (light) lights.push(light);
      } else if (fx.phase === 'dissolve' && fx.age < (fx.def.light?.dissolve?.frames ?? 6)) {
        const light = this._light(fx, 'dissolve', t);
        if (light) lights.push(light);
      } else if (fx.phase === 'impact' && fx.age < (fx.def.light?.impact?.frames ?? 7)) {
        const light = this._light(fx, 'impact', t);
        if (light) lights.push(light);
      } else if (fx.phase === 'trail' && fx.emitted > 0) {
        const light = this._light(fx, 'trail', t);
        if (light) lights.push(light);
      } else if (fx.phase === 'arc' && fx.started) {
        const light = this._light(fx, 'arc', t);
        if (light) lights.push(light);
      } else if (fx.phase === 'stream') {
        const light = this._light(fx, 'stream', t);
        if (light) lights.push(light);
      }
    }

    if (projectiles) {
      for (const proj of projectiles) {
        const def = proj.skillFxDef;
        const L = def?.light?.projectile;
        if (!def || !L || !proj.alive || proj.age < def.burst.ages) continue;
        const vp = proj.getVisualPos ? proj.getVisualPos() : { x: proj.x, y: proj.y };
        lights.push({
          x: vp.x,
          y: vp.y,
          color: proj.isEx ? L.exColor ?? L.color : L.color,
          radius: proj.isEx ? L.exRadius ?? L.radius : L.radius,
          power: proj.isEx ? L.exPower ?? L.power : L.power,
        });
      }
    }

    return lights;
  }

  renderGroundLights(ctx, camX, lights) {
    if (!lights || lights.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const light of lights) {
      const hDist = Math.max(0, GROUND_Y - light.y);
      const heightFade = Math.max(0.12, 1 - hDist / (light.radius * 1.6));
      const alpha = light.power * heightFade * 0.24;
      if (alpha <= 0.02) continue;

      const sx = light.x - camX;
      const sy = GROUND_Y + 2;
      const rx = light.radius * 0.72;
      const ry = Math.max(14, light.radius * 0.13);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
      grad.addColorStop(0, `rgba(255, 162, 68, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(255, 98, 32, ${(alpha * 0.45).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 72, 16, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // ===================== 绘制 =====================

  renderBack(ctx, camX, time, assets) {
    this._renderLayer(ctx, camX, time, assets, 'back');
  }

  renderFront(ctx, camX, time, assets) {
    this._renderLayer(ctx, camX, time, assets, 'front');
  }

  _renderLayer(ctx, camX, _time, assets, layer) {
    const clips = assets?.bakedVfx?.clips;

    // 飞行脱落的真实手绘小碎火块（全程锐利粗墨，不淡出）
    if (layer === 'front') {
      for (const ts of this.trailShards) {
        const ratio = ts.life / ts.maxLife;
        const sc = ts.scale * (0.45 + 0.55 * ratio);
        ctx.save();
        ctx.translate(ts.x - camX, ts.y);
        ctx.scale(ts.facing, 1);
        ctx.rotate(ts.rot);
        ctx.drawImage(ts.shard.canvas, -ts.shard.w * sc * 0.5, -ts.shard.h * sc * 0.5, ts.shard.w * sc, ts.shard.h * sc);
        ctx.restore();
      }
    }

    if (!clips) return;

    for (const fx of this.effects) {
      if ((fx.layer || 'front') !== layer) continue;
      const clip = clips[fx.clipName];
      if (!clip) continue;
      const exMul = this._exMul(fx);
      const exFilter = fx.isEx ? fx.def.ex?.filter : null;
      const softFilter = fx.isEx ? fx.def.ex?.softFilter ?? exFilter : null;

      if (fx.phase === 'charge') {
        // 绘制时实时重算手部坐标，确保切到出招图的同一帧 0 延迟落在手上
        const pos = this._chargePos(fx);
        const c = fx.def.charge;
        const p = Math.min(1, fx.age / Math.max(1, fx.duration));
        let frameIdx = c.frames[c.frames.length - 1][0];
        for (const [idx, until] of c.frames) {
          if (p < until) {
            frameIdx = idx;
            break;
          }
        }
        const entry = clip.frames[frameIdx];
        const sc = (c.scale[0] + (c.scale[1] - c.scale[0]) * p) * exMul;

        ctx.save();
        ctx.translate(pos.x - camX, pos.y);
        ctx.scale(fx.facing, 1);
        if (softFilter) ctx.filter = softFilter;
        drawSprite(ctx, entry.img, -entry.ax * sc, -entry.ay * sc, entry.w * sc, entry.h * sc);
        ctx.filter = 'none';
        ctx.restore();
      } else if (fx.phase === 'burst') {
        const b = fx.def.burst;
        const entry = clip.frames[b.frame];
        const frameIdx = Math.min(b.scales.length - 1, fx.age);
        const sc = b.scales[frameIdx] * exMul;
        const shiftX = b.shiftX ? b.shiftX[Math.min(b.shiftX.length - 1, fx.age)] : 0;

        ctx.save();
        ctx.translate(fx.x - camX + fx.facing * shiftX, fx.y);
        ctx.scale(fx.facing, 1);
        if (b.white) ctx.filter = 'brightness(0) invert(1)';
        else if (exFilter) ctx.filter = exFilter;
        drawSprite(ctx, entry.img, -entry.ax * sc, -entry.ay * sc, entry.w * sc, entry.h * sc);
        ctx.filter = 'none';
        ctx.restore();
      } else if (fx.phase === 'dissolve') {
        const dis = fx.def.dissolve;
        ctx.save();
        ctx.translate(fx.x - camX, fx.y);
        ctx.scale(fx.facing, 1);
        if (softFilter) ctx.filter = softFilter;

        let drawn = false;
        for (const fr of dis.frames) {
          if (fx.age < fr.until) {
            const entry = clip.frames[fr.frame];
            const sc = fr.scale * exMul * (fx.scaleMul || 1);
            drawSprite(ctx, entry.img, -entry.ax * sc, -entry.ay * sc, entry.w * sc, entry.h * sc);
            drawn = true;
            break;
          }
        }
        if (!drawn && fx.shards && fx.shards.length > 0) {
          const s = dis.shards;
          const k = fx.age - dis.shardsFrom;
          const p = Math.min(1, k / Math.max(1, s.scale.span));
          const keepCount = this._keepCount(s.keep, k, fx.shards.length);
          const shardScale = (s.scale.from + (s.scale.to - s.scale.from) * p) * exMul * (fx.scaleMul || 1);
          for (let i = 0; i < Math.min(keepCount, fx.shards.length); i++) {
            const st = fx.shards[i];
            const sh = st.shard;
            const sw = sh.w * shardScale;
            const shh = sh.h * shardScale;
            ctx.save();
            ctx.translate(st.x * exMul * (fx.scaleMul || 1), st.y * exMul * (fx.scaleMul || 1));
            ctx.rotate(st.rot);
            ctx.drawImage(sh.canvas, -sw * 0.5, -shh * 0.5, sw, shh);
            ctx.restore();
          }
        }
        ctx.filter = 'none';
        ctx.restore();
      } else if (fx.phase === 'impact') {
        const imp = fx.def.impact;
        ctx.save();
        ctx.translate(fx.x - camX, fx.y);
        ctx.scale(fx.facing, 1);
        if (exFilter) ctx.filter = exFilter;

        if (fx.age < imp.head.ages) {
          const entry = clip.frames[imp.head.frame];
          const sc = imp.head.scales[Math.min(imp.head.scales.length - 1, fx.age)] * exMul;
          const shift = imp.head.shiftX ? imp.head.shiftX[Math.min(imp.head.shiftX.length - 1, fx.age)] * exMul : 0;
          drawSprite(ctx, entry.img, -entry.ax * sc + shift, -entry.ay * sc, entry.w * sc, entry.h * sc);
        } else if (fx.age < imp.head.ages + imp.ring.ages) {
          const k = fx.age - imp.head.ages;
          const entry = clip.frames[imp.ring.frame];
          const c = clip.content[imp.ring.frame];
          const sc = imp.ring.scales[Math.min(imp.ring.scales.length - 1, k)] * exMul;
          const ax = c ? c.cx : entry.ax;
          const ay = c ? c.cy : entry.ay;
          drawSprite(ctx, entry.img, -ax * sc, -ay * sc, entry.w * sc, entry.h * sc);
        } else if (fx.shards && fx.shards.length > 0) {
          const s = imp.shards;
          const k = fx.age - (imp.head.ages + imp.ring.ages);
          const keepCount = this._keepCount(s.keep, k, fx.shards.length);
          const p = Math.min(1, k / Math.max(1, s.scale.span));
          const shardScale = (s.scale.from + (s.scale.to - s.scale.from) * p) * exMul;
          for (let i = 0; i < Math.min(keepCount, fx.shards.length); i++) {
            const st = fx.shards[i];
            const sh = st.shard;
            const sw = sh.w * shardScale;
            const shh = sh.h * shardScale;
            ctx.save();
            ctx.translate(st.x * exMul, st.y * exMul);
            ctx.rotate(st.rot);
            ctx.drawImage(sh.canvas, -sw * 0.5, -shh * 0.5, sw, shh);
            ctx.restore();
          }
        }
        ctx.filter = 'none';
        ctx.restore();
      } else if (fx.phase === 'segment') {
        // 火带段：沿拳头实际运动方向旋转，尾焰拖在运动方向后方；到 breakAt 起碎成手绘碎块
        ctx.save();
        ctx.translate(fx.x - camX, fx.y);
        ctx.scale(fx.facing, 1);
        if (exFilter) ctx.filter = exFilter;

        if (fx.age < fx.breakAt) {
          const entry = clip.frames[fx.frame];
          const p = fx.age / Math.max(1, fx.breakAt);
          const sc = (fx.scaleFrom + (fx.scaleTo - fx.scaleFrom) * p) * exMul;
          ctx.rotate(fx.angle);
          drawSprite(ctx, entry.img, -entry.ax * sc, -entry.ay * sc, entry.w * sc, entry.h * sc);
        } else if (fx.shards.length > 0) {
          const k = fx.age - fx.breakAt;
          const sc = Math.max(0.42, 0.86 - k * 0.07) * exMul;
          for (const st of fx.shards) {
            const sh = st.shard;
            ctx.save();
            ctx.translate(st.x * exMul, st.y * exMul);
            ctx.rotate(st.rot);
            ctx.drawImage(sh.canvas, -sh.w * sc * 0.5, -sh.h * sc * 0.5, sh.w * sc, sh.h * sc);
            ctx.restore();
          }
        }
        ctx.filter = 'none';
        ctx.restore();
      } else if (fx.phase === 'arc') {
        if (fx.started) {
          const a = fx.def.arc;
          const baseSc = (a.scale ?? 0.95) * exMul;
          let frameIdx;
          let sc = baseSc;
          let alpha = 1;
          if (fx.detached) {
            frameIdx = a.burnoutFrame;
            const p = fx.burnoutAge / Math.max(1, a.burnoutAges ?? 6);
            alpha = Math.max(0, 1 - p);
            sc = baseSc * (1 + fx.burnoutAge * 0.025);
          } else if (fx.riseAge < (a.introAges ?? 2)) {
            frameIdx = a.introFrame;
            const p = fx.riseAge / Math.max(1, a.introAges ?? 2);
            sc = baseSc * (0.86 + 0.14 * p);
          } else {
            const rf = a.riseFrames;
            frameIdx = rf[Math.floor((fx.riseAge - (a.introAges ?? 2)) / Math.max(1, a.riseEvery ?? 3)) % rf.length];
          }
          const entry = clip.frames[frameIdx];
          if (entry && alpha > 0.01) {
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(fx.x - camX, fx.y);
            ctx.scale(fx.facing, 1);
            if (a.rot) ctx.rotate(a.rot);
            if (exFilter) ctx.filter = exFilter;
            drawSprite(ctx, entry.img, -entry.ax * sc, -entry.ay * sc, entry.w * sc, entry.h * sc);
            ctx.filter = 'none';
            ctx.restore();
          }
        }
      } else if (fx.phase === 'stream') {
        // 火浪：先一帧纯白冲击，再逐层向前推进的锥形火浪（根部窄、前端宽），整体从拳头前方开始
        const s = fx.def.stream;
        ctx.save();
        ctx.translate(fx.x - camX, fx.y);
        ctx.scale(fx.facing, 1);
        if (exFilter) ctx.filter = exFilter;

        const whiteAges = s.white ? s.white.ages : 0;
        if (s.white && fx.age < whiteAges) {
          const entry = clip.frames[s.white.frame];
          const baseSc = s.white.scales ? s.white.scales[Math.min(s.white.scales.length - 1, fx.age)] : s.white.scale;
          const sc = baseSc * exMul;
          ctx.filter = 'brightness(0) invert(1)';
          drawSprite(ctx, entry.img, -entry.ax * sc + s.white.shiftX, -entry.ay * sc, entry.w * sc, entry.h * sc);
        } else {
          const k = fx.age - whiteAges;
          const reachP = Math.min(1, k / Math.max(1, s.reach));
          const cycle = Math.floor(k / Math.max(1, s.every));
          for (let i = 0; i < s.layers.length; i++) {
            const layer = s.layers[i];
            const layerP = Math.max(0, Math.min(1, reachP * s.layers.length - i));
            if (layerP <= 0) continue;
            const frameIdx = s.frames[(cycle + i) % s.frames.length];
            const entry = clip.frames[frameIdx];
            const sc = layer.scale * exMul * (0.72 + 0.28 * layerP);
            const backExtent = (layer.flip ? entry.w - entry.ax : entry.ax) * sc;
            const dist = Math.max(layer.dist * layerP, backExtent + 4);
            ctx.save();
            ctx.translate(dist, 0);
            if (layer.flip) ctx.scale(-1, 1);
            drawSprite(ctx, entry.img, -entry.ax * sc, -entry.ay * sc, entry.w * sc, entry.h * sc);
            ctx.restore();
          }
        }
        ctx.filter = 'none';
        ctx.restore();
      }
    }
  }

  _keepCount(keep, k, total) {
    for (const rule of keep) {
      if (k < rule.until) {
        if (rule.drop >= 99) return Math.min(total, rule.min);
        return Math.min(total, Math.max(rule.min, total - rule.drop));
      }
    }
    return total;
  }

  /** 按逻辑帧记录尾焰渐生起点与飞行帧起点（纯画面状态，不参与任何判定） */
  _trackTail(proj, def, clip) {
    const p = def.projectile;
    const morph = p.morphFrames;
    if (!morph?.length) return;
    const dp = this._drawPos(proj);
    if (!dp.caughtUp) return;
    const exBoost = proj.isEx ? def.ex?.scale ?? 1 : 1;
    const flyScale = clip.flyScale * exBoost;
    const tailFitRatio = p.tailFitRatio ?? 1;
    const tailFitOf = (idx) => (clip.tailDist?.[idx] ?? clip.frames[idx].ax) * flyScale * tailFitRatio + (p.tailClear ?? 10) * exBoost;
    // 本方法在弹道 update 之前调用，记录的是「下一帧渲染时」的帧龄，保证第一档过渡帧不被跳过
    const nextAge = proj.age + 1;
    if (proj._tailStartAge === undefined && dp.distFromHand >= tailFitOf(morph[0])) proj._tailStartAge = nextAge;
    if (proj._tailStartAge !== undefined && proj._flyStartAge === undefined) {
      const tailAge = nextAge - proj._tailStartAge;
      if (tailAge >= morph.length && dp.distFromHand >= tailFitOf(p.flyFrames[0])) proj._flyStartAge = nextAge;
    }
  }

  /**
   * 火球本体的画面位置（渲染与 QA 采样共用同一份计算）。
   * 第二段重发期间按 hitCooldown 从掌心追到逻辑弹道，hitCooldown 归零后画面与逻辑完全重合。
   */
  _drawPos(proj) {
    const vp = proj.getVisualPos ? proj.getVisualPos() : { x: proj.x, y: proj.y, caughtUp: true, distFromHand: 999 };
    const relaunch = proj._relaunch || null;
    if (relaunch && proj.hitCooldown > 0) {
      const lagK = Math.min(1, proj.hitCooldown / relaunch.cooldown);
      const x = vp.x - relaunch.lagX * lagK;
      return {
        x,
        y: vp.y - relaunch.lagY * lagK,
        lagK,
        distFromHand: Math.max(0, (x - relaunch.palmX) * proj.facing),
        caughtUp: true,
        relaunch,
      };
    }
    return { x: vp.x, y: vp.y, lagK: 0, distFromHand: vp.distFromHand, caughtUp: vp.caughtUp, relaunch };
  }

  /**
   * 飞行道具本体：掌心阶段完整圆球 → 尾焰按距离逐档长出来 → 带尾焰飞行帧（全程不做矩形裁切）
   * EX 多段第二发：命中前在掌心聚气，命中后本体按 hitCooldown 从掌心追到逻辑弹道（逻辑弹道不动）
   */
  renderProjectile(ctx, proj, camX, _time, baked) {
    const def = proj.skillFxDef;
    if (!def?.projectile) return false;
    const p = def.projectile;
    const clip = baked?.clips?.[proj.skillFxClip];
    if (!clip) return false;

    // 爆发期间绝不同时画飞行火球
    if (proj.age < def.burst.ages) return true;

    const relaunch = proj._relaunch || null;
    const inHitstop = this.hitstopActive && proj.hitCooldown > 0;
    // 顿帧期间，已经命中过、仍在场上的火球（EX 多段）默认不画本体，只留命中冲击；
    // 已排好第二段重发、且掌心离命中点足够远时，改画在掌心（聚气完成，等顿帧结束发射）
    if (inHitstop && !(relaunch && relaunch.clearOk)) return true;

    const dp = this._drawPos(proj);
    const exBoost = proj.isEx ? def.ex?.scale ?? 1 : 1;
    const flyScale = clip.flyScale * exBoost;
    const distFromHand = dp.distFromHand;
    const caughtUp = dp.caughtUp;
    const lagK = dp.lagK;

    const sx = dp.x - camX;
    const sy = dp.y;

    // 掌心膨胀期从 expand.from 稳步膨胀到基准尺寸，追上后保持基准尺寸原速飞出（弹道速度不变）
    const expandP = Math.min(1, (proj.age - def.burst.ages) / Math.max(1, p.expand.frames));

    // 尾焰渐生：从最短尾巴能离开掌心开始按帧龄逐档推进，每一档都要求自己的尾焰尖端已离开掌心；
    // 过渡帧走完、且整条尾焰也放得下之后才切到带尾焰飞行帧，不再二值硬切
    const morph = p.morphFrames || [];
    const tailFitRatio = p.tailFitRatio ?? 1;
    const tailFitOf = (idx) => (clip.tailDist?.[idx] ?? clip.frames[idx].ax) * flyScale * tailFitRatio + (p.tailClear ?? 10) * exBoost;
    const morphStart = caughtUp && morph.length > 0 && proj._tailStartAge !== undefined;
    const tailAge = morphStart ? Math.max(0, proj.age - proj._tailStartAge) : 0;
    let morphIdx = -1;
    if (morphStart) {
      morphIdx = Math.min(tailAge, morph.length - 1);
      while (morphIdx >= 0 && distFromHand < tailFitOf(morph[morphIdx])) morphIdx--;
    }
    const morphDone = tailAge >= morph.length;

    // 尾焰展开判定统一用第一张飞行帧（尾巴最短、球头最小），避免因循环序号不同而忽早忽晚
    const showTail = caughtUp && distFromHand >= tailFitOf(p.flyFrames[0]);

    // 过渡帧走完、整条尾焰也放得下之后，飞行帧从第一张开始循环（交接处尾巴长度与球头大小最接近）
    const flyBase =
      proj._flyStartAge !== undefined
        ? proj._flyStartAge
        : morph.length > 0 && showTail && morphDone
          ? proj.age
          : def.burst.ages;
    const flyIdx = Math.floor(Math.max(0, proj.age - flyBase) / Math.max(1, p.flyEvery)) % p.flyFrames.length;
    const entry = clip.frames[p.flyFrames[flyIdx]];

    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(proj.facing, 1);
    if (proj.isEx && def.ex?.filter) ctx.filter = def.ex.filter;

    if (morphIdx >= 0 && !(morphDone && showTail)) {
      const m = clip.frames[morph[morphIdx]];
      const sc = flyScale;
      drawSprite(ctx, m.img, -m.ax * sc, -m.ay * sc, m.w * sc, m.h * sc);
    } else if (showTail) {
      const sc = flyScale;
      drawSprite(ctx, entry.img, -entry.ax * sc, -entry.ay * sc, entry.w * sc, entry.h * sc);
    } else if (clip.ball) {
      const b = clip.ball;
      const ballEntry = clip.frames[b.frame];
      // 第二段重发：从掌心聚气尺寸涨到基准尺寸；第一发按 expand 曲线膨胀
      const from = relaunch ? p.recharge?.scale?.[1] ?? p.expand.from : p.expand.from;
      const k = relaunch ? from + (1 - from) * (1 - lagK) : p.expand.from + (1 - p.expand.from) * expandP;
      const sc = b.scale * exBoost * k;
      drawSprite(ctx, ballEntry.img, -b.cx * sc, -b.cy * sc, ballEntry.w * sc, ballEntry.h * sc);
    }

    ctx.filter = 'none';
    ctx.restore();

    // 第二发：命中前在掌心聚气（与飞行中的第一发同时可见），长到 recharge.scale[1] 后交给重发的火球本体
    const rc = p.recharge;
    if (rc && !relaunch && proj.hitsLeft > 1 && proj.age >= rc.fromAge && proj._palm && clip.ball) {
      const b = clip.ball;
      const ballEntry = clip.frames[b.frame];
      const g = Math.min(1, (proj.age - rc.fromAge) / Math.max(1, rc.growFrames));
      const k = rc.scale[0] + (rc.scale[1] - rc.scale[0]) * g;
      const sc = b.scale * exBoost * k;
      ctx.save();
      ctx.translate(proj._palm.x - camX, proj._palm.y);
      ctx.scale(proj.facing, 1);
      if (proj.isEx && def.ex?.filter) ctx.filter = def.ex.filter;
      drawSprite(ctx, ballEntry.img, -b.cx * sc, -b.cy * sc, ballEntry.w * sc, ballEntry.h * sc);
      ctx.filter = 'none';
      ctx.restore();
    }

    return true;
  }
}
