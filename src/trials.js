export const COMBO_TRIALS = Object.freeze({
  blaze: Object.freeze([
    {
      id: 'blaze_1',
      heroId: 'blaze',
      level: 1,
      title: '基础目押确认',
      startP1X: 660,
      startP2X: 800,
      steps: [
        { move: 'LP', label: '刺拳', keyHint: 'U', kind: 'hit' },
        { move: 'HP', label: '重直拳', keyHint: 'I', kind: 'hit' },
      ],
    },
    {
      id: 'blaze_2',
      heroId: 'blaze',
      level: 2,
      title: '下盘确认接波动',
      startP1X: 660,
      startP2X: 795,
      steps: [
        { move: '2LP', label: '蹲轻拳', keyHint: 'S+U', kind: 'hit' },
        { move: 'HP', label: '重直拳', keyHint: 'I', kind: 'hit' },
        { move: 'SP1', label: '烈焰波动弹', keyHint: 'O', kind: 'hit' },
      ],
    },
    {
      id: 'blaze_3',
      heroId: 'blaze',
      level: 3,
      title: '炎肘弹壁追击',
      startP1X: 1310,
      startP2X: 1560,
      steps: [
        { move: 'JHP', label: '飞跃重拳', keyHint: '跳中 I', kind: 'hit' },
        { move: 'HP', label: '重直拳', keyHint: 'I', kind: 'hit' },
        { move: 'SP3_EX', label: 'EX 流星爆炎击', keyHint: 'Shift+S+O', kind: 'hit' },
        { move: 'SP2', label: '炽炎升龙拳', keyHint: 'D+O', kind: 'hit' },
      ],
    },
    {
      id: 'blaze_4',
      heroId: 'blaze',
      level: 4,
      title: '终极崩天超杀连段',
      startP1X: 660,
      startP2X: 795,
      steps: [
        { move: 'LP', label: '刺拳', keyHint: 'U', kind: 'hit' },
        { move: 'HP', label: '重直拳', keyHint: 'I', kind: 'hit' },
        { move: 'SP1', label: '烈焰波动弹', keyHint: 'O', kind: 'hit' },
        { move: 'SUPER', label: '烈焰崩天拳', keyHint: 'Y', kind: 'hit' },
      ],
    },
  ]),

  vexa: Object.freeze([
    {
      id: 'vexa_1',
      heroId: 'vexa',
      level: 1,
      title: '疾步连踢确认',
      startP1X: 660,
      startP2X: 795,
      steps: [
        { move: 'LK', label: '疾步踢', keyHint: 'J', kind: 'hit' },
        { move: 'HK', label: '凌空燕踢', keyHint: 'K', kind: 'hit' },
      ],
    },
    {
      id: 'vexa_2',
      heroId: 'vexa',
      level: 2,
      title: '虎爪接残影突进',
      startP1X: 660,
      startP2X: 790,
      steps: [
        { move: 'LP', label: '快掌', keyHint: 'U', kind: 'hit' },
        { move: 'HP', label: '虎爪连击', keyHint: 'I', kind: 'hit' },
        { move: 'SP3', label: '残影突进掌', keyHint: 'S+O', kind: 'hit' },
      ],
    },
    {
      id: 'vexa_3',
      heroId: 'vexa',
      level: 3,
      title: '惊雷弹壁旋风追击',
      startP1X: 1240,
      startP2X: 1560,
      steps: [
        { move: 'JHP', label: '飞燕踹', keyHint: '跳中 I', kind: 'hit' },
        { move: 'HP', label: '虎爪连击', keyHint: 'I', kind: 'hit' },
        { move: 'SP3_EX', label: 'EX 惊雷瞬步掌', keyHint: 'Shift+S+O', kind: 'hit' },
        { move: 'SP2', label: '旋风升空腿', keyHint: 'D+O', kind: 'hit' },
      ],
    },
    {
      id: 'vexa_4',
      heroId: 'vexa',
      level: 4,
      title: '苍龙裂空终极连段',
      startP1X: 660,
      startP2X: 790,
      steps: [
        { move: '2LP', label: '下盘快掌', keyHint: 'S+U', kind: 'hit' },
        { move: 'HP', label: '虎爪连击', keyHint: 'I', kind: 'hit' },
        { move: 'SP1', label: '疾风月牙刃', keyHint: 'O', kind: 'hit' },
        { move: 'SUPER', label: '苍龙裂空掌', keyHint: 'Y', kind: 'hit' },
      ],
    },
  ]),

  titan: Object.freeze([
    {
      id: 'titan_1',
      heroId: 'titan',
      level: 1,
      title: '重装刺摆连击',
      startP1X: 650,
      startP2X: 800,
      steps: [
        { move: 'LP', label: '重装刺拳', keyHint: 'U', kind: 'hit' },
        { move: 'HP', label: '铁甲摆拳', keyHint: 'I', kind: 'hit' },
      ],
    },
    {
      id: 'titan_2',
      heroId: 'titan',
      level: 2,
      title: '下盘铁槌碎地波',
      startP1X: 650,
      startP2X: 795,
      steps: [
        { move: '2LP', label: '蹲铁槌', keyHint: 'S+U', kind: 'hit' },
        { move: 'HP', label: '铁甲摆拳', keyHint: 'I', kind: 'hit' },
        { move: 'SP1', label: '碎地冲击波', keyHint: 'O', kind: 'hit' },
      ],
    },
    {
      id: 'titan_3',
      heroId: 'titan',
      level: 3,
      title: '战车弹壁擎天重锤',
      startP1X: 1170,
      startP2X: 1365,
      steps: [
        { move: 'HP', label: '铁甲摆拳', keyHint: 'I', kind: 'hit' },
        { move: 'SP3_EX', label: 'EX 战车贯山撞', keyHint: 'Shift+S+O', kind: 'hit' },
        { move: 'SP2', label: '擎天重锤拳', keyHint: 'D+O', kind: 'hit' },
      ],
    },
    {
      id: 'titan_4',
      heroId: 'titan',
      level: 4,
      title: '山岳碎地终极连段',
      startP1X: 1450,
      startP2X: 1580,
      steps: [
        { move: 'LK', label: '重靴蹬击', keyHint: 'J', kind: 'hit' },
        { move: 'HK', label: '山岳裂踢', keyHint: 'K', kind: 'hit' },
        { move: 'SP2', label: '擎天重锤拳', keyHint: 'D+O', kind: 'hit' },
        { move: 'SUPER', label: '山岳碎地轰', keyHint: 'Y', kind: 'hit' },
      ],
    },
  ]),

  kage: Object.freeze([
    {
      id: 'kage_1',
      heroId: 'kage',
      level: 1,
      title: '影刺裂爪确认',
      startP1X: 660,
      startP2X: 795,
      steps: [
        { move: 'LP', label: '影刺', keyHint: 'U', kind: 'hit' },
        { move: 'HP', label: '紫炎裂爪', keyHint: 'I', kind: 'hit' },
      ],
    },
    {
      id: 'kage_2',
      heroId: 'kage',
      level: 2,
      title: '暗影扫刺蚀波取消',
      startP1X: 660,
      startP2X: 795,
      steps: [
        { move: '2LP', label: '暗影扫刺', keyHint: 'S+U', kind: 'hit' },
        { move: 'HP', label: '紫炎裂爪', keyHint: 'I', kind: 'hit' },
        { move: 'SP1', label: '暗影蚀波', keyHint: 'O', kind: 'hit' },
      ],
    },
    {
      id: 'kage_3',
      heroId: 'kage',
      level: 3,
      title: '鸦影绕背奇袭连段',
      startP1X: 620,
      startP2X: 880,
      steps: [
        { move: 'SP3', label: '鸦影瞬移', keyHint: 'S+O', kind: 'cast' },
        { move: 'LP', label: '影刺', keyHint: 'U', kind: 'hit' },
        { move: 'HP', label: '紫炎裂爪', keyHint: 'I', kind: 'hit' },
        { move: 'SP2', label: '紫雷裂爪', keyHint: 'D+O', kind: 'hit' },
      ],
    },
    {
      id: 'kage_4',
      heroId: 'kage',
      level: 4,
      title: '暗影蚀月终极连段',
      startP1X: 660,
      startP2X: 795,
      steps: [
        { move: 'LP', label: '影刺', keyHint: 'U', kind: 'hit' },
        { move: 'HP', label: '紫炎裂爪', keyHint: 'I', kind: 'hit' },
        { move: 'SP1', label: '暗影蚀波', keyHint: 'O', kind: 'hit' },
        { move: 'SUPER', label: '暗影蚀月破', keyHint: 'Y', kind: 'hit' },
      ],
    },
  ]),
});

export function getHeroTrials(heroId) {
  return COMBO_TRIALS[heroId] || COMBO_TRIALS.blaze;
}

export class ComboTrialTracker {
  constructor() {
    this.active = false;
    this.heroId = 'blaze';
    this.trialIdx = 0;
    this.stepIdx = 0;
    this.cleared = false;
    this.clearTimer = 0;
    this.castGraceTimer = 0;
  }

  start(heroId, trialIdx = 0) {
    const list = getHeroTrials(heroId);
    this.active = true;
    this.heroId = COMBO_TRIALS[heroId] ? heroId : 'blaze';
    this.trialIdx = Math.max(0, Math.min(list.length - 1, trialIdx));
    this.resetProgress();
    return this.getCurrentTrial();
  }

  stop() {
    this.active = false;
    this.resetProgress();
  }

  resetProgress() {
    this.stepIdx = 0;
    this.cleared = false;
    this.clearTimer = 0;
    this.castGraceTimer = 0;
  }

  getCurrentTrial() {
    if (!this.active) return null;
    const list = getHeroTrials(this.heroId);
    return list[this.trialIdx] || list[0];
  }

  onMoveCast(moveKey) {
    if (!this.active || this.cleared) return null;
    const trial = this.getCurrentTrial();
    if (!trial) return null;
    const expected = trial.steps[this.stepIdx];
    if (!expected || expected.kind !== 'cast' || expected.move !== moveKey) return null;
    this.stepIdx++;
    this.castGraceTimer = 42;
    const completed = this.stepIdx >= trial.steps.length;
    if (completed) {
      this.cleared = true;
      this.clearTimer = 96;
    }
    return { advanced: true, completed, trial, stepIdx: this.stepIdx };
  }

  onHit(moveKey) {
    if (!this.active || this.cleared) return null;
    const trial = this.getCurrentTrial();
    if (!trial) return null;
    const expected = trial.steps[this.stepIdx];
    if (!expected || expected.kind === 'cast' || expected.move !== moveKey) return null;
    this.stepIdx++;
    this.castGraceTimer = 0;
    const completed = this.stepIdx >= trial.steps.length;
    if (completed) {
      this.cleared = true;
      this.clearTimer = 96;
    }
    return { advanced: true, completed, trial, stepIdx: this.stepIdx };
  }

  onFrame(p1, p2) {
    if (!this.active) return null;
    if (this.cleared) {
      if (this.clearTimer > 0) this.clearTimer--;
      return null;
    }
    if (this.stepIdx <= 0) return null;
    if (this.castGraceTimer > 0) {
      this.castGraceTimer--;
      return null;
    }
    const comboAlive =
      (p1?.comboCount || 0) > 0 ||
      p2?.state === 'hitstun' ||
      p2?.state === 'launch' ||
      p2?.state === 'grabbed';
    if (!comboAlive) {
      this.stepIdx = 0;
      return { dropped: true };
    }
    return null;
  }

  getSnapshot() {
    const trial = this.getCurrentTrial();
    const list = getHeroTrials(this.heroId);
    return {
      active: this.active,
      heroId: this.heroId,
      trialIdx: this.trialIdx,
      totalTrials: list.length,
      stepIdx: this.stepIdx,
      cleared: this.cleared,
      trial,
    };
  }
}
