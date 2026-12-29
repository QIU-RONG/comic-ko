import {
  FIXED_DT,
  GROUND_Y,
  KEYS_P1,
  KEYS_P2,
  MAX_DELTA,
  ROUND_TIME_SECONDS,
  ROUNDS_TO_WIN_1V1,
  STAGE_H,
  STAGE_W,
  TEAM_WIN_HEAL_RATIO,
  WORLD_W,
} from './constants.js';
import { InputTracker } from './input.js';
import { Fighter, Projectile } from './fighter.js';
import { FighterAI } from './ai.js';
import { ComboTrialTracker, getHeroTrials } from './trials.js';
import { StageRenderer } from './renderer/stage.js';
import { FighterRenderer } from './renderer/fighterRig.js';
import { renderProjectiles, VFXManager } from './renderer/vfx.js';
import { SkillFxManager } from './renderer/skillFx.js';
import { SuperCutinRenderer } from './renderer/superCutin.js';
import { HudRenderer } from './renderer/hud.js';
import { getAttackTipWorld } from './spriteTuning.js';

function rectsOverlap(a, b) {
  if (!a || !b) return false;
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

const HURT_DRAW_STATES = new Set(['hitstun', 'blockstun', 'guardBreak', 'launch', 'knockdown', 'ko', 'grabbed']);

const ROUND_ZH = ['', '第一回合', '第二回合', '第三回合', '第四回合', '第五回合'];

export function fitCanvas(canvas, ctx) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width) return;
  const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
  const scale = Math.min(3, (rect.width * dpr) / STAGE_W);
  const w = Math.max(STAGE_W, Math.round(STAGE_W * scale));
  const h = Math.max(STAGE_H, Math.round(STAGE_H * scale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(canvas.width / STAGE_W, 0, 0, canvas.height / STAGE_H, 0, 0);
}

export class ComicKoGame {
  constructor(canvas, assets, sound, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.assets = assets;
    this.sound = sound;
    this.callbacks = callbacks || {};

    this.stage = new StageRenderer();
    this.rig = new FighterRenderer();
    this.vfx = new VFXManager();
    this.skillFx = new SkillFxManager();
    this.cutin = new SuperCutinRenderer();
    this.hud = new HudRenderer();

    this.inputP1 = new InputTracker(KEYS_P1);
    this.inputP2 = new InputTracker(KEYS_P2);
    this.ai = new FighterAI();
    this.trials = new ComboTrialTracker();

    this.pressedCodes = new Set();
    this.screen = 'title'; // title | select | fight | result
    this.paused = false;
    this.mode = '1v1_ai'; // 1v1_ai | 3v3_ai | 1v1_pvp | training
    this.difficulty = 'normal';

    this.teamP1 = ['blaze'];
    this.teamP2 = ['vexa'];
    this.activeIdxP1 = 0;
    this.activeIdxP2 = 0;
    this.roundsWon = [0, 0];

    this.p1 = new Fighter(0, 'blaze', 590, 1);
    this.p2 = new Fighter(1, 'vexa', 1090, -1);
    this.projectiles = [];

    this.phase = 'intro'; // intro | fighting | koSlowMo | koCutin | roundOver
    this.phaseTimer = 0;
    this.roundNumber = 1;
    this.timerSec = ROUND_TIME_SECONDS;
    this.bannerText = '';
    this.bannerTimer = 0;
    this.stageSubBanner = '';
    this.bossTauntText = '';
    this.arcadeStage = null;
    this.perfectRoundsP1 = 0;
    this.firstAttackGiven = false;

    this.historyMode = 'off'; // off | mini | full (实战默认隐藏，训练场默认开启)
    this.showHitboxes = false;
    this.autoHealTraining = true;

    this.camX = (WORLD_W - STAGE_W) / 2;
    this.camZoom = 1.0;
    this.camZoomFocusX = STAGE_W / 2;
    this.camZoomFocusY = STAGE_H * 0.54;
    this.camZoomReturnMs = 0;
    this.shakeLevel = 'standard'; // standard | soft | off
    this.reduceFlash = false;
    this.p1AltPalette = false;
    this.p2AltPalette = false;
    this.shakeTime = 0;
    this.shakePower = 0;
    this.trauma = 0;
    this._lastRenderTime = 0;
    this.hitstopFrames = 0;
    this.flashIntensity = 0;
    this.frame = 0;
    this.slowMoCounter = 0;

    // 统计数据
    this.matchStats = this._createEmptyMatchStats();

    this._rafId = 0;
    this._lastTime = 0;
    this._acc = 0;
    this._running = false;
    this.qaManualMode = false;
    this._qaInfo = null;
    this._lastTouchHero = '';
    this._lastTouchSuperReady = false;
    this._onResize = () => fitCanvas(this.canvas, this.ctx);
  }

  start() {
    if (this._running || this.qaManualMode) return;
    this._running = true;
    fitCanvas(this.canvas, this.ctx);
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResize);
    }
    this._lastTime = performance.now();
    const tick = (now) => {
      if (!this._running || this.qaManualMode) return;
      const dt = Math.min(MAX_DELTA, now - this._lastTime);
      this._lastTime = now;
      this._acc += dt;
      while (this._acc >= FIXED_DT) {
        this._step(now);
        this._acc -= FIXED_DT;
      }
      this._render(now);
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  stop() {
    this._running = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResize);
    }
    cancelAnimationFrame(this._rafId);
  }

  setDifficulty(diff) {
    this.difficulty = diff;
    this.ai.difficulty = diff;
  }

  applyVisualSettings({ shakeLevel, reduceFlash } = {}) {
    if (shakeLevel === 'standard' || shakeLevel === 'soft' || shakeLevel === 'off') {
      this.shakeLevel = shakeLevel;
    }
    if (typeof reduceFlash === 'boolean') {
      this.reduceFlash = reduceFlash;
      this.vfx.reduceFlash = reduceFlash;
    }
  }

  _syncMirrorPalettes() {
    this.p1.useAltPalette = Boolean(this.p1AltPalette);
    let p2Alt = Boolean(this.p2AltPalette);
    // 镜像对局自动错开 2P 异色皮肤，避免双人撞衫
    if (this.p1.charId === this.p2.charId && p2Alt === this.p1.useAltPalette) {
      p2Alt = !this.p1.useAltPalette;
    }
    this.p2.useAltPalette = p2Alt;
  }

  startMatch(mode, teamP1, teamP2, options = {}) {
    this.mode = mode;
    this.teamP1 = [...teamP1];
    this.teamP2 = [...teamP2];
    this.activeIdxP1 = 0;
    this.activeIdxP2 = 0;
    this.roundsWon = [0, 0];
    this.roundNumber = 1;
    this.matchStats = this._createEmptyMatchStats();
    this.p1AltPalette = Boolean(options.p1AltPalette);
    this.p2AltPalette = Boolean(options.p2AltPalette);
    this.arcadeStage = options.arcadeStage || null;
    this.perfectRoundsP1 = 0;
    this.ai.difficulty = options.aiDifficulty || this.difficulty;

    // 按约定：实战模式默认隐藏按键历史，训练场默认开启
    this.historyMode = mode === 'training' ? 'full' : 'off';
    this.showHitboxes = mode === 'training';

    if (mode !== 'training') {
      this.trials.stop();
    }
    this.p1.setCharacter(this.teamP1[0], 610, 1);
    this.p2.setCharacter(this.teamP2[0], 1070, -1);
    this._syncMirrorPalettes();
    this.screen = 'fight';
    this.paused = false;
    this.ai.reset();
    const initTrack = mode === 'training'
      ? 'training'
      : (this.arcadeStage?.isBoss ? 'boss' : 'rooftop');
    this.sound.startBgm(initTrack);
    this._beginRound(false, 1);
    this.callbacks.onStateSync?.();
    this.callbacks.onTrialUpdate?.(this.trials.getSnapshot());
  }

  _beginRound(keepWinnerState, healRatio) {
    this.projectiles = [];
    this.vfx.clear();
    this.skillFx.clear();
    this.cutin.clear();
    this.stage.clearScars();
    this.hitstopFrames = 0;
    this.shakeTime = 0;
    this.trauma = 0;
    this.camZoom = 1.0;
    this.camZoomReturnMs = 0;
    this.flashIntensity = 0;
    this.firstAttackGiven = false;
    this.timerSec = ROUND_TIME_SECONDS;
    this.camX = (WORLD_W - STAGE_W) / 2;
    this.inputP1.reset();
    this.inputP2.reset();

    if (!keepWinnerState) {
      this.p1.resetForRound(610, 1, false, 1);
      this.p2.resetForRound(1070, -1, false, 1);
    } else {
      // 3v3 车轮战：胜方保留气槽并回复 20% 血量，败方换下一位满血登场
      if (this.p1.hp <= 0) {
        this.p1.setCharacter(this.teamP1[this.activeIdxP1], 610, 1);
        this.p2.resetForRound(1070, -1, true, healRatio);
      } else {
        this.p1.resetForRound(610, 1, true, healRatio);
        this.p2.setCharacter(this.teamP2[this.activeIdxP2], 1070, -1);
      }
    }
    this._syncMirrorPalettes();

    // 街机模式觉醒首领属性与开场横幅/台词
    this.p1.isBossAwakened = false;
    const isBoss = Boolean(this.arcadeStage?.isBoss);
    this.p2.isBossAwakened = isBoss;
    if (isBoss) {
      const mult = this.arcadeStage.bossHpMult || 1.15;
      this.p2.maxHp = Math.round(this.p2.data.stats.maxHp * mult);
      this.p2.hp = this.p2.maxHp;
      this.p2.superMeter = Math.max(this.p2.superMeter, this.arcadeStage.bossStartMeter ?? 200);
    }

    this.stageSubBanner = '';
    this.bossTauntText = '';

    if (this.mode === 'training') {
      this.p1.superMeter = 300;
      this.phase = 'fighting';
      this.bannerText = '训练场';
      this.bannerTimer = 42;
      this.sound.playAnnounce('fight');
    } else {
      this.phase = 'intro';
      this.phaseTimer = isBoss && this.roundNumber === 1 ? 114 : 96;
      this.bannerText = ROUND_ZH[this.roundNumber] || `第${this.roundNumber}回合`;
      this.bannerTimer = 56;
      if (this.arcadeStage && this.roundNumber === 1) {
        this.stageSubBanner = this.arcadeStage.stageBanner || '';
        if (isBoss && this.arcadeStage.bossTaunt) {
          this.bossTauntText = this.arcadeStage.bossTaunt;
        }
      }
      this.sound.playAnnounce('round');
    }
  }

  resetTrainingPositions() {
    if (this.mode !== 'training') return;
    if (this.trials.active) {
      this.resetTrialPositions();
      return;
    }
    this.projectiles = [];
    this.skillFx.clear();
    this.p1.resetForRound(610, 1, true, 1);
    this.p2.resetForRound(1070, -1, true, 1);
    this.p1.superMeter = 300;
    this.camX = (WORLD_W - STAGE_W) / 2;
  }

  startComboTrial(heroId = this.p1.charId, trialIdx = 0) {
    if (this.mode !== 'training') return null;
    const trial = this.trials.start(heroId, trialIdx);
    this.ai.trainingDummyMode = 'stand';
    this.resetTrialPositions();
    this.callbacks.onStateSync?.();
    this.callbacks.onTrialUpdate?.(this.trials.getSnapshot());
    return trial;
  }

  stopComboTrial() {
    this.trials.stop();
    this.callbacks.onStateSync?.();
    this.callbacks.onTrialUpdate?.(this.trials.getSnapshot());
  }

  resetTrialPositions() {
    if (this.mode !== 'training' || !this.trials.active) return;
    const trial = this.trials.getCurrentTrial();
    if (!trial) return;
    this.projectiles = [];
    this.vfx.clear();
    this.skillFx.clear();
    this.cutin.clear();
    this.hitstopFrames = 0;
    this.p1.resetForRound(trial.startP1X, 1, false, 1);
    this.p2.resetForRound(trial.startP2X, -1, false, 1);
    this.p1.superMeter = 300;
    this.p2.superMeter = 0;
    this.trials.resetProgress();
    const midX = (trial.startP1X + trial.startP2X) / 2;
    this.camX = Math.max(0, Math.min(WORLD_W - STAGE_W, midX - STAGE_W / 2));
    this.callbacks.onTrialUpdate?.(this.trials.getSnapshot());
  }

  stepComboTrial(delta) {
    if (this.mode !== 'training') return;
    const list = getHeroTrials(this.p1.charId);
    const nextIdx = this.trials.active
      ? (this.trials.trialIdx + delta + list.length) % list.length
      : 0;
    this.startComboTrial(this.p1.charId, nextIdx);
  }

  _notifyTrialEvent(res) {
    if (!res) return;
    if (res.completed) {
      this.sound.playBadge?.();
      this.sound.playUi?.('confirm');
      this.vfx.spawnBadge('极意达成', 'left', '#FFD43B');
      this.callbacks.onTrialUpdate?.({ ...this.trials.getSnapshot(), justCleared: true });
    } else if (res.advanced) {
      this.sound.playUi?.('click');
      this.callbacks.onTrialUpdate?.(this.trials.getSnapshot());
    } else if (res.dropped) {
      this.callbacks.onTrialUpdate?.(this.trials.getSnapshot());
    }
  }

  fillMeters() {
    this.p1.superMeter = 300;
    this.p2.superMeter = 300;
    this.sound.playBadge();
  }

  cycleHistoryMode() {
    const order = ['off', 'mini', 'full'];
    const next = order[(order.indexOf(this.historyMode) + 1) % order.length];
    this.historyMode = next;
    this.callbacks.onStateSync?.();
  }

  toggleHitboxes() {
    this.showHitboxes = !this.showHitboxes;
    this.callbacks.onStateSync?.();
  }

  /**
   * 仅用于 URL ?qa=1 的确定性帧步进基准采样：不改变正常游戏任何行为。
   */
  runQaScenario({ move = 'SP1', frame = null, hitAfter = null, gap = null, air = false, p1Id = 'blaze', p2Id = 'vexa' } = {}) {
    this.qaManualMode = true;
    this.qaSkipCutin = true;
    this.stop();

    this.mode = 'training';
    this.teamP1 = [p1Id];
    this.teamP2 = [p2Id];
    this.activeIdxP1 = 0;
    this.activeIdxP2 = 0;
    this.roundsWon = [0, 0];
    this.roundNumber = 1;
    this.matchStats = this._createEmptyMatchStats();

    this.ai.reset();
    this.ai.trainingDummyMode = 'stand';
    this.p1.setCharacter(p1Id, 610, 1);
    // gap：仅 QA 采样用的起始间距（贴身约 150px），不改变任何正常对局逻辑
    const qaGap = gap !== null && Number.isFinite(gap) ? Math.max(0, gap) : null;
    this.p2.setCharacter(p2Id, qaGap !== null ? 610 + qaGap : 1070, -1);

    this.screen = 'fight';
    this.paused = false;
    this.historyMode = 'off';
    this.showHitboxes = false;
    this.autoHealTraining = false;

    this.projectiles = [];
    this.vfx.clear();
    this.skillFx.clear();
    this.cutin.clear();
    this.stage.clearScars();
    this.inputP1.reset();
    this.inputP2.reset();
    this.pressedCodes.clear();

    this.phase = 'fighting';
    this.phaseTimer = 0;
    this.bannerText = '';
    this.bannerTimer = 0;
    this.hitstopFrames = 0;
    this.shakeTime = 0;
    this.trauma = 0;
    this.flashIntensity = 0;
    this.frame = 0;
    this._lastRenderTime = 0;
    this.camX = (WORLD_W - STAGE_W) / 2;
    this.p1.superMeter = 300;
    this.p2.superMeter = 300;

    fitCanvas(this.canvas, this.ctx);
    this.callbacks.onStateSync?.();

    const p2StartHp = this.p2.hp;
    const stepOne = () => {
      this._step();
      // 模拟真实 60fps 渲染周期内按真实时间衰减受击闪白（含 trauma）
      if (!this.paused && !this.cutin.active) {
        if (this.p1.flashRemainMs > 0) this.p1.flashRemainMs = Math.max(0, this.p1.flashRemainMs - FIXED_DT);
        if (this.p2.flashRemainMs > 0) this.p2.flashRemainMs = Math.max(0, this.p2.flashRemainMs - FIXED_DT);
      }
      if (this.trauma > 0) {
        this.trauma = Math.max(0, this.trauma - (FIXED_DT / 1000) * 2.4);
      }
    };

    // air：仅 QA 采样用的起跳前置，先模拟真实屈膝跳跃进入滞空状态，不改变正常对局逻辑
    if (air) {
      this.p1.state = 'jumpsquat';
      this.p1.stateFrame = 0;
      this.p1.pendingJumpVx = this.p1.facing * this.p1.data.stats.walkSpeed * 1.2;
      for (let i = 0; i < 15; i++) stepOne();
    }

    const hooks = this._createFighterHooks();
    this.p1.startMove(move, hooks);

    let hitAtFrame = null;
    if (hitAfter !== null && Number.isFinite(hitAfter)) {
      const extra = Math.max(0, Math.floor(hitAfter));
      for (let i = 0; i < 240; i++) {
        stepOne();
        if (this.p2.hp < p2StartHp) {
          hitAtFrame = this.frame;
          break;
        }
      }
      if (hitAtFrame !== null) {
        for (let i = 0; i < extra; i++) {
          stepOne();
        }
      }
    } else if (frame !== null && Number.isFinite(frame)) {
      const target = Math.max(0, Math.floor(frame));
      for (let i = 0; i < target; i++) {
        stepOne();
      }
    }

    const renderNow = this.frame * FIXED_DT;
    this._lastRenderTime = renderNow;
    this._render(renderNow);

    const dissolveAges = this.skillFx.effects.filter((e) => e.phase === 'dissolve').map((e) => e.age);
    const chargeAges = this.skillFx.effects.filter((e) => e.phase === 'charge').map((e) => e.age);
    const burstAges = this.skillFx.effects.filter((e) => e.phase === 'burst').map((e) => e.age);
    const impactAges = this.skillFx.effects.filter((e) => e.phase === 'impact').map((e) => e.age);
    const segmentAges = this.skillFx.effects.filter((e) => e.phase === 'segment').map((e) => e.age);
    const streamAges = this.skillFx.effects.filter((e) => e.phase === 'stream').map((e) => e.age);

    this._qaInfo = {
      move,
      p1Id,
      p2Id,
      targetFrame: frame !== null && Number.isFinite(frame) ? Math.max(0, Math.floor(frame)) : null,
      hitAfter: hitAfter !== null && Number.isFinite(hitAfter) ? Math.max(0, Math.floor(hitAfter)) : null,
      gap: qaGap,
      hitAtFrame,
      finalFrame: this.frame,
      p1State: this.p1.state,
      p1StateFrame: this.p1.stateFrame,
      projCount: this.projectiles.length,
      projAge: this.projectiles[0]?.age ?? null,
      projX: this.projectiles[0]?.x ?? null,
      projY: this.projectiles[0]?.y ?? null,
      p2Hp: this.p2.hp,
      hitstopFrames: this.hitstopFrames,
      dissolveAges,
      chargeAges,
      burstAges,
      impactAges,
      segmentAges,
      streamAges,
      p1X: this.p1.x,
      p1Y: this.p1.y,
      // QA 采样用：对手位置/状态/受击框，仅用于核对第二段命中，不参与任何逻辑
      p2State: this.p2.state,
      p2StateFrame: this.p2.stateFrame,
      p2X: this.p2.x,
      p2Y: this.p2.y,
      p2Grounded: this.p2.grounded,
      p2Invuln: this.p2.invulnTimer,
      p2Hurtbox: this.p2.getHurtbox(),
      // QA 采样用：投技抓取进度，仅用于核对被抓帧数与倒地抵扣，不参与任何逻辑
      p2GrabFrame: this.p2.grabFrame,
      p2GrabHold: this.p2.grabHold,
      p2KnockdownFrames: this.p2.knockdownFrames,
      // QA 采样用：火球本体的画面位置（第二段重发追帧用），不参与任何逻辑
      projDraw: this.projectiles[0] ? this.skillFx._drawPos(this.projectiles[0]) : null,
      projHitCooldown: this.projectiles[0]?.hitCooldown ?? null,
      projHitsLeft: this.projectiles[0]?.hitsLeft ?? null,
      projPalm: this.projectiles[0]?._palm ?? null,
      projTailStartAge: this.projectiles[0]?._tailStartAge ?? null,
      projFlyStartAge: this.projectiles[0]?._flyStartAge ?? null,
    };
    return this._qaInfo;
  }

  /**
   * 仅用于 QA 的非攻击状态画面采样：把 p1 放进指定的非攻击状态，逐帧步进到目标 stateFrame 后渲染一帧。
   * 只服务于截图核对（idle/walk/crouch/jump/dash/roll/受击/倒地等），不改变任何正常对局逻辑与数值。
   */
  runQaStateScenario({ state = 'idle', frame = 0, gap = null, p1Id = 'blaze', p2Id = 'vexa' } = {}) {
    this.qaManualMode = true;
    this.qaSkipCutin = true;
    this.stop();

    this.mode = 'training';
    this.teamP1 = [p1Id];
    this.teamP2 = [p2Id];
    this.activeIdxP1 = 0;
    this.activeIdxP2 = 0;
    this.roundsWon = [0, 0];
    this.roundNumber = 1;
    this.matchStats = this._createEmptyMatchStats();

    this.ai.reset();
    this.ai.trainingDummyMode = 'stand';
    this.p1.setCharacter(p1Id, 610, 1);
    const qaGap = gap !== null && Number.isFinite(gap) ? Math.max(0, gap) : null;
    this.p2.setCharacter(p2Id, qaGap !== null ? 610 + qaGap : 1070, -1);

    this.screen = 'fight';
    this.paused = false;
    this.historyMode = 'off';
    this.showHitboxes = false;
    this.autoHealTraining = false;

    this.projectiles = [];
    this.vfx.clear();
    this.skillFx.clear();
    this.cutin.clear();
    this.stage.clearScars();
    this.inputP1.reset();
    this.inputP2.reset();
    this.pressedCodes.clear();

    this.phase = 'fighting';
    this.phaseTimer = 0;
    this.bannerText = '';
    this.bannerTimer = 0;
    this.hitstopFrames = 0;
    this.shakeTime = 0;
    this.trauma = 0;
    this.flashIntensity = 0;
    this.frame = 0;
    this._lastRenderTime = 0;
    this.camX = (WORLD_W - STAGE_W) / 2;
    this.p1.superMeter = 300;
    this.p2.superMeter = 300;

    fitCanvas(this.canvas, this.ctx);
    this.callbacks.onStateSync?.();

    const p1 = this.p1;
    const v = (k, on) => this.inputP1.setVirtual(k, on);
    const target = Math.max(0, Math.floor(frame || 0));

    const stepOne = () => {
      this._step();
      if (!this.paused && !this.cutin.active) {
        if (this.p1.flashRemainMs > 0) this.p1.flashRemainMs = Math.max(0, this.p1.flashRemainMs - FIXED_DT);
        if (this.p2.flashRemainMs > 0) this.p2.flashRemainMs = Math.max(0, this.p2.flashRemainMs - FIXED_DT);
      }
      if (this.trauma > 0) {
        this.trauma = Math.max(0, this.trauma - (FIXED_DT / 1000) * 2.4);
      }
    };

    // walk 区分前进 / 后退（后退走护架步态）
    const matches = () => {
      if (state === 'walkback') return p1.state === 'walk' && p1.vx * p1.facing < 0;
      if (state === 'walk') return p1.state === 'walk' && p1.vx * p1.facing >= 0;
      return p1.state === state;
    };

    let beforeStep = () => {};
    let afterStep = () => {};

    switch (state) {
      case 'walk':
        beforeStep = () => v('right', true);
        break;
      case 'walkback':
        beforeStep = () => v('left', true);
        break;
      case 'crouch':
        beforeStep = () => v('down', true);
        break;
      case 'jumpsquat':
        beforeStep = () => v('up', true);
        break;
      case 'jump':
      case 'landing': {
        let jumped = false;
        beforeStep = () => v('up', !jumped);
        afterStep = () => {
          if (p1.state === 'jump' || p1.state === 'landing') { jumped = true; v('up', false); }
        };
        break;
      }
      case 'dash':
      case 'backdash': {
        const key = state === 'dash' ? 'right' : 'left';
        let n = 0;
        beforeStep = () => {
          // 双击方向：按下 → 回中 → 再按，触发 dashPending
          if (n === 0) v(key, true);
          else if (n === 1) v(key, false);
          else v(key, true);
          n++;
        };
        afterStep = () => {
          if (p1.state === state) v(key, state === 'dash');
        };
        break;
      }
      case 'roll': {
        let n = 0;
        beforeStep = () => { if (n === 0) v('roll', true); n++; };
        afterStep = () => v('roll', false);
        break;
      }
      case 'blockstun':
        p1.state = 'blockstun'; p1.stateFrame = 0; p1.blockstunTimer = 16; p1.vx = 0;
        break;
      case 'guardBreak':
        p1.state = 'guardBreak'; p1.stateFrame = 0; p1.vx = 0;
        p1.hitstunTimer = 20; p1.hitstunTotal = 20; p1.hitMaxAngle = 0.314; p1.hitCrouching = false;
        break;
      case 'hitstun':
        p1.state = 'hitstun'; p1.stateFrame = 0; p1.vx = -3.2;
        p1.hitstunTimer = 14; p1.hitstunTotal = 14; p1.hitMaxAngle = 0.122; p1.hitCrouching = false;
        break;
      case 'launch':
        p1.state = 'launch'; p1.stateFrame = 0;
        p1.y = GROUND_Y - 90; p1.vy = -10; p1.vx = -7.2;
        p1.groundBounceUsed = false; p1.wallBounceUsed = false;
        break;
      case 'knockdown':
        p1.state = 'knockdown'; p1.stateFrame = 0; p1.y = GROUND_Y; p1.vx = 0;
        break;
      case 'wakeup':
        p1.state = 'wakeup'; p1.stateFrame = 0; p1.y = GROUND_Y; p1.vx = 0;
        break;
      case 'ko':
        p1.state = 'ko'; p1.stateFrame = 0; p1.y = GROUND_Y - 110;
        p1.vy = -8; p1.vx = -8; p1.koGroundFrame = 0; p1.hp = 0;
        break;
      case 'victory':
        p1.state = 'victory'; p1.stateFrame = 0; p1.y = GROUND_Y; p1.vx = 0;
        break;
      case 'grabbed':
        // p2 面朝左对 p1 出投技（贴身 60px），p1 进入被抓后逐帧采样
        this.p2.startMove('THROW', this._createFighterHooks());
        break;
      default:
        break;
    }

    let reached = false;
    let entered = false;
    for (let i = 0; i < 600; i++) {
      if (matches() && p1.stateFrame === target) { reached = true; break; }
      if (matches() && p1.stateFrame > target) break;
      if (entered && !matches()) break;
      if (matches()) entered = true;
      beforeStep();
      stepOne();
      afterStep();
    }
    if (matches() && p1.stateFrame === target) reached = true;

    const renderNow = this.frame * FIXED_DT;
    this._lastRenderTime = renderNow;
    this._render(renderNow);

    this._qaInfo = {
      qaKind: 'state',
      state,
      targetFrame: target,
      reached,
      p1Id,
      p2Id,
      p1State: this.p1.state,
      p1StateFrame: this.p1.stateFrame,
      p1X: Math.round(this.p1.x),
      p1Y: Math.round(this.p1.y),
      p2State: this.p2.state,
      p2StateFrame: this.p2.stateFrame,
      p2X: Math.round(this.p2.x),
      p2Hp: this.p2.hp,
      hitstopFrames: this.hitstopFrames,
    };
    return this._qaInfo;
  }

  /** 技能特效播放器的通用上下文：手部坐标标定 + 已烘焙片段 + 通用漫画层 */
  _fxCtx() {
    return { spriteMeta: this.assets?.spriteMeta, baked: this.assets?.bakedVfx, vfx: this.vfx };
  }

  _step() {
    this.frame++;
    if (this.screen !== 'fight' || this.paused) {
      return;
    }

    // 超必杀/KO 三格分镜切屏期间冻结格斗逻辑
    if (this.cutin.active) {
      const stillRunning = this.cutin.update();
      if (this.shakeTime > 0) this.shakeTime--;
      if (!stillRunning && this.phase === 'koCutin') {
        this.phase = 'roundOver';
        this.phaseTimer = 48;
      }
      return;
    }

    if (this.bannerTimer > 0) this.bannerTimer--;
    if (this.flashIntensity > 0) this.flashIntensity *= 0.84;
    if (this.shakeTime > 0) this.shakeTime--;

    this.vfx.update();
    if (this.hitstopFrames > 0) {
      // 要求 6：顿帧期间仍逐帧推进手绘破碎消散，避免卡死在命中第 0 帧
      this.skillFx.tickHitstop();
    } else {
      this.skillFx.update(this.projectiles, this._fxCtx());
    }

    // 丝血高燃加速 BGM
    this.sound.setDangerMode(this.p1.isDanger || this.p2.isDanger);

    // KO 慢动作过渡
    if (this.phase === 'koSlowMo') {
      this.slowMoCounter++;
      this.phaseTimer--;
      if (this.slowMoCounter % 4 === 0) {
        this._updateEntities();
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'koCutin';
        const attacker = this.p1.hp > 0 ? this.p1 : this.p2;
        const defender = attacker === this.p1 ? this.p2 : this.p1;
        this.cutin.trigger({
          mode: 'ko',
          attacker,
          defender,
          titleText: 'KO',
          isPerfect: attacker.hp === attacker.maxHp,
          duration: 92,
        });
        this.sound.playAnnounce('ko');
      }
      this._updateCamera();
      return;
    }

    // 顿帧卡肉 Hitstop：冻结物理但【继续采样输入与搓招缓冲】（遵循 game-feel 黄金规范，确保连段取消零吞键！）
    if (this.hitstopFrames > 0) {
      this._sampleHitstopInput(this.inputP1, this.p1.facing);
      if (this.mode === '1v1_pvp') {
        this._sampleHitstopInput(this.inputP2, this.p2.facing);
      }
      this.hitstopFrames--;
      return;
    }

    if (this.phase === 'intro') {
      this.phaseTimer--;
      if (this.phaseTimer === 46) {
        this.bannerText = '开战';
        this.bannerTimer = 44;
        this.stageSubBanner = '';
        this.bossTauntText = '';
        this.sound.playAnnounce('fight');
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'fighting';
        this.stageSubBanner = '';
        this.bossTauntText = '';
      }
      this._updateCamera();
      return;
    }

    if (this.phase === 'roundOver') {
      this.phaseTimer--;
      if (this.phaseTimer <= 0) {
        this._handleRoundEnd();
      }
      return;
    }

    // 正式战斗阶段
    this.matchStats.roundFrames++;
    if (this.mode !== 'training') {
      this.timerSec = Math.max(0, this.timerSec - 1 / 60);
      if (this.timerSec <= 0) {
        this._handleTimeOver();
        return;
      }
    } else {
      if (this.autoHealTraining) {
        if (this.p2.comboCount === 0 && this.p2.state === 'idle' && this.p2.hp < this.p2.maxHp) {
          this.p2.hp = Math.min(this.p2.maxHp, this.p2.hp + 14);
        }
        if (this.p1.state === 'idle' && this.p1.hp < this.p1.maxHp) {
          this.p1.hp = Math.min(this.p1.maxHp, this.p1.hp + 10);
        }
      }
      if (this.trials.active) {
        if (this.p1.state === 'idle' && this.trials.stepIdx === 0 && this.p1.superMeter < 300) {
          this.p1.superMeter = 300;
        }
        const frameRes = this.trials.onFrame(this.p1, this.p2);
        if (frameRes) this._notifyTrialEvent(frameRes);
      }
    }

    this._updateEntities();
    this._updateCamera();
  }

  _sampleHitstopInput(input, facing) {
    input.sampleFromKeys(this.pressedCodes, this.frame, facing);
    input.resolveAction(this.frame, facing);
    // 顿帧期间冻结角色行动但 frame 仍自增，保活缓冲至顿帧结束首帧以免长顿帧提前过期
    if (input.buffer) {
      input.buffer.expiresAt = Math.max(input.buffer.expiresAt, this.frame + this.hitstopFrames);
    }
  }

  _updateEntities() {
    this.inputP1.sampleFromKeys(this.pressedCodes, this.frame, this.p1.facing);
    if (this.mode === '1v1_pvp') {
      this.inputP2.sampleFromKeys(this.pressedCodes, this.frame, this.p2.facing);
    } else {
      const aiKeys = this.ai.getInput(this.p2, this.p1, this.frame, this.mode === 'training');
      this.inputP2.applySynthetic(aiKeys, this.frame, this.p2.facing);
    }

    const hooks = this._createFighterHooks();
    this.p1.update(this.inputP1, this.p2, this.frame, hooks);
    this.p2.update(this.inputP2, this.p1, this.frame, hooks);

    // 推挤盒防重叠
    this._resolvePushboxes();

    // 飞行道具更新与互抵
    for (const pr of this.projectiles) {
      const wasAlive = pr.alive;
      const vp = pr.skillFxDef ? pr.getVisualPos() : null;
      pr.update();
      if (wasAlive && !pr.alive) {
        this.skillFx.onProjectileEnd(pr, this._fxCtx(), vp);
      }
      if (pr.alive && pr.age % 2 === 0 && pr.element !== 'fire') {
        this.vfx.spawnProjectileTrail(pr);
      }
    }
    this._resolveProjectileClashes();
    this.projectiles = this.projectiles.filter((p) => p.alive);

    // 攻击判定
    this._resolveMeleeHits();
    this._resolveProjectileHits();
  }

  _createFighterHooks() {
    return {
      onMoveStart: (f) => {
        if (this.mode === 'training' && this.trials.active && f.slot === 0 && f.currentMoveKey) {
          this._notifyTrialEvent(this.trials.onMoveCast(f.currentMoveKey));
        }
      },
      onWhiff: (_f, move) => {
        if (!move.isSuper) {
          this.sound.playWhiff(move.damage >= 75 || move.isEx);
        }
      },
      onSkillCast: (f, key, move) => {
        // 技能特效统一由 SkillFxManager 通用播放器接管（数据见 renderer/skillFxDefs.js）
        this.skillFx.onMoveStart(f, key, move, this._fxCtx());
        // SUPER 的实机巨型特效放在 onAttackTick 的 startup 帧触发，避免被三格分镜切屏挡住
        if (!move.isSuper) {
          this.vfx.spawnSkillCast(f, key, move);
        }
      },
      onAttackTick: (f, key, move) => {
        this.skillFx.onMoveFrame(f, key, move, this._fxCtx());
        if (move.isSuper && f.stateFrame === move.startup) {
          this.vfx.spawnSkillCast(f, 'SUPER', move);
          this._addShake(14, 10);
        }
        // 已由 SkillFxManager 接管的招式不再叠加旧绘制源，保证同一招只有一个绘制来源
        if (!this.skillFx.hasDef(f, key) && (move.type === 'special' || move.isSuper || move.isEx) && f.stateFrame >= move.startup && f.stateFrame <= move.startup + move.active && f.stateFrame % 2 === 0) {
          this.vfx.spawnAttackTrail(f, key, move);
        }
      },
      onStep: (f) => {
        const heavy = f.data.id === 'titan';
        this.vfx.spawnDust(f.x - f.facing * 26, GROUND_Y, heavy ? 5 : 3);
        this.sound.playFootstep?.(heavy);
      },
      onJump: (f) => {
        const heavy = f.data.id === 'titan';
        const scale = heavy ? 1.35 : 1.0;
        this.vfx.spawnJumpDust(f.x, GROUND_Y, scale);
        this.sound.playJump?.(heavy);
      },
      onLand: (f) => {
        const heavy = f.data.id === 'titan';
        this.vfx.spawnLandDust(f.x, GROUND_Y, heavy ? 1.35 : 1.0);
        this.sound.playFootstep?.(heavy);
        if (heavy) this._addTrauma(0.06);
      },
      onDashScrape: (f, isBack) => {
        this.sound.playDashScrape?.();
        this.vfx.spawnDashScrape(f.x, GROUND_Y, f.facing, isBack);
      },
      onRoll: (f) => {
        this.sound.playRoll();
        this.vfx.spawnRollTrail(f.x, GROUND_Y, f.facing);
      },
      onRecovery: (f, mode) => {
        this.sound.playRecovery?.();
        this.vfx.spawnRecovery(f.x, GROUND_Y, mode);
        this.vfx.spawnBadge(mode === 'back' ? '后滚受身' : '受身', f.slot === 0 ? 'left' : 'right', '#FFF3BF');
      },
      onThrowTech: (defender, attacker) => {
        const mx = (defender.x + (attacker ? attacker.x : defender.x)) / 2;
        const my = GROUND_Y - 115;
        this.sound.playThrowTech?.();
        this.vfx.spawnThrowTech(mx, my);
        this.vfx.spawnBadge('拆投', defender.slot === 0 ? 'left' : 'right', '#74C0FC');
        this.hitstopFrames = 6;
        this._addTrauma(0.24);
      },
      onThrowCommit: (attacker, defender, res) => {
        const ix = defender.x;
        const iy = defender.y - 125;
        this.sound.playThrow();
        this.sound.playHit(res.ko ? 'ko' : 'heavy', attacker.data.element);
        this.vfx.spawnHit(ix, iy, res.onomatopoeia || '摔!', attacker.data.colors.secondary, true, res.effectType || attacker.data.element, {
          specialHit: true,
          dir: attacker.facing,
        });
        this.hitstopFrames = res.hitstop || 8;
        this._addTrauma(res.ko ? 0.72 : 0.42);
        this._recordHitStats(attacker, res.damage);
        if (!this.firstAttackGiven && this.mode !== 'training') {
          this.firstAttackGiven = true;
          this.vfx.spawnBadge('先手', attacker.slot === 0 ? 'left' : 'right', '#F3F1EC');
          this.sound.playBadge();
        }
        if (res.ko && this.mode !== 'training') {
          this.vfx.triggerImpactFlash(2, 'ko_halftone');
          this._triggerZoom(1.09, ix, iy, 420);
          this._setFlash(0.42);
          this.phase = 'koSlowMo';
          this.phaseTimer = 20;
          this.slowMoCounter = 0;
        } else if (res.ko && this.mode === 'training') {
          defender.hp = 1;
          defender.state = 'launch';
        }
      },
      onGuardCancel: (f) => {
        this.sound.playGuardCancel?.();
        this.vfx.spawnGuardCancel(f.x + f.facing * 26, f.y - 110, f.facing);
        this.vfx.spawnBadge('防反', f.slot === 0 ? 'left' : 'right', '#E7F5FF');
        this.hitstopFrames = 6;
        this._addTrauma(0.32);
        this._setFlash(0.28);
      },
      onTeleport: (f, fromX, fromY, move) => {
        this.sound.playRoll();
        this.vfx.spawnTeleport(fromX, fromY, f.x, f.y, Boolean(move?.isEx));
      },
      onSpawnProjectile: (f, move) => {
        const key = f.currentMoveKey;
        let tip = null;
        if (this.skillFx.hasDef(f, key)) {
          tip = getAttackTipWorld(f, this.assets?.spriteMeta, 'hadoken') || {
            x: f.x + f.facing * 56,
            y: f.y + move.projectile.y,
          };
        }
        const pr = new Projectile(f, move.projectile, move, Boolean(move.isEx), tip);
        pr.moveKey = key;
        this.skillFx.onProjectileSpawn(pr, f, key, this._fxCtx());
        this.projectiles.push(pr);
        this.sound.playProjectile(f.data.element);
      },
      onSuperTrigger: (f, move) => {
        const opp = f === this.p1 ? this.p2 : this.p1;
        this.sound.playSuperFlash();
        this._setFlash(0.55);
        this._addTrauma(0.68);
        // QA 采样时跳过三格分镜切屏（否则格斗逻辑被冻结，无法逐帧取样）
        if (this.qaSkipCutin) return;
        this.cutin.trigger({
          mode: 'super',
          attacker: f,
          defender: opp,
          titleText: f.data.superName,
          duration: 50,
        });
      },
      onGuardBreak: (defender, attacker) => {
        this.sound.playGuardBreak();
        this.vfx.spawnGuardBreak(defender.x, defender.y - 108);
        this.vfx.spawnHit(defender.x, defender.y - 105, '破防!', '#FF6B6B', true, attacker.data.element);
        this.vfx.spawnBadge('破防', attacker.slot === 0 ? 'left' : 'right', '#FF5A3C');
        this._addTrauma(0.76);
      },
      onGroundBounce: (f) => {
        this.vfx.spawnDust(f.x, GROUND_Y, 12);
        this.stage.addGroundScar(f.x, 38);
        this.sound.playHit('heavy', 'earth');
        this._addShake(8, 7);
      },
      onGroundSlam: (f) => {
        this.vfx.spawnDust(f.x, GROUND_Y, 10);
        this.stage.addGroundScar(f.x, 26);
        this._addShake(5, 4);
      },
      onWallBounce: (f) => {
        this.vfx.spawnHit(f.x, f.y - 95, '撞!', '#FFD43B', true, 'earth');
        this.sound.playHit('heavy', 'earth');
        this._addShake(10, 8);
      },
    };
  }

  _resolvePushboxes() {
    if (this.p1.state === 'roll' || this.p2.state === 'roll') return;
    if (this.p1.state === 'knockdown' || this.p2.state === 'knockdown') return;
    // 抓取期间被抓者由抓取者驱动位置，不参与推挤
    if (this.p1.state === 'grabbed' || this.p2.state === 'grabbed') return;
    const b1 = this.p1.getPushbox();
    const b2 = this.p2.getPushbox();
    if (!rectsOverlap(b1, b2)) return;
    const overlapX = Math.min(b1.x + b1.w, b2.x + b2.w) - Math.max(b1.x, b2.x);
    if (overlapX > 0) {
      const shift = overlapX / 2;
      if (this.p1.x <= this.p2.x) {
        this.p1.x -= shift;
        this.p2.x += shift;
      } else {
        this.p1.x += shift;
        this.p2.x -= shift;
      }
    }
  }

  /** 双方近身判定；同帧互相抓中的投技立即触发拆投弹开 */
  _resolveMeleeHits() {
    const h1 = this.p1.getActiveHitbox();
    const h2 = this.p2.getActiveHitbox();
    const bothThrow = this.p1.currentMove?.type === 'throw' && this.p2.currentMove?.type === 'throw';
    if (bothThrow && h1 && h2 && rectsOverlap(h1, this.p2.getHurtbox()) && rectsOverlap(h2, this.p1.getHurtbox())) {
      this.p1.techThrow(this.p2, this._createFighterHooks());
      return;
    }
    this._resolveMeleeHit(this.p1, this.p2, this.inputP2);
    this._resolveMeleeHit(this.p2, this.p1, this.inputP1);
  }

  _resolveMeleeHit(attacker, defender, defInput) {
    const hb = attacker.getActiveHitbox();
    if (!hb) return;
    const hurt = defender.getHurtbox();
    if (!rectsOverlap(hb, hurt)) return;

    const move = attacker.currentMove;
    const res = defender.receiveHit(attacker, move, defInput, this._createFighterHooks());
    if (!res) return;

    attacker.moveHasHit = !res.blocked;
    attacker.moveWasBlocked = res.blocked;

    let ix = (Math.max(hb.x, hurt.x) + Math.min(hb.x + hb.w, hurt.x + hurt.w)) / 2;
    let iy = (Math.max(hb.y, hurt.y) + Math.min(hb.y + hb.h, hurt.y + hurt.h)) / 2;

    // A5：命中/防御火花对齐攻击方真实手脚坐标，横向钳制在对手身躯内
    const tip = getAttackTipWorld(attacker, this.assets?.spriteMeta, move.pose);
    if (tip) {
      const defScale = defender.data.stats.scale;
      const bodyHalfW = 48 * defScale;
      ix = Math.max(defender.x - bodyHalfW, Math.min(defender.x + bodyHalfW, tip.x));
      iy = Math.max(defender.y - 315 * defScale, Math.min(GROUND_Y - 12, tip.y));
      // 炎刃投技贴身抓取时将命中星形压在躯干中段，避免盖住对手头部
      if (attacker.data.id === 'blaze' && move.type === 'throw') {
        iy = Math.max(iy, defender.y - 160 * defScale);
      }
    }

    if (res.blocked) {
      this.sound.playBlock();
      this.vfx.spawnBlock(ix, iy, attacker.facing, move.damage >= 75 || move.isEx || move.isSuper);
      this.hitstopFrames = res.hitstop;
      this._addTrauma(0.10);
      return;
    }

    if (res.armor) {
      this.sound.playBlock();
      this.vfx.spawnArmorAbsorb(ix, iy);
      this.hitstopFrames = res.hitstop;
      return;
    }

    // 投技前 7 帧处于可拆投抓取窗口，伤害/特效/连段在 onThrowCommit（第 8 帧）统一结算
    if (res.throwPending) {
      this.sound.playFootstep?.(false);
      return;
    }

    const heavy = move.damage >= 75 || move.isSuper || move.isEx;
    const heavyVfx = heavy || (attacker.data.id === 'blaze' && attacker.currentMoveKey === 'JHP');
    if (res.punish) {
      this.sound.playPunish?.();
    }
    this.sound.playHit(
      res.ko ? 'ko' : move.isSuper ? 'super' : (res.counter || res.punish) ? 'counter' : heavy ? 'heavy' : 'light',
      attacker.data.element
    );
    this.vfx.spawnHit(
      ix,
      iy,
      move.onomatopoeia,
      attacker.data.colors.secondary,
      heavyVfx || res.counter || res.punish,
      attacker.data.element,
      {
        counter: res.counter,
        punish: res.punish,
        superHit: Boolean(move.isSuper),
        exHit: Boolean(move.isEx),
        specialHit: move.type === 'special' || move.type === 'projectile' || move.type === 'throw',
        dir: attacker.facing,
      }
    );

    this.hitstopFrames = res.hitstop;
    // 大招/必杀/EX 命中在天台地面留存 5 秒淡出元素战痕
    if (move.isSuper || move.isEx || move.type === 'special') {
      this.stage.addElementScar(defender.x, attacker.data.element, move.isSuper ? 1.35 : move.isEx ? 1.15 : 0.95);
    }
    // Stage 1C 轻重震屏分级：轻击零震屏，重击适度，必杀/EX/反击/确反强化，超杀/KO 爆发
    if (move.isSuper || res.ko) {
      this._addTrauma(0.72);
      this._setFlash(0.42);
      this.vfx.triggerImpactFlash(2, res.ko ? 'ko_halftone' : 'bw');
      this._triggerZoom(res.ko ? 1.09 : 1.06, ix, iy, res.ko ? 420 : 240);
    } else if (move.isEx || res.counter || res.punish || move.type === 'special' || move.type === 'throw') {
      this._addTrauma(res.punish ? 0.50 : 0.42);
    } else if (heavy) {
      this._addTrauma(0.24);
    }

    this._recordHitStats(attacker, res.damage);
    if (this.mode === 'training' && this.trials.active && attacker.slot === 0 && attacker.currentMoveKey) {
      this._notifyTrialEvent(this.trials.onHit(attacker.currentMoveKey));
    }

    if (!this.firstAttackGiven && this.mode !== 'training') {
      this.firstAttackGiven = true;
      this.vfx.spawnBadge('先手', attacker.slot === 0 ? 'left' : 'right', '#F3F1EC');
      this.sound.playBadge();
    }
    if (res.punish) {
      this.vfx.spawnBadge('确反', attacker.slot === 0 ? 'left' : 'right', '#FFD43B');
      this.sound.playBadge();
    } else if (res.counter) {
      this.vfx.spawnBadge('反击', attacker.slot === 0 ? 'left' : 'right', '#FF5A3C');
      this.sound.playBadge();
    }
    if (move.type === 'throw') {
      this.sound.playThrow();
    }

    if (res.ko && this.mode !== 'training') {
      this.phase = 'koSlowMo';
      this.phaseTimer = 20;
      this.slowMoCounter = 0;
    } else if (res.ko && this.mode === 'training') {
      defender.hp = 1;
      defender.state = 'launch';
    }
  }

  _resolveProjectileClashes() {
    for (let i = 0; i < this.projectiles.length; i++) {
      for (let j = i + 1; j < this.projectiles.length; j++) {
        const a = this.projectiles[i];
        const b = this.projectiles[j];
        if (!a.alive || !b.alive || a.ownerId === b.ownerId) continue;
        if (rectsOverlap(a.getHitbox(), b.getHitbox())) {
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          a.alive = false;
          b.alive = false;
          let skillClashed = false;
          for (const pr of [a, b]) {
            if (pr.skillFxDef && this.skillFx.onProjectileEnd(pr, this._fxCtx())) {
              skillClashed = true;
            }
          }
          if (!skillClashed) {
            this.vfx.spawnProjectileExplosion(mx, my, a.element, a.isEx || b.isEx, true);
          }
          this.vfx.spawnHit(mx, my, '抵消!', '#74C0FC', true, 'wind');
          this._addShake(8, 6);
          this.sound.playBlock();
        }
      }
    }
  }

  _resolveProjectileHits() {
    for (const pr of this.projectiles) {
      if (!pr.alive || pr.hitCooldown > 0) continue;
      const attacker = pr.ownerId === 0 ? this.p1 : this.p2;
      const defender = pr.ownerId === 0 ? this.p2 : this.p1;
      const defInput = pr.ownerId === 0 ? this.inputP2 : this.inputP1;
      const hb = pr.getHitbox();
      const hurt = defender.getHurtbox();
      if (rectsOverlap(hb, hurt)) {
        const res = defender.receiveHit(attacker, pr.move, defInput, this._createFighterHooks());
        if (!res) continue;
        if (attacker.state === 'attack' && attacker.currentMove === pr.move) {
          if (res.blocked) {
            attacker.moveWasBlocked = true;
          } else {
            attacker.moveHasHit = true;
          }
        }
        pr.hitsLeft--;
        pr.hitCooldown = 9;
        if (pr.hitsLeft <= 0) pr.alive = false;

        const hasFx = Boolean(pr.skillFxDef);
        // 接触点：火球判定框与对手受击框的重叠中心（命中冲击沿攻击方向压在这里）
        const cx = (Math.max(hb.x, hurt.x) + Math.min(hb.x + hb.w, hurt.x + hurt.w)) / 2;
        const cy = (Math.max(hb.y, hurt.y) + Math.min(hb.y + hb.h, hurt.y + hurt.h)) / 2;

        if (res.blocked) {
          this.sound.playBlock();
          this.vfx.spawnBlock(pr.x, pr.y, pr.facing, pr.isEx);
          // 飞行道具防御补 2~3 帧轻顿帧与微震，消除无阻力穿体错觉
          this.hitstopFrames = Math.max(this.hitstopFrames, pr.isEx ? 3 : 2);
          this._addTrauma(0.08);
          if (hasFx) {
            // 贴身防御时同样立即结束爆发图，避免爆发图与防御/消散效果叠成两张大图
            this.skillFx.onProjectileContact(pr, cx, cy, true, this._fxCtx());
          } else if (!pr.alive) {
            this.vfx.spawnProjectileExplosion(pr.x, pr.y, pr.element, pr.isEx, false);
          }
        } else {
          if (!res.armor && !res.guardBreak) {
            this._recordHitStats(attacker, res.damage);
            if (this.mode === 'training' && this.trials.active && attacker.slot === 0 && pr.moveKey) {
              this._notifyTrialEvent(this.trials.onHit(pr.moveKey));
            }
          }
          this.sound.playHit(res.ko ? 'ko' : pr.isEx ? 'heavy' : 'light', pr.element);
          this.vfx.spawnHit(pr.x, pr.y, pr.move.onomatopoeia, pr.core, pr.isEx, pr.element, {
            exHit: pr.isEx,
            specialHit: pr.move.type === 'special' || pr.move.type === 'projectile' || pr.move.type === 'throw',
            dir: pr.facing,
            skipFireBurst: hasFx,
          });
          if (hasFx) {
            // 每一段命中都出手绘冲击序列（EX 第 1 段命中同样有冲击，不再是完整火球停在对手身上）
            this.skillFx.onProjectileContact(pr, cx, cy, false, this._fxCtx());
          } else if (!pr.alive) {
            this.vfx.spawnProjectileExplosion(pr.x, pr.y, pr.element, pr.isEx, false);
          }
          this.hitstopFrames = res.hitstop;
          this._addShake(pr.isEx ? 9 : 4, pr.isEx ? 6 : 3);
          this.stage.addElementScar(defender.x, pr.element, pr.isEx ? 1.15 : 0.9);
          if (res.ko && this.mode !== 'training') {
            this.vfx.triggerImpactFlash(2, 'ko_halftone');
            this._triggerZoom(1.09, cx, cy, 420);
            this._setFlash(0.42);
            this.phase = 'koSlowMo';
            this.phaseTimer = 20;
            this.slowMoCounter = 0;
          }
        }
      }
    }
  }

  _handleTimeOver() {
    const p1Ratio = this.p1.hp / this.p1.maxHp;
    const p2Ratio = this.p2.hp / this.p2.maxHp;
    if (p1Ratio >= p2Ratio) {
      this.p2.hp = 0;
      this.p2.state = 'ko';
      this.p1.state = 'victory';
    } else {
      this.p1.hp = 0;
      this.p1.state = 'ko';
      this.p2.state = 'victory';
    }
    this.bannerText = '时间到';
    this.bannerTimer = 50;
    this.phase = 'roundOver';
    this.phaseTimer = 64;
  }

  _handleRoundEnd() {
    const p1Won = this.p1.hp > 0;
    if (this.mode === '3v3_ai') {
      if (p1Won) {
        this.activeIdxP2++;
        if (this.activeIdxP2 >= this.teamP2.length) {
          this._finishMatch(0);
          return;
        }
      } else {
        this.activeIdxP1++;
        if (this.activeIdxP1 >= this.teamP1.length) {
          this._finishMatch(1);
          return;
        }
      }
      this.roundNumber++;
      this._beginRound(true, TEAM_WIN_HEAL_RATIO);
      return;
    }

    if (p1Won) {
      this.roundsWon[0]++;
      if (this.p1.hp >= this.p1.maxHp) this.perfectRoundsP1++;
    } else {
      this.roundsWon[1]++;
    }

    if (this.roundsWon[0] >= ROUNDS_TO_WIN_1V1) {
      this._finishMatch(0);
    } else if (this.roundsWon[1] >= ROUNDS_TO_WIN_1V1) {
      this._finishMatch(1);
    } else {
      this.roundNumber++;
      this._beginRound(false, 1);
    }
  }

  _createEmptyMatchStats() {
    return {
      bySlot: [
        { maxCombo: 0, totalDamage: 0 },
        { maxCombo: 0, totalDamage: 0 },
      ],
      roundFrames: 0,
    };
  }

  _recordHitStats(attacker, damage) {
    const slotStats = this.matchStats.bySlot[attacker.slot];
    if (!slotStats) return;
    slotStats.totalDamage += damage || 0;
    slotStats.maxCombo = Math.max(slotStats.maxCombo, attacker.comboCount);
  }

  _finishMatch(winnerSlot) {
    this.sound.stopBgm();
    this.sound.playVictoryFanfare?.();
    this.screen = 'result';
    const winner = winnerSlot === 0 ? this.p1 : this.p2;
    const statsSlot = this.mode === '1v1_pvp' ? winnerSlot : 0;
    const slotStats = this.matchStats.bySlot[statsSlot] || { maxCombo: 0, totalDamage: 0 };
    this.callbacks.onMatchEnd?.({
      winnerSlot,
      winnerData: winner.data,
      roundsWon: [...this.roundsWon],
      elapsedSec: Math.max(1, Math.round(this.matchStats.roundFrames / 60)),
      maxCombo: slotStats.maxCombo,
      totalDamage: slotStats.totalDamage,
      statsSlot,
      statsBySlot: this.matchStats.bySlot,
      perfectRounds: this.perfectRoundsP1,
      p1HpRatio: this.p1.maxHp > 0 ? Math.max(0, this.p1.hp / this.p1.maxHp) : 0,
      arcadeStage: this.arcadeStage,
    });
  }

  _setFlash(intensity) {
    const cap = this.reduceFlash ? 0.15 : 1.0;
    this.flashIntensity = Math.max(this.flashIntensity, Math.min(cap, intensity));
  }

  _triggerZoom(zoom, worldX, worldY, durationMs = 240) {
    this.camZoom = Math.max(this.camZoom, zoom);
    this.camZoomFocusX = Math.max(220, Math.min(STAGE_W - 220, worldX - this.camX));
    this.camZoomFocusY = Math.max(180, Math.min(STAGE_H - 120, worldY));
    this.camZoomReturnMs = Math.max(this.camZoomReturnMs, durationMs);
  }

  _addTrauma(amount) {
    const mul = this.shakeLevel === 'off' ? 0 : this.shakeLevel === 'soft' ? 0.45 : 1.0;
    if (mul <= 0) return;
    this.trauma = Math.min(1.0, this.trauma + amount * mul);
  }

  _addShake(frames, power) {
    // 兼容旧调用，统一映射到平滑 Trauma² 相机微震模型
    const norm = Math.min(0.75, (power / 14) * 0.65 + (frames / 24) * 0.2);
    this._addTrauma(norm);
  }

  _updateCamera() {
    const midX = (this.p1.x + this.p2.x) / 2;
    const target = Math.max(0, Math.min(WORLD_W - STAGE_W, midX - STAGE_W / 2));
    this.camX += (target - this.camX) * 0.14;
  }

  _render(time) {
    const ctx = this.ctx;
    const realDt = this._lastRenderTime > 0 ? Math.min(50, time - this._lastRenderTime) : 16.67;
    this._lastRenderTime = time;
    // 按真实时间平滑衰减 Trauma（绝不在 Hitstop 期间卡住停偏，彻底告别随机雪花噪点晃屏）
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - (realDt / 1000) * 2.4);
    }
    // 动态镜头拉近缓出回弹（KO 慢动作保持微放大，结束后平滑归 1.0）
    if (this.camZoom > 1.0005 && this.phase !== 'koSlowMo') {
      const speed = this.camZoomReturnMs > 0 ? realDt / this.camZoomReturnMs : realDt / 240;
      this.camZoom = 1.0 + (this.camZoom - 1.0) * Math.max(0, 1 - speed * 2.2);
      if (this.camZoom <= 1.001) {
        this.camZoom = 1.0;
        this.camZoomReturnMs = 0;
      }
    }

    ctx.setTransform(this.canvas.width / STAGE_W, 0, 0, this.canvas.height / STAGE_H, 0, 0);
    ctx.fillStyle = '#15171C';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.save();

    if (this.camZoom > 1.0005 && !this.cutin.active) {
      ctx.translate(this.camZoomFocusX, this.camZoomFocusY);
      ctx.scale(this.camZoom, this.camZoom);
      ctx.translate(-this.camZoomFocusX, -this.camZoomFocusY);
    }

    if (this.trauma > 0.01 && !this.cutin.active) {
      const mag = this.trauma * this.trauma * 11;
      const sx = (Math.sin(time * 0.047) * 0.65 + Math.sin(time * 0.079) * 0.35) * mag;
      const sy = (Math.cos(time * 0.053) * 0.6 + Math.sin(time * 0.089) * 0.4) * mag * 0.55;
      ctx.translate(sx, sy);
    }

    const isDecider = this.screen === 'fight' && this.mode !== 'training' && (
      this.mode === '3v3_ai'
        ? (this.activeIdxP1 === this.teamP1.length - 1 && this.activeIdxP2 === this.teamP2.length - 1)
        : (this.roundsWon[0] === 1 && this.roundsWon[1] === 1)
    );
    const inDanger = this.screen === 'fight' && (this.p1.isDanger || this.p2.isDanger);
    const letterboxActive = this.screen === 'fight' && this.phase === 'intro' && this.phaseTimer > 46;

    // 决胜局 / 街机最终觉醒 Boss 战自动切入高燃决战曲目
    if (this.screen === 'fight' && this.sound.setBgmTrack) {
      const autoTrack = this.mode === 'training'
        ? 'training'
        : (isDecider || this.arcadeStage?.isBoss ? 'boss' : 'rooftop');
      this.sound.setBgmTrack(autoTrack);
    }

    // 天台高空晚风底噪自动避让：非激战阶段轻柔可闻，开打自动压低
    if (this.sound.setAmbienceLevel) {
      const ambMode = this.screen !== 'fight' || this.phase === 'intro' || this.phase === 'roundOver'
        ? 'quiet'
        : (isDecider ? 'decider' : 'combat');
      this.sound.setAmbienceLevel(ambMode);
    }

    // 1. 舞台背景（1:1 高精港漫涂鸦天台全景 + 动态晚风/霓虹/乌鸦/决胜局暮色）
    this.stage.render(ctx, this.camX, time, this.assets?.patterns, this.flashIntensity, this.assets, {
      isDecider,
      reduceFlash: this.reduceFlash,
    });

    if (this.screen === 'fight' || this.screen === 'result') {
      // 2. 暗幕与港漫集中线（舞台之后、角色之前）
      this.vfx.renderStageBackdrop(ctx, this.assets?.patterns);

      // 3. 角色背后大型场域特效 + Stage 2 地面受光与蓄力后层
      const lights = this.skillFx.getActiveLights(this.projectiles);
      this.vfx.renderWorldBack(ctx, this.camX, time, this.assets);
      this.skillFx.renderGroundLights(ctx, this.camX, lights);
      this.skillFx.renderBack(ctx, this.camX, time, this.assets);

      // 4. A6：遮挡顺序——攻击方后画压在前面，受击/倒地方先画垫在后面（传入 lights + 黄昏环境光融合）
      let first = this.p1;
      let second = this.p2;
      if (this.p1.state === 'attack' && this.p2.state !== 'attack') {
        first = this.p2;
        second = this.p1;
      } else if (this.p2.state === 'attack' && this.p1.state !== 'attack') {
        first = this.p1;
        second = this.p2;
      } else if (HURT_DRAW_STATES.has(this.p2.state) && !HURT_DRAW_STATES.has(this.p1.state)) {
        first = this.p2;
        second = this.p1;
      }
      const ambient = { twilight: this.stage.twilight };
      this.rig.renderFighter(ctx, first, this.camX, time, this.assets, lights, ambient);
      this.rig.renderFighter(ctx, second, this.camX, time, this.assets, lights, ambient);

      // A7：仅非暂停且非分镜时按真实时间扣减受击闪白（严格 ≤ 2 帧，不受 hitstop 影响）
      if (!this.paused && !this.cutin.active) {
        if (this.p1.flashRemainMs > 0) this.p1.flashRemainMs = Math.max(0, this.p1.flashRemainMs - realDt);
        if (this.p2.flashRemainMs > 0) this.p2.flashRemainMs = Math.max(0, this.p2.flashRemainMs - realDt);
      }

      // 5. 飞行道具（炎刃 SP1 由 SkillFxManager 绘制流动帧）
      this.skillFx.hitstopActive = this.hitstopFrames > 0;
      renderProjectiles(ctx, this.projectiles, this.camX, time, this.assets, this.skillFx);

      // 6. 前景世界特效 + Stage 2 蓄力前层/爆发/消散/脱落尾焰
      this.vfx.renderWorld(ctx, this.camX, time, this.assets);
      this.skillFx.renderFront(ctx, this.camX, time, this.assets);

      // 7. 港漫高对比冲击闪帧边框（含 KO 黑白网点闪帧）
      this.vfx.renderScreenOverlay(ctx, this.assets?.patterns);
    }

    ctx.restore();

    if (this.screen === 'fight' || this.screen === 'result') {
      // 7.5 屏幕氛围层：轻柔深紫暗角 + 残血暗红边缘呼吸 + 回合开场 28px 电影黑边（置于 HUD 之下）
      if (!this.cutin.active) {
        this.stage.renderForegroundAtmosphere(ctx, time, {
          inDanger,
          reduceFlash: this.reduceFlash,
          letterboxTarget: letterboxActive ? 1 : 0,
          isDecider,
        });
      }

      // 8. 街机 HUD 与侧边徽章（逻辑坐标系，不随世界镜头抖动）
      if (!this.cutin.active) {
        this.vfx.renderScreenBadges(ctx);
        this.hud.render(ctx, this, this.assets, time);
      }

      // 9. 超必杀 / K.O.! 斜切三格漫画分镜
      if (this.cutin.active) {
        this.cutin.render(ctx, this.assets, time);
      }
    }

    if (typeof document !== 'undefined') {
      document.body.classList.toggle('cutin-active', Boolean(this.cutin.active));
    }

    const touchHero = this.p1.charId;
    const touchSuperReady = this.p1.superMeter >= 200;
    if (touchHero !== this._lastTouchHero || touchSuperReady !== this._lastTouchSuperReady) {
      this._lastTouchHero = touchHero;
      this._lastTouchSuperReady = touchSuperReady;
      this.callbacks.onTouchState?.(touchHero, touchSuperReady);
    }
  }
}
