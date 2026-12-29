import { GUARD_MAX, STAGE_H, STAGE_W, SUPER_MAX } from '../constants.js';

const INK = '#15171C';
const PAPER = '#F3F1EC';
const MUTED_ON_INK = '#A9ABB0';
const DAMAGE = '#FF5A3C';

const TAN_12 = Math.tan((12 * Math.PI) / 180);

const DIR_ARROWS = {
  1: '↙', 2: '↓', 3: '↘',
  4: '←', 5: '•', 6: '→',
  7: '↖', 8: '↑', 9: '↗',
};

// 头像 1:1 头部裁切比例（基于 1024×1024 立绘）
const FACE_CROPS = {
  blaze: { cx: 0.46, cy: 0.39, size: 0.62 },
  vexa: { cx: 0.50, cy: 0.39, size: 0.52 },
  titan: { cx: 0.50, cy: 0.30, size: 0.52 },
  kage: { cx: 0.48, cy: 0.33, size: 0.54 },
};

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function getHeroUi(fighter) {
  if (fighter.useAltPalette && fighter.data.altPalette?.ui) {
    return fighter.data.altPalette.ui;
  }
  return fighter.data.ui || {
    base: fighter.data.colors.primary,
    bright: fighter.data.colors.secondary,
  };
}

/**
 * 按目标尺寸宽高比等比裁切源图头部区域（B17：绝不横向压窄或拉伸）。
 */
function drawCroppedFace(ctx, img, charId, dx, dy, dw, dh) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return;
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const crop = FACE_CROPS[charId] || { cx: 0.5, cy: 0.36, size: 0.58 };
  const targetRatio = dw / dh;

  const base = Math.min(nw, nh);
  let sh = base * crop.size;
  let sw = sh * targetRatio;
  if (sw > nw) {
    sw = nw;
    sh = sw / targetRatio;
  }
  if (sh > nh) {
    sh = nh;
    sw = sh * targetRatio;
  }

  let sx = crop.cx * nw - sw * 0.5;
  let sy = crop.cy * nh - sh * 0.5;
  sx = Math.max(0, Math.min(nw - sw, sx));
  sy = Math.max(0, Math.min(nh - sh, sy));

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

export class HudRenderer {
  constructor() {
    this._prevCombo = [0, 0];
    this._comboPopStart = [-1000, -1000];
    this._prevMeterFull = [false, false];
    this._maxFlashStart = [-1000, -1000];
  }

  render(ctx, state, assets, time) {
    const {
      p1,
      p2,
      timerSec,
      roundsWon,
      teamP1,
      teamP2,
      activeIdxP1,
      activeIdxP2,
      mode,
      historyMode,
      showHitboxes,
      inputP1,
      bannerText,
      bannerTimer,
      camX,
    } = state;

    const isTraining = mode === 'training';
    const reduced = prefersReducedMotion();

    // 同角色对战：头顶显示 1P（实心）/ 2P（空心）
    if (p1.charId === p2.charId) {
      this._drawMirrorTag(ctx, p1, camX, true);
      this._drawMirrorTag(ctx, p2, camX, false);
    }

    this._drawTopBar(ctx, p1, p2, timerSec, isTraining, roundsWon, teamP1, teamP2, activeIdxP1, activeIdxP2, mode, assets, time, reduced);
    this._drawBottomMeters(ctx, p1, p2, time, reduced);

    // 左侧按键输入历史（实战默认隐藏，训练场默认开启，F1 切换 off/mini/full）
    const hasHistoryEntries =
      (historyMode === 'full' || historyMode === 'mini') &&
      Boolean(inputP1 && inputP1.historyEntries && inputP1.historyEntries.length > 0);

    if (hasHistoryEntries) {
      this._drawInputHistory(ctx, inputP1, historyMode === 'mini');
    }

    this._drawCombo(ctx, p1, p2, hasHistoryEntries, time, reduced);

    // 回合横幅（第一回合 / 开战 / 时间到 / 训练场）+ 街机关卡副标与 Boss 挑衅
    if (bannerText && bannerTimer > 0) {
      this._drawBanner(ctx, bannerText, bannerTimer, reduced, state.stageSubBanner || '', state.bossTauntText || '');
    } else if (state.bossTauntText) {
      this._drawBossTaunt(ctx, state.bossTauntText);
    }

    // 判定框与实时帧数（F2）
    if (showHitboxes) {
      this._drawHitboxes(ctx, p1, p2, state.projectiles, camX);
      this._drawFrameDataPanel(ctx, p1, p2);
    }
  }

  _drawMirrorTag(ctx, fighter, camX, solid) {
    const scale = fighter.data.stats?.scale || 1;
    const x = Math.round(fighter.x - camX);
    const y = Math.round(fighter.y - 224 * scale);
    const label = solid ? '1P' : '2P';
    const w = 34;
    const h = 18;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x - w / 2, y - h / 2, w, h);
    if (solid) {
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = INK;
    } else {
      ctx.fillStyle = 'rgba(21, 23, 28, 0.58)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = PAPER;
      ctx.stroke();
      ctx.fillStyle = PAPER;
    }
    ctx.font = '700 14px "KO Num", "KO Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
    ctx.restore();
  }

  _drawTopBar(ctx, p1, p2, timerSec, isTraining, roundsWon, teamP1, teamP2, idx1, idx2, mode, assets, time, reduced) {
    const { images } = assets;
    const isTeam = mode === '3v3_ai';

    // 1. 头像：1P (24,20,72,72)，2P (1184,20,72,72)
    this._drawPortraitBox(ctx, 24, 20, 72, 72, p1, images[p1.data.portraitKey], 1);
    this._drawPortraitBox(ctx, 1184, 20, 72, 72, p2, images[p2.data.portraitKey], -1);

    // 2. 血条：1P (108,28,452,22)，2P (720,28,452,22)
    this._drawHealthBar(ctx, 108, 28, 452, 22, p1, 1, time, reduced);
    this._drawHealthBar(ctx, 720, 28, 452, 22, p2, -1, time, reduced);

    // 3. 破防槽：1P (108,54,452,4)，2P (720,54,452,4)
    this._drawGuardBar(ctx, 108, 54, 452, 4, p1, 1);
    this._drawGuardBar(ctx, 720, 54, 452, 4, p2, -1);

    // 4. 名字：仅中文名，1P 左对齐 x=108 y=82，2P 右对齐 x=1172 y=82，20px KO Sans 700
    ctx.save();
    ctx.font = '700 20px "KO Sans", sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.fillStyle = PAPER;

    ctx.textAlign = 'left';
    ctx.strokeText(p1.data.name, 108, 82);
    ctx.fillText(p1.data.name, 108, 82);

    ctx.textAlign = 'right';
    ctx.strokeText(p2.data.name, 1172, 82);
    ctx.fillText(p2.data.name, 1172, 82);
    ctx.restore();

    // 5. 胜场标记 / 3V3 头像（训练模式不显示胜场标记，B15）
    if (isTeam) {
      this._drawTeamBadges(ctx, [464, 498, 532], 64, teamP1, idx1, 1, images, getHeroUi(p1).bright);
      this._drawTeamBadges(ctx, [720, 754, 788], 64, teamP2, idx2, -1, images, getHeroUi(p2).bright);
    } else if (!isTraining) {
      this._drawRoundMarks(ctx, [546, 528], 66, roundsWon[0], getHeroUi(p1).bright);
      this._drawRoundMarks(ctx, [720, 738], 66, roundsWon[1], getHeroUi(p2).bright);
    }

    // 6. 计时器：居中 x=640, 基线 y=60, 56px KO Num 700，纸色 + 细墨边；最后 10s 伤害红；训练模式 ∞
    ctx.save();
    const tStr = isTraining ? '∞' : String(Math.max(0, Math.ceil(timerSec))).padStart(2, '0');
    const urgent = !isTraining && timerSec <= 10;
    ctx.font = isTraining ? '700 56px "KO Sans", sans-serif' : '700 56px "KO Num", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.strokeText(tStr, STAGE_W / 2, isTraining ? 56 : 60);
    ctx.fillStyle = urgent ? DAMAGE : PAPER;
    ctx.fillText(tStr, STAGE_W / 2, isTraining ? 56 : 60);
    ctx.restore();
  }

  _drawPortraitBox(ctx, x, y, w, h, fighter, img, dir) {
    const jx = fighter.portraitShake > 0 ? Math.sin(fighter.portraitShake * 1.6) * 3 : 0;
    const ui = getHeroUi(fighter);

    ctx.save();
    ctx.translate(x + jx, y);
    ctx.fillStyle = ui.base;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    if (img) {
      if (dir === -1) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      const altRecolor = fighter.useAltPalette ? fighter.data.altPalette?.recolor : null;
      if (altRecolor) {
        const hue = Math.round(altRecolor.hueShift || 0);
        const sat = (altRecolor.satMul ?? 1).toFixed(2);
        const lit = (altRecolor.lightMul ?? 1).toFixed(2);
        ctx.filter = `hue-rotate(${hue}deg) saturate(${sat}) brightness(${lit})`;
      }
      drawCroppedFace(ctx, img, fighter.charId, 0, 0, w, h);
      if (altRecolor) ctx.filter = 'none';
    }
    if (fighter.portraitFlash > 0) {
      ctx.fillStyle = 'rgba(255, 90, 60, 0.38)';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();

    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.strokeRect(0, 0, w, h);
    ctx.restore();
  }

  _buildBarPath(ctx, w, h, dir) {
    const cut = h * TAN_12;
    ctx.beginPath();
    if (dir === 1) {
      // 1P：左侧平直，右侧（靠计时器）12° 斜切
      ctx.moveTo(0, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w - cut, h);
      ctx.lineTo(0, h);
    } else {
      // 2P：左侧（靠计时器）12° 斜切，右侧平直
      ctx.moveTo(0, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, h);
      ctx.lineTo(cut, h);
    }
    ctx.closePath();
  }

  _drawHealthBar(ctx, x, y, w, h, fighter, dir, time, reduced) {
    const hpRatio = Math.max(0, Math.min(1, fighter.hp / fighter.maxHp));
    const trailRatio = Math.max(0, Math.min(1, fighter.trailHp / fighter.maxHp));
    const danger = fighter.isDanger;

    ctx.save();
    ctx.translate(x, y);

    // 梯形剪裁
    this._buildBarPath(ctx, w, h, dir);
    ctx.fillStyle = INK;
    ctx.fill();

    ctx.save();
    this._buildBarPath(ctx, w, h, dir);
    ctx.clip();

    // 延迟掉血段
    const trailW = w * trailRatio;
    if (trailW > 0.5) {
      ctx.fillStyle = danger ? 'rgba(243, 241, 236, 0.45)' : DAMAGE;
      ctx.fillRect(dir === 1 ? w - trailW : 0, 0, trailW, h);
    }

    // 当前血量段（残血伤害红 + 缓慢正弦呼吸）
    const hpW = w * hpRatio;
    if (hpW > 0.5) {
      ctx.save();
      if (danger) {
        ctx.fillStyle = DAMAGE;
        if (!reduced) {
          ctx.globalAlpha = 0.78 + 0.22 * (0.5 + 0.5 * Math.sin((time / 1000) * Math.PI * 2.2));
        }
      } else {
        ctx.fillStyle = PAPER;
      }
      ctx.fillRect(dir === 1 ? w - hpW : 0, 0, hpW, h);
      ctx.restore();
    }

    ctx.restore();

    // 仅 2px 墨边
    this._buildBarPath(ctx, w, h, dir);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }

  _drawGuardBar(ctx, x, y, w, h, fighter, dir) {
    const ratio = Math.max(0, Math.min(1, fighter.guardGauge / GUARD_MAX));
    if (ratio >= 0.999) return;

    const alpha = Math.min(1, (1 - ratio) * 8);
    const fillW = w * ratio;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(21, 23, 28, 0.72)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = ratio < 0.3 ? DAMAGE : PAPER;
    ctx.fillRect(dir === 1 ? x + (w - fillW) : x, y, fillW, h);
    ctx.restore();
  }

  _drawRoundMarks(ctx, xs, y, wins, _accent) {
    for (let i = 0; i < xs.length; i++) {
      const mx = xs[i];
      ctx.save();
      ctx.fillStyle = i < wins ? PAPER : 'rgba(21, 23, 28, 0.55)';
      ctx.fillRect(mx, y, 14, 14);
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.strokeRect(mx, y, 14, 14);
      ctx.restore();
    }
  }

  _drawTeamBadges(ctx, xs, y, team, activeIdx, _dir, images, bright) {
    const count = Math.min(xs.length, team.length);
    for (let i = 0; i < count; i++) {
      const bx = xs[i];
      const charId = team[i];
      const alive = i >= activeIdx;
      const isCurrent = i === activeIdx;
      const img = images[`${charId}_portrait`];

      ctx.save();
      ctx.fillStyle = INK;
      ctx.fillRect(bx, y, 28, 28);

      if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(bx, y, 28, 28);
        ctx.clip();
        ctx.globalAlpha = alive ? 1 : 0.3;
        drawCroppedFace(ctx, img, charId, bx, y, 28, 28);
        ctx.restore();
      }

      ctx.strokeStyle = isCurrent ? bright : INK;
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, y, 28, 28);

      if (!alive) {
        ctx.strokeStyle = DAMAGE;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx + 5, y + 5);
        ctx.lineTo(bx + 23, y + 23);
        ctx.moveTo(bx + 23, y + 5);
        ctx.lineTo(bx + 5, y + 23);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawBottomMeters(ctx, p1, p2, time, reduced) {
    const touchActive =
      typeof document !== 'undefined' &&
      document.body &&
      document.body.classList.contains('touch-active');
    if (touchActive) {
      // 触屏模式内收气槽，避免与两侧虚拟摇杆/按键重叠
      this._drawSingleMeter(ctx, 220, 680, p1, 1, 0, time, reduced, { segW: 62, gap: 4, numX: 220, fontSize: 24 });
      this._drawSingleMeter(ctx, 866, 680, p2, -1, 1, time, reduced, { segW: 62, gap: 4, numX: 1060, fontSize: 24 });
    } else {
      this._drawSingleMeter(ctx, 24, 680, p1, 1, 0, time, reduced);
      this._drawSingleMeter(ctx, 974, 680, p2, -1, 1, time, reduced);
    }
  }

  _drawSingleMeter(ctx, x, y, fighter, dir, slot, time, reduced, opts = null) {
    const lv = Math.floor(fighter.superMeter / 100);
    const isFull = fighter.superMeter >= SUPER_MAX;
    const bright = getHeroUi(fighter).bright;

    // 满 3 段短暂亮一次（不持续闪烁）
    if (isFull && !this._prevMeterFull[slot]) {
      this._maxFlashStart[slot] = time;
    }
    this._prevMeterFull[slot] = isFull;
    const flashElapsed = time - this._maxFlashStart[slot];
    const flashAlpha = !reduced && flashElapsed >= 0 && flashElapsed < 320 ? 1 - flashElapsed / 320 : 0;

    ctx.save();

    // 气槽数字：1P x=24, y=670 左对齐；2P x=1256, y=670 右对齐；28px KO Num 700
    const numX = opts?.numX ?? (dir === 1 ? 24 : 1256);
    const fontSize = opts?.fontSize ?? 28;
    const numStr = String(lv);
    ctx.font = `700 ${fontSize}px "KO Num", sans-serif`;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = dir === 1 ? 'left' : 'right';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.strokeText(numStr, numX, 670);
    ctx.fillStyle = PAPER;
    ctx.fillText(numStr, numX, 670);

    // 满 2 段旁显“超杀”
    if (lv >= 2) {
      const offset = fontSize - 8;
      const tagX = dir === 1 ? numX + offset : numX - offset;
      ctx.font = `700 ${opts ? 16 : 18}px "KO Sans", sans-serif`;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.strokeText('超杀', tagX, 669);
      ctx.fillStyle = bright;
      ctx.fillText('超杀', tagX, 669);
    }

    // 3 段独立：默认每段 90×12，间隔 6
    const segW = opts?.segW ?? 90;
    const segH = 12;
    const gap = opts?.gap ?? 6;
    for (let i = 0; i < 3; i++) {
      // 1P 从左向右积累，2P 从右向左积累
      const segIdx = dir === 1 ? i : 2 - i;
      const sx = x + i * (segW + gap);
      const segRatio = Math.max(0, Math.min(1, (fighter.superMeter - segIdx * 100) / 100));

      ctx.fillStyle = 'rgba(21, 23, 28, 0.72)';
      ctx.fillRect(sx, y, segW, segH);

      if (segRatio > 0) {
        ctx.save();
        const fw = segW * segRatio;
        ctx.fillStyle = bright;
        ctx.globalAlpha = segRatio >= 1 ? 1 : 0.45;
        ctx.fillRect(dir === 1 ? sx : sx + (segW - fw), y, fw, segH);
        if (flashAlpha > 0 && segRatio >= 1) {
          ctx.fillStyle = PAPER;
          ctx.globalAlpha = flashAlpha * 0.75;
          ctx.fillRect(sx, y, segW, segH);
        }
        ctx.restore();
      }

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, y, segW, segH);
    }

    ctx.restore();
  }

  _drawCombo(ctx, p1, p2, shiftLeftForHistory, time, reduced) {
    // 更新 90ms 命中弹回动画计时
    const fighters = [p1, p2];
    for (let i = 0; i < 2; i++) {
      const count = fighters[i].comboCount;
      if (count > this._prevCombo[i] && count >= 2) {
        this._comboPopStart[i] = time;
      }
      this._prevCombo[i] = count;
    }

    // 1P 进攻时画在左侧（开启输入历史且有条目时右移到 x=148）
    if (p1.comboCount >= 2 && p1.comboTimer > 0) {
      const x = shiftLeftForHistory ? 148 : 40;
      this._drawSingleCombo(ctx, x, 250, p1.comboCount, p1.comboDamage, 'left', getHeroUi(p1).bright, time - this._comboPopStart[0], reduced);
    }
    // 2P 进攻时画在右侧
    if (p2.comboCount >= 2 && p2.comboTimer > 0) {
      this._drawSingleCombo(ctx, 1240, 250, p2.comboCount, p2.comboDamage, 'right', getHeroUi(p2).bright, time - this._comboPopStart[1], reduced);
    }
  }

  _drawSingleCombo(ctx, x, y, hits, dmg, align, accent, elapsed, reduced) {
    const pop = !reduced && elapsed >= 0 && elapsed < 90 ? 1 + 0.15 * (1 - elapsed / 90) : 1;
    const numStr = String(hits);

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';

    ctx.font = '700 72px "KO Num", sans-serif';
    const numW = ctx.measureText(numStr).width;
    ctx.font = '700 28px "KO Sans", sans-serif';
    const labelW = ctx.measureText('连击').width;
    const gap = 8;

    let numX;
    let labelX;
    if (align === 'left') {
      numX = 0;
      labelX = numW + gap;
    } else {
      labelX = -labelW;
      numX = -(labelW + gap + numW);
    }

    ctx.textAlign = 'left';

    // 数字 72px KO Num 700
    ctx.font = '700 72px "KO Num", sans-serif';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5.6;
    ctx.strokeText(numStr, numX, 0);
    ctx.fillStyle = accent;
    ctx.fillText(numStr, numX, 0);

    // “连击”
    ctx.font = '700 28px "KO Sans", sans-serif';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.strokeText('连击', labelX, -2);
    ctx.fillStyle = PAPER;
    ctx.fillText('连击', labelX, -2);

    // 下一行伤害小字
    const dmgText = `${dmg} 伤害`;
    ctx.font = '700 18px "KO Sans", sans-serif';
    ctx.textAlign = align;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.strokeText(dmgText, 0, 26);
    ctx.fillStyle = PAPER;
    ctx.fillText(dmgText, 0, 26);

    ctx.restore();
  }

  _drawInputHistory(ctx, input, mini) {
    if (!input) return;
    const entries = input.historyEntries.slice(0, mini ? 5 : 10);
    if (entries.length === 0) return;

    const maxAge = mini ? 120 : 300;
    const fadeStart = mini ? 30 : 180;

    ctx.save();
    entries.forEach((item, i) => {
      if (item.age >= maxAge) return;
      const alpha =
        item.age <= fadeStart
          ? 1
          : Math.max(0, 1 - (item.age - fadeStart) / (maxAge - fadeStart));
      if (alpha <= 0.02) return;

      const ry = 160 + i * 32;
      ctx.globalAlpha = alpha;

      // 仅给有记录的行垫墨色半透明底（x 16..124）
      ctx.fillStyle = 'rgba(21, 23, 28, 0.72)';
      ctx.fillRect(16, ry - 14, 108, 28);

      const arrow = DIR_ARROWS[item.absDir] || '•';
      ctx.font = '700 18px "KO Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = PAPER;
      ctx.fillText(arrow, 36, ry + 0.5);

      const btnText = item.buttons.slice(0, 2).join(' ');
      if (btnText) {
        ctx.font = '600 14px "KO Num", "KO Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = MUTED_ON_INK;
        ctx.fillText(btnText, 56, ry + 0.5);
      }
    });
    ctx.restore();
  }

  _drawBanner(ctx, text, timer, reduced, subBanner = '', bossTaunt = '') {
    const scale = !reduced && timer > 35 ? 1 + (timer - 35) * 0.025 : 1;
    const fontSize = text.length >= 4 ? 108 : 132;
    ctx.save();
    ctx.translate(STAGE_W / 2, STAGE_H * 0.42);
    ctx.scale(Math.min(1.25, scale), Math.min(1.25, scale));
    ctx.font = `400 ${fontSize}px "KO Brush", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(4, Math.round(fontSize * 0.08));
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillText(text, 0, 0);
    ctx.restore();

    if (subBanner) {
      ctx.save();
      ctx.font = '700 22px "KO Sans", sans-serif';
      const tw = ctx.measureText(subBanner).width;
      const bw = tw + 40;
      const bh = 38;
      const bx = STAGE_W / 2 - bw / 2;
      const by = STAGE_H * 0.42 - 108;
      ctx.fillStyle = 'rgba(21, 23, 28, 0.88)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#FFD43B';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#FFF9DB';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(subBanner, STAGE_W / 2, by + bh / 2 + 1);
      ctx.restore();
    }

    if (bossTaunt) {
      this._drawBossTaunt(ctx, bossTaunt);
    }
  }

  _drawBossTaunt(ctx, text) {
    const lines = String(text)
      .split(/[，。！？；—]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3);
    if (!lines.length) return;
    const colW = 30;
    const maxChars = Math.max(...lines.map((l) => l.length));
    const padX = 16;
    const padY = 16;
    const boxW = lines.length * colW + padX * 2;
    const boxH = maxChars * 24 + padY * 2;
    const bx = STAGE_W - boxW - 36;
    const by = 136;

    ctx.save();
    ctx.fillStyle = 'rgba(21, 23, 28, 0.9)';
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = '#CC5DE8';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.font = '700 20px "KO Sans", sans-serif';
    ctx.fillStyle = '#FFF9DB';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    lines.forEach((line, ci) => {
      const cx = bx + boxW - padX - ci * colW - colW / 2;
      for (let k = 0; k < line.length; k++) {
        ctx.fillText(line[k], cx, by + padY + k * 24);
      }
    });
    ctx.restore();
  }

  _drawHitboxes(ctx, p1, p2, projectiles, camX) {
    const drawRect = (box, stroke, fill = null) => {
      if (!box) return;
      ctx.save();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(box.x - camX, box.y, box.w, box.h);
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.strokeRect(box.x - camX, box.y, box.w, box.h);
      ctx.restore();
    };

    for (const f of [p1, p2]) {
      drawRect(f.getPushbox(), '#45B4DE');
      drawRect(f.getHurtbox(), '#51CF66');
      drawRect(f.getActiveHitbox(), DAMAGE, 'rgba(255, 90, 60, 0.28)');
    }
    for (const pr of projectiles) {
      drawRect(pr.getHitbox(), DAMAGE, 'rgba(255, 90, 60, 0.28)');
    }
  }

  _drawFrameDataPanel(ctx, p1, p2) {
    const info = p1.lastMoveFrameInfo;
    const x = 996;
    const y = 100;
    const w = 260;
    const h = 100;

    ctx.save();
    ctx.fillStyle = 'rgba(21, 23, 28, 0.78)';
    ctx.fillRect(x, y, w, h);

    ctx.font = '700 14px "KO Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = MUTED_ON_INK;
    ctx.fillText('帧数数据 (F2)', x + 12, y + 22);

    ctx.fillStyle = PAPER;
    ctx.fillText(`招式：${info ? info.name : '—'}`, x + 12, y + 44);
    ctx.fillText(
      `启动 ${info ? info.startup : '—'} / 持续 ${info ? info.active : '—'} / 收招 ${info ? info.recovery : '—'}`,
      x + 12,
      y + 66
    );

    const adv = p1.lastFrameAdvantage;
    ctx.fillStyle = adv < 0 ? DAMAGE : PAPER;
    ctx.fillText(`帧优势：${adv >= 0 ? '+' : ''}${adv}f  ·  硬直 ${p2.hitstunTimer || p2.blockstunTimer}`, x + 12, y + 88);
    ctx.restore();
  }
}
