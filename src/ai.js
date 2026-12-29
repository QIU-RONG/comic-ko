export const AI_DIFFICULTIES = Object.freeze({
  easy: Object.freeze({
    label: '简单',
    delay: 24,
    blockRate: 0.15,
    antiAirRate: 0.05,
    comboCancelRate: 0.0,
    superConfirmRate: 0.0,
    punishRate: 0.10,
    recoveryRate: 0.0,
    techRate: 0.0,
    guardCancelRate: 0.0,
    exWallRate: 0.0,
    decisionMin: 18,
    decisionMax: 30,
  }),
  normal: Object.freeze({
    label: '普通',
    delay: 15,
    blockRate: 0.35,
    antiAirRate: 0.20,
    comboCancelRate: 0.28,
    superConfirmRate: 0.25,
    punishRate: 0.32,
    recoveryRate: 0.20,
    techRate: 0.0,
    guardCancelRate: 0.0,
    exWallRate: 0.0,
    decisionMin: 12,
    decisionMax: 20,
  }),
  hard: Object.freeze({
    label: '困难',
    delay: 9,
    blockRate: 0.58,
    antiAirRate: 0.48,
    comboCancelRate: 0.68,
    superConfirmRate: 0.62,
    punishRate: 0.65,
    recoveryRate: 0.45,
    techRate: 0.30,
    guardCancelRate: 0.25,
    exWallRate: 0.35,
    decisionMin: 7,
    decisionMax: 13,
  }),
  master: Object.freeze({
    label: '宗师',
    delay: 6,
    blockRate: 0.74,
    antiAirRate: 0.68,
    comboCancelRate: 0.88,
    superConfirmRate: 0.85,
    punishRate: 0.88,
    recoveryRate: 0.70,
    techRate: 0.55,
    guardCancelRate: 0.50,
    exWallRate: 0.75,
    decisionMin: 4,
    decisionMax: 9,
  }),
});

export const AI_PROFILES = Object.freeze({
  // 均衡波升：中远距高频波动牵制 + 强防空 + 近身压制
  blaze: Object.freeze({
    farSp1: 0.50,
    midSp1: 0.38,
    antiAirMult: 1.25,
    dashRate: 0.22,
    throwRate: 0.14,
    armorCounter: 0.0,
    teleportRate: 0.0,
    lowPokeRate: 0.18,
    sp3Pressure: 0.24,
    retreatFeint: 0.10,
  }),
  // 高速压制：高频前冲低踢贴脸 + 突进穿插 + 差合拉扯
  vexa: Object.freeze({
    farSp1: 0.14,
    midSp1: 0.16,
    antiAirMult: 0.95,
    dashRate: 0.52,
    throwRate: 0.16,
    armorCounter: 0.0,
    teleportRate: 0.0,
    lowPokeRate: 0.38,
    sp3Pressure: 0.34,
    retreatFeint: 0.22,
  }),
  // 霸体重装：中距碎地波逼跳 + 霸体硬抗换血 + 近身高频投技
  titan: Object.freeze({
    farSp1: 0.28,
    midSp1: 0.42,
    antiAirMult: 0.90,
    dashRate: 0.14,
    throwRate: 0.36,
    armorCounter: 0.48,
    teleportRate: 0.0,
    lowPokeRate: 0.16,
    sp3Pressure: 0.28,
    retreatFeint: 0.06,
  }),
  // 控场刺客：远距紫炎控场 + 瞬移绕背奇袭 + 落地投/打心理择
  kage: Object.freeze({
    farSp1: 0.48,
    midSp1: 0.36,
    antiAirMult: 1.05,
    dashRate: 0.18,
    throwRate: 0.24,
    armorCounter: 0.0,
    teleportRate: 0.42,
    lowPokeRate: 0.20,
    sp3Pressure: 0.20,
    retreatFeint: 0.16,
  }),
});

const WORLD_LEFT_CORNER = 260;
const WORLD_RIGHT_CORNER = 1420;

export class FighterAI {
  constructor() {
    this.difficulty = 'normal'; // easy | normal | hard | master
    this.trainingDummyMode = 'stand'; // stand | blockAll | blockAfterHit | jump
    this.reactionQueue = [];
    this.decisionTimer = 0;
    this.currentIntent = 'neutral';
    this.holdFrames = 0;
    this.activeKeys = {};
    this._rolledGrabFrame = -1;
    this._rolledBlockstunId = -1;
    this._rolledRecoveryId = -1;
    this._prevAiState = 'idle';
    this._stateEnterFrame = 0;
  }

  reset() {
    this.reactionQueue = [];
    this.decisionTimer = 0;
    this.currentIntent = 'neutral';
    this.holdFrames = 0;
    this.activeKeys = {};
    this._rolledGrabFrame = -1;
    this._rolledBlockstunId = -1;
    this._rolledRecoveryId = -1;
    this._prevAiState = 'idle';
    this._stateEnterFrame = 0;
  }

  _getConfig() {
    return AI_DIFFICULTIES[this.difficulty] || AI_DIFFICULTIES.normal;
  }

  _getProfile(charId) {
    return AI_PROFILES[charId] || AI_PROFILES.blaze;
  }

  _nextDecisionDelay(cfg) {
    const span = Math.max(1, cfg.decisionMax - cfg.decisionMin + 1);
    return cfg.decisionMin + Math.floor(Math.random() * span);
  }

  getInput(aiFighter, opponent, frame, isTraining) {
    if (isTraining) {
      return this._trainingDummyInput(aiFighter, opponent);
    }

    const cfg = this._getConfig();
    const profile = this._getProfile(aiFighter.charId || aiFighter.data?.id);

    if (aiFighter.state !== this._prevAiState) {
      this._prevAiState = aiFighter.state;
      this._stateEnterFrame = frame;
    }

    const dist = Math.abs(opponent.x - aiFighter.x);
    const oppMove = opponent.currentMove;
    const oppStartup = opponent.state === 'attack' && oppMove && opponent.stateFrame < oppMove.startup;
    const oppRecovering =
      opponent.state === 'attack' &&
      oppMove &&
      opponent.stateFrame >= oppMove.startup + oppMove.active;
    const oppProjectile =
      opponent.state === 'attack' &&
      oppMove &&
      (oppMove.type === 'projectile' || opponent.currentMoveKey === 'SP1' || opponent.currentMoveKey === 'SP1_EX');

    // 记录对手状态，严格模拟拟人反应延迟（绝不 0 帧读指令）
    this.reactionQueue.push({
      executeAt: frame + cfg.delay,
      oppState: opponent.state,
      oppGrounded: opponent.grounded,
      dist,
      oppAttacking: opponent.state === 'attack',
      oppStartup: Boolean(oppStartup),
      oppRecovering: Boolean(oppRecovering),
      oppProjectile: Boolean(oppProjectile),
    });
    if (this.reactionQueue.length > 48) this.reactionQueue.shift();

    let perceived = null;
    for (let i = this.reactionQueue.length - 1; i >= 0; i--) {
      if (this.reactionQueue[i].executeAt <= frame) {
        perceived = this.reactionQueue[i];
        break;
      }
    }
    if (!perceived) perceived = this.reactionQueue[0];

    const dirRight = opponent.x > aiFighter.x;
    const toward = dirRight ? 'right' : 'left';
    const away = dirRight ? 'left' : 'right';

    // 1. 被抓 7 帧内拆投（每次被抓仅判定一次）
    if (aiFighter.state === 'grabbed' && aiFighter.grabFrame >= 2 && aiFighter.grabFrame <= 7) {
      if (this._rolledGrabFrame !== this._stateEnterFrame) {
        this._rolledGrabFrame = this._stateEnterFrame;
        if (cfg.techRate > 0 && Math.random() < cfg.techRate) {
          this.activeKeys = { throw: true };
          this.holdFrames = 2;
          return { throw: true };
        }
      }
      return {};
    }

    // 2. 防御硬直中满 100 气防反吹飞（每次防御硬直仅判定一次）
    if (
      aiFighter.state === 'blockstun' &&
      aiFighter.grounded &&
      aiFighter.superMeter >= 100 &&
      dist < 185 &&
      this._rolledBlockstunId !== this._stateEnterFrame
    ) {
      this._rolledBlockstunId = this._stateEnterFrame;
      if (cfg.guardCancelRate > 0 && Math.random() < cfg.guardCancelRate) {
        const gcKeys = { hp: true, hk: true };
        this.activeKeys = gcKeys;
        this.holdFrames = 3;
        return gcKeys;
      }
    }

    // 3. 击飞落地前倒地受身（原地快起 / 后滚拉距离，每次击飞仅判定一次）
    if (
      aiFighter.state === 'launch' &&
      !aiFighter.hardKnockdown &&
      aiFighter.vy > 0 &&
      aiFighter.y >= 545 &&
      this._rolledRecoveryId !== this._stateEnterFrame
    ) {
      this._rolledRecoveryId = this._stateEnterFrame;
      if (cfg.recoveryRate > 0 && Math.random() < cfg.recoveryRate) {
        const recKeys = Math.random() < 0.6 ? { [away]: true } : { down: true };
        this.activeKeys = recKeys;
        this.holdFrames = 3;
        return recKeys;
      }
    }

    // 4. 命中确认连段取消（普攻 -> 重击 / 必杀 / 墙角 EX 弹壁 / 超杀）
    if (aiFighter.state === 'attack' && aiFighter.moveHasHit && aiFighter.currentMove) {
      const mKey = aiFighter.currentMoveKey;
      const oppNearCorner = opponent.x <= WORLD_LEFT_CORNER || opponent.x >= WORLD_RIGHT_CORNER;
      const oppJuggled = opponent.state === 'hitstun' || opponent.state === 'launch';

      if (
        oppJuggled &&
        aiFighter.superMeter >= 200 &&
        dist < 225 &&
        cfg.superConfirmRate > 0 &&
        (mKey === 'HP' || mKey === 'HK' || mKey === 'SP1' || mKey === 'SP2' || mKey === 'SP3') &&
        Math.random() < cfg.superConfirmRate * 0.45
      ) {
        const sk = { super: true };
        this.activeKeys = sk;
        this.holdFrames = 3;
        return sk;
      }

      if (
        oppNearCorner &&
        oppJuggled &&
        aiFighter.superMeter >= 100 &&
        (mKey === 'HP' || mKey === 'HK') &&
        cfg.exWallRate > 0 &&
        Math.random() < cfg.exWallRate * 0.4
      ) {
        const exk = { down: true, sp: true, ex: true };
        this.activeKeys = exk;
        this.holdFrames = 4;
        return exk;
      }

      if (cfg.comboCancelRate > 0 && Math.random() < cfg.comboCancelRate * 0.35) {
        if (mKey === 'LP' || mKey === '2LP') {
          const nk = { hp: true };
          this.activeKeys = nk;
          this.holdFrames = 3;
          return nk;
        }
        if (mKey === 'LK') {
          const nk = { hk: true };
          this.activeKeys = nk;
          this.holdFrames = 3;
          return nk;
        }
        if (mKey === 'HP' || mKey === 'HK') {
          const rCancel = Math.random();
          let ck;
          if (rCancel < profile.sp3Pressure + 0.18) {
            ck = { down: true, sp: true }; // SP3 突进/瞬移
          } else if (rCancel < 0.65) {
            ck = { sp: true }; // SP1 波动
          } else {
            ck = { [toward]: true, sp: true }; // SP2 升龙/重击
          }
          this.activeKeys = ck;
          this.holdFrames = 4;
          return ck;
        }
      }
    }

    if (this.holdFrames > 0) {
      this.holdFrames--;
      return { ...this.activeKeys };
    }

    const keys = {};

    // 5. 防御决策（基于延迟后的 perceived 状态）
    if (perceived && perceived.oppAttacking && perceived.dist < 185 && Math.random() < cfg.blockRate) {
      keys[away] = true;
      if (Math.random() < 0.42) keys.down = true;
      this.activeKeys = keys;
      this.holdFrames = this.difficulty === 'master' ? 15 : this.difficulty === 'hard' ? 13 : 10;
      return keys;
    }

    // 6. 防空决策（按角色防空倾向加权）
    const effAntiAir = Math.min(0.85, cfg.antiAirRate * profile.antiAirMult);
    if (perceived && !perceived.oppGrounded && perceived.dist < 230 && Math.random() < effAntiAir) {
      keys[toward] = true;
      keys.sp = true;
      this.activeKeys = keys;
      this.holdFrames = 5;
      return keys;
    }

    // 7. 铁岳专属：见对手出招前摇，用霸体 SP3/SP2 硬抗换血
    if (
      profile.armorCounter > 0 &&
      perceived &&
      perceived.oppStartup &&
      perceived.dist < 220 &&
      Math.random() < profile.armorCounter * (0.35 + cfg.punishRate * 0.65)
    ) {
      if (Math.random() < 0.65) {
        keys.down = true;
        keys.sp = true; // SP3 烈冲撞
      } else {
        keys[toward] = true;
        keys.sp = true; // SP2 擎天重锤
      }
      this.activeKeys = keys;
      this.holdFrames = 5;
      return keys;
    }

    // 8. 夜鸦专属：见对手发波或中远距停顿时瞬移绕背
    if (
      profile.teleportRate > 0 &&
      perceived &&
      (perceived.oppProjectile || (perceived.dist > 260 && perceived.oppState === 'idle')) &&
      Math.random() < profile.teleportRate * (0.35 + cfg.punishRate * 0.65)
    ) {
      keys.down = true;
      keys.sp = true;
      if (aiFighter.superMeter >= 100 && Math.random() < cfg.exWallRate * 0.6) {
        keys.ex = true;
      }
      this.activeKeys = keys;
      this.holdFrames = 5;
      return keys;
    }

    // 9. 独立命中确认超杀斩杀
    if (
      aiFighter.superMeter >= 200 &&
      dist < 220 &&
      (opponent.state === 'hitstun' || opponent.state === 'launch') &&
      Math.random() < cfg.superConfirmRate
    ) {
      keys.super = true;
      this.activeKeys = keys;
      this.holdFrames = 4;
      return keys;
    }

    // 10. 主动抓确反（对手处于收招帧）
    if (perceived && perceived.oppRecovering && perceived.dist < 245 && Math.random() < cfg.punishRate) {
      if (perceived.dist < 135) {
        keys.hp = true;
      } else {
        keys.down = true;
        keys.sp = true; // 突进技确反
      }
      this.activeKeys = keys;
      this.holdFrames = 4;
      return keys;
    }

    this.decisionTimer--;
    if (this.decisionTimer > 0) {
      return { ...this.activeKeys };
    }

    // 11. 距离分层 + 角色性格权重立回状态机
    const r = Math.random();
    if (dist > 390) {
      if (r < profile.farSp1) {
        keys.sp = true;
        this.holdFrames = 4;
      } else if (r < profile.farSp1 + profile.teleportRate * 0.45) {
        keys.down = true;
        keys.sp = true;
        this.holdFrames = 5;
      } else if (r < profile.farSp1 + profile.teleportRate * 0.45 + profile.dashRate * 0.65) {
        keys[toward] = true;
        keys.roll = true;
        this.holdFrames = 8;
      } else if (r < 0.88) {
        keys[toward] = true;
        this.decisionTimer = this._nextDecisionDelay(cfg);
      } else {
        keys[toward] = true;
        keys.up = true;
        this.holdFrames = 5;
      }
    } else if (dist > 168) {
      let acc = 0;
      if (r < (acc += profile.midSp1)) {
        keys.sp = true;
        this.holdFrames = 4;
      } else if (r < (acc += profile.sp3Pressure * 0.7)) {
        keys.down = true;
        keys.sp = true;
        this.holdFrames = 5;
      } else if (r < (acc += profile.dashRate * 0.55)) {
        keys[toward] = true;
        this.decisionTimer = Math.max(6, Math.round(this._nextDecisionDelay(cfg) * 0.8));
      } else if (r < (acc += profile.lowPokeRate * 0.65)) {
        keys.down = true;
        keys.hk = true;
        this.holdFrames = 4;
      } else if (r < (acc += profile.retreatFeint)) {
        keys[away] = true;
        this.decisionTimer = Math.max(6, Math.round(this._nextDecisionDelay(cfg) * 0.7));
      } else if (r < 0.88) {
        keys[toward] = true;
        this.decisionTimer = this._nextDecisionDelay(cfg);
      } else {
        keys[toward] = true;
        keys.up = true;
        this.holdFrames = 4;
      }
    } else {
      // 近距离博弈
      let acc = 0;
      if (r < (acc += profile.throwRate)) {
        keys.throw = true;
        this.holdFrames = 4;
      } else if (r < (acc += profile.lowPokeRate)) {
        if (Math.random() < 0.55) {
          keys.lk = true;
        } else {
          keys.down = true;
          keys.lp = true;
        }
        this.holdFrames = 3;
      } else if (r < (acc += 0.24)) {
        keys.lp = true;
        this.holdFrames = 3;
      } else if (r < (acc += 0.20)) {
        keys.hp = true;
        this.holdFrames = 4;
      } else if (r < (acc += 0.14)) {
        keys.hk = true;
        this.holdFrames = 4;
      } else if (r < (acc += profile.retreatFeint)) {
        keys[away] = true;
        this.decisionTimer = Math.max(6, Math.round(this._nextDecisionDelay(cfg) * 0.75));
      } else {
        keys[toward] = true;
        keys.sp = true;
        this.holdFrames = 4;
      }
    }

    this.activeKeys = keys;
    return keys;
  }

  _trainingDummyInput(aiFighter, opponent) {
    const away = opponent.x > aiFighter.x ? 'left' : 'right';
    if (this.trainingDummyMode === 'blockAll') {
      return { [away]: true };
    }
    if (this.trainingDummyMode === 'blockAfterHit') {
      if (opponent.comboCount >= 1 && (aiFighter.state === 'hitstun' || aiFighter.state === 'blockstun' || opponent.state === 'attack')) {
        return { [away]: true };
      }
      return {};
    }
    if (this.trainingDummyMode === 'jump') {
      if (aiFighter.grounded && aiFighter.state === 'idle') {
        return { up: true };
      }
      return {};
    }
    return {};
  }
}
