import { GROUND_Y, STAGE_H, STAGE_W, WORLD_W } from '../constants.js';

// 确定性伪随机，保证每次加载与 ?qa=1 采样画面稳定可控
function seeded(i, salt = 1) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

// 绑定在 stage_rooftop.jpg 原画归一化坐标 (u, v) 上的霓虹灯牌锚点与护栏溢色点
const NEON_SIGNS = [
  { u: 0.145, v: 0.355, rx: 112, ry: 78, color: [58, 224, 255], spillV: 0.67, phase: 0.4, flickerMod: 7.3 },
  { u: 0.235, v: 0.435, rx: 92, ry: 66, color: [255, 78, 178], spillV: 0.68, phase: 2.1, flickerMod: 11.1 },
  { u: 0.855, v: 0.335, rx: 118, ry: 82, color: [255, 72, 166], spillV: 0.67, phase: 3.7, flickerMod: 8.9 },
  { u: 0.775, v: 0.425, rx: 94, ry: 64, color: [72, 232, 255], spillV: 0.68, phase: 5.2, flickerMod: 13.7 },
];

export class StageRenderer {
  constructor() {
    this.scars = []; // 黑色砸地龟裂 { x, r, alpha }
    this.elementScars = []; // 5 秒淡出元素战痕 { x, element, intensity, createdAt, durationMs, seed }
    this.twilight = 0; // 0 = 橘金黄昏，1 = 决胜局深暮紫红
    this._letterbox = 0; // 0..1 -> 0..28px 电影黑边
    this._lastTime = 0;

    // 26 颗夕阳逆光金尘（多层视差，不抢角色剪影）
    this._dust = Array.from({ length: 26 }, (_, i) => ({
      x: seeded(i, 1) * (STAGE_W + 240) - 120,
      y: 70 + seeded(i, 2) * (GROUND_Y - 95),
      r: 1.1 + seeded(i, 3) * 1.9,
      speedX: 14 + seeded(i, 4) * 26,
      driftY: (seeded(i, 5) - 0.5) * 9,
      parallax: 0.32 + seeded(i, 6) * 0.42,
      alpha: 0.22 + seeded(i, 7) * 0.36,
      phase: seeded(i, 8) * Math.PI * 2,
    }));

    // 偶发随风斜掠的 2 片碎纸 / 灰烬
    this._scraps = Array.from({ length: 2 }, (_, i) => ({
      period: 9.5 + i * 5.2,
      offset: i * 4.7,
      startY: 165 + i * 155,
      size: 5.5 + i * 1.8,
      parallax: 0.55 + i * 0.18,
    }));
  }

  clearScars() {
    this.scars.length = 0;
    this.elementScars.length = 0;
  }

  addGroundScar(x, radius = 32) {
    this.scars.push({ x, r: radius, alpha: 0.78 });
    if (this.scars.length > 18) this.scars.shift();
  }

  /** 大招/必杀/EX 命中后在天台地面留下 5 秒淡出的元素战痕 */
  addElementScar(x, element = 'fire', intensity = 1, now = null) {
    const t = typeof now === 'number' ? now : (this._lastTime || 0);
    this.elementScars.push({
      x,
      element,
      intensity: Math.max(0.75, Math.min(1.45, intensity)),
      createdAt: t,
      durationMs: 5000,
      seed: seeded(this.elementScars.length + Math.round(x), 9),
    });
    if (this.elementScars.length > 10) this.elementScars.shift();
  }

  render(ctx, camX, time, _patterns, flashIntensity = 0, assets = null, opts = null) {
    const dt = this._lastTime > 0 ? Math.min(50, Math.max(0, time - this._lastTime)) : 16.67;
    this._lastTime = time;

    const isDecider = Boolean(opts?.isDecider);
    const targetTwilight = isDecider ? 1 : 0;
    this.twilight += (targetTwilight - this.twilight) * Math.min(1, dt * 0.0028);

    const bgImg = assets?.images?.stage_rooftop;
    if (bgImg && bgImg.naturalWidth > 0) {
      ctx.save();
      // 1:1 港漫高精涂鸦天台全景（宽幅随镜头丝滑平移，地板线与 GROUND_Y 精确对齐）
      const drawW = 1520;
      const drawH = Math.round(drawW * (bgImg.naturalHeight / bgImg.naturalWidth));
      const panRatio = Math.max(0, Math.min(1, camX / Math.max(1, WORLD_W - STAGE_W)));
      const drawX = -panRatio * (drawW - STAGE_W);
      // 略微上移让天台地板裂缝区域完美承接 GROUND_Y = 612
      const drawY = STAGE_H - drawH + 22;
      ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);

      // 1. 远景偶发乌鸦剪影（每 14 秒 1~2 只慢速掠过夕阳高空，置于角色与近景之后）
      this._renderDistantCrows(ctx, camX, time);

      // 2. 霓虹灯牌呼吸光晕 + 偶发 0.1s 电压闪烁 + 护栏极淡溢色
      this._renderNeonSigns(ctx, drawX, drawY, drawW, drawH, time, opts?.reduceFlash);

      // 3. 夕阳暖金呼吸光晕（决胜局向深暮紫红沉降）
      const pulse = 0.08 + Math.sin(time * 0.0022) * 0.032;
      const sunGlow = ctx.createRadialGradient(STAGE_W * 0.5, 310, 30, STAGE_W * 0.5, 310, 390);
      if (this.twilight > 0.05) {
        const tw = this.twilight;
        sunGlow.addColorStop(0, `rgba(255, ${Math.round(212 - tw * 92)}, ${Math.round(59 + tw * 35)}, ${(pulse * (1 - tw * 0.25)).toFixed(3)})`);
        sunGlow.addColorStop(1, 'rgba(148, 34, 78, 0)');
      } else {
        sunGlow.addColorStop(0, `rgba(255, 212, 59, ${pulse.toFixed(3)})`);
        sunGlow.addColorStop(1, 'rgba(255, 107, 53, 0)');
      }
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, STAGE_W, GROUND_Y);

      // 4. 决胜局（1:1 赛点）深暮紫红滤镜
      if (this.twilight > 0.01) {
        const tw = this.twilight;
        const duskGrad = ctx.createLinearGradient(0, 0, 0, STAGE_H);
        duskGrad.addColorStop(0, `rgba(28, 12, 56, ${(0.34 * tw).toFixed(3)})`);
        duskGrad.addColorStop(0.55, `rgba(112, 22, 58, ${(0.22 * tw).toFixed(3)})`);
        duskGrad.addColorStop(1, `rgba(20, 10, 34, ${(0.24 * tw).toFixed(3)})`);
        ctx.fillStyle = duskGrad;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      }

      // 5. 天台晚风逆光金尘 + 偶发斜掠碎纸/灰烬（决胜局风速略微加快）
      this._renderWindParticles(ctx, camX, time, 1 + this.twilight * 0.38);

      // 6. 战斗动态砸地龟裂伤痕
      for (const s of this.scars) {
        const sx = s.x - camX;
        ctx.save();
        ctx.translate(sx, GROUND_Y + 4);
        ctx.strokeStyle = `rgba(17, 16, 24, ${s.alpha})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + 0.3;
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * s.r, Math.sin(a) * s.r * 0.28);
        }
        ctx.stroke();
        ctx.restore();
      }

      // 7. 5 秒淡出的元素地面战痕（炎刃焦黑余烟、铁岳碎石渣、岚扫尘环、夜鸦紫雾残印）
      this._renderElementScars(ctx, camX, time);

      if (flashIntensity > 0.01) {
        ctx.fillStyle = `rgba(255, 250, 230, ${flashIntensity * 0.55})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      }
      ctx.restore();
      return;
    }

    // 图片未就绪时的极简黄昏纯色渐变兜底
    const sky = ctx.createLinearGradient(0, 0, 0, STAGE_H);
    sky.addColorStop(0, '#2B1F54');
    sky.addColorStop(0.65, '#DF6446');
    sky.addColorStop(1, '#4D4550');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  }

  /**
   * 前景氛围叠加层（绘制在世界与特效之后、HUD 之前）：
   * 1. 轻柔深紫墨色四角暗角（Vignette）
   * 2. 残血危机（Danger ≤ 25% HP）暗红边缘呼吸脉动（严格尊重 reduceFlash）
   * 3. 回合开场 28px 港漫宽银幕电影黑边（开战瞬间弹性弹开）
   */
  renderForegroundAtmosphere(ctx, time, opts = null) {
    const dt = 16.67;
    const inDanger = Boolean(opts?.inDanger);
    const reduceFlash = Boolean(opts?.reduceFlash);
    const letterboxTarget = opts?.letterboxTarget ? 1 : 0;

    // 弹性平滑：压入柔和，喊出“开战”瞬间快速弹开
    const lbSpeed = letterboxTarget > this._letterbox ? 0.14 : 0.28;
    this._letterbox += (letterboxTarget - this._letterbox) * lbSpeed;
    if (Math.abs(letterboxTarget - this._letterbox) < 0.005) {
      this._letterbox = letterboxTarget;
    }

    ctx.save();

    // 1. 深紫墨色轻柔暗角，收拢视线到对战中心
    const vigAlpha = 0.26 + this.twilight * 0.09;
    const vig = ctx.createRadialGradient(
      STAGE_W * 0.5, STAGE_H * 0.48, STAGE_W * 0.34,
      STAGE_W * 0.5, STAGE_H * 0.5, STAGE_W * 0.72
    );
    vig.addColorStop(0, 'rgba(14, 10, 24, 0)');
    vig.addColorStop(0.7, `rgba(14, 10, 24, ${(vigAlpha * 0.35).toFixed(3)})`);
    vig.addColorStop(1, `rgba(14, 10, 24, ${vigAlpha.toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    // 2. 残血危机边缘暗红呼吸脉动（与加速升调 BGM 联动）
    if (inDanger) {
      const pulse = reduceFlash ? 0.42 : (0.5 + 0.5 * Math.sin(time * 0.0095));
      const edgeA = reduceFlash ? 0.10 : (0.09 + pulse * 0.15);
      const dGrad = ctx.createRadialGradient(
        STAGE_W * 0.5, STAGE_H * 0.5, STAGE_W * 0.36,
        STAGE_W * 0.5, STAGE_H * 0.5, STAGE_W * 0.68
      );
      dGrad.addColorStop(0, 'rgba(175, 16, 32, 0)');
      dGrad.addColorStop(0.72, `rgba(175, 16, 32, ${(edgeA * 0.35).toFixed(3)})`);
      dGrad.addColorStop(1, `rgba(165, 14, 28, ${edgeA.toFixed(3)})`);
      ctx.fillStyle = dGrad;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }

    // 3. 回合开场 28px 电影黑边（位于 HUD 之下，不遮挡血条）
    if (this._letterbox > 0.01) {
      const barH = Math.round(28 * this._letterbox);
      ctx.fillStyle = '#111018';
      ctx.fillRect(0, 0, STAGE_W, barH);
      ctx.fillRect(0, STAGE_H - barH, STAGE_W, barH);
      ctx.fillStyle = `rgba(243, 241, 236, ${(0.22 * this._letterbox).toFixed(3)})`;
      ctx.fillRect(0, barH, STAGE_W, 1.5);
      ctx.fillRect(0, STAGE_H - barH - 1.5, STAGE_W, 1.5);
    }

    ctx.restore();
    void dt;
  }

  _renderNeonSigns(ctx, drawX, drawY, drawW, drawH, time, reduceFlash = false) {
    const tSec = time * 0.001;
    const boost = 1 + this.twilight * 0.38;

    ctx.save();
    for (let i = 0; i < NEON_SIGNS.length; i++) {
      const s = NEON_SIGNS[i];
      const cx = drawX + s.u * drawW;
      const cy = drawY + s.v * drawH;
      if (cx < -160 || cx > STAGE_W + 160) continue;

      // 柔和呼吸 + 每隔数秒偶发约 0.1s 电压微闪（减闪模式关闭电压闪）
      let breath = 0.78 + 0.22 * Math.sin(tSec * 1.9 + s.phase);
      if (!reduceFlash) {
        const mod = (tSec + s.phase) % s.flickerMod;
        if ((mod > 0.0 && mod < 0.07) || (mod > 0.11 && mod < 0.15)) {
          breath *= 0.28;
        }
      }

      const [r, g, b] = s.color;
      const alpha = Math.min(0.32, 0.145 * breath * boost);

      ctx.globalCompositeOperation = 'screen';
      const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, s.rx);
      glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`);
      glow.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(alpha * 0.36).toFixed(3)})`);
      glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(cx, cy, s.rx, s.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // 下方护栏极淡环境溢色
      const spillY = drawY + s.spillV * drawH;
      const spillAlpha = Math.min(0.14, 0.055 * breath * boost);
      const spill = ctx.createRadialGradient(cx, spillY, 6, cx, spillY, s.rx * 0.95);
      spill.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${spillAlpha.toFixed(3)})`);
      spill.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = spill;
      ctx.beginPath();
      ctx.ellipse(cx, spillY, s.rx * 0.95, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderDistantCrows(ctx, camX, time) {
    const tSec = time * 0.001;
    const cycle = 15.5; // 每 15.5 秒一次远景掠过
    const inCycle = tSec % cycle;
    const passDur = 6.2;
    if (inCycle > passDur) return;

    const p = inCycle / passDur;
    const flockIdx = Math.floor(tSec / cycle);
    const count = flockIdx % 2 === 0 ? 2 : 1;
    const dir = flockIdx % 3 === 0 ? -1 : 1;
    const baseY = 128 + (flockIdx % 3) * 28;
    const parallaxX = -camX * 0.14;

    ctx.save();
    ctx.strokeStyle = 'rgba(20, 14, 28, 0.62)';
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const lag = i * 0.085;
      const bp = p - lag;
      if (bp < 0 || bp > 1) continue;
      const x = dir === 1
        ? (-60 + bp * (STAGE_W + 140)) + parallaxX
        : (STAGE_W + 60 - bp * (STAGE_W + 140)) + parallaxX;
      const y = baseY + i * 18 + Math.sin(bp * Math.PI * 2 + i) * 10;
      const wing = Math.sin(tSec * 7.8 + i * 1.9) * 5.2;
      const span = 11 - i * 1.8;

      ctx.lineWidth = 2.1 - i * 0.3;
      ctx.beginPath();
      ctx.moveTo(x - span, y - wing);
      ctx.quadraticCurveTo(x - span * 0.45, y - 4.5, x, y);
      ctx.quadraticCurveTo(x + span * 0.45, y - 4.5, x + span, y - wing);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderWindParticles(ctx, camX, time, speedMul = 1) {
    const tSec = time * 0.001;
    const spanW = STAGE_W + 240;

    ctx.save();
    // 1. 夕阳逆光金尘
    for (let i = 0; i < this._dust.length; i++) {
      const d = this._dust[i];
      const rawX = (d.x + tSec * d.speedX * speedMul - camX * d.parallax) % spanW;
      const x = rawX < -120 ? rawX + spanW : rawX > STAGE_W + 120 ? rawX - spanW : rawX;
      const y = d.y + Math.sin(tSec * 1.3 + d.phase) * 8 + d.driftY * Math.sin(tSec * 0.4 + d.phase);
      const twinkle = 0.65 + 0.35 * Math.sin(tSec * 2.8 + d.phase);

      ctx.fillStyle = this.twilight > 0.45
        ? `rgba(255, 198, 152, ${(d.alpha * twinkle).toFixed(3)})`
        : `rgba(255, 224, 130, ${(d.alpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. 偶发斜掠碎纸 / 灰烬
    for (let i = 0; i < this._scraps.length; i++) {
      const sc = this._scraps[i];
      const mod = (tSec * speedMul + sc.offset) % sc.period;
      const activeDur = 3.8;
      if (mod > activeDur) continue;
      const p = mod / activeDur;
      const x = -40 + p * (STAGE_W + 100) - camX * sc.parallax * 0.35;
      const y = sc.startY + p * 115 + Math.sin(p * Math.PI * 3 + i) * 16;
      const rot = tSec * 3.6 + i * 2.1;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(1, 0.45 + 0.45 * Math.abs(Math.sin(tSec * 5.2 + i)));
      ctx.fillStyle = 'rgba(246, 224, 196, 0.56)';
      ctx.strokeStyle = 'rgba(28, 22, 34, 0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-sc.size, -sc.size * 0.5);
      ctx.lineTo(sc.size, -sc.size * 0.3);
      ctx.lineTo(sc.size * 0.7, sc.size * 0.6);
      ctx.lineTo(-sc.size * 0.8, sc.size * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _renderElementScars(ctx, camX, time) {
    if (this.elementScars.length === 0) return;

    for (let i = this.elementScars.length - 1; i >= 0; i--) {
      const s = this.elementScars[i];
      const age = time - s.createdAt;
      if (age >= s.durationMs) {
        this.elementScars.splice(i, 1);
        continue;
      }
      const p = Math.max(0, age / s.durationMs);
      const fade = p < 0.12 ? p / 0.12 : (1 - p);
      const sx = s.x - camX;
      if (sx < -140 || sx > STAGE_W + 140) continue;

      const rad = 52 * s.intensity;
      ctx.save();
      ctx.translate(sx, GROUND_Y + 4);
      ctx.globalAlpha = fade;

      if (s.element === 'fire') {
        // 炎刃：焦黑碳印 + 微弱余烟余烬
        const g = ctx.createRadialGradient(0, 0, 4, 0, 0, rad);
        g.addColorStop(0, 'rgba(24, 14, 12, 0.72)');
        g.addColorStop(0.55, 'rgba(180, 56, 18, 0.34)');
        g.addColorStop(1, 'rgba(180, 56, 18, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, 0, rad, rad * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();

        // 升腾细余烟
        const smokeP = (time * 0.001 + s.seed) % 1;
        ctx.fillStyle = `rgba(255, 138, 60, ${(0.35 * (1 - smokeP)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(Math.sin(time * 0.005 + s.seed * 6) * 14, -8 - smokeP * 28, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.element === 'earth') {
        // 铁岳：碎石渣 + 深褐震裂圈
        ctx.strokeStyle = 'rgba(26, 20, 18, 0.68)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, rad * 0.85, rad * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();

        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2 + s.seed * 3;
          const dist = rad * (0.35 + (k % 3) * 0.22);
          const rx = Math.cos(ang) * dist;
          const ry = Math.sin(ang) * dist * 0.25;
          ctx.fillStyle = k % 2 === 0 ? '#3E3530' : '#6A564A';
          ctx.strokeStyle = '#15171C';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(rx - 5, ry + 2);
          ctx.lineTo(rx, ry - 4);
          ctx.lineTo(rx + 6, ry + 1);
          ctx.lineTo(rx + 1, ry + 4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else if (s.element === 'wind') {
        // 岚：青白扫尘环
        ctx.strokeStyle = 'rgba(186, 232, 255, 0.56)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, rad * (0.75 + p * 0.25), rad * 0.19, 0, 0.2, Math.PI * 1.45);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(243, 241, 236, 0.36)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, rad * (0.48 + p * 0.2), rad * 0.12, 0, Math.PI * 0.7, Math.PI * 2.1);
        ctx.stroke();
      } else {
        // 夜鸦：暗紫雾气残印
        const g = ctx.createRadialGradient(0, 0, 4, 0, 0, rad);
        g.addColorStop(0, 'rgba(34, 14, 58, 0.68)');
        g.addColorStop(0.55, 'rgba(148, 62, 224, 0.34)');
        g.addColorStop(1, 'rgba(148, 62, 224, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, 0, rad, rad * 0.25, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(232, 72, 178, 0.45)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, rad * 0.62, rad * 0.15, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }
}
