import { STAGE_H, STAGE_W } from '../constants.js';

const INK = '#15171C';
const PAPER = '#F3F1EC';
const SEAL_RED = '#D8341F';

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * 港漫斜切分镜切屏引擎
 * - mode === 'super'：两格（左上眼神特写 + 延伸至右下的主画面），竖排招式名 + 奥义方印
 * - mode === 'ko'：三格（左上眼神特写 + 主画面 + 右下击飞剪影），KO 书法字 + 可选完胜 + 绝杀方印
 */
export class SuperCutinRenderer {
  constructor() {
    this.active = false;
    this.mode = 'super'; // 'super' | 'ko'
    this.attacker = null;
    this.defender = null;
    this.titleText = '';
    this.isPerfect = false;
    this.stampText = '奥义';
    this.timer = 0;
    this.duration = 52;
  }

  trigger({ mode, attacker, defender, titleText, isPerfect = false, duration }) {
    this.active = true;
    this.mode = mode;
    this.attacker = attacker;
    this.defender = defender;
    this.titleText = titleText || (mode === 'ko' ? 'KO' : attacker?.data?.superName || '');
    this.isPerfect = Boolean(isPerfect);
    this.stampText = mode === 'ko' ? '绝杀' : '奥义';
    this.duration = duration || (mode === 'ko' ? 92 : 52);
    this.timer = this.duration;
  }

  clear() {
    this.active = false;
    this.timer = 0;
  }

  update() {
    if (!this.active) return false;
    this.timer--;
    if (this.timer <= 0) {
      this.active = false;
      return false;
    }
    return true;
  }

  render(ctx, assets, time) {
    if (!this.active || !this.attacker) return;
    const isKo = this.mode === 'ko';
    const progress = 1 - this.timer / this.duration;
    const easeIn = Math.min(1, progress * 6);
    const fadeOut = this.timer < 10 ? this.timer / 10 : 1;
    const reduced = prefersReducedMotion();

    // 抖动仅保留在前 14 帧；减少动态效果模式下全程关闭
    const shouldShake = !reduced && this.timer > this.duration - 14;
    const shake = shouldShake ? (Math.random() - 0.5) * 10 : 0;

    const { images, patterns } = assets;
    const data = this.attacker.data;
    const uiBase = data.ui?.base || data.colors.primary;
    const portraitImg = images[data.portraitKey];
    const superImg = images[data.superKey];

    ctx.save();
    ctx.globalAlpha = fadeOut;
    ctx.translate(shake, shake * 0.6);

    // 底层墨色底板
    ctx.fillStyle = INK;
    ctx.fillRect(-20, -20, STAGE_W + 40, STAGE_H + 40);

    // ---------------- 中央主大格 ----------------
    ctx.save();
    this._traceMainPanel(ctx, isKo);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, 0, STAGE_W, STAGE_H);
    grad.addColorStop(0, uiBase);
    grad.addColorStop(0.55, INK);
    grad.addColorStop(1, data.colors.secondary);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    // 透视缩放绘制主图
    const zoom = reduced ? 1.04 : 1.12 - easeIn * 0.08;
    if (superImg) {
      const dw = STAGE_W * zoom;
      const dh = STAGE_H * zoom;
      ctx.drawImage(superImg, (STAGE_W - dw) * 0.35, (STAGE_H - dh) * 0.52, dw, dh);
    } else if (portraitImg) {
      this._drawRadialBurst(ctx, STAGE_W * 0.62, STAGE_H * 0.52, uiBase, data.colors.secondary, time);
      const pw = STAGE_W * 0.60 * zoom;
      const ph = pw;
      ctx.drawImage(portraitImg, STAGE_W * 0.02, STAGE_H * 0.52 - ph * 0.48, pw, ph);
      this._drawWindOverlay(ctx, time, data.colors.secondary, data.colors.accent);
    }

    // 右侧半调网点大幅减弱（globalAlpha = 0.08）
    if (patterns.halftoneDark) {
      ctx.save();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = patterns.halftoneDark;
      ctx.fillRect(STAGE_W * 0.58, 0, STAGE_W * 0.42, STAGE_H);
      ctx.restore();
    }

    // 标题与方印（避开拳头）
    if (isKo) {
      this._drawKoTitle(ctx, progress, reduced);
    } else {
      this._drawSuperTitle(ctx, progress, reduced);
    }
    ctx.restore();

    // ---------------- 左上三角形：眼神特写（B16 1:1 等比锚定） ----------------
    ctx.save();
    this._traceEyePanel(ctx);
    ctx.clip();

    this._drawRadialBurst(ctx, 260, 120, uiBase, INK, time);
    if (portraitImg && portraitImg.naturalWidth > 0 && portraitImg.naturalHeight > 0) {
      const iw = portraitImg.naturalWidth;
      const ih = portraitImg.naturalHeight;
      const ec = data.eyeCrop || { cx: 0.5, cy: 0.32, sw: 0.24, sh: 0.09 };
      const targetX = 215;
      const targetY = 56;
      const slideOffset = reduced ? 0 : (1 - easeIn) * -28;

      // 目标眉眼宽 236 / 最大高 60，同时保证覆盖整个 (0,0)-(600,0)-(0,232) 三角形不露底边
      const fitScale = Math.min(236 / (iw * ec.sw), 60 / (ih * ec.sh));
      const coverScale = Math.max(
        targetX / (iw * ec.cx),
        (600 - targetX) / (iw * (1 - ec.cx)),
        targetY / (ih * ec.cy),
        (232 - targetY) / (ih * (1 - ec.cy)),
      );
      const scale = Math.max(fitScale, coverScale);
      const dw = iw * scale;
      const dh = ih * scale;

      let dx = targetX + slideOffset - ec.cx * dw;
      let dy = targetY - ec.cy * dh;
      dx = Math.max(600 - dw, Math.min(0, dx));
      dy = Math.max(232 - dh, Math.min(0, dy));

      ctx.drawImage(portraitImg, 0, 0, iw, ih, dx, dy, dw, dh);
    }

    // 轻微扫光条
    if (!reduced) {
      const sweepX = ((time * 0.7) % 850) - 180;
      ctx.fillStyle = 'rgba(243, 241, 236, 0.22)';
      ctx.beginPath();
      ctx.moveTo(sweepX, 0);
      ctx.lineTo(sweepX + 68, 0);
      ctx.lineTo(sweepX + 8, 250);
      ctx.lineTo(sweepX - 60, 250);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // ---------------- 右下窄斜格：仅 KO 时出现击飞剪影 ----------------
    if (isKo) {
      ctx.save();
      this._traceSilhouettePanel(ctx);
      ctx.clip();

      const silImg = images.ko_silhouette;
      if (silImg && silImg.naturalWidth > 0) {
        const sw = 680;
        const sh = 382;
        const dx = 640 + (reduced ? 0 : (1 - easeIn) * 48);
        const dy = 408 - (reduced ? 0 : easeIn * 14);
        ctx.drawImage(silImg, dx, dy, sw, sh);
      } else {
        ctx.fillStyle = PAPER;
        ctx.fillRect(680, 440, 640, 300);
        ctx.fillStyle = INK;
        const cx = 1090;
        const cy = 600;
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * Math.PI * 2 + Math.sin(time * 0.01) * 0.03;
          const spread = 0.045;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
          ctx.lineTo(cx + Math.cos(a - spread) * 520, cy + Math.sin(a - spread) * 520);
          ctx.lineTo(cx + Math.cos(a + spread) * 520, cy + Math.sin(a + spread) * 520);
          ctx.closePath();
          ctx.fill();
        }
        this._drawKnockbackSilhouette(ctx, 1070 + easeIn * 24, 595 - easeIn * 14);
      }
      ctx.restore();
    }

    // ---------------- 单一纸色分格线（去掉两侧黑线，保留现有 ~22° 斜度） ----------------
    ctx.save();
    ctx.lineCap = 'square';
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 10;

    // 左上分隔线（严格过 (0, 232) 与 (600, 0)）
    ctx.beginPath();
    ctx.moveTo(-30, 243.6);
    ctx.lineTo(630, -11.6);
    ctx.stroke();

    // 右下分隔线（严格过 (640, 720) 与 (1280, 460)，仅 KO 时绘制）
    if (isKo) {
      ctx.beginPath();
      ctx.moveTo(608, 733);
      ctx.lineTo(1312, 447);
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }

  _traceEyePanel(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(600, 0);
    ctx.lineTo(0, 232);
    ctx.closePath();
  }

  _traceMainPanel(ctx, isKo) {
    ctx.beginPath();
    ctx.moveTo(600, 0);
    ctx.lineTo(STAGE_W, 0);
    if (isKo) {
      ctx.lineTo(STAGE_W, 460);
      ctx.lineTo(640, STAGE_H);
    } else {
      ctx.lineTo(STAGE_W, STAGE_H);
    }
    ctx.lineTo(0, STAGE_H);
    ctx.lineTo(0, 232);
    ctx.closePath();
  }

  _traceSilhouettePanel(ctx) {
    ctx.beginPath();
    ctx.moveTo(640, STAGE_H);
    ctx.lineTo(STAGE_W, 460);
    ctx.lineTo(STAGE_W, STAGE_H);
    ctx.closePath();
  }

  _drawRadialBurst(ctx, cx, cy, c1, c2, time) {
    ctx.fillStyle = c2;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.fillStyle = c1;
    const rot = time * 0.002;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + rot;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 1400, cy + Math.sin(a) * 1400);
      ctx.lineTo(cx + Math.cos(a + 0.14) * 1400, cy + Math.sin(a + 0.14) * 1400);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawWindOverlay(ctx, time, c1, c2) {
    ctx.save();
    ctx.strokeStyle = c1;
    ctx.lineWidth = 9;
    for (let i = 0; i < 4; i++) {
      const y = 165 + i * 95;
      ctx.beginPath();
      ctx.moveTo(640 + i * 18, y);
      ctx.quadraticCurveTo(890, y - 65 + Math.sin(time * 0.02 + i) * 20, 1280, y - 28);
      ctx.stroke();
    }
    ctx.strokeStyle = c2;
    ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      const x = 690 + i * 155;
      ctx.beginPath();
      ctx.moveTo(x, 125 + i * 38);
      ctx.lineTo(x + 62, 225 + i * 20);
      ctx.lineTo(x + 22, 270);
      ctx.lineTo(x + 106, 388);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawSeal(ctx, cx, topY, text) {
    const w = 44;
    const h = 68;
    const x = cx - w / 2;
    ctx.save();
    ctx.fillStyle = SEAL_RED;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.fillRect(x, topY, w, h);
    ctx.strokeRect(x, topY, w, h);

    ctx.fillStyle = PAPER;
    ctx.font = '700 20px "KO Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text[0] || '', cx, topY + h * 0.30);
    ctx.fillText(text[1] || '', cx, topY + h * 0.72);
    ctx.restore();
  }

  /** 超必杀：右侧 x=1090–1230, y=40–430 竖排招式名 + 正下方末尾「奥义」方印 */
  _drawSuperTitle(ctx, progress, reduced) {
    const chars = Array.from(this.titleText || '');
    if (chars.length === 0) return;

    const cx = 1160;
    const areaTop = 40;
    const areaHeight = 390; // 40..430
    const step = Math.min(78, areaHeight / chars.length);
    const fontSize = Math.min(76, Math.round(step * 0.96));
    const totalH = step * chars.length;
    const startY = areaTop + (areaHeight - totalH) / 2 + step / 2;
    const scale = !reduced && progress < 0.14 ? 1.18 - (progress / 0.14) * 0.18 : 1;

    ctx.save();
    ctx.translate(cx, areaTop + areaHeight / 2);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -(areaTop + areaHeight / 2));

    ctx.font = `400 ${fontSize}px "KO Brush", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.min(5, fontSize * 0.08);
    ctx.fillStyle = PAPER;

    chars.forEach((ch, i) => {
      const cy = startY + i * step;
      ctx.strokeText(ch, cx, cy);
      ctx.fillText(ch, cx, cy);
    });

    this._drawSeal(ctx, cx, 446, this.stampText);
    ctx.restore();
  }

  /** KO：右上 x=1010–1250, y=50–260 超大「KO」+ 可选「完胜」+ 「绝杀」方印 */
  _drawKoTitle(ctx, progress, reduced) {
    const cx = 1130;
    const scale = !reduced && progress < 0.14 ? 1.32 - (progress / 0.14) * 0.32 : 1;

    ctx.save();
    ctx.translate(cx, 155);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -155);

    ctx.font = '400 148px "KO Brush", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 10;
    ctx.fillStyle = PAPER;
    ctx.strokeText('KO', cx, 155);
    ctx.fillText('KO', cx, 155);

    if (this.isPerfect) {
      ctx.font = '400 46px "KO Brush", serif';
      ctx.lineWidth = 3.6;
      ctx.strokeText('完胜', cx, 290);
      ctx.fillText('完胜', cx, 290);
      this._drawSeal(ctx, cx, 338, this.stampText);
    } else {
      this._drawSeal(ctx, cx, 264, this.stampText);
    }

    ctx.restore();
  }

  _drawKnockbackSilhouette(ctx, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.42);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 46, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-18, -56, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-12, -28); ctx.lineTo(-68, -62);
    ctx.moveTo(10, -24); ctx.lineTo(-42, -88);
    ctx.moveTo(4, 34); ctx.lineTo(64, 58);
    ctx.moveTo(-8, 36); ctx.lineTo(38, 92);
    ctx.stroke();
    ctx.fillRect(-105, -24, 16, 12);
    ctx.fillRect(82, -40, 18, 14);
    ctx.fillRect(-62, 64, 12, 10);
    ctx.restore();
  }
}
