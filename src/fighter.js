import {
  DANGER_RATIO,
  EX_COST,
  GRAVITY,
  GROUND_Y,
  GUARD_BREAK_STUN,
  GUARD_MAX,
  SUPER_COST,
  SUPER_MAX,
  WORLD_MARGIN,
  WORLD_W,
} from './constants.js';
import { ROSTER } from './roster.js';

// 倒地时长（帧）。投技"被抓期"占用的帧数会从倒地时长里抵扣，保证命中→可行动的总时长与改动前一致
const KNOCKDOWN_FRAMES = 26;
// 被抓期间每帧向抓取锚点靠拢的最大位移（px），避免命中瞬间位置瞬移
const GRAB_PULL_SPEED = 12;
// 拆投窗口（帧）：被抓前 7 帧内按投技可拆投，第 8 帧起才真正结算投技伤害与气槽
const THROW_TECH_WINDOW = 7;
// 防反震退（Guard Cancel Blowback）专用招式定义：blockstun 中消耗 1 格气触发
const GUARD_CANCEL_MOVE = {
  type: 'special',
  name: '防反震退',
  isGuardCancel: true,
  meterCost: EX_COST,
  startup: 6,
  active: 5,
  recovery: 18,
  damage: 40,
  chipDamage: 0,
  guardDamage: 12,
  hitstop: 8,
  hitstun: 26,
  blockstun: 11,
  pushback: 10,
  knockbackX: 15,
  knockbackY: -9,
  knockdown: true,
  nonLethal: true,
  invulnFrames: 14,
  hitLevel: 'mid',
  meterGain: 0,
  cancelInto: [],
  hitbox: { x: -10, y: -156, w: 136, h: 128 },
  onomatopoeia: '震退!',
  pose: 'hp',
  effectType: 'impact',
};

export class Projectile {
  constructor(owner, spec, move, isEx, visualOrigin = null) {
    this.ownerId = owner.slot;
    this.element = owner.data.element;
    this.facing = owner.facing;
    this.x = owner.x + owner.facing * 56;
    this.y = spec.ground ? GROUND_Y + spec.y : owner.y + spec.y;
    this.startLogicX = this.x;
    this.visualStartX = visualOrigin ? visualOrigin.x : this.x;
    this.visualStartY = visualOrigin ? visualOrigin.y : this.y;
    this.vx = owner.facing * spec.speed;
    this.radius = spec.radius;
    this.life = spec.life;
    this.maxLife = spec.life;
    this.color = spec.color;
    this.core = spec.core;
    this.blade = Boolean(spec.blade);
    this.ground = Boolean(spec.ground);
    this.hitsLeft = spec.multi || 1;
    this.hitCooldown = 0;
    this.move = move;
    this.isEx = isEx;
    this.alive = true;
    this.age = 0;
    this.trail = [];
    this._dissolved = false;
  }

  getVisualPos() {
    // 出手后火球从掌心持续平滑前推，追上逻辑弹道后 100% 按原速飞出（不改逻辑弹道/判定/命中帧）
    const gap = (this.visualStartX - this.startLogicX) * this.facing;
    const speed = Math.abs(this.vx);
    const catchFrames = gap > 0 && speed > 0 ? Math.ceil(gap / (speed * 0.65)) : 0;
    const caughtUp = (this.x - this.visualStartX) * this.facing >= 0;
    let vx;
    if (catchFrames <= 0 || this.age >= catchFrames) {
      vx = this.x;
    } else {
      const rem = 1 - this.age / catchFrames;
      vx = this.x + this.facing * gap * rem;
    }

    // 保持出手水平高度笔直平飞，消除 18 帧斜向下滑造成的路径发飘（逻辑弹道 this.y 与判定框不变）
    const vy = this.visualStartY;

    const distFromHand = Math.max(0, (vx - this.visualStartX) * this.facing);
    return { x: vx, y: vy, caughtUp, distFromHand };
  }

  getHitbox() {
    return {
      x: this.x - this.radius,
      y: this.y - this.radius * 0.85,
      w: this.radius * 2,
      h: this.radius * 1.7,
    };
  }

  update() {
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 8) this.trail.shift();
    this.x += this.vx;
    this.life--;
    this.age++;
    if (this.hitCooldown > 0) this.hitCooldown--;
    if (this.life <= 0 || this.x < -80 || this.x > WORLD_W + 80) {
      this.alive = false;
    }
  }
}

export class Fighter {
  constructor(slot, charId, x, facing) {
    this.slot = slot; // 0 = P1, 1 = P2
    this.setCharacter(charId, x, facing);
  }

  setCharacter(charId, x, facing) {
    this.charId = charId;
    this.data = ROSTER[charId] || ROSTER.blaze;
    this.x = x;
    this.y = GROUND_Y;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing;
    this.maxHp = this.data.stats.maxHp;
    this.hp = this.maxHp;
    this.trailHp = this.maxHp;
    this.guardGauge = GUARD_MAX;
    this.superMeter = 100; // 开局赠送 1 格气，方便玩家体验 EX 技
    this.state = 'idle'; // idle, walk, crouch, jump, attack, hitstun, blockstun, launch, knockdown, wakeup, roll, guardBreak, ko, victory
    this.stateFrame = 0;
    this.currentMove = null;
    this.currentMoveKey = null;
    this.moveHasHit = false;
    this.moveWasBlocked = false;
    this.projectileSpawned = false;
    this.hitstunTimer = 0;
    this.blockstunTimer = 0;
    this.invulnTimer = 0;
    this.armorHits = 0;
    this.flashTimer = 0;
    this.shakeTimer = 0;
    this.hurtboxFlash = 0;
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.lastMoveFrameInfo = null;
    this.groundBounceUsed = false;
    this.wallBounceUsed = false;
    this.canJumpAttack = true;
    this.afterimages = [];
    this.portraitShake = 0;
    this.portraitFlash = 0;
    this.meterFlashTimer = 0;
    this.koGroundFrame = 0;
    this.hitCrouching = false;
    this.hitMaxAngle = 0;
    this.hitstunTotal = 1;
    this.flashRemainMs = 0;
    this.lastFrameAdvantage = 0;
    this.landSquashTimer = 0;
    this.pendingJumpVx = 0;
    this.knockdownFrames = KNOCKDOWN_FRAMES;
    this.useAltPalette = false;
    this.canRecover = false;
    this.pendingRecovery = null;
    this.recoveryWindow = 0;
    this.wakeupDuration = 10;
    this.rollDuration = 24;
    this.techBounceTimer = 0;
    this.whiffPlayed = false;
    this._clearGrab();
  }

  resetForRound(x, facing, keepMeter = false, healRatio = 1) {
    this.x = x;
    this.y = GROUND_Y;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing;
    if (healRatio >= 1) {
      this.hp = this.maxHp;
    } else {
      this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * healRatio));
    }
    this.trailHp = this.hp;
    this.guardGauge = GUARD_MAX;
    if (!keepMeter) this.superMeter = 100;
    this.state = 'idle';
    this.stateFrame = 0;
    this.currentMove = null;
    this.currentMoveKey = null;
    this.moveHasHit = false;
    this.moveWasBlocked = false;
    this.projectileSpawned = false;
    this.hitstunTimer = 0;
    this.blockstunTimer = 0;
    this.invulnTimer = 0;
    this.armorHits = 0;
    this.flashTimer = 0;
    this.shakeTimer = 0;
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.groundBounceUsed = false;
    this.wallBounceUsed = false;
    this.canJumpAttack = true;
    this.afterimages = [];
    this.meterFlashTimer = 0;
    this.koGroundFrame = 0;
    this.hitCrouching = false;
    this.hitMaxAngle = 0;
    this.hitstunTotal = 1;
    this.flashRemainMs = 0;
    this.landSquashTimer = 0;
    this.pendingJumpVx = 0;
    this.knockdownFrames = KNOCKDOWN_FRAMES;
    this.canRecover = false;
    this.pendingRecovery = null;
    this.recoveryWindow = 0;
    this.wakeupDuration = 10;
    this.rollDuration = 24;
    this.techBounceTimer = 0;
    this.whiffPlayed = false;
    this._clearGrab();
  }

  get grounded() {
    return this.y >= GROUND_Y - 0.5;
  }

  get isDanger() {
    return this.hp > 0 && this.hp / this.maxHp <= DANGER_RATIO;
  }

  getPushbox() {
    const s = this.data.stats.scale;
    const w = 82 * s;
    const h = this.state === 'crouch' ? 148 * s : 210 * s;
    return { x: this.x - w / 2, y: this.y - h, w, h };
  }

  getHurtbox() {
    const s = this.data.stats.scale;
    const w = 102 * s;
    const h = this.state === 'crouch' ? 156 * s : this.state === 'knockdown' ? 60 * s : 228 * s;
    const offsetY = (this.state === 'launch' || (this.state === 'ko' && !this.grounded)) ? -110 : 0;
    return { x: this.x - w / 2, y: this.y + offsetY - h, w, h };
  }

  getActiveHitbox() {
    if (this.state !== 'attack' || !this.currentMove || this.moveHasHit) return null;
    const m = this.currentMove;
    if (m.type === 'projectile') return null;
    if (m.type === 'teleport' && !m.hitbox) return null;
    if (this.stateFrame < m.startup || this.stateFrame >= m.startup + m.active) return null;
    const hb = m.hitbox;
    if (!hb) return null;
    const x = this.facing === 1 ? this.x + hb.x : this.x - hb.x - hb.w;
    return { x, y: this.y + hb.y, w: hb.w, h: hb.h };
  }

  addMeter(amount) {
    const prev = this.superMeter;
    const mult = this.isDanger ? 1.25 : 1.0;
    this.superMeter = Math.min(SUPER_MAX, this.superMeter + amount * mult);
    if ((prev < 200 && this.superMeter >= 200) || (prev < 300 && this.superMeter >= 300)) {
      this.meterFlashTimer = 14;
    }
  }

  isHoldingBack(input) {
    return this.facing === 1 ? input.held.left : input.held.right;
  }

  isBlockingMove(input, hitLevel) {
    if (!this.grounded) return false;
    if (!['idle', 'walk', 'crouch', 'blockstun'].includes(this.state)) return false;
    if (!this.isHoldingBack(input)) return false;
    if (hitLevel === 'low') return input.held.down;
    if (hitLevel === 'high') return !input.held.down;
    return true;
  }

  canStartMove(moveKey) {
    const m = this.data.moves[moveKey];
    if (!m && moveKey !== 'ROLL') return false;
    if (['roll'].includes(moveKey)) {
      return this.grounded && ['idle', 'walk', 'dash', 'crouch', 'landing'].includes(this.state);
    }
    if (moveKey === 'ROLL') {
      return this.grounded && ['idle', 'walk', 'dash', 'crouch', 'landing'].includes(this.state);
    }

    // 气槽检测
    const cost = m.isSuper ? SUPER_COST : m.isEx ? EX_COST : 0;
    if (this.superMeter < cost) return false;

    // 空中仅允许空中攻击
    if (!this.grounded) {
      return moveKey === 'JHP' && this.canJumpAttack && this.state === 'jump';
    }

    // 正常可出招地面状态（含前冲疾跑、起跳蹲与落地缓冲无缝取消出招）
    if (['idle', 'walk', 'dash', 'crouch', 'landing', 'jumpsquat'].includes(this.state)) {
      return true;
    }

    // 连段取消规则：命中或被防后可取消进入更高阶招式
    if (this.state === 'attack' && this.currentMove && (this.moveHasHit || this.moveWasBlocked)) {
      const cancels = this.currentMove.cancelInto || [];
      const baseKey = moveKey.replace('_EX', '');
      if (cancels.includes(moveKey) || cancels.includes(baseKey)) {
        return true;
      }
      if (m.isSuper && cancels.includes('SUPER')) {
        return true;
      }
    }
    return false;
  }

  startMove(moveKey, hooks) {
    if (moveKey === 'ROLL') {
      this.state = 'roll';
      this.stateFrame = 0;
      this.rollDuration = 24;
      this.invulnTimer = 14;
      this.vx = this.facing * 12.2;
      this.currentMove = null;
      this.currentMoveKey = 'ROLL';
      hooks?.onRoll?.(this);
      return true;
    }

    // 自动降级：按 EX 但气不足时回退到普通必杀
    let key = moveKey;
    if (key.endsWith('_EX') && this.superMeter < EX_COST) {
      key = key.replace('_EX', '');
    }
    if (!this.canStartMove(key)) return false;

    const m = this.data.moves[key];
    if (m.isSuper) {
      const bonus = this.superMeter >= SUPER_MAX ? 1.25 : 1.0;
      this.superMeter = Math.max(0, this.superMeter - (this.superMeter >= SUPER_MAX ? SUPER_MAX : SUPER_COST));
      this.currentMove = { ...m, damage: Math.round(m.damage * bonus), isMaxBonus: bonus > 1 };
      hooks?.onSuperTrigger?.(this, this.currentMove);
    } else if (m.isEx) {
      this.superMeter = Math.max(0, this.superMeter - EX_COST);
      this.currentMove = { ...m };
    } else {
      this.currentMove = { ...m };
    }

    this.currentMoveKey = key;
    this.state = 'attack';
    this.stateFrame = 0;
    this.moveHasHit = false;
    this.moveWasBlocked = false;
    this.projectileSpawned = false;
    this.whiffPlayed = false;
    this.armorHits = this.currentMove.armorHits || 0;
    if (this.currentMove.invulnFrames) {
      this.invulnTimer = Math.max(this.invulnTimer, this.currentMove.invulnFrames);
    }
    if (!this.grounded && key === 'JHP') {
      this.canJumpAttack = false;
    } else {
      this.vx = 0;
    }
    this.lastMoveFrameInfo = {
      name: this.currentMove.name,
      startup: this.currentMove.startup,
      active: this.currentMove.active,
      recovery: this.currentMove.recovery,
      phase: 'Startup',
    };
    hooks?.onMoveStart?.(this, this.currentMove);
    hooks?.onSkillCast?.(this, key, this.currentMove);
    return true;
  }

  _pushAfterimage(tint = null) {
    this.afterimages.push({
      charId: this.charId,
      koGroundFrame: this.koGroundFrame,
      hitCrouching: this.hitCrouching,
      hitMaxAngle: this.hitMaxAngle,
      hitstunTotal: this.hitstunTotal,
      hitstunTimer: this.hitstunTimer,
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      facing: this.facing,
      state: this.state,
      stateFrame: this.stateFrame,
      pose: this.currentMove?.pose || this.state,
      moveKey: this.currentMoveKey,
      move: this.currentMove ? {
        startup: this.currentMove.startup,
        active: this.currentMove.active,
        recovery: this.currentMove.recovery,
        damage: this.currentMove.damage,
        pose: this.currentMove.pose,
        isEx: this.currentMove.isEx,
        isSuper: this.currentMove.isSuper,
        type: this.currentMove.type,
      } : null,
      color: tint || (this.currentMove?.isEx ? '#FFD43B' : this.currentMove?.isSuper ? '#FF007F' : this.data.colors.aura),
      alpha: this.currentMove?.isSuper ? 0.54 : this.currentMove?.isEx ? 0.5 : 0.36,
    });
    if (this.afterimages.length > 7) this.afterimages.shift();
  }

  update(input, opponent, frame, hooks) {
    // 残影衰减
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].alpha -= 0.085;
      if (this.afterimages[i].alpha <= 0) this.afterimages.splice(i, 1);
    }

    if (this.invulnTimer > 0) this.invulnTimer--;
    if (this.flashTimer > 0) this.flashTimer--;
    if (this.shakeTimer > 0) this.shakeTimer--;
    if (this.portraitShake > 0) this.portraitShake--;
    if (this.portraitFlash > 0) this.portraitFlash--;
    if (this.meterFlashTimer > 0) this.meterFlashTimer--;
    if (this.landSquashTimer > 0) this.landSquashTimer--;

    // 血条滞留追红
    if (this.trailHp > this.hp) {
      this.trailHp = Math.max(this.hp, this.trailHp - Math.max(2.2, (this.trailHp - this.hp) * 0.09));
    } else {
      this.trailHp = this.hp;
    }

    // 未防御时缓慢恢复破防槽
    if (this.state !== 'blockstun' && this.state !== 'guardBreak') {
      this.guardGauge = Math.min(GUARD_MAX, this.guardGauge + 0.14);
    }

    // 连段计时衰减
    if (this.comboTimer > 0) {
      this.comboTimer--;
      if (this.comboTimer === 0) {
        this.comboCount = 0;
        this.comboDamage = 0;
      }
    }

    // 地面/未硬直时自动面向对手（带 26px 滞后区，彻底杜绝贴身或越顶瞬间频繁镜像闪翻）
    if (this.grounded && ['idle', 'walk', 'crouch', 'landing'].includes(this.state) && opponent) {
      const dx = opponent.x - this.x;
      if (Math.abs(dx) > 26) this.facing = dx >= 0 ? 1 : -1;
    }

    this.stateFrame++;

    if (this.state === 'ko' || this.state === 'victory') {
      this._applyPhysics(false);
      if (this.state === 'ko') {
        this.koGroundFrame = this.grounded ? this.koGroundFrame + 1 : 0;
      }
      return;
    }

    // 被抓（投技命中后的抓取期）：位置由抓取者驱动，7 帧窗口内可按投技拆投
    if (this.state === 'grabbed') {
      this._updateGrabbed(input, hooks);
      return;
    }

    // 防反震退（Guard Cancel Blowback）：在防御硬直中优先拦截 HP+HK 或 前+SP，消耗 1 格气反击
    if (this.state === 'blockstun' && this.grounded && this.superMeter >= EX_COST && input) {
      const jp = input.justPressed || {};
      const held = input.held || {};
      const hpHk = (jp.hp && (jp.hk || held.hk)) || (jp.hk && (jp.hp || held.hp));
      const fwdSp = jp.sp && (this.facing === 1 ? held.right : held.left);
      if (hpHk || fwdSp) {
        this._startGuardCancel(hooks);
        input.consumeBuffer?.();
      }
    }

    // 接收指令（硬直/翻滚/倒地/拆投弹开期间仅允许预缓存，命中/被防取消除外）
    const action = input ? input.resolveAction(frame, this.facing) : null;
    if (action && this.state !== 'techBounce') {
      const wantKey = !this.grounded && ['LP', 'HP', 'LK', 'HK'].includes(action) ? 'JHP' : action;
      if (this.canStartMove(wantKey)) {
        if (this.startMove(wantKey, hooks)) {
          input.consumeBuffer();
        }
      }
    }

    switch (this.state) {
      case 'idle':
      case 'walk':
      case 'crouch': {
        if (!input) {
          this.vx = 0;
          break;
        }
        // 双击 →→ 前冲 Dash / 双击 ←← 无敌疾退 Backdash
        const dashCmd = input.consumeDash?.();
        if (dashCmd === 'DASH' && this.grounded && !input.held.down) {
          this.state = 'dash';
          this.stateFrame = 0;
          this.vx = this.facing * this.data.stats.walkSpeed * 1.65;
          hooks?.onStep?.(this);
          hooks?.onDashScrape?.(this, false);
          this._pushAfterimage(this.data.colors.primary);
          break;
        }
        if (dashCmd === 'BACKDASH' && this.grounded && !input.held.down) {
          this.state = 'backdash';
          this.stateFrame = 0;
          this.invulnTimer = Math.max(this.invulnTimer, 7);
          this.vx = -this.facing * (this.data.stats.backSpeed * 2.15);
          this.vy = -7.8;
          hooks?.onJump?.(this);
          hooks?.onDashScrape?.(this, true);
          this._pushAfterimage(this.data.colors.aura);
          break;
        }
        if (input.held.up && this.grounded) {
          const moveX = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
          const wasDashing = this.state === 'dash';
          this.pendingJumpVx = moveX * this.data.stats.walkSpeed * (wasDashing ? 1.35 : 1.12);
          this.state = 'jumpsquat';
          this.stateFrame = 0;
          this.vx *= 0.5;
          break;
        }
        if (input.held.down) {
          this.state = 'crouch';
          this.vx = 0;
          break;
        }
        const moveX = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
        if (moveX !== 0) {
          const forward = moveX === this.facing;
          this.vx = moveX * (forward ? this.data.stats.walkSpeed : this.data.stats.backSpeed);
          this.state = 'walk';
          if (forward && this.stateFrame % 16 === 3) {
            hooks?.onStep?.(this);
          }
        } else {
          this.vx = 0;
          this.state = 'idle';
        }
        break;
      }

      case 'dash': {
        if (!input) {
          this.state = 'idle';
          this.vx = 0;
          break;
        }
        if (input.held.up && this.grounded) {
          this.pendingJumpVx = this.facing * this.data.stats.walkSpeed * 1.38;
          this.state = 'jumpsquat';
          this.stateFrame = 0;
          break;
        }
        if (input.held.down) {
          this.state = 'crouch';
          this.stateFrame = 0;
          this.vx = 0;
          break;
        }
        const holdingForward = this.facing === 1 ? input.held.right : input.held.left;
        if (holdingForward) {
          this.vx = this.facing * this.data.stats.walkSpeed * 1.65;
          if (this.stateFrame % 9 === 1) hooks?.onStep?.(this);
          if (this.stateFrame % 5 === 0) this._pushAfterimage(this.data.colors.primary);
        } else {
          // 松开前方向后惯性滑步制动 5 帧
          this.vx *= 0.68;
          if (Math.abs(this.vx) < 0.8) {
            this.vx = 0;
            this.state = 'idle';
            this.stateFrame = 0;
          }
        }
        break;
      }

      case 'backdash': {
        if (this.stateFrame <= 9 && this.stateFrame % 3 === 0) {
          this._pushAfterimage(this.data.colors.aura);
        }
        if (this.grounded && this.vy >= 0 && this.stateFrame > 2) {
          this.state = 'landing';
          this.stateFrame = 0;
          this.vx *= 0.35;
          hooks?.onLand?.(this);
        }
        break;
      }

      case 'jumpsquat': {
        this.vx *= 0.7;
        // 真实 3 帧屈膝蹬地预备，第 3 帧起跳腾空
        if (this.stateFrame >= 3) {
          this.vy = this.data.stats.jumpVel;
          this.vx = this.pendingJumpVx;
          this.state = 'jump';
          this.stateFrame = 0;
          this.canJumpAttack = true;
          hooks?.onJump?.(this);
        }
        break;
      }

      case 'jump': {
        if (this.grounded && this.vy >= 0) {
          this.state = 'landing';
          this.stateFrame = 0;
          this.vx = 0;
          this.canJumpAttack = true;
          hooks?.onLand?.(this);
        }
        break;
      }

      case 'landing': {
        this.vx *= 0.65;
        // 真实 4 帧屈膝着地缓冲（期间可随时被出招或按蹲无缝接续）
        if (this.stateFrame >= 4) {
          this.state = input?.held?.down ? 'crouch' : 'idle';
          this.stateFrame = 0;
          this.vx = 0;
        }
        break;
      }

      case 'roll': {
        const dur = this.rollDuration || 24;
        if (this.stateFrame % 2 === 0) this._pushAfterimage(this.currentMoveKey === 'BACK_ROLL' ? '#FFFDF0' : null);
        if (this.stateFrame >= Math.max(8, dur - 8)) this.vx *= 0.72;
        if (this.stateFrame >= dur) {
          this.state = 'idle';
          this.stateFrame = 0;
          this.vx = 0;
          this.rollDuration = 24;
          this.currentMoveKey = null;
        }
        break;
      }

      case 'techBounce': {
        this.vx *= 0.8;
        this.techBounceTimer--;
        if (this.techBounceTimer <= 0) {
          this.state = 'idle';
          this.stateFrame = 0;
          this.vx = 0;
        }
        break;
      }

      case 'attack': {
        const m = this.currentMove;
        if (!m) {
          this.state = 'idle';
          break;
        }
        const total = m.startup + m.active + m.recovery;
        if (this.lastMoveFrameInfo) {
          this.lastMoveFrameInfo.phase =
            this.stateFrame < m.startup ? 'Startup' :
            this.stateFrame < m.startup + m.active ? 'Active' : 'Recovery';
        }

        // 仅必杀 / EX / 超必杀 / 防反生成运动残影，保持普攻立回画面干净不眼花
        if ((m.isSuper || m.isEx || m.isGuardCancel || m.type === 'special' || m.type === 'teleport') && this.stateFrame >= Math.max(1, m.startup - 1) && this.stateFrame <= m.startup + m.active + 2 && this.stateFrame % 2 === 0) {
          this._pushAfterimage(m.isGuardCancel ? '#FFF3BF' : null);
        }

        // 挥空风声（进入主动帧首帧触发，飞行道具与瞬移除外）
        if (!this.whiffPlayed && this.stateFrame === m.startup && m.type !== 'projectile' && m.type !== 'teleport') {
          this.whiffPlayed = true;
          hooks?.onWhiff?.(this, m);
        }

        // 瞬移（夜鸦 KAGE）
        if (m.type === 'teleport' && this.stateFrame === m.startup && opponent) {
          const fromX = this.x;
          const fromY = this.y;
          const side = opponent.x + opponent.facing * 92;
          const alt = opponent.x - opponent.facing * 92;
          this.x = side > WORLD_MARGIN + 40 && side < WORLD_W - WORLD_MARGIN - 40 ? side : alt;
          this.facing = opponent.x >= this.x ? 1 : -1;
          hooks?.onTeleport?.(this, fromX, fromY, m);
        }

        // 攻击主动帧持续特效回调（超杀首帧触发实机巨型特效 + 必杀/EX 拖尾粒子）
        hooks?.onAttackTick?.(this, this.currentMoveKey, m);

        // 发射飞行道具
        if (m.type === 'projectile' && !this.projectileSpawned && this.stateFrame >= m.startup) {
          this.projectileSpawned = true;
          hooks?.onSpawnProjectile?.(this, m);
        }

        // 突进/升龙位移曲线 + 普通重击/扫腿真实物理踏步冲量（推挤盒自动防穿模，替代画布假位移晃动）
        if (m.moveVel && this.stateFrame >= m.moveVel.start && this.stateFrame <= m.moveVel.end) {
          this.vx = this.facing * m.moveVel.vx;
          if (m.moveVel.vy && this.stateFrame === m.moveVel.start) {
            this.vy = m.moveVel.vy;
          }
        } else if (this.grounded && m.type !== 'projectile' && this.stateFrame === Math.max(1, m.startup - 1)) {
          const stepSpeed =
            m.pose === 'sweep' ? 7.2 :
            m.pose === 'hp' ? 6.2 :
            m.pose === 'hk' ? 5.8 :
            m.pose === 'throw' ? 3.6 :
            (m.pose === 'lp' || m.pose === 'lk') ? 2.2 : 0;
          if (stepSpeed > 0) this.vx = this.facing * stepSpeed;
        } else if (this.grounded) {
          this.vx *= 0.78;
        }

        // 空中攻击落地进入 4 帧屈膝着地缓冲
        if (m.recovery === 0 && this.grounded && this.vy >= 0 && this.stateFrame > 3) {
          this.state = 'landing';
          this.stateFrame = 0;
          this.currentMove = null;
          this.currentMoveKey = null;
          this.vx = 0;
          hooks?.onLand?.(this);
          break;
        }

        if (m.recovery > 0 && this.stateFrame >= total) {
          this.state = this.grounded ? 'idle' : 'jump';
          this.stateFrame = 0;
          this.currentMove = null;
          this.currentMoveKey = null;
          this.vx = 0;
        }
        break;
      }

      case 'hitstun': {
        this.vx *= 0.86;
        this.hitstunTimer--;
        if (this.hitstunTimer <= 0) {
          this.state = 'idle';
          this.stateFrame = 0;
          this.vx = 0;
        }
        break;
      }

      case 'blockstun': {
        this.vx *= 0.82;
        this.blockstunTimer--;
        if (this.blockstunTimer <= 0) {
          this.state = input?.held.down ? 'crouch' : 'idle';
          this.stateFrame = 0;
          this.vx = 0;
        }
        break;
      }

      case 'guardBreak': {
        this.vx *= 0.85;
        this.hitstunTimer--;
        if (this.hitstunTimer <= 0) {
          this.state = 'idle';
          this.stateFrame = 0;
          this.guardGauge = GUARD_MAX * 0.65;
        }
        break;
      }

      case 'launch': {
        if (this.stateFrame % 3 === 0) this._pushAfterimage();
        // 落地前 6 帧内可预输入受身（↓/任意攻击=原地快速受身，←=后滚受身）
        if (this.canRecover && !this.groundBounceUsed && !this.grounded && this.vy > 0 && (GROUND_Y - this.y) <= this.vy * 6 + 24 && input) {
          const rec = this._checkRecoveryInput(input);
          if (rec) this.pendingRecovery = rec;
        }
        if (this.grounded && this.vy >= 0) {
          if (this.groundBounceUsed) {
            this.vy = -9.5;
            this.vx *= 0.62;
            this.groundBounceUsed = false;
            hooks?.onGroundBounce?.(this);
          } else if (this.canRecover && this.pendingRecovery) {
            const mode = this.pendingRecovery;
            this._executeRecovery(mode, hooks);
          } else {
            this.state = 'knockdown';
            this.stateFrame = 0;
            this.vx *= 0.35;
            this.recoveryWindow = this.canRecover ? 4 : 0;
            this.pendingRecovery = null;
            hooks?.onGroundSlam?.(this);
          }
        }
        break;
      }

      case 'knockdown': {
        this.vx *= 0.78;
        if (this.recoveryWindow > 0) {
          this.recoveryWindow--;
          const rec = input ? this._checkRecoveryInput(input) : null;
          if (rec) {
            this._executeRecovery(rec, hooks);
            break;
          }
        }
        if (this.stateFrame >= this.knockdownFrames) {
          this.state = 'wakeup';
          this.stateFrame = 0;
          this.wakeupDuration = 10;
          this.invulnTimer = 14;
          this.canRecover = false;
        }
        break;
      }

      case 'wakeup': {
        this.vx = 0;
        if (this.stateFrame >= (this.wakeupDuration || 10)) {
          this.state = 'idle';
          this.stateFrame = 0;
          this.wakeupDuration = 10;
        }
        break;
      }
    }

    this._applyPhysics(true, hooks);
  }

  _applyPhysics(allowBounce, hooks) {
    this.x += this.vx;
    if (!this.grounded || this.vy < 0) {
      this.y += this.vy;
      this.vy += GRAVITY;
      if (this.y >= GROUND_Y) {
        this.y = GROUND_Y;
        if (this.state !== 'launch' || !this.groundBounceUsed) {
          this.vy = 0;
        }
      }
    }

    // 边界钳制与墙角弹壁
    if (this.x < WORLD_MARGIN) {
      this.x = WORLD_MARGIN;
      if (allowBounce && this.state === 'launch' && this.wallBounceUsed && this.vx < -6) {
        this.vx = 7.2;
        this.vy = -14.8;
        this.wallBounceUsed = false;
        hooks?.onWallBounce?.(this);
      } else {
        this.vx = Math.max(0, this.vx);
      }
    } else if (this.x > WORLD_W - WORLD_MARGIN) {
      this.x = WORLD_W - WORLD_MARGIN;
      if (allowBounce && this.state === 'launch' && this.wallBounceUsed && this.vx > 6) {
        this.vx = -7.2;
        this.vy = -14.8;
        this.wallBounceUsed = false;
        hooks?.onWallBounce?.(this);
      } else {
        this.vx = Math.min(0, this.vx);
      }
    }
  }

  /** 启动防反震退（Guard Cancel Blowback） */
  _startGuardCancel(hooks) {
    this.superMeter = Math.max(0, this.superMeter - EX_COST);
    this.currentMove = { ...GUARD_CANCEL_MOVE, effectType: this.data.element };
    this.currentMoveKey = 'GUARD_CANCEL';
    this.state = 'attack';
    this.stateFrame = 0;
    this.blockstunTimer = 0;
    this.moveHasHit = false;
    this.moveWasBlocked = false;
    this.projectileSpawned = false;
    this.whiffPlayed = false;
    this.armorHits = 0;
    this.invulnTimer = Math.max(this.invulnTimer, GUARD_CANCEL_MOVE.invulnFrames);
    this.vx = this.facing * 5.5;
    this.lastMoveFrameInfo = {
      name: this.currentMove.name,
      startup: this.currentMove.startup,
      active: this.currentMove.active,
      recovery: this.currentMove.recovery,
      phase: 'Startup',
    };
    this._pushAfterimage('#FFF3BF');
    hooks?.onGuardCancel?.(this);
  }

  /** 检查受身输入：↓/任意攻击=quick，←（远离对手）=back */
  _checkRecoveryInput(input) {
    if (!input) return null;
    const jp = input.justPressed || {};
    const held = input.held || {};
    if (jp.down || jp.lp || jp.hp || jp.lk || jp.hk || jp.sp) return 'quick';
    if (this.isHoldingBack(input) && (jp.left || jp.right || held.left || held.right)) return 'back';
    return null;
  }

  /** 执行快速受身或后滚受身 */
  _executeRecovery(mode, hooks) {
    this.canRecover = false;
    this.pendingRecovery = null;
    this.recoveryWindow = 0;
    this.y = GROUND_Y;
    this.vy = 0;
    if (mode === 'back') {
      this.state = 'roll';
      this.stateFrame = 0;
      this.rollDuration = 18;
      this.invulnTimer = 14;
      this.vx = -this.facing * 9.8;
      this.currentMove = null;
      this.currentMoveKey = 'BACK_ROLL';
      this._pushAfterimage('#FFFDF0');
    } else {
      this.state = 'wakeup';
      this.stateFrame = 0;
      this.wakeupDuration = 12;
      this.invulnTimer = 12;
      this.vx = 0;
      this._pushAfterimage('#FFFDF0');
    }
    hooks?.onRecovery?.(this, mode);
  }

  /** 拆投：双方同时弹开 10 帧，0 伤害、10 帧无敌 */
  techThrow(opponent, hooks) {
    this._clearGrab();
    this.state = 'techBounce';
    this.stateFrame = 0;
    this.techBounceTimer = 10;
    this.invulnTimer = Math.max(this.invulnTimer, 10);
    this.currentMove = null;
    this.currentMoveKey = null;
    this.vx = -this.facing * 9.5;
    this.vy = 0;
    this.y = GROUND_Y;

    if (opponent) {
      opponent._clearGrab();
      opponent.state = 'techBounce';
      opponent.stateFrame = 0;
      opponent.techBounceTimer = 10;
      opponent.invulnTimer = Math.max(opponent.invulnTimer, 10);
      opponent.currentMove = null;
      opponent.currentMoveKey = null;
      opponent.vx = -opponent.facing * 9.5;
      opponent.vy = 0;
      opponent.y = GROUND_Y;
    }
    hooks?.onThrowTech?.(this, opponent);
  }

  /** 清空抓取相关字段（构造、回合重置、被释放时共用） */
  _clearGrab() {
    this.grabbedBy = null; // 正在抓我的角色
    this.grabFrame = 0; // 已被抓帧数
    this.grabHold = 0; // 总抓取帧数
    this.grabAnchor = { x: 0, y: 0 }; // 相对抓取者的跟随锚点（x 为身前距离，y 为离地高度）
    this.grabRelease = null; // 释放参数 { dir, knockbackX, knockbackY, groundBounce, wallBounce, pending... }
  }

  /** 过了 7 帧拆投窗口后（第 8 帧）正式结算投技伤害与气槽 */
  _commitThrowDamage(hooks) {
    const rel = this.grabRelease;
    const attacker = this.grabbedBy;
    if (!rel || rel.damageApplied || !attacker) return;
    rel.damageApplied = true;
    const dmg = rel.pendingDamage || 0;
    this.hp = Math.max(0, this.hp - dmg);
    this.flashTimer = 6;
    this.flashRemainMs = 32;
    this.shakeTimer = 5;
    this.portraitShake = 8;
    this.portraitFlash = 8;

    attacker.comboCount += 1;
    attacker.comboDamage += dmg;
    attacker.comboTimer = 58;
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;

    this.addMeter(rel.pendingDefenderMeter || 16);
    attacker.addMeter(rel.pendingMeterGain || 26);

    const ko = this.hp <= 0;
    if (ko) {
      this._clearGrab();
      this.state = 'ko';
      this.stateFrame = 0;
      this.koGroundFrame = 0;
      this.vx = attacker.facing * 12;
      this.vy = -13;
      this.groundBounceUsed = true;
    }
    hooks?.onThrowCommit?.(attacker, this, {
      damage: dmg,
      ko,
      onomatopoeia: rel.onomatopoeia,
      effectType: rel.effectType,
      hitstop: ko ? 14 : (rel.hitstop || 8),
    });
  }

  /** 被抓期间逐帧推进：前 7 帧接受拆投，第 8 帧结算伤害，到点释放为击飞 */
  _updateGrabbed(input, hooks) {
    const g = this.grabbedBy;
    // 抓取者必须仍在出这招投技；被打断 / KO / 已收招 → 立即释放，不能把人挂在空气上
    if (!g || g.state !== 'attack' || g.currentMove?.type !== 'throw') {
      this._releaseGrab(true);
      return;
    }
    this.grabFrame++;

    // 7 帧拆投窗口：防守方按投技键或 LP+LK 可拆投（0 伤害弹开）
    if (this.grabFrame <= THROW_TECH_WINDOW && input) {
      const jp = input.justPressed || {};
      const held = input.held || {};
      const techPressed = Boolean(jp.throw) || (jp.lp && (jp.lk || held.lk)) || (jp.lk && (jp.lp || held.lp));
      if (techPressed) {
        input.consumeBuffer?.();
        this.techThrow(g, hooks);
        return;
      }
    }

    // 过了 7 帧窗口正式结算投技伤害与连段
    if (this.grabFrame === THROW_TECH_WINDOW + 1 || (this.grabFrame >= this.grabHold && !this.grabRelease?.damageApplied)) {
      this._commitThrowDamage(hooks);
      if (this.state === 'ko') return;
    }

    this.vx = 0;
    this.vy = 0;
    this.facing = -g.facing;
    const tx = g.x + g.facing * this.grabAnchor.x;
    const ty = Math.min(GROUND_Y, g.y + this.grabAnchor.y);
    const dx = tx - this.x;
    const dy = ty - this.y;
    this.x += Math.max(-GRAB_PULL_SPEED, Math.min(GRAB_PULL_SPEED, dx));
    this.y += Math.max(-GRAB_PULL_SPEED, Math.min(GRAB_PULL_SPEED, dy));
    this.x = Math.max(WORLD_MARGIN, Math.min(WORLD_W - WORLD_MARGIN, this.x));
    if (this.grabFrame >= this.grabHold) this._releaseGrab(false);
  }

  /** 释放被抓状态；interrupted=true 表示抓取被打断，对手只垂直落下、不给击飞 */
  _releaseGrab(interrupted) {
    const rel = this.grabRelease;
    const held = this.grabFrame;
    this._clearGrab();
    this.state = 'launch';
    this.stateFrame = 0;
    this.canRecover = false;
    if (interrupted || !rel) {
      this.vx = 0;
      this.vy = 0;
      this.groundBounceUsed = false;
      this.wallBounceUsed = false;
      this.knockdownFrames = KNOCKDOWN_FRAMES;
      return;
    }
    this.vx = rel.dir * rel.knockbackX;
    this.vy = rel.knockbackY;
    this.groundBounceUsed = rel.groundBounce;
    this.wallBounceUsed = rel.wallBounce;
    // 被抓期占用的帧数从倒地时长里抵扣，命中→可行动的总时长与改动前完全一致
    this.knockdownFrames = Math.max(1, KNOCKDOWN_FRAMES - held);
  }

  /** 承受伤害/防御，返回判定结果对象供特效/音效/顿帧使用 */
  receiveHit(attacker, move, input, hooks) {
    if (this.state === 'ko' || this.invulnTimer > 0) return null;
    // 被抓期间不再吃任何命中（避免投技命中后再被飞行道具或另一招重复判定）
    if (this.state === 'grabbed') return null;

    // 投技不可防御
    const prevState = this.state;
    const isThrow = move.type === 'throw';
    // 投技对空中的对手不成立（打空）；被抓的一方也不能反向抓人
    if (isThrow && (!this.grounded || attacker.state === 'grabbed')) return null;
    const blocking = !isThrow && this.isBlockingMove(input, move.hitLevel);

    if (blocking) {
      this.blockstunTimer = move.blockstun;
      this.state = 'blockstun';
      this.stateFrame = 0;
      this.hitCrouching = prevState === 'crouch' || Boolean(input?.held?.down);
      this.vx = attacker.facing * move.pushback;
      this.hp = Math.max(1, this.hp - (move.chipDamage || 0));
      this.guardGauge = Math.max(0, this.guardGauge - (move.guardDamage || 8));
      this.addMeter(10);
      attacker.addMeter(8);
      attacker.lastFrameAdvantage = move.blockstun - (move.recovery || 10);

      if (this.guardGauge <= 0) {
        this.state = 'guardBreak';
        this.hitstunTimer = GUARD_BREAK_STUN;
        this.hitCrouching = prevState === 'crouch' || (prevState === 'blockstun' && Boolean(input?.held?.down));
        this.hitMaxAngle = 0.314;
        this.hitstunTotal = GUARD_BREAK_STUN;
        this.flashTimer = 10;
        this.flashRemainMs = 32;
        this.shakeTimer = 12;
        hooks?.onGuardBreak?.(this, attacker);
        return { blocked: false, guardBreak: true, counter: false, ko: false, hitstop: 12 };
      }
      return { blocked: true, guardBreak: false, counter: false, ko: false, hitstop: Math.max(3, move.hitstop - 2) };
    }

    // 霸体判定（铁岳冲撞等）
    if (!isThrow && this.armorHits > 0 && this.state === 'attack') {
      this.armorHits--;
      const armorDmg = Math.round(move.damage * 0.4);
      this.hp = Math.max(1, this.hp - armorDmg);
      this.flashTimer = 5;
      this.flashRemainMs = 32;
      return { blocked: false, armor: true, counter: false, ko: false, hitstop: 5 };
    }

    // 破招（前摇/主动帧）与确反（收招后摇帧）拆分判定
    const inAttack = !isThrow && this.state === 'attack' && this.currentMove;
    const counter = Boolean(inAttack && this.stateFrame < this.currentMove.startup + this.currentMove.active);
    const punish = Boolean(inAttack && !counter && this.stateFrame >= this.currentMove.startup + this.currentMove.active);

    // 修复连段衰减 Bug：必须读取攻击方 attacker.comboCount；超杀保底 55%，普通招保底 45%
    const minScale = move.isSuper ? 0.55 : 0.45;
    const scaleMult = Math.max(minScale, 1 - attacker.comboCount * 0.08);
    const counterMult = punish ? 1.2 : counter ? 1.15 : 1.0;
    const dmg = Math.max(12, Math.round(move.damage * counterMult * scaleMult));

    // 投技：先进入 7 帧可拆投抓取期，延迟至第 8 帧再结算伤害与气槽，确保拆投绝对 0 伤害
    if (isThrow && move.grab) {
      const am = attacker.currentMove;
      const remain = am ? am.startup + am.active + am.recovery - attacker.stateFrame - 1 : move.grab.hold;
      this.currentMove = null;
      this.currentMoveKey = null;
      this.state = 'grabbed';
      this.stateFrame = 0;
      this.vx = 0;
      this.vy = 0;
      this.groundBounceUsed = false;
      this.wallBounceUsed = false;
      this.canRecover = false;
      this.grabbedBy = attacker;
      this.grabFrame = 0;
      this.grabHold = Math.max(THROW_TECH_WINDOW + 2, Math.min(move.grab.hold ?? 12, Math.max(THROW_TECH_WINDOW + 2, remain)));
      this.grabAnchor = { x: move.grab.offsetX ?? 62, y: move.grab.offsetY ?? 0 };
      this.grabRelease = {
        dir: attacker.facing,
        knockbackX: move.knockbackX || 7.5,
        knockbackY: move.knockbackY || -11,
        groundBounce: Boolean(move.groundBounce),
        wallBounce: Boolean(move.wallBounce),
        pendingDamage: dmg,
        pendingMeterGain: move.meterGain || 26,
        pendingDefenderMeter: Math.round((move.meterGain || 26) * 0.65),
        onomatopoeia: move.onomatopoeia,
        effectType: move.effectType,
        hitstop: move.hitstop || 8,
        damageApplied: false,
      };
      return {
        blocked: false,
        counter: false,
        punish: false,
        ko: false,
        damage: 0,
        hitstop: 0,
        grabbed: true,
        throwPending: true,
      };
    }

    this.hp = move.nonLethal ? Math.max(1, this.hp - dmg) : Math.max(0, this.hp - dmg);
    this.flashTimer = punish ? 10 : counter ? 8 : 5;
    this.flashRemainMs = 32;
    this.shakeTimer = punish ? 6 : 4;
    this.portraitShake = 8;
    this.portraitFlash = 8;
    this.currentMove = null;
    this.currentMoveKey = null;

    // 确反额外削减受击方 25 点破防槽
    if (punish) {
      this.guardGauge = Math.max(0, this.guardGauge - 25);
    }

    // 攻击方累加连段数，受击方不累加自己的进攻连段
    attacker.comboCount += 1;
    attacker.comboDamage += dmg;
    attacker.comboTimer = 58;
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;

    this.addMeter(Math.round((move.meterGain || 14) * 0.65));
    attacker.addMeter((move.meterGain || 14) + (punish ? 15 : counter ? 6 : 0));
    const bonusHitstun = punish ? 6 : counter ? 4 : 0;
    const bonusHitstop = punish ? 5 : counter ? 3 : 0;
    attacker.lastFrameAdvantage = (move.hitstun || 14) + bonusHitstun - (move.recovery || 10);

    const ko = this.hp <= 0;
    if (ko) {
      this.state = 'ko';
      this.stateFrame = 0;
      this.koGroundFrame = 0;
      this.vx = attacker.facing * 12;
      this.vy = -13;
      this.groundBounceUsed = true;
      this.canRecover = false;
      return { blocked: false, counter, punish, ko: true, damage: dmg, hitstop: 14 };
    }

    if (move.knockdown || move.knockbackY < -5 || !this.grounded) {
      this.state = 'launch';
      this.stateFrame = 0;
      this.vx = attacker.facing * (move.knockbackX || 7.5);
      this.vy = move.knockbackY || -11;
      this.groundBounceUsed = Boolean(move.groundBounce);
      this.wallBounceUsed = Boolean(move.wallBounce);
      this.canRecover = !move.isSuper && !move.hardKnockdown;
      this.pendingRecovery = null;
    } else {
      const heavy = move.damage >= 75 || move.isSuper || move.isEx;
      this.hitCrouching =
        prevState === 'crouch' ||
        ((prevState === 'hitstun' || prevState === 'guardBreak') && this.hitCrouching);
      this.hitMaxAngle = (punish || counter) ? 0.314 : heavy ? 0.244 : 0.122;
      this.state = 'hitstun';
      this.stateFrame = 0;
      this.hitstunTimer = move.hitstun + bonusHitstun;
      this.hitstunTotal = this.hitstunTimer;
      this.vx = attacker.facing * (move.knockbackX || 5);
    }

    return {
      blocked: false,
      counter,
      punish,
      ko: false,
      damage: dmg,
      hitstop: move.hitstop + bonusHitstop,
      grabbed: false,
    };
  }
}
