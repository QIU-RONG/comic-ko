/**
 * 角色位图手工调参表（与自动生成的 spriteMeta.js 彻底分离，重跑切图永不覆盖）
 * - hurt.flip: 是否水平镜像（确保 facing=1 被击飞时头向左远离对手、脚向右）
 * - hurt.downRot: 倒地时背部贴地的旋转弧度（Canvas 顺时针为正，负值逆时针压低头部）
 * - hurt.downY: 倒地时相对地面 fighter.y 的竖直偏移（像素）
 * - tips: 各攻击姿势手/脚打击点像素坐标（已像素标定并目视校验）
 */
export const SPRITE_TUNING = {
  blaze: {
    hurt: { flip: true, downRot: -0.66, downY: -68 },
    tips: {
      punch: [390, 105],
      kick: [447, 81],
      sweep: [395, 310],
      hadoken: [368, 174],
      hadoken_0: [116, 158],
      hadoken_charge: [134, 146],
      hadoken_push: [330, 166],
      hadoken_1: [368, 174],
      block: [242, 102],
      shoryuken: [240, 25],
      shoryuken_0: [129, 169],
      shoryuken_1: [207, 52],
      dash_0: [115, 190],
      dash_1: [362, 130],
      dash_2: [269, 146],
      lp_1: [399, 109],
      hp_0: [98, 158],
      hp_1: [463, 113],
      lk_1: [371, 317],
      hk_1: [441, 113],
      crouch_lp_1: [369, 110],
      sweep_1: [484, 228],
      jhp_1: [382, 344],
      throw_0: [399, 113],
      throw_1: [349, 114],
      throw_4: [431, 199],
      super: [504, 115],
      super_0: [89, 162],
      super_1: [346, 116],
      super_2: [273, 140],
    },
  },
  vexa: {
    hurt: { flip: false, downRot: -0.50, downY: -64 },
    tips: {
      punch: [387, 105],
      kick: [488, 41],
      sweep: [500, 369],
      hadoken: [398, 112],
      hadoken_0: [229, 148],
      hadoken_charge: [241, 195],
      hadoken_push: [385, 108],
      hadoken_1: [407, 101],
      shoryuken: [437, 49],
      shoryuken_0: [219, 139],
      shoryuken_1: [471, 74],
      dash_0: [351, 89],
      dash_1: [486, 137],
      dash_2: [422, 120],
      lp_1: [485, 96],
      hp_0: [329, 200],
      hp_1: [547, 239],
      lk_1: [462, 346],
      hk_1: [590, 77],
      crouch_lp_1: [371, 89],
      sweep_1: [529, 277],
      jhp_1: [363, 383],
      throw_0: [520, 114],
      throw_1: [403, 122],
      throw_4: [499, 322],
      super: [484, 105],
      super_0: [322, 94],
      super_1: [497, 142],
      super_2: [423, 122],
    },
  },
  titan: {
    hurt: { flip: true, downRot: -0.68, downY: -86 },
    tips: {
      punch: [508, 119],
      kick: [489, 165],
      sweep: [525, 341],
      hadoken: [228, 376],
      hadoken_0: [130, 42],
      hadoken_charge: [140, 38],
      hadoken_push: [458, 312],
      hadoken_1: [312, 412],
      shoryuken: [270, 25],
      shoryuken_0: [115, 195],
      shoryuken_1: [91, 28],
      dash_0: [275, 165],
      dash_1: [410, 158],
      lp_1: [472, 118],
      hp_1: [490, 126],
      lk_1: [408, 322],
      hk_1: [478, 172],
      crouch_lp_1: [440, 127],
      sweep_1: [508, 326],
      jhp_1: [350, 290],
      throw_1: [332, 140],
      throw_4: [438, 336],
      super: [461, 159],
      super_0: [64, 158],
      super_1: [415, 118],
    },
  },
  kage: {
    hurt: { flip: true, downRot: -0.66, downY: -72 },
    tips: {
      punch: [531, 120],
      kick: [546, 89],
      sweep: [542, 333],
      hadoken: [518, 95],
      hadoken_0: [395, 240],
      hadoken_charge: [386, 250],
      hadoken_push: [464, 92],
      hadoken_1: [518, 84],
      shoryuken: [384, 29],
      shoryuken_0: [395, 165],
      shoryuken_1: [448, 34],
      dash_0: [410, 176],
      dash_1: [584, 112],
      dash_2: [430, 160],
      lp_1: [550, 104],
      hp_1: [574, 109],
      lk_1: [460, 403],
      hk_1: [534, 54],
      crouch_lp_1: [534, 126],
      sweep_1: [552, 282],
      jhp_1: [510, 333],
      throw_0: [506, 103],
      throw_1: [450, 120],
      throw_4: [424, 155],
      super: [596, 91],
      super_0: [340, 240],
      super_1: [460, 76],
      super_2: [348, 102],
    },
  },
};

export function poseToSpriteKey(pose) {
  if (pose === 'block') return 'block';
  if (pose === 'shoryuken') return 'shoryuken';
  if (pose === 'hadoken') return 'hadoken';
  if (pose === 'super' || pose === 'dashStrike') return 'super';
  if (pose === 'sweep') return 'sweep';
  if (pose === 'lk' || pose === 'hk' || pose === 'jumpKick') return 'kick';
  return 'punch';
}

export function tipToWorld(fighter, frameMeta, tip, baseScale, opts = {}) {
  const sx = opts.sx ?? 1;
  const sy = opts.sy ?? 1;
  // 与 Canvas scale(facing * baseScale * sx, baseScale * sy) -> translate(0, -ay*0.45) -> rotate(rot) -> translate(0, ay*0.45) 严格等价
  let px = tip[0] - frameMeta.ax;
  let py = tip[1] - frameMeta.ay;

  if (opts.rot) {
    const pivotY = -frameMeta.ay * 0.45;
    const c = Math.cos(opts.rot);
    const s = Math.sin(opts.rot);
    const ry = py - pivotY;
    const npx = px * c - ry * s;
    const npy = px * s + ry * c + pivotY;
    px = npx;
    py = npy;
  }

  const lx = px * baseScale * sx;
  const ly = py * baseScale * sy;

  return {
    x: fighter.x + fighter.facing * lx,
    y: fighter.y + ly,
    lx,
    ly,
  };
}

export function getAttackTipWorld(fighter, spriteMeta, poseOverride = null, motionOpts = null) {
  const cid = fighter.charId || fighter.data?.id;
  const pose = poseOverride || fighter.currentMove?.pose || 'punch';
  const spriteKey = SPRITE_TUNING[cid]?.tips?.[pose]
    ? pose
    : (pose === 'throw' && SPRITE_TUNING[cid]?.tips?.throw_1 ? 'throw_1' : poseToSpriteKey(pose));
  const tip = SPRITE_TUNING[cid]?.tips?.[spriteKey];
  const charMeta = spriteMeta?.fighters?.[cid];
  const fm = charMeta?.frames?.[spriteKey];
  if (!tip || !charMeta || !fm) return null;

  const baseScale = (322 * fighter.data.stats.scale) / (charMeta.idleH || 490);
  const sx = motionOpts?.sx ?? 1.0;
  const sy = motionOpts?.sy ?? (pose === 'crouchLp' ? 0.86 : 1.0);
  const rot = motionOpts?.rot ?? (pose === 'jumpKick' ? 0.14 : 0);
  return {
    ...tipToWorld(fighter, fm, tip, baseScale, { sx, sy, rot }),
    spriteKey,
  };
}
