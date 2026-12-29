import { GROUND_Y, STAGE_H, STAGE_W } from '../constants.js';
import { drawSprite } from './spriteDraw.js';

function makeZigzag(x1, y1, x2, y2, segments = 6, jitter = 18) {
  const pts = [{ x: x1, y: y1 }];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const off = (Math.random() - 0.5) * 2 * jitter;
    pts.push({
      x: x1 + dx * t + nx * off,
      y: y1 + dy * t + ny * off,
    });
  }
  pts.push({ x: x2, y: y2 });
  return pts;
}

function capPush(arr, item, max) {
  if (arr.length >= max) arr.shift();
  arr.push(item);
}

function elementPalette(element) {
  if (element === 'wind') {
    return { primary: '#1C7ED6', bright: '#74C0FC', accent: '#FFE066', core: '#F0FAFF' };
  }
  if (element === 'earth') {
    return { primary: '#E8590C', bright: '#FFA94D', accent: '#FFD43B', core: '#FFF9DB' };
  }
  if (element === 'shadow') {
    return { primary: '#5F3DC4', bright: '#CC5DE8', accent: '#A97BE0', core: '#F8F0FC' };
  }
  return { primary: '#E62E2D', bright: '#FF6B35', accent: '#FFD43B', core: '#FFF9DB' };
}

export class VFXManager {
  constructor() {
    this.backEffects = [];  // 角色背后：蚀月轮、升龙火柱背层、龙卷风柱背层、岩柱、传送黑洞
    this.frontEffects = []; // 角色前方：火焰巨柱、裂空斩、重压气锥、交叉巨爪、空间裂隙、EX十字星
    this.shockwaves = [];   // 双层粗墨线透视扩张冲击环
    this.bolts = [];        // 锯齿漫画闪电/电弧
    this.particles = [];    // spark | flame | windShard | rock | feather | dust | glass | star
    this.bursts = [];       // 漫画尖刺星芒闪光
    this.words = [];        // BAM! / 破! / 崩! 拟声词（重击带粗黑爆裂框）
    this.badges = [];       // 屏幕侧边徽章

    this.dimmer = { alpha: 0, decay: 0.04, color: '#0B0914' };
    this.speedLines = { alpha: 0, decay: 0.045, color: '#FFD43B', cx: STAGE_W / 2, cy: STAGE_H / 2 };
    this.impactFlash = { frames: 0, style: 'bw' };
    this.reduceFlash = false;
  }

  triggerImpactFlash(frames = 2, style = 'bw') {
    if (this.reduceFlash) return;
    if (frames >= this.impactFlash.frames) {
      this.impactFlash = { frames, style };
    }
  }

  clear() {
    this.backEffects.length = 0;
    this.frontEffects.length = 0;
    this.shockwaves.length = 0;
    this.bolts.length = 0;
    this.particles.length = 0;
    this.bursts.length = 0;
    this.words.length = 0;
    this.badges.length = 0;
    this.dimmer.alpha = 0;
    this.speedLines.alpha = 0;
    this.impactFlash.frames = 0;
  }

  _addShockwave(opts) {
    capPush(this.shockwaves, {
      x: opts.x,
      y: opts.y,
      rx: opts.rx ?? 18,
      ry: opts.ry ?? (opts.rx ?? 18),
      growX: opts.growX ?? 12,
      growY: opts.growY ?? (opts.growX ?? 12),
      angle: opts.angle ?? 0,
      color: opts.color || '#FFD43B',
      core: opts.core || '#FFFFFF',
      lineWidth: opts.lineWidth ?? 8,
      life: opts.life ?? 16,
      maxLife: opts.life ?? 16,
    }, 36);
  }

  _addBolt(x1, y1, x2, y2, color, core = '#FFFDF0', life = 10, width = 5, jitter = 18, segments = 6) {
    capPush(this.bolts, {
      pts: makeZigzag(x1, y1, x2, y2, segments, jitter),
      color,
      core,
      life,
      maxLife: life,
      width,
    }, 32);
  }

  _addParticle(p) {
    capPush(this.particles, p, 240);
  }

  _emitElementParticles(x, y, element, count, speedMul = 1, biasX = 0, biasY = -2) {
    const pal = elementPalette(element);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (3.5 + Math.random() * 10.5) * speedMul;
      const vx = Math.cos(a) * spd + biasX;
      const vy = Math.sin(a) * spd + biasY;

      if (element === 'fire') {
        const isFlame = i % 2 === 0;
        this._addParticle({
          kind: isFlame ? 'flame' : 'spark',
          x,
          y,
          vx,
          vy: vy - (isFlame ? 2.8 : 0.8),
          size: isFlame ? 9 + Math.random() * 10 : 4 + Math.random() * 5,
          color: i % 3 === 0 ? pal.core : i % 3 === 1 ? pal.accent : pal.bright,
          stroke: '#111018',
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.25,
          life: 14 + Math.floor(Math.random() * 14),
          maxLife: 28,
          gravity: isFlame ? -0.14 : 0.36,
        });
      } else if (element === 'wind') {
        this._addParticle({
          kind: i % 3 === 0 ? 'spark' : 'windShard',
          x,
          y,
          vx: vx * 1.15,
          vy: vy * 0.85,
          size: 8 + Math.random() * 10,
          color: i % 3 === 0 ? pal.accent : i % 2 === 0 ? pal.bright : pal.core,
          stroke: '#111018',
          rot: Math.atan2(vy, vx),
          vrot: (Math.random() - 0.5) * 0.32,
          life: 14 + Math.floor(Math.random() * 12),
          maxLife: 26,
          gravity: 0.08,
        });
      } else if (element === 'earth') {
        const isRock = i % 2 === 0;
        this._addParticle({
          kind: isRock ? 'rock' : 'spark',
          x,
          y,
          vx,
          vy: vy - (isRock ? 3.5 : 1),
          size: isRock ? 7 + Math.random() * 11 : 5 + Math.random() * 5,
          color: isRock ? (i % 4 === 0 ? '#5C544E' : '#3E3733') : i % 3 === 0 ? pal.core : pal.accent,
          stroke: '#111018',
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.35,
          life: 20 + Math.floor(Math.random() * 16),
          maxLife: 36,
          gravity: isRock ? 0.58 : 0.35,
        });
      } else {
        // shadow
        const isFeather = i % 2 === 0;
        this._addParticle({
          kind: isFeather ? 'feather' : 'spark',
          x,
          y,
          vx: vx * 0.95,
          vy: vy - (isFeather ? 1.5 : 0.5),
          size: isFeather ? 11 + Math.random() * 8 : 4 + Math.random() * 5,
          color: isFeather ? (i % 4 === 0 ? '#241838' : '#7950F2') : i % 3 === 0 ? pal.accent : pal.core,
          stroke: '#111018',
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.24,
          life: 20 + Math.floor(Math.random() * 18),
          maxLife: 38,
          gravity: isFeather ? 0.09 : 0.22,
        });
      }
    }
  }

  /**
   * 招式释放特效（普通重击不泛滥，SP1/2/3 + EX + SUPER 实机各具港漫专属大招表现）
   */
  spawnSkillCast(fighter, moveKey, move) {
    if (!fighter || !move) return;
    const x = fighter.x;
    const y = fighter.y;
    const f = fighter.facing;
    const id = fighter.data.id;
    const el = fighter.data.element;
    const pal = elementPalette(el);
    const isEx = Boolean(move.isEx);
    const isSuper = Boolean(move.isSuper);
    const baseKey = moveKey.replace('_EX', '');
    // Stage 2：炎刃 SP1 / SP1_EX 唯一由 SkillFxManager 接管
    if (id === 'blaze' && baseKey === 'SP1') return;
    const exMul = isEx ? 1.38 : 1.0;

    // 1. EX 通用金光强化爆发
    if (isEx && !isSuper) {
      this.dimmer = { alpha: 0.36, decay: 0.032, color: '#0B0914' };
      this.speedLines = { alpha: 0.65, decay: 0.04, color: '#FFD43B', cx: STAGE_W / 2, cy: STAGE_H * 0.52 };
      this._addShockwave({ x, y: y - 108, rx: 24, ry: 24, growX: 16, growY: 16, color: '#FFD43B', core: '#FFFFFF', lineWidth: 10, life: 18 });
      capPush(this.frontEffects, {
        kind: 'exFlash',
        x,
        y: y - 110,
        facing: f,
        scale: 1.0,
        life: 14,
        maxLife: 14,
      }, 24);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const spd = 6 + Math.random() * 7;
        this._addParticle({
          kind: 'star',
          x,
          y: y - 110,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: 8 + Math.random() * 7,
          color: i % 2 === 0 ? '#FFD43B' : '#FFFDF0',
          stroke: '#111018',
          rot: a,
          vrot: 0.18,
          life: 18,
          maxLife: 18,
          gravity: 0.08,
        });
      }
    }

    // 2. SUPER 实机巨型爆发（切屏结束后本体出招 Active 首帧调用）
    if (isSuper) {
      this.dimmer = { alpha: 0.56, decay: 0.022, color: '#0A0714' };
      this.speedLines = { alpha: 0.85, decay: 0.032, color: pal.accent, cx: STAGE_W / 2, cy: STAGE_H * 0.48 };
      this.impactFlash = { frames: 2, style: 'comic' };
      if (id !== 'vexa' && id !== 'titan' && id !== 'kage') {
        this._addShockwave({ x: x + f * 30, y: y - 112, rx: 32, ry: 60, growX: 20, growY: 16, color: pal.accent, core: '#FFFFFF', lineWidth: 12, life: 24 });
        this._addShockwave({ x, y: GROUND_Y - 8, rx: 40, ry: 12, growX: 22, growY: 4, color: pal.bright, core: pal.core, lineWidth: 9, life: 22 });
      }

      if (id === 'blaze') {
        // Stage 3：炎刃超必杀的火浪已由 SkillFxManager 通用播放器接管，这里只保留冲击波/速度线/火星等通用漫画层
        for (let i = 0; i < 3; i++) {
          this._addShockwave({ x: x + f * (95 + i * 105), y: y - 175, rx: 16, ry: 58 + i * 16, growX: 5, growY: 10, color: i === 1 ? '#FFD43B' : '#FF6B35', core: '#FFFDF0', lineWidth: 8, life: 26 });
        }
        this._emitElementParticles(x + f * 140, y - 175, 'fire', 32, 1.5, f * 9, -3);
      } else if (id === 'vexa') {
        // 岚超必杀苍龙裂空掌已由 SkillFxManager 单一接管，彻底移除所有线框椭圆环与几何菱形片，仅留速度线、压暗与两道细电弧
        for (let i = 0; i < 2; i++) {
          this._addBolt(x + f * 80, y - 135 - i * 44, x + f * 310, y - 195 + i * 36, '#4DABF7', '#FFE066', 14, 4.0, 16, 5);
        }
      } else if (id === 'titan') {
        // 铁岳超必杀山岳碎地轰已由 SkillFxManager 单一接管，彻底移除线框椭圆环、旧 titanCone 与 earthPillars，仅留轻量碎岩
        this._emitElementParticles(x + f * 140, GROUND_Y - 24, 'earth', 16, 1.15, f * 5.5, -7.5);
      } else if (id === 'kage') {
        // 夜鸦超必杀暗影蚀月破已由 SkillFxManager 单一接管，移除旧 eclipseMoon/shadowClaws/6道粗紫雷，仅留轻量暗影粒子
        this._emitElementParticles(x + f * 90, y - 165, 'shadow', 18, 1.15, f * 4, -3);
      }
      return;
    }

    // 3. SP1 / SP2 / SP3 专属必杀特效
    if (baseKey === 'SP1') {
      const mx = x + f * 84;
      const my = id === 'titan' ? GROUND_Y - 12 : y - 174;
      if (id !== 'vexa' && id !== 'titan' && id !== 'kage') {
        this._addShockwave({
          x: mx,
          y: my,
          rx: 14 * exMul,
          ry: (id === 'titan' ? 10 : 34) * exMul,
          growX: (id === 'titan' ? 13 : 4) * exMul,
          growY: (id === 'titan' ? 3.5 : 8) * exMul,
          color: isEx ? '#FFD43B' : pal.bright,
          core: pal.core,
          lineWidth: 7,
          life: 16,
        });
      }
      if (id === 'titan') {
        // 铁岳 SP1 贴地岩浪已由 SkillFxManager 单一接管，移除旧 earthPillars，仅保留轻量碎石点缀
        this._emitElementParticles(x + f * 68, GROUND_Y - 14, 'earth', isEx ? 12 : 7, 0.95, f * 3.5, -5.0);
      } else if (id === 'kage') {
        // 夜鸦 SP1 暗影蚀波已由 SkillFxManager 单一接管，移除线框冲击环与旧 shadowRift，仅留轻量暗影粒子
        this._emitElementParticles(mx, my, 'shadow', isEx ? 12 : 7, 0.9, f * 3, -1);
      } else if (id !== 'vexa') {
        this._emitElementParticles(mx, my, el, isEx ? 16 : 10, 1.0, f * 5, -1);
      }
      return;
    }

    if (baseKey === 'SP2') {
      if (id !== 'vexa' && id !== 'titan' && id !== 'kage') {
        this._addShockwave({ x: x + f * 12, y: GROUND_Y - 8, rx: 28 * exMul, ry: 9 * exMul, growX: 14 * exMul, growY: 3, color: isEx ? '#FFD43B' : pal.bright, core: pal.core, lineWidth: 8, life: 18 });
      }
      if (id === 'blaze') {
        // Stage 3：炎刃升龙的火带已由 SkillFxManager 通用播放器接管，这里只保留冲击波/火星等通用漫画层
        this._emitElementParticles(x + f * 30, y - 130, 'fire', isEx ? 24 : 15, 1.25, f * 3, -7);
      } else if (id === 'vexa') {
        // 岚旋风升空腿由 SkillFxManager 单一接管，移除地面矢量圆环与几何菱形片，仅 EX 保留细电弧
        if (isEx) this._addBolt(x + f * 12, GROUND_Y - 12, x + f * 64, y - 240 * exMul, '#4DABF7', '#FFE066', 14, 4.0, 18, 6);
      } else if (id === 'titan') {
        // 铁岳 SP2 擎天重锤拳已由 SkillFxManager 单一接管，移除 3 道线框椭圆环与旧 titanCone，仅保留轻量起跳碎石点缀
        this._emitElementParticles(x + f * 34, GROUND_Y - 18, 'earth', isEx ? 14 : 8, 1.0, f * 2.2, -7.2);
      } else if (id === 'kage') {
        // 夜鸦 SP2 紫雷裂爪已由 SkillFxManager 单一接管，移除线框环、旧 shadowClaws 与粗闪电，仅留轻量暗影粒子
        this._emitElementParticles(x + f * 52, y - 160, 'shadow', isEx ? 14 : 9, 1.0, f * 2.5, -5.5);
      }
      return;
    }

    if (baseKey === 'SP3' && id !== 'kage') {
      if (id === 'blaze') {
        // Stage 3：炎刃 SP3 / SP3_EX 突进火带已由 SkillFxManager 接管，移除旧 fireCone 静态大贴图，保证单一绘制源
        this._emitElementParticles(x + f * 36, GROUND_Y - 16, 'fire', isEx ? 18 : 12, 1.15, -f * 5, -2.5);
      } else if (id === 'vexa') {
        // 岚 SP3 / SP3_EX 残影突进掌已由 SkillFxManager 单一接管，移除几何菱形片，仅 EX 保留微电弧
        if (isEx) this._addBolt(x + f * 56, y - 135, x + f * 155, y - 155, '#4DABF7', '#FFE066', 10, 3.5, 14, 5);
      } else if (id === 'titan') {
        // 铁岳 SP3 / SP3_EX 霸体烈冲撞已由 SkillFxManager 单一接管，移除旧 titanCone，仅保留轻量后脚蹬地碎石
        this._emitElementParticles(x - f * 24, GROUND_Y - 12, 'earth', isEx ? 12 : 7, 0.95, -f * 4.5, -4.2);
      }
      return;
    }

    // 普通重击（HP/HK/2HK 及炎刃 JHP）给轻度清晰的元素小拖尾脉冲（岚、铁岳、夜鸦已由手绘特效单一接管，不叠几何菱形片）
    if (id !== 'vexa' && id !== 'titan' && id !== 'kage' && (['HP', 'HK', '2HK'].includes(baseKey) || (id === 'blaze' && baseKey === 'JHP'))) {
      const py = baseKey === '2HK' ? GROUND_Y - 26 : baseKey === 'JHP' ? y - 92 : y - 118;
      this._emitElementParticles(x + f * 56, py, el, 4, 0.72, f * 3.5, -1.5);
    }
  }

  /** 必杀/EX/超杀 Active 帧持续元素尾迹 */
  spawnAttackTrail(fighter, moveKey, move) {
    const f = fighter.facing;
    const el = fighter.data.element;
    const isKick = move.pose === 'hk' || move.pose === 'sweep' || move.pose === 'lk' || move.pose === 'jumpKick';
    const px = fighter.x + f * (move.pose === 'super' ? 120 : move.pose === 'shoryuken' ? 40 : 78);
    const py = isKick ? fighter.y - 44 : move.pose === 'shoryuken' ? fighter.y - 190 : fighter.y - 120;
    if (fighter.data.id !== 'vexa') {
      this._emitElementParticles(px, py, el, move.isSuper ? 5 : move.isEx ? 4 : 3, move.isSuper ? 1.05 : 0.78, f * 2, move.pose === 'shoryuken' ? -4 : -1);
    }
    if (el === 'wind' && (move.isSuper || move.isEx) && Math.random() < 0.35) {
      this._addBolt(px - f * 22, py - 18, px + f * 26, py + 22, '#4DABF7', '#FFE066', 7, 2.8, 10, 4);
    }
    if (el === 'shadow' && (move.isSuper || move.isEx) && Math.random() < 0.5) {
      this._addBolt(px - f * 24, py - 24, px + f * 24, py + 18, '#7950F2', '#FF007F', 8, 3.2, 14, 4);
    }
  }

  /** 夜鸦 KAGE 瞬移：起点暗影黑洞爆鸦羽，终点品红空间裂隙+紫雷 */
  spawnTeleport(fromX, fromY, toX, toY, isEx = false) {
    // 起点黑洞与爆发鸦羽
    capPush(this.backEffects, {
      kind: 'shadowPortal',
      x: fromX,
      y: fromY - 108,
      facing: 1,
      radius: isEx ? 72 : 56,
      life: 20,
      maxLife: 20,
      closing: true,
    }, 20);
    this._emitElementParticles(fromX, fromY - 108, 'shadow', isEx ? 18 : 13, 1.15, 0, -2);

    // 终点空间裂隙与奇袭斩已由 SkillFxManager (kage_slash_vfx) 单一接管，移除旧 shadowRift/shadowClaws/线框冲击环，仅留轻量暗影粒子
    this._emitElementParticles(toX, toY - 108, 'shadow', isEx ? 14 : 9, 0.95, 0, -1.5);
  }

  /** 飞行道具飞行尾迹粒子 */
  spawnProjectileTrail(proj) {
    const pal = elementPalette(proj.element);
    if (proj.element === 'fire') {
      this._addParticle({
        kind: 'flame',
        x: proj.x - proj.facing * proj.radius * 0.65,
        y: proj.y + (Math.random() - 0.5) * proj.radius * 0.85,
        vx: -proj.facing * (1.8 + Math.random() * 2.6),
        vy: -1.4 - Math.random() * 2.4,
        size: (proj.isEx ? 11 : 7) + Math.random() * 6,
        color: Math.random() < 0.35 ? pal.core : Math.random() < 0.65 ? pal.accent : pal.bright,
        stroke: '#111018',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.2,
        life: 12 + Math.floor(Math.random() * 8),
        maxLife: 20,
        gravity: -0.1,
      });
    } else if (proj.element === 'wind') {
      this._addParticle({
        kind: 'windShard',
        x: proj.x - proj.facing * proj.radius * 0.5,
        y: proj.y + (Math.random() - 0.5) * proj.radius * 1.2,
        vx: -proj.facing * (2.5 + Math.random() * 3.5),
        vy: (Math.random() - 0.5) * 2.2,
        size: (proj.isEx ? 11 : 8) + Math.random() * 4,
        color: Math.random() < 0.35 ? pal.accent : pal.bright,
        stroke: '#111018',
        rot: proj.facing === 1 ? 0 : Math.PI,
        vrot: 0,
        life: 10 + Math.floor(Math.random() * 6),
        maxLife: 16,
        gravity: 0,
      });
    } else if (proj.element === 'earth') {
      this._addParticle({
        kind: 'rock',
        x: proj.x - proj.facing * 8,
        y: GROUND_Y - 6,
        vx: (Math.random() - 0.5) * 5,
        vy: -3.5 - Math.random() * 5,
        size: 6 + Math.random() * 6,
        color: Math.random() < 0.45 ? '#F76707' : '#4A423C',
        stroke: '#111018',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.35,
        life: 16 + Math.floor(Math.random() * 8),
        maxLife: 24,
        gravity: 0.52,
      });
    } else {
      this._addParticle({
        kind: 'feather',
        x: proj.x - proj.facing * proj.radius * 0.4,
        y: proj.y + (Math.random() - 0.5) * proj.radius * 1.1,
        vx: -proj.facing * (1.2 + Math.random() * 2.8),
        vy: (Math.random() - 0.5) * 2.2,
        size: 9 + Math.random() * 6,
        color: Math.random() < 0.45 ? '#FF007F' : '#241838',
        stroke: '#111018',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25,
        life: 16 + Math.floor(Math.random() * 8),
        maxLife: 24,
        gravity: 0.04,
      });
    }
  }

  /** 飞行道具命中/抵消爆裂 */
  spawnProjectileExplosion(x, y, element, isEx = false, isClash = false) {
    const pal = elementPalette(element);
    const mult = isClash ? 1.45 : isEx ? 1.32 : 1.0;
    this._addShockwave({ x, y, rx: 16 * mult, ry: 16 * mult, growX: 12 * mult, growY: 12 * mult, color: isClash ? '#74C0FC' : isEx ? '#FFD43B' : pal.bright, core: '#FFFFFF', lineWidth: 8, life: 16 });
    this._addShockwave({ x, y, rx: 8 * mult, ry: 8 * mult, growX: 8 * mult, growY: 8 * mult, color: '#111018', core: pal.accent, lineWidth: 5, life: 12 });
    capPush(this.bursts, {
      x,
      y,
      r: 58 * mult,
      life: 15,
      maxLife: 15,
      color: isClash ? '#A5D8FF' : pal.bright,
      points: 12,
      rot: Math.random() * Math.PI,
      rays: true,
    }, 24);
    this._emitElementParticles(x, y, element, isClash ? 24 : isEx ? 22 : 14, mult, 0, -2);
    if (isClash || isEx) {
      this._addBolt(x - 45, y - 40, x + 45, y + 40, isClash ? '#4DABF7' : pal.accent, '#FFFFFF', 10, 4.5, 18, 5);
    }
  }

  spawnHit(x, y, text, color = '#FFD43B', heavy = false, element = 'fire', options = {}) {
    const { counter = false, punish = false, superHit = false, exHit = false, specialHit = false, dir = 1, skipFireBurst = false } = options;
    const pal = elementPalette(element);

    // Stage 1C 轻重 4 档分级
    const tier = superHit
      ? 'super'
      : (exHit || counter || punish || specialHit)
        ? 'special'
        : heavy
          ? 'heavy'
          : 'light';
    const scaleBoost = tier === 'super' ? 1.35 : tier === 'special' ? 1.18 : tier === 'heavy' ? 1.05 : 0.9;
    const burstR = tier === 'super' ? 88 : tier === 'special' ? 68 : tier === 'heavy' ? 52 : 26;
    const burstLife = tier === 'super' ? 18 : tier === 'special' ? 15 : tier === 'heavy' ? 13 : 8;

    // 1. 方向性两阶段命中冲击（炎刃火球命中交由手绘破碎序列独显，不叠加旧红橙大星爆）
    if (!skipFireBurst) {
      capPush(this.bursts, {
        x,
        y,
        r: burstR,
        life: burstLife,
        maxLife: burstLife,
        color: element === 'wind' ? '#74C0FC' : element === 'shadow' ? '#A97BE0' : element === 'earth' ? '#FFA94D' : '#FF5A3C',
        dir: dir || 1,
        element,
        tier,
        hitBurst: true,
        rot: (Math.random() - 0.5) * 0.24,
      }, 28);
    }

    // 2. 分级扩张冲击环
    if (skipFireBurst) {
      // 炎刃火球命中仅留极克制的 1 帧白光提示，让位给手绘碎火块
      capPush(this.bursts, {
        x,
        y,
        r: 16,
        life: 1,
        maxLife: 1,
        color: '#FFFDF0',
        dir: dir || 1,
        element: 'fire',
        tier: 'light',
        hitBurst: true,
        rot: 0,
      }, 28);
    } else if (tier === 'light') {
      this._addShockwave({
        x,
        y,
        rx: 7,
        ry: 7,
        growX: 4.5,
        growY: 4.5,
        color: '#F3F1EC',
        core: '#FFFFFF',
        lineWidth: 3.5,
        life: 7,
      });
    } else if (tier === 'heavy') {
      this._addShockwave({
        x,
        y,
        rx: 14,
        ry: 14,
        growX: 9,
        growY: 9,
        color: pal.bright,
        core: '#FFFFFF',
        lineWidth: 6.5,
        life: 12,
      });
    } else {
      this._addShockwave({
        x,
        y,
        rx: 18,
        ry: 18,
        growX: tier === 'super' ? 13.5 : 11,
        growY: tier === 'super' ? 13.5 : 11,
        color: counter ? '#FF5A3C' : tier === 'super' ? pal.accent : pal.bright,
        core: '#FFFFFF',
        lineWidth: tier === 'super' ? 8 : 6.5,
        life: tier === 'super' ? 17 : 14,
      });
      this._addShockwave({
        x,
        y,
        rx: 10,
        ry: 32,
        growX: tier === 'super' ? 16 : 13,
        growY: 5,
        angle: (Math.random() - 0.5) * 0.4,
        color: pal.accent,
        core: '#FFFDF0',
        lineWidth: 5.5,
        life: tier === 'super' ? 15 : 12,
      });
    }

    // 3. 破招/确反/超杀触发 1~2 帧漫画冲击闪帧（受 reduceFlash 开关约束）
    if (punish || counter || superHit) {
      const flashFrames = superHit ? 2 : (punish && heavy) ? 2 : 1;
      this.triggerImpactFlash(flashFrames, punish ? 'gold' : counter ? 'red' : 'bw');
      this.speedLines = { alpha: 0.72, decay: 0.06, color: punish ? '#FFD43B' : counter ? '#FF5A3C' : pal.accent, cx: STAGE_W / 2, cy: STAGE_H / 2 };
    }

    // 4. 拟声词精简（仅重击/反击/确反/必杀/EX/超杀弹字，大招/确反/破招带网点底衬与墨线微抖）
    if (text && tier !== 'light') {
      const wx = x + dir * 48;
      const wy = y - (superHit ? 92 : (exHit || specialHit || counter || punish) ? 82 : 70);
      this.words = [{
        x: wx,
        y: wy,
        vy: -3.6,
        text,
        color: punish ? '#FFD43B' : counter ? '#FF5A3C' : '#F3F1EC',
        scale: 1.12 * scaleBoost,
        targetScale: 0.92 * scaleBoost,
        rot: (Math.random() - 0.5) * 0.16,
        life: 32,
        maxLife: 32,
        dramatic: Boolean(superHit || punish || counter || exHit),
        accent: punish ? '#FFD43B' : counter ? '#FF5A3C' : pal.accent,
      }];
    }

    // 5. 元素专属物理粒子（炎刃火球命中已自带手绘碎块，跳过旧红菱形/圆点粒子）
    if (!skipFireBurst) {
      const pCount = tier === 'super' ? 26 : tier === 'special' ? 18 : tier === 'heavy' ? 13 : 5;
      const pSpeed = tier === 'super' ? 1.3 : tier === 'special' ? 1.1 : tier === 'heavy' ? 0.95 : 0.62;
      this._emitElementParticles(x, y, element, pCount, pSpeed, dir * 2.2, -2.5);
    }

    // 6. 雷电元素锐利折线电弧
    if ((element === 'wind' || element === 'shadow') && tier !== 'light') {
      this._addBolt(x - 42, y - 34, x + 48, y + 36, pal.bright, pal.accent, 9, 4, 16, 5);
    }
  }

  spawnBlock(x, y, facing = 1, heavy = false) {
    // 防御改为冷色短横冲击线，彻底移除大号星爆与巨型椭圆环
    capPush(this.bursts, {
      x: x + facing * 8,
      y,
      r: heavy ? 56 : 38,
      life: heavy ? 11 : 8,
      maxLife: heavy ? 11 : 8,
      dir: facing || 1,
      heavy,
      blockSlash: true,
    }, 28);

    const sparkCount = heavy ? 8 : 5;
    for (let i = 0; i < sparkCount; i++) {
      const a = (Math.random() - 0.5) * 1.1 + (facing === 1 ? 0 : Math.PI);
      const spd = 4.5 + Math.random() * 6.5;
      this._addParticle({
        kind: 'spark',
        x: x + facing * 8,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 0.8,
        size: 3.5 + Math.random() * 3.5,
        color: i % 2 === 0 ? '#74C0FC' : '#E7F5FF',
        stroke: '#15171C',
        rot: a,
        vrot: 0,
        life: 10,
        maxLife: 10,
        gravity: 0.2,
      });
    }
    if (heavy) {
      this.words = [{
        x: x - facing * 28,
        y: y - 62,
        vy: -2.6,
        text: '挡!',
        color: '#E7F5FF',
        scale: 0.92,
        targetScale: 0.78,
        rot: -0.06,
        life: 20,
        maxLife: 20,
      }];
    }
  }

  /** 铁岳霸体吸收打击 */
  spawnArmorAbsorb(x, y) {
    this._addShockwave({ x, y, rx: 18, ry: 26, growX: 12, growY: 12, color: '#FCC419', core: '#FFF9DB', lineWidth: 9, life: 16 });
    capPush(this.frontEffects, {
      kind: 'armorShield',
      x,
      y,
      facing: 1,
      scale: 0.85,
      life: 14,
      maxLife: 14,
    }, 24);
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 5 + Math.random() * 7;
      this._addParticle({
        kind: 'star',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 1.5,
        size: 7 + Math.random() * 5,
        color: i % 2 === 0 ? '#FFD43B' : '#FF922B',
        stroke: '#111018',
        rot: a,
        vrot: 0.22,
        life: 16,
        maxLife: 16,
        gravity: 0.22,
      });
    }
    this.words = [{
      x,
      y: y - 34,
      vy: -3.2,
      text: '霸体!',
      color: '#F3F1EC',
      scale: 1.05,
      targetScale: 0.9,
      rot: -0.08,
      life: 28,
      maxLife: 28,
    }];
  }

  /** 破防爆盾碎片 */
  spawnGuardBreak(x, y) {
    this.triggerImpactFlash(1, 'bw');
    this.speedLines = { alpha: 0.78, decay: 0.045, color: '#FF6B6B', cx: STAGE_W / 2, cy: STAGE_H / 2 };
    this._addShockwave({ x, y, rx: 24, ry: 24, growX: 18, growY: 18, color: '#FF6B6B', core: '#FFFFFF', lineWidth: 11, life: 22 });
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 5 + Math.random() * 11;
      this._addParticle({
        kind: 'glass',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 4,
        size: 9 + Math.random() * 12,
        color: i % 3 === 0 ? '#E7F5FF' : '#74C0FC',
        stroke: '#111018',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.35,
        life: 28 + Math.floor(Math.random() * 12),
        maxLife: 40,
        gravity: 0.42,
      });
    }
  }

  /** 拆投成功：青白星爆 + 冲击环 + 拆! 拟声词 */
  spawnThrowTech(x, y) {
    this._addShockwave({ x, y, rx: 16, ry: 16, growX: 14, growY: 14, color: '#74C0FC', core: '#FFFFFF', lineWidth: 8, life: 15 });
    this._addShockwave({ x, y, rx: 10, ry: 10, growX: 9, growY: 9, color: '#FFFFFF', core: '#E7F5FF', lineWidth: 5, life: 12 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const spd = 5 + Math.random() * 7;
      this._addParticle({
        kind: i % 3 === 0 ? 'star' : 'spark',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: i % 3 === 0 ? 8 : 4.5,
        color: i % 2 === 0 ? '#FFFFFF' : '#74C0FC',
        stroke: '#111018',
        rot: a,
        vrot: 0.16,
        life: 14,
        maxLife: 14,
        gravity: 0.1,
      });
    }
    this.words = [{
      x,
      y: y - 58,
      vy: -3.2,
      text: '拆!',
      color: '#E7F5FF',
      scale: 1.15,
      targetScale: 0.92,
      rot: -0.08,
      life: 26,
      maxLife: 26,
    }];
  }

  /** 防反震退：冷白护盾气爆 + 白金冲击环 */
  spawnGuardCancel(x, y, facing = 1) {
    this.dimmer = { alpha: 0.28, decay: 0.04, color: '#0B1020' };
    this._addShockwave({ x, y, rx: 22, ry: 34, growX: 18, growY: 16, color: '#E7F5FF', core: '#FFFFFF', lineWidth: 10, life: 16 });
    this._addShockwave({ x: x + facing * 12, y, rx: 14, ry: 22, growX: 13, growY: 11, color: '#FFD43B', core: '#FFFFFF', lineWidth: 6, life: 14 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const spd = 6 + Math.random() * 8;
      this._addParticle({
        kind: i % 2 === 0 ? 'spark' : 'star',
        x,
        y,
        vx: Math.cos(a) * spd + facing * 2.5,
        vy: Math.sin(a) * spd,
        size: i % 2 === 0 ? 5 : 8,
        color: i % 3 === 0 ? '#FFD43B' : '#E7F5FF',
        stroke: '#111018',
        rot: a,
        vrot: 0.2,
        life: 16,
        maxLife: 16,
        gravity: 0.1,
      });
    }
    this.words = [{
      x: x + facing * 24,
      y: y - 66,
      vy: -3.2,
      text: '防反!',
      color: '#FFFDF0',
      scale: 1.12,
      targetScale: 0.92,
      rot: 0.06,
      life: 26,
      maxLife: 26,
    }];
  }

  /** 快速受身 / 后滚受身：地面白色尘环 + 闪光粒子 */
  spawnRecovery(x, y, mode = 'quick') {
    this._addShockwave({ x, y: y - 6, rx: 18, ry: 6, growX: 13, growY: 2.8, color: '#FFFDF0', core: '#FFFFFF', lineWidth: 6, life: 14 });
    this.spawnDust(x, y, 8);
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI * (0.15 + (i / 8) * 0.7);
      const spd = 4 + Math.random() * 5;
      this._addParticle({
        kind: 'spark',
        x,
        y: y - 16,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 4 + Math.random() * 3,
        color: '#FFFDF0',
        stroke: '#111018',
        rot: a,
        vrot: 0,
        life: 12,
        maxLife: 12,
        gravity: 0.14,
      });
    }
    this.words = [{
      x,
      y: y - 115,
      vy: -2.6,
      text: mode === 'back' ? '后受身!' : '受身!',
      color: '#FFF3BF',
      scale: 0.92,
      targetScale: 0.78,
      rot: -0.05,
      life: 20,
      maxLife: 20,
    }];
  }

  /** 冲刺/疾退脚底擦地线与灰尘 */
  spawnDashScrape(x, y, facing = 1, isBack = false) {
    const dir = isBack ? facing : -facing;
    this._addShockwave({ x: x + dir * 12, y: y - 4, rx: 14, ry: 4, growX: 9, growY: 1.5, color: '#E9D8C8', core: '#FFFFFF', lineWidth: 4, life: 10 });
    for (let i = 0; i < 6; i++) {
      this._addParticle({
        kind: i % 2 === 0 ? 'spark' : 'dust',
        x: x + dir * (6 + i * 7),
        y: y - 4 - Math.random() * 10,
        vx: dir * (4 + Math.random() * 5),
        vy: -1 - Math.random() * 2.5,
        size: i % 2 === 0 ? 4 : 7 + Math.random() * 5,
        color: i % 2 === 0 ? '#FFFDF0' : '#D8C9BC',
        stroke: '#111018',
        rot: dir > 0 ? 0 : Math.PI,
        vrot: 0,
        life: 12 + Math.floor(Math.random() * 6),
        maxLife: 18,
        gravity: 0.12,
      });
    }
  }

  spawnJumpDust(x, y, scale = 1) {
    this._addShockwave({ x, y: y - 4, rx: 14 * scale, ry: 5 * scale, growX: 8 * scale, growY: 1.8 * scale, color: '#FFF4E6', core: '#FFFFFF', lineWidth: 4 * scale, life: 11 });
    this.spawnDust(x, y, Math.round(7 * scale));
  }

  spawnLandDust(x, y, scale = 1) {
    this._addShockwave({ x, y: y - 4, rx: 18 * scale, ry: 6 * scale, growX: 11 * scale, growY: 2.2 * scale, color: '#E9D8C8', core: '#FFFFFF', lineWidth: 5 * scale, life: 13 });
    this.spawnDust(x, y, Math.round(10 * scale));
  }

  spawnRollTrail(x, y, facing) {
    for (let i = 0; i < 5; i++) {
      this._addParticle({
        kind: 'dust',
        x: x - facing * (12 + i * 10),
        y: y - 6 - Math.random() * 18,
        vx: -facing * (2.5 + Math.random() * 3.5),
        vy: -1 - Math.random() * 2.5,
        size: 8 + Math.random() * 8,
        color: i % 2 === 0 ? '#D8C9BC' : '#9C8A82',
        stroke: '#111018',
        rot: 0,
        vrot: 0,
        life: 16,
        maxLife: 16,
        gravity: 0.08,
      });
    }
  }

  spawnDust(x, y, count = 8) {
    for (let i = 0; i < count; i++) {
      this._addParticle({
        kind: 'dust',
        x: x + (Math.random() - 0.5) * 44,
        y: y - 4,
        vx: (Math.random() - 0.5) * 9,
        vy: -2 - Math.random() * 4.5,
        size: 8 + Math.random() * 11,
        color: i % 2 === 0 ? '#D8C9BC' : '#8C7B76',
        stroke: '#111018',
        rot: 0,
        vrot: 0,
        life: 18 + Math.floor(Math.random() * 10),
        maxLife: 28,
        gravity: 0.12,
      });
    }
  }

  spawnBadge(text, side = 'left', color = '#FFD43B') {
    this.badges.push({ text, side, color, life: 68, maxLife: 68 });
  }

  update() {
    const tickList = (arr) => {
      for (let i = arr.length - 1; i >= 0; i--) {
        arr[i].life--;
        if (arr[i].life <= 0) arr.splice(i, 1);
      }
    };
    tickList(this.backEffects);
    tickList(this.frontEffects);
    tickList(this.bolts);
    tickList(this.bursts);
    tickList(this.badges);

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.rx += s.growX;
      s.ry += s.growY;
      s.growX *= 0.88;
      s.growY *= 0.88;
      s.life--;
      if (s.life <= 0) this.shockwaves.splice(i, 1);
    }

    for (let i = this.words.length - 1; i >= 0; i--) {
      const w = this.words[i];
      w.y += w.vy;
      w.vy += 0.28;
      w.scale += (w.targetScale - w.scale) * 0.22;
      w.life--;
      if (w.life <= 0) this.words.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity ?? 0.32;
      if (p.kind === 'rock' && p.y > GROUND_Y - 3 && p.vy > 0) {
        p.y = GROUND_Y - 3;
        p.vy *= -0.45;
        p.vx *= 0.65;
      }
      p.rot = (p.rot || 0) + (p.vrot || 0);
      p.life--;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    if (this.dimmer.alpha > 0) {
      this.dimmer.alpha = Math.max(0, this.dimmer.alpha - this.dimmer.decay);
    }
    if (this.speedLines.alpha > 0) {
      this.speedLines.alpha = Math.max(0, this.speedLines.alpha - this.speedLines.decay);
    }
    if (this.impactFlash.frames > 0) {
      this.impactFlash.frames--;
    }
  }

  triggerCastDim(alpha = 0.25, frames = 3) {
    if (alpha >= this.dimmer.alpha) {
      this.dimmer = {
        alpha,
        decay: alpha / Math.max(1, frames),
        color: '#15171C',
      };
    }
  }

  /** 背景暗幕 + 港漫集中线（绘于舞台之后、角色之前） */
  renderStageBackdrop(ctx) {
    if (this.dimmer.alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.dimmer.alpha;
      ctx.fillStyle = this.dimmer.color;
      ctx.fillRect(-30, -30, STAGE_W + 60, STAGE_H + 60);
      ctx.restore();
    }
    if (this.speedLines.alpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = this.speedLines.alpha;
      const cx = this.speedLines.cx;
      const cy = this.speedLines.cy;
      const lines = 36;
      for (let i = 0; i < lines; i++) {
        const a = (i / lines) * Math.PI * 2 + Math.sin(i * 1.7) * 0.04;
        const inner = 250 + (i % 3) * 65;
        const outer = 980;
        const spread = 0.018 + (i % 2) * 0.012;
        ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : this.speedLines.color;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a - spread) * outer, cy + Math.sin(a - spread) * outer);
        ctx.lineTo(cx + Math.cos(a + spread) * outer, cy + Math.sin(a + spread) * outer);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /** 角色背后大型场域特效（优先使用手绘港漫透明 PNG，彻底摆脱几何块） */
  renderWorldBack(ctx, camX, time, assets = null) {
    const vs = assets?.vfxSprites || {};
    for (const e of this.backEffects) {
      const t = e.life / e.maxLife;
      ctx.save();
      ctx.translate(e.x - camX, e.y);
      ctx.scale(e.facing || 1, 1);

      if (e.kind === 'windTornado') {
        const h = e.height * Math.min(1, (1 - t) * 4.5);
        const w = e.width * (0.65 + t * 0.5);
        ctx.globalAlpha = Math.min(1, t * 1.55);
        if (vs.wind_slash) {
          const count = e.superMode ? 4 : 3;
          for (let i = 0; i < count; i++) {
            const ly = -h * ((i + 0.55) / count);
            const sw = w * (1.25 + i * 0.28);
            const sh = sw * 0.72;
            ctx.save();
            ctx.translate(Math.sin(time * 0.025 + i * 1.7) * 18, ly);
            ctx.rotate(Math.sin(time * 0.02 + i) * 0.35 - 0.35);
            if (i % 2 === 1) ctx.scale(-1, 1);
            drawSprite(ctx, vs.wind_slash, -sw * 0.5, -sh * 0.5, sw, sh);
            ctx.restore();
          }
        } else {
          this._drawTornadoColumn(ctx, w, h, time, e.superMode || e.isEx);
        }
      } else if (e.kind === 'earthPillars') {
        ctx.globalAlpha = Math.min(1, t * 1.9);
        if (vs.earth_wave) {
          const rise = Math.min(1, (1 - t) * 4.2);
          const ew = 260 * e.scale;
          const eh = 185 * e.scale * rise;
          drawSprite(ctx, vs.earth_wave, -ew * 0.25, -eh + 16, ew, eh);
          if (e.count >= 4) {
            drawSprite(ctx, vs.earth_wave, ew * 0.35, -eh * 1.15 + 16, ew * 1.1, eh * 1.15);
          }
        } else {
          this._drawEarthPillars(ctx, e.count, e.scale, 1 - t);
        }
      } else if (e.kind === 'eclipseMoon') {
        ctx.globalAlpha = Math.min(1, t * 1.6);
        this._drawEclipseMoon(ctx, e.radius * (0.78 + (1 - t) * 0.35), time);
      } else if (e.kind === 'shadowPortal') {
        const r = e.radius * t;
        ctx.globalAlpha = Math.min(1, t * 1.5);
        ctx.fillStyle = '#0D0718';
        ctx.strokeStyle = '#FF007F';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.62, r * 1.25, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#7950F2';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.85, r * 1.48, Math.sin(time * 0.02) * 0.25, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** 前景世界特效（全面手绘港漫透明 PNG 贴图驱动） */
  renderWorld(ctx, camX, time, assets = null) {
    const vs = assets?.vfxSprites || {};

    // 1. 断续锐利港漫气浪冲击弧（替代死板塑料呼啦圈椭圆，与手绘笔触无缝融合）
    for (const s of this.shockwaves) {
      const t = s.life / s.maxLife;
      ctx.save();
      ctx.translate(s.x - camX, s.y);
      ctx.rotate(s.angle);
      ctx.globalAlpha = Math.min(0.68, t * 1.05);
      const segs = [
        [0.12, 1.38],
        [1.72, 2.95],
        [3.35, 4.65],
        [5.02, 6.08],
      ];
      ctx.lineCap = 'round';
      for (const [a0, a1] of segs) {
        ctx.beginPath();
        ctx.ellipse(0, 0, s.rx, s.ry, 0, a0, a1);
        ctx.strokeStyle = '#111018';
        ctx.lineWidth = Math.max(2, s.lineWidth * t * 0.55 + 2.5);
        ctx.stroke();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = Math.max(1.2, s.lineWidth * t * 0.45);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. 专属大型前景特效（手绘港漫贴图！）
    for (const e of this.frontEffects) {
      const t = e.life / e.maxLife;
      ctx.save();
      ctx.translate(e.x - camX, e.y);
      ctx.scale(e.facing || 1, 1);
      if (e.angle) ctx.rotate(e.angle);
      ctx.globalAlpha = Math.min(1, t * 1.85);

      if (e.kind === 'exFlash') {
        if (vs.starburst) {
          const sz = 250 * (1.25 - t * 0.35);
          drawSprite(ctx, vs.starburst, -sz / 2, -sz / 2, sz, sz * 0.9);
        } else {
          this._drawCrossStar(ctx, 118 * (1.25 - t * 0.4), '#FFD43B', '#FFFFFF');
        }
      } else if (e.kind === 'fireCone') {
        if (vs.fireball) {
          const fw = 240 * e.scale;
          const fh = 152 * e.scale;
          drawSprite(ctx, vs.fireball, -fw * 0.55, -fh * 0.5, fw, fh);
        } else {
          this._drawFireCone(ctx, 128 * e.scale, 82 * e.scale, time, e.isEx);
        }
      } else if (e.kind === 'windSlashes') {
        if (vs.wind_slash) {
          const sw = 245 * e.scale * (0.8 + (1 - t) * 0.32);
          const sh = 195 * e.scale;
          drawSprite(ctx, vs.wind_slash, -sw * 0.45, -sh * 0.55, sw, sh);
          if (e.count >= 3) {
            ctx.save();
            ctx.rotate(0.42);
            ctx.scale(0.88, -0.88);
            drawSprite(ctx, vs.wind_slash, -sw * 0.4, -sh * 0.5, sw, sh);
            ctx.restore();
          }
        } else {
          this._drawWindSlashes(ctx, e.count, e.scale, 1 - t);
        }
      } else if (e.kind === 'titanCone') {
        if (vs.earth_wave) {
          // 彻底消灭之前的橙色大箭头！改用手绘熔岩碎石震爆！
          const ew = 260 * e.scale * (0.75 + (1 - t) * 0.35);
          const eh = 185 * e.scale;
          drawSprite(ctx, vs.earth_wave, -ew * 0.35, -eh * 0.72, ew, eh);
        } else {
          this._drawTitanCone(ctx, 138 * e.scale, 94 * e.scale, t);
        }
      } else if (e.kind === 'armorShield') {
        this._drawArmorShield(ctx, 74 * e.scale, 102 * e.scale, t);
      } else if (e.kind === 'shadowClaws') {
        if (vs.shadow_claw) {
          const cw = 250 * e.scale * (0.8 + (1 - t) * 0.3);
          const ch = 240 * e.scale;
          drawSprite(ctx, vs.shadow_claw, -cw * 0.48, -ch * 0.5, cw, ch);
          if (e.count >= 4) {
            ctx.save();
            ctx.scale(-0.92, 0.92);
            drawSprite(ctx, vs.shadow_claw, -cw * 0.45, -ch * 0.55, cw, ch);
            ctx.restore();
          }
        } else {
          this._drawShadowClaws(ctx, e.count, e.scale, 1 - t);
        }
      } else if (e.kind === 'shadowRift') {
        this._drawShadowRift(ctx, 88 * e.scale * (0.7 + (1 - t) * 0.4), time);
      }
      ctx.restore();
    }

    // 3. 命中方向性两阶段尖刺 / 元素收尾 & 防御冷色短横线
    for (const b of this.bursts) {
      const t = b.life / b.maxLife;
      const elapsed = b.maxLife - b.life;
      ctx.save();
      ctx.translate(b.x - camX, b.y);
      ctx.globalAlpha = Math.min(1, t * 1.55);

      // 3a. 防御：冷色短横/微斜冲击线（无星爆）
      if (b.blockSlash) {
        const p = 1 - t;
        const count = b.heavy ? 5 : 3;
        ctx.scale(b.dir || 1, 1);
        ctx.lineCap = 'round';
        for (let i = 0; i < count; i++) {
          const idx = i - (count - 1) / 2;
          const yOff = idx * (b.heavy ? 12 : 11);
          const angle = idx * 0.14;
          const len = (b.heavy ? 48 : 34) + (i % 2 === 0 ? 18 : 6);
          const push = p * (b.heavy ? 32 : 22);
          const thick = Math.max(1.5, (b.heavy ? 5.5 : 4) * t);
          ctx.save();
          ctx.translate(push, yOff);
          ctx.rotate(angle);
          ctx.strokeStyle = '#15171C';
          ctx.lineWidth = thick + 2.4;
          ctx.beginPath();
          ctx.moveTo(-len * 0.3, 0);
          ctx.lineTo(len * 0.7, 0);
          ctx.stroke();
          ctx.strokeStyle = i % 2 === 0 ? '#E7F5FF' : '#74C0FC';
          ctx.lineWidth = thick;
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
        continue;
      }

      // 3b. 命中：前 2 帧顺向非对称白+粗墨尖刺；第 2 帧起元素收尾形状
      if (b.hitBurst) {
        ctx.rotate(b.rot || 0);
        ctx.scale(b.dir || 1, 1);
        const r = b.r;
        const lw = b.tier === 'light' ? 2.6 : 4.2;

        if (elapsed < 2) {
          // 顺向拉长 1.65x、后侧收紧 0.55x 的白芯粗墨尖刺
          ctx.beginPath();
          ctx.moveTo(r * 1.65, 0);
          ctx.lineTo(r * 0.42, r * 0.24);
          ctx.lineTo(r * 0.72, r * 0.72);
          ctx.lineTo(r * 0.08, r * 0.36);
          ctx.lineTo(-r * 0.55, r * 0.16);
          ctx.lineTo(-r * 0.22, 0);
          ctx.lineTo(-r * 0.55, -r * 0.16);
          ctx.lineTo(r * 0.08, -r * 0.36);
          ctx.lineTo(r * 0.72, -r * 0.72);
          ctx.lineTo(r * 0.42, -r * 0.24);
          ctx.closePath();
          ctx.fillStyle = '#FFFDF0';
          ctx.fill();
          ctx.lineWidth = lw;
          ctx.strokeStyle = '#15171C';
          ctx.stroke();
        } else {
          const p = (elapsed - 2) / Math.max(1, b.maxLife - 2);
          const grow = 0.92 + p * 0.45;
          if (b.element === 'wind') {
            // 风：青白锐利风切口
            ctx.lineCap = 'round';
            for (let i = -1; i <= 1; i++) {
              const yo = i * r * 0.28;
              ctx.beginPath();
              ctx.moveTo(-r * 0.25 + p * 10, yo - r * 0.18);
              ctx.quadraticCurveTo(r * 0.45 * grow, yo, r * 1.25 * grow, yo + r * 0.16);
              ctx.strokeStyle = '#15171C';
              ctx.lineWidth = Math.max(1.5, (b.tier === 'light' ? 4 : 6.5) * t);
              ctx.stroke();
              ctx.strokeStyle = i === 0 ? '#F0FAFF' : '#74C0FC';
              ctx.lineWidth = Math.max(1.0, (b.tier === 'light' ? 2.2 : 4.2) * t);
              ctx.stroke();
            }
          } else if (b.element === 'earth') {
            // 土：橙褐尖锐岩片炸开
            const shards = b.tier === 'light' ? 4 : 6;
            for (let i = 0; i < shards; i++) {
              const a = -0.85 + (i / Math.max(1, shards - 1)) * 1.7;
              const dist = r * (0.38 + p * 0.95);
              const sr = r * (b.tier === 'light' ? 0.22 : 0.28) * t;
              ctx.save();
              ctx.translate(Math.cos(a) * dist, Math.sin(a) * dist);
              ctx.rotate(a + p * 1.4);
              ctx.beginPath();
              ctx.moveTo(sr, 0);
              ctx.lineTo(-sr * 0.5, sr * 0.7);
              ctx.lineTo(-sr * 0.9, -sr * 0.4);
              ctx.closePath();
              ctx.fillStyle = i % 2 === 0 ? '#E8590C' : '#FFA94D';
              ctx.fill();
              ctx.lineWidth = 2;
              ctx.strokeStyle = '#15171C';
              ctx.stroke();
              ctx.restore();
            }
          } else if (b.element === 'shadow') {
            // 暗影：暗紫 #A97BE0 裂爪墨刺
            for (let i = -1; i <= 1; i++) {
              const yo = i * r * 0.30;
              ctx.beginPath();
              ctx.moveTo(-r * 0.32, yo - r * 0.14);
              ctx.lineTo(r * 1.32 * grow, yo + r * 0.06);
              ctx.lineTo(-r * 0.12, yo + r * 0.14);
              ctx.closePath();
              ctx.fillStyle = i === 0 ? '#F8F0FC' : '#A97BE0';
              ctx.fill();
              ctx.lineWidth = 2.2;
              ctx.strokeStyle = '#15171C';
              ctx.stroke();
            }
          } else {
            // 火：赤橙不规则火刺收尾
            ctx.beginPath();
            ctx.moveTo(r * 1.45 * grow, 0);
            ctx.lineTo(r * 0.45 * grow, r * 0.28 * grow);
            ctx.lineTo(r * 0.85 * grow, r * 0.62 * grow);
            ctx.lineTo(0, r * 0.32);
            ctx.lineTo(-r * 0.42, r * 0.18);
            ctx.lineTo(-r * 0.18, 0);
            ctx.lineTo(-r * 0.42, -r * 0.18);
            ctx.lineTo(0, -r * 0.32);
            ctx.lineTo(r * 0.85 * grow, -r * 0.62 * grow);
            ctx.lineTo(r * 0.45 * grow, -r * 0.28 * grow);
            ctx.closePath();
            ctx.fillStyle = '#FF5A3C';
            ctx.fill();
            ctx.lineWidth = Math.max(1.8, lw * 0.85);
            ctx.strokeStyle = '#15171C';
            ctx.stroke();

            ctx.fillStyle = '#FFFDF0';
            ctx.beginPath();
            ctx.ellipse(r * 0.28 * grow, 0, r * 0.34 * t, r * 0.18 * t, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
        continue;
      }

      ctx.rotate(b.rot);
      if (!b.block && vs.starburst) {
        const size = b.r * 3.15 * (1.28 - t * 0.28);
        drawSprite(ctx, vs.starburst, -size * 0.5, -size * 0.45, size, size * 0.9);
        ctx.restore();
        continue;
      }

      const rOuter = b.r * (1.3 - t * 0.3);
      const rInner = rOuter * (b.block ? 0.6 : 0.4);

      if (b.rays) {
        const rayN = 10;
        for (let i = 0; i < rayN; i++) {
          const a = (i / rayN) * Math.PI * 2 + 0.14;
          const r1 = rOuter * 0.92;
          const r2 = rOuter * (1.65 + (i % 2) * 0.45);
          ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : b.color;
          ctx.strokeStyle = '#111018';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a - 0.08) * r1, Math.sin(a - 0.08) * r1);
          ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
          ctx.lineTo(Math.cos(a + 0.08) * r1, Math.sin(a + 0.08) * r1);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.beginPath();
      for (let i = 0; i < b.points * 2; i++) {
        const a = (i / (b.points * 2)) * Math.PI * 2;
        const rr = i % 2 === 0 ? rOuter : rInner;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = b.color;
      ctx.fill();
      ctx.lineWidth = 4.2;
      ctx.strokeStyle = '#111018';
      ctx.stroke();

      ctx.fillStyle = '#FFFDF0';
      ctx.beginPath();
      ctx.arc(0, 0, rInner * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. 锯齿漫画闪电
    for (const b of this.bolts) {
      const t = b.life / b.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.8);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      const trace = () => {
        ctx.beginPath();
        b.pts.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x - camX, p.y);
          else ctx.lineTo(p.x - camX, p.y);
        });
      };
      trace();
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = b.width * t + 5.5;
      ctx.stroke();
      trace();
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * t + 2;
      ctx.stroke();
      trace();
      ctx.strokeStyle = b.core;
      ctx.lineWidth = Math.max(1.5, b.width * t * 0.45);
      ctx.stroke();
      ctx.restore();
    }

    // 5. 多类型港漫物理粒子
    for (const p of this.particles) {
      const t = p.life / p.maxLife;
      const sx = p.x - camX;
      ctx.save();
      ctx.translate(sx, p.y);
      ctx.rotate(p.rot || 0);
      ctx.globalAlpha = Math.min(1, t * 1.5);

      if (p.kind === 'flame') {
        const sz = p.size * (0.4 + t * 0.8);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#111018';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, -sz * 1.45);
        ctx.quadraticCurveTo(sz * 0.9, -sz * 0.2, 0, sz * 0.9);
        ctx.quadraticCurveTo(-sz * 0.9, -sz * 0.2, 0, -sz * 1.45);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'windShard') {
        const sz = p.size * (0.5 + t * 0.6);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#111018';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sz * 1.4, 0);
        ctx.lineTo(-sz * 0.4, -sz * 0.38);
        ctx.lineTo(-sz * 1.1, 0);
        ctx.lineTo(-sz * 0.4, sz * 0.38);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'rock') {
        const sz = p.size;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#111018';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(-sz * 0.7, -sz * 0.45);
        ctx.lineTo(sz * 0.1, -sz * 0.85);
        ctx.lineTo(sz * 0.8, -sz * 0.15);
        ctx.lineTo(sz * 0.45, sz * 0.7);
        ctx.lineTo(-sz * 0.6, sz * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'feather') {
        const sz = p.size;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#111018';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-sz * 1.1, 0);
        ctx.quadraticCurveTo(0, -sz * 0.55, sz * 1.2, -sz * 0.12);
        ctx.quadraticCurveTo(sz * 0.15, sz * 0.45, -sz * 1.1, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'glass') {
        const sz = p.size;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#111018';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.62, sz * 0.15);
        ctx.lineTo(-sz * 0.42, sz * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'star') {
        this._drawCrossStar(ctx, p.size * (0.6 + t * 0.5), p.color, '#FFFFFF');
      } else if (p.kind === 'dust') {
        const r = p.size * (1.25 - t * 0.35);
        ctx.globalAlpha = Math.min(0.45, t * 0.65);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.25, r * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // spark
        const r = p.size * t;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.7, r * 0.68, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. 漫画拟声词（同一时刻最多 1 个；大招/确反/破招带港漫印刷网点底衬与前 10 帧墨线微抖）
    for (const w of this.words) {
      const t = w.life / w.maxLife;
      const elapsed = w.maxLife - w.life;
      const jx = w.dramatic && elapsed < 10 ? Math.sin(elapsed * 2.9) * 2.4 : 0;
      const jy = w.dramatic && elapsed < 10 ? Math.cos(elapsed * 3.3) * 1.8 : 0;
      ctx.save();
      const sx = Math.max(96, Math.min(STAGE_W - 96, w.x - camX)) + jx;
      const sy = Math.max(96, Math.min(STAGE_H - 96, w.y)) + jy;
      ctx.translate(sx, sy);
      ctx.rotate(w.rot);
      ctx.scale(w.scale, w.scale);
      ctx.globalAlpha = Math.min(1, t * 2.2);

      if (w.dramatic) {
        const bw = Math.max(82, w.text.length * 36 + 26);
        const bh = 54;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(-bw * 0.56, -bh * 0.38);
        ctx.lineTo(bw * 0.52, -bh * 0.52);
        ctx.lineTo(bw * 0.58, bh * 0.42);
        ctx.lineTo(-bw * 0.50, bh * 0.50);
        ctx.closePath();
        ctx.fillStyle = 'rgba(17, 16, 24, 0.64)';
        ctx.fill();
        if (assets?.patterns?.halftoneLight) {
          ctx.globalAlpha *= 0.45;
          ctx.fillStyle = assets.patterns.halftoneLight;
          ctx.fill();
        }
        ctx.globalAlpha = Math.min(1, t * 2.0);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = w.accent || '#FFD43B';
        ctx.stroke();
        ctx.restore();
      }

      ctx.font = '400 48px "KO Brush", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#15171C';
      ctx.lineWidth = w.dramatic ? 4.4 : 3.6;
      ctx.strokeText(w.text, 0, 0);
      ctx.fillStyle = w.color;
      ctx.fillText(w.text, 0, 0);
      ctx.restore();
    }
  }

  /** 短暂的港漫高对比冲击帧边框/微闪（支持 ko_halftone / bw / invert / gold / red / comic，受 reduceFlash 开关约束） */
  renderScreenOverlay(ctx, patterns = null) {
    if (this.reduceFlash || this.impactFlash.frames <= 0) return;
    ctx.save();
    const st = this.impactFlash.style;
    if (st === 'ko_halftone') {
      const isFirst = this.impactFlash.frames >= 2;
      ctx.globalAlpha = isFirst ? 0.72 : 0.58;
      ctx.fillStyle = isFirst ? '#F7F5EE' : '#111018';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      const pat = isFirst ? patterns?.halftoneDark : patterns?.halftoneLight;
      if (pat) {
        ctx.globalAlpha = isFirst ? 0.42 : 0.36;
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      }
      ctx.globalAlpha = 0.96;
      ctx.strokeStyle = isFirst ? '#111018' : '#F3F1EC';
      ctx.lineWidth = isFirst ? 30 : 24;
      ctx.strokeRect(0, 0, STAGE_W, STAGE_H);
    } else if (st === 'invert') {
      ctx.globalCompositeOperation = 'difference';
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = 28;
      ctx.strokeRect(0, 0, STAGE_W, STAGE_H);
    } else if (st === 'bw') {
      ctx.globalAlpha = this.impactFlash.frames >= 2 ? 0.48 : 0.26;
      ctx.fillStyle = this.impactFlash.frames >= 2 ? '#FFFFFF' : '#111018';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = 26;
      ctx.strokeRect(0, 0, STAGE_W, STAGE_H);
    } else {
      ctx.globalAlpha = st === 'red' ? 0.32 : st === 'gold' ? 0.30 : 0.26;
      ctx.fillStyle = st === 'red' ? '#FF2A2A' : st === 'gold' ? '#FFD43B' : '#FFFFFF';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = 24;
      ctx.strokeRect(0, 0, STAGE_W, STAGE_H);
    }
    ctx.restore();
  }

  renderScreenBadges(ctx) {
    let leftY = 136;
    let rightY = 136;
    for (const b of this.badges) {
      const t = b.life / b.maxLife;
      const slide = t > 0.85 ? (1 - t) / 0.15 : 1;
      const x = b.side === 'left' ? 40 + (slide - 1) * 180 : 1240 + (1 - slide) * 180;
      const y = b.side === 'left' ? leftY : rightY;
      if (b.side === 'left') leftY += 34;
      else rightY += 34;

      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 3);
      ctx.translate(x, y);
      ctx.font = '700 24px "KO Sans", sans-serif';
      ctx.textAlign = b.side === 'left' ? 'left' : 'right';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#15171C';
      ctx.lineWidth = 1.9;
      ctx.strokeText(b.text, 0, 0);
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, 0, 0);
      ctx.restore();
    }
  }

  // ==================== 专属大型特效绘制器 ====================

  _drawCrossStar(ctx, r, color, core) {
    ctx.fillStyle = color;
    ctx.strokeStyle = '#111018';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rr = i % 2 === 0 ? r : r * 0.22;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawFlameColumn(ctx, w, h, time, isEx) {
    const wave = Math.sin(time * 0.045) * 14;
    // 外层粗墨边赤红火柱
    ctx.fillStyle = isEx ? '#FF922B' : '#E62E2D';
    ctx.strokeStyle = '#111018';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-w * 0.6, 0);
    ctx.lineTo(-w * 0.72 + wave * 0.3, -h * 0.32);
    ctx.lineTo(-w * 0.44 - wave * 0.2, -h * 0.65);
    ctx.lineTo(0 + wave * 0.25, -h);
    ctx.lineTo(w * 0.48 - wave * 0.2, -h * 0.66);
    ctx.lineTo(w * 0.72 + wave * 0.3, -h * 0.3);
    ctx.lineTo(w * 0.6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 内层金橙焰心
    ctx.fillStyle = '#FFD43B';
    ctx.beginPath();
    ctx.moveTo(-w * 0.36, 0);
    ctx.lineTo(-w * 0.42, -h * 0.38);
    ctx.lineTo(0, -h * 0.86);
    ctx.lineTo(w * 0.42, -h * 0.36);
    ctx.lineTo(w * 0.36, 0);
    ctx.closePath();
    ctx.fill();

    // 白炽核心
    ctx.fillStyle = '#FFFDF0';
    ctx.beginPath();
    ctx.moveTo(-w * 0.16, 0);
    ctx.lineTo(0, -h * 0.62);
    ctx.lineTo(w * 0.16, 0);
    ctx.closePath();
    ctx.fill();
  }

  _drawFireBeam(ctx, len, h, time) {
    const wave = Math.sin(time * 0.05) * 14;
    ctx.fillStyle = '#E62E2D';
    ctx.strokeStyle = '#111018';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-16, -h * 0.44);
    ctx.lineTo(len * 0.28, -h * 0.58 + wave * 0.3);
    ctx.lineTo(len * 0.62, -h * 0.68 - wave * 0.25);
    ctx.lineTo(len, 0);
    ctx.lineTo(len * 0.62, h * 0.68 + wave * 0.25);
    ctx.lineTo(len * 0.28, h * 0.58 - wave * 0.3);
    ctx.lineTo(-16, h * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FF922B';
    ctx.beginPath();
    ctx.moveTo(-8, -h * 0.3);
    ctx.lineTo(len * 0.66, -h * 0.46);
    ctx.lineTo(len * 0.9, 0);
    ctx.lineTo(len * 0.66, h * 0.46);
    ctx.lineTo(-8, h * 0.3);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FFF9DB';
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.16);
    ctx.lineTo(len * 0.72, -h * 0.22);
    ctx.lineTo(len * 0.82, 0);
    ctx.lineTo(len * 0.72, h * 0.22);
    ctx.lineTo(0, h * 0.16);
    ctx.closePath();
    ctx.fill();
  }

  _drawFireCone(ctx, len, h, time, isEx) {
    const w = Math.sin(time * 0.06) * 8;
    ctx.fillStyle = isEx ? '#FFD43B' : '#FF6B35';
    ctx.strokeStyle = '#111018';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(len * 0.55, 0);
    ctx.lineTo(-len * 0.42, -h * 0.55 + w);
    ctx.lineTo(-len * 0.16, 0);
    ctx.lineTo(-len * 0.42, h * 0.55 - w);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFF9DB';
    ctx.beginPath();
    ctx.moveTo(len * 0.42, 0);
    ctx.lineTo(-len * 0.14, -h * 0.28);
    ctx.lineTo(-len * 0.02, 0);
    ctx.lineTo(-len * 0.14, h * 0.28);
    ctx.closePath();
    ctx.fill();
  }

  _drawTornadoColumn(ctx, w, h, time, big) {
    const layers = big ? 6 : 4;
    for (let i = 0; i < layers; i++) {
      const f = (i + 1) / layers;
      const ly = -h * f;
      const rx = w * (0.28 + f * 0.58);
      const ry = (big ? 24 : 16) * (0.65 + f * 0.35);
      const sway = Math.sin(time * 0.03 + i * 1.4) * 14;
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = (big ? 16 : 12);
      ctx.beginPath();
      ctx.ellipse(sway, ly, rx, ry, -0.08, -0.35, Math.PI + 0.35);
      ctx.stroke();

      ctx.strokeStyle = i % 2 === 0 ? '#4DABF7' : '#A5D8FF';
      ctx.lineWidth = (big ? 10 : 7);
      ctx.stroke();

      ctx.strokeStyle = '#FFE066';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(sway, ly - 3, rx * 0.85, ry * 0.8, 0.08, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
  }

  _drawWindSlashes(ctx, count, scale, progress) {
    for (let i = 0; i < count; i++) {
      const angle = -0.65 + (i / Math.max(1, count - 1)) * 1.3;
      const offY = (i - (count - 1) / 2) * 28 * scale;
      ctx.save();
      ctx.translate(0, offY);
      ctx.rotate(angle);
      const len = (95 + progress * 95) * scale;
      const th = (18 - progress * 8) * scale;
      ctx.fillStyle = i % 2 === 0 ? '#4DABF7' : '#FFE066';
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-len * 0.8, 0);
      ctx.quadraticCurveTo(0, -th, len * 0.8, 0);
      ctx.quadraticCurveTo(0, th * 0.35, -len * 0.8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-len * 0.55, -2);
      ctx.lineTo(len * 0.6, 0);
      ctx.lineTo(-len * 0.55, th * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  _drawEarthPillars(ctx, count, scale, progress) {
    const rise = Math.min(1, progress * 3.8);
    for (let i = 0; i < count; i++) {
      const px = i * 54 * scale;
      const ph = (68 + (i % 2 === 0 ? 48 : 24) + i * 10) * scale * rise;
      const pw = (28 + (i % 2) * 8) * scale;
      ctx.save();
      ctx.translate(px, 0);
      ctx.rotate((i - 1) * 0.14);
      ctx.fillStyle = '#4A413B';
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-pw, 0);
      ctx.lineTo(-pw * 0.68, -ph * 0.72);
      ctx.lineTo(pw * 0.1, -ph);
      ctx.lineTo(pw * 0.75, -ph * 0.62);
      ctx.lineTo(pw, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 熔岩亮缝
      ctx.strokeStyle = '#FF922B';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, -ph * 0.86);
      ctx.lineTo(-pw * 0.18, -ph * 0.45);
      ctx.lineTo(pw * 0.12, -ph * 0.12);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawTitanCone(ctx, len, h, t) {
    ctx.strokeStyle = '#111018';
    ctx.lineWidth = 10;
    ctx.fillStyle = 'rgba(255, 192, 72, 0.72)';
    ctx.beginPath();
    ctx.moveTo(len * 0.6, 0);
    ctx.lineTo(-len * 0.35, -h * 0.62);
    ctx.lineTo(-len * 0.12, 0);
    ctx.lineTo(-len * 0.35, h * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#FFF9DB';
    ctx.lineWidth = 4 * t + 2;
    ctx.stroke();
  }

  _drawArmorShield(ctx, rx, ry, t) {
    ctx.save();
    ctx.strokeStyle = '#111018';
    ctx.lineWidth = 9;
    ctx.fillStyle = `rgba(252, 196, 25, ${0.26 * t})`;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
      const px = Math.cos(a) * rx;
      const py = Math.sin(a) * ry;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#FFD43B';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.restore();
  }

  _drawEclipseMoon(ctx, r, time) {
    // 猩红蚀月轮 + 暗紫日冕
    ctx.save();
    ctx.strokeStyle = '#FF007F';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(0, 0, r + 6 + Math.sin(time * 0.03) * 4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#E62E2D';
    ctx.strokeStyle = '#111018';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 暗影月蚀缺口
    ctx.fillStyle = '#120C22';
    ctx.beginPath();
    ctx.arc(-r * 0.2, -r * 0.08, r * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawShadowClaws(ctx, count, scale, progress) {
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * 32 * scale;
      const ang = (i % 2 === 0 ? -0.35 : 0.35);
      const len = (118 + progress * 75) * scale;
      const th = (18 - progress * 8) * scale;
      ctx.save();
      ctx.translate(0, off);
      ctx.rotate(ang);
      ctx.fillStyle = i % 2 === 0 ? '#FF007F' : '#7950F2';
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-len * 0.78, -th * 0.45);
      ctx.quadraticCurveTo(0, -th * 1.1, len * 0.85, 0);
      ctx.quadraticCurveTo(0, th * 0.45, -len * 0.78, -th * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#F8F0FC';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-len * 0.55, -2);
      ctx.lineTo(len * 0.65, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawShadowRift(ctx, size, time) {
    ctx.save();
    ctx.rotate(Math.sin(time * 0.04) * 0.1);
    ctx.fillStyle = '#0D0718';
    ctx.strokeStyle = '#FF007F';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.15);
    ctx.lineTo(size * 0.28, -size * 0.3);
    ctx.lineTo(size * 0.12, 0);
    ctx.lineTo(size * 0.32, size * 0.45);
    ctx.lineTo(0, size * 1.15);
    ctx.lineTo(-size * 0.28, size * 0.35);
    ctx.lineTo(-size * 0.14, 0);
    ctx.lineTo(-size * 0.3, -size * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * 港漫风格强化飞行道具渲染（动态拖尾 + 元素专属结构 + EX 双环雷光）
 */
export function renderProjectiles(ctx, projectiles, camX, time, assets = null, skillFx = null) {
  const vs = assets?.vfxSprites || {};
  for (const proj of projectiles) {
    if (!proj.alive) continue;
    // Stage 3：凡是招式在 skillFxDefs.js 里登记了特效的飞行道具，唯一由 SkillFxManager 通用播放器绘制
    if (proj.skillFxDef && skillFx && skillFx.renderProjectile(ctx, proj, camX, time, assets?.bakedVfx)) {
      continue;
    }
    const sx = proj.x - camX;
    const sy = proj.y;
    const pal = elementPalette(proj.element);

    // 1. 动态渐隐宽拖尾
    if (proj.trail && proj.trail.length > 1) {
      ctx.save();
      for (let i = 0; i < proj.trail.length; i++) {
        const pt = proj.trail[i];
        const frac = (i + 1) / proj.trail.length;
        const r = proj.radius * frac * (proj.ground ? 0.55 : 0.72);
        ctx.globalAlpha = frac * 0.34;
        ctx.fillStyle = i % 2 === 0 ? pal.bright : pal.accent;
        ctx.beginPath();
        ctx.arc(pt.x - camX, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(proj.facing, 1);

    const pulse = 0.96 + Math.sin(time * 0.035) * 0.06;
    const exBoost = proj.isEx ? 1.42 : 1.0;

    if (proj.blade && vs.wind_slash) {
      // 岚：高精手绘青蓝月牙风刃 + 金雷
      const w = 158 * exBoost * pulse;
      const h = 128 * exBoost * pulse;
      if (proj.isEx) ctx.filter = 'drop-shadow(0 0 10px #FFE066)';
      drawSprite(ctx, vs.wind_slash, -w * 0.56, -h * 0.5, w, h);
      ctx.filter = 'none';
      ctx.restore();
      continue;
    }
    if (proj.ground && vs.earth_wave) {
      // 铁岳：高精手绘熔岩碎石地裂冲击波
      const w = 185 * exBoost * pulse;
      const h = 130 * exBoost * pulse;
      drawSprite(ctx, vs.earth_wave, -w * 0.5, -h * 0.78, w, h);
      ctx.restore();
      continue;
    }
    if (proj.element === 'shadow' && vs.shadow_claw) {
      // 夜鸦：高精手绘旋转紫雷暗影爪球
      const sz = 148 * exBoost * pulse;
      ctx.rotate(time * 0.012);
      drawSprite(ctx, vs.shadow_claw, -sz * 0.5, -sz * 0.5, sz, sz);
      ctx.restore();
      continue;
    }
    if (proj.element === 'fire' && vs.fireball) {
      // 炎刃：高精手绘港漫烈焰彗星波
      const w = 215 * exBoost * pulse;
      const h = 132 * exBoost * pulse;
      if (proj.isEx) ctx.filter = 'drop-shadow(0 0 12px #FFD43B)';
      drawSprite(ctx, vs.fireball, -w * 0.66, -h * 0.5, w, h);
      ctx.filter = 'none';
      ctx.restore();
      continue;
    }

    if (proj.blade) {
      // 岚：双层疾风月牙刃 + 后方残影风弧 + 金雷
      for (let ghost = 2; ghost >= 1; ghost--) {
        ctx.save();
        ctx.globalAlpha = ghost === 1 ? 0.42 : 0.2;
        ctx.strokeStyle = pal.bright;
        ctx.lineWidth = proj.isEx ? 9 : 6;
        ctx.beginPath();
        ctx.arc(-10 - ghost * 16, 0, proj.radius * 1.15, -1.15, 1.15);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = proj.color;
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(-10, 0, proj.radius * 1.28, -1.32, 1.32);
      ctx.quadraticCurveTo(2, 0, -10 + Math.cos(-1.32) * proj.radius * 1.28, Math.sin(-1.32) * proj.radius * 1.28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(-8, 0, proj.radius * 1.06, -1.08, 1.08);
      ctx.stroke();

      if (proj.isEx) {
        ctx.strokeStyle = '#FFE066';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(8, -proj.radius * 0.9);
        ctx.lineTo(-4, -proj.radius * 0.2);
        ctx.lineTo(14, proj.radius * 0.12);
        ctx.lineTo(-2, proj.radius * 0.95);
        ctx.stroke();
      }
    } else if (proj.ground) {
      // 铁岳：三峰锯齿熔岩岩刺浪潮
      const r = proj.radius;
      ctx.fillStyle = proj.isEx ? '#E8590C' : proj.color;
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = 4.8;
      ctx.beginPath();
      ctx.moveTo(-r * 1.45, 24);
      ctx.lineTo(-r * 0.85, -r * 0.95);
      ctx.lineTo(-r * 0.35, -r * 0.25);
      ctx.lineTo(r * 0.1, -r * 1.52);
      ctx.lineTo(r * 0.55, -r * 0.5);
      ctx.lineTo(r * 1.15, -r * 1.25);
      ctx.lineTo(r * 1.42, 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFD43B';
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, 20);
      ctx.lineTo(r * 0.1, -r * 0.95);
      ctx.lineTo(r * 0.6, 20);
      ctx.closePath();
      ctx.fill();

      // 底部白热震地光带
      ctx.strokeStyle = '#FFF9DB';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-r * 1.35, 22);
      ctx.lineTo(r * 1.35, 22);
      ctx.stroke();
    } else if (proj.element === 'shadow') {
      // 夜鸦：黑洞虚空核 + 旋转品红暗紫星刃环
      const spin = time * 0.018;
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + spin;
        const rr = i % 2 === 0 ? proj.radius * 1.5 : proj.radius * 0.72;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (proj.isEx) {
        ctx.strokeStyle = '#FF007F';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 0, proj.radius * 1.75, proj.radius * 0.72, -spin, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = '#0D0718';
      ctx.strokeStyle = '#FF007F';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, proj.radius * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F8F0FC';
      ctx.beginPath();
      ctx.arc(3, -3, proj.radius * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 炎刃：港漫彗星火焰波（摇曳尾舌 + 尖刺炎环 + 白炽核心）
      const wave = Math.sin(time * 0.045) * 6;
      const r = proj.radius;
      ctx.fillStyle = proj.isEx ? '#E62E2D' : proj.color;
      ctx.strokeStyle = '#111018';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(r * 1.25, 0);
      ctx.lineTo(r * 0.45, -r * 1.12);
      ctx.lineTo(-r * 0.4, -r * 0.78 + wave * 0.4);
      ctx.lineTo(-r * 2.15, -r * 0.55 - wave * 0.5);
      ctx.lineTo(-r * 1.45, 0);
      ctx.lineTo(-r * 2.25, r * 0.55 + wave * 0.5);
      ctx.lineTo(-r * 0.4, r * 0.78 - wave * 0.4);
      ctx.lineTo(r * 0.45, r * 1.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (proj.isEx) {
        ctx.strokeStyle = '#FFD43B';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.ellipse(-r * 0.15, 0, r * 1.55, r * 1.32, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = '#FFD43B';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.92, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFDF0';
      ctx.beginPath();
      ctx.ellipse(r * 0.18, 0, r * 0.48, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
