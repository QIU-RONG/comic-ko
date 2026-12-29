export const STAGE_W = 1280;
export const STAGE_H = 720;
export const WORLD_W = 1680;
export const WORLD_MARGIN = 68;
export const GROUND_Y = 612;

export const GRAVITY = 1.05;
export const FIXED_DT = 1000 / 60;
export const MAX_DELTA = 100;

export const ROUND_TIME_SECONDS = 99;
export const ROUNDS_TO_WIN_1V1 = 2;
export const TEAM_WIN_HEAL_RATIO = 0.2;

export const INPUT_HISTORY_MAX = 14;
export const MOTION_WINDOW = 12;
export const BUFFER_WINDOW = 6;
export const GUARD_MAX = 100;
export const GUARD_BREAK_STUN = 48;
export const SUPER_MAX = 300;
export const EX_COST = 100;
export const SUPER_COST = 200;
export const DANGER_RATIO = 0.25;

export const KEYS_P1 = {
  up: ['KeyW'],
  down: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  lp: ['KeyU'],
  hp: ['KeyI'],
  lk: ['KeyJ'],
  hk: ['KeyK'],
  sp: ['KeyO'],
  roll: ['KeyL'],
  throw: ['KeyH'],
  super: ['KeyY'],
  exMod: ['ShiftLeft'],
};

export const KEYS_P2 = {
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  lp: ['Numpad4', 'BracketLeft'],
  hp: ['Numpad5', 'BracketRight'],
  lk: ['Numpad1', 'Semicolon'],
  hk: ['Numpad2', 'Quote'],
  sp: ['Numpad6', 'Backslash'],
  roll: ['Numpad3', 'Slash'],
  throw: ['Numpad0', 'Period'],
  super: ['Numpad9', 'Enter'],
  exMod: ['ShiftRight'],
};

export const PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'F1', 'F2',
]);
