import { ROSTER, ROSTER_ORDER } from './roster.js';

export const DIFFICULTY_ORDER = Object.freeze(['easy', 'normal', 'hard', 'master']);

export const DIFFICULTY_LABELS = Object.freeze({
  easy: '简单',
  normal: '普通',
  hard: '困难',
  master: '宗师',
});

export const ARCADE_RIVAL_MAP = Object.freeze({
  blaze: 'kage',
  kage: 'blaze',
  vexa: 'titan',
  titan: 'vexa',
});

export const ARCADE_BOSS_TAUNTS = Object.freeze({
  blaze: '苍炎觉醒！敢接我这一拳再谈胜负！',
  vexa: '绯樱疾风已达极境，你跟得上吗？',
  titan: '钢甲降临！这片天台，寸步不让！',
  kage: '血月当空，你的影子已归我所有。',
});

const STAGE_ZH = ['', '第一关', '第二关', '第三关', '最终战'];

function shuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function stepDifficulty(baseDifficulty, delta) {
  const idx = DIFFICULTY_ORDER.indexOf(baseDifficulty);
  const safeIdx = idx === -1 ? 1 : idx;
  const nextIdx = Math.max(0, Math.min(DIFFICULTY_ORDER.length - 1, safeIdx + delta));
  return DIFFICULTY_ORDER[nextIdx];
}

export function buildArcadeLadder(heroId, baseDifficulty = 'normal') {
  const safeHero = ROSTER[heroId] ? heroId : 'blaze';
  const heroName = ROSTER[safeHero].name;
  const others = shuffle(ROSTER_ORDER.filter((id) => id !== safeHero));
  const rivalId = ARCADE_RIVAL_MAP[safeHero] || others[0] || 'kage';
  const rivalName = ROSTER[rivalId]?.name || '宿敌';

  const stages = [0, 1, 2].map((i) => {
    const oppId = others[i] || ROSTER_ORDER[(i + 1) % ROSTER_ORDER.length];
    const oppName = ROSTER[oppId]?.name || oppId;
    return {
      stageIndex: i + 1,
      totalStages: 4,
      opponentId: oppId,
      difficulty: stepDifficulty(baseDifficulty, i - 1),
      isBoss: false,
      useAltPalette: false,
      stageBanner: `${STAGE_ZH[i + 1]} · ${heroName} vs ${oppName}`,
      bossTaunt: '',
    };
  });

  stages.push({
    stageIndex: 4,
    totalStages: 4,
    opponentId: rivalId,
    difficulty: 'master',
    isBoss: true,
    useAltPalette: true,
    bossHpMult: 1.15,
    bossStartMeter: 200,
    stageBanner: `最终战 · 觉醒${rivalName}`,
    bossTaunt: ARCADE_BOSS_TAUNTS[rivalId] || '终极对决，就此开始！',
  });

  return stages;
}

export function computeArcadeGrade({
  continuesUsed = 0,
  perfectRounds = 0,
  avgHpRatio = 0,
  maxCombo = 0,
} = {}) {
  const cont = Math.max(0, Math.floor(continuesUsed));
  const perf = Math.max(0, Math.floor(perfectRounds));
  const hpRatio = Math.max(0, Math.min(1, Number(avgHpRatio) || 0));
  const combo = Math.max(0, Math.floor(maxCombo));

  const baseScore = 10000;
  const hpBonus = Math.round(hpRatio * 3000);
  const perfectBonus = perf * 1500;
  const comboBonus = combo * 220;
  const continuePenalty = cont * 2500;
  const score = Math.max(1000, baseScore + hpBonus + perfectBonus + comboBonus - continuePenalty);

  let grade = 'C';
  if (cont === 0 && (perf >= 2 || (hpRatio >= 0.65 && combo >= 4))) {
    grade = 'S';
  } else if (cont === 0) {
    grade = 'A';
  } else if (cont <= 2) {
    grade = 'B';
  }

  return {
    grade,
    score,
    breakdown: { baseScore, hpBonus, perfectBonus, comboBonus, continuePenalty },
  };
}
