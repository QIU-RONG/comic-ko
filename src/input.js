import { BUFFER_WINDOW, INPUT_HISTORY_MAX, MOTION_WINDOW } from './constants.js';

export class InputTracker {
  constructor(keymap) {
    this.keymap = keymap;
    this.held = this._emptyState();
    this.prevHeld = this._emptyState();
    this.justPressed = this._emptyState();
    this.virtualHeld = this._emptyState();
    this.dirRing = []; // { dir: 1..9, frame }
    this.historyEntries = []; // { dir, buttons: string[], frame, age }
    this.buffer = null; // { action, expiresAt }
    this.lastDir = 5;
    this.lastTap6Frame = -99;
    this.lastTap4Frame = -99;
    this.dashPending = null; // 'DASH' | 'BACKDASH' | null
  }

  _emptyState() {
    return {
      up: false, down: false, left: false, right: false,
      lp: false, hp: false, lk: false, hk: false,
      sp: false, roll: false, throw: false, super: false, exMod: false,
    };
  }

  reset() {
    this.held = this._emptyState();
    this.prevHeld = this._emptyState();
    this.justPressed = this._emptyState();
    this.virtualHeld = this._emptyState();
    this.dirRing = [];
    this.historyEntries = [];
    this.buffer = null;
    this.lastDir = 5;
    this.lastTap6Frame = -99;
    this.lastTap4Frame = -99;
    this.dashPending = null;
  }

  setVirtual(control, active) {
    if (control in this.virtualHeld) {
      this.virtualHeld[control] = active;
    }
  }

  /** 由全局键位表 + 触屏虚拟键生成当前帧按键状态 */
  sampleFromKeys(pressedCodes, frame, facing) {
    const prev = this.held;
    this.prevHeld = { ...prev };
    const next = this._emptyState();

    for (const action of Object.keys(next)) {
      const codes = this.keymap[action] || [];
      let down = Boolean(this.virtualHeld[action]);
      if (!down) {
        for (const c of codes) {
          if (pressedCodes.has(c)) {
            down = true;
            break;
          }
        }
      }
      next[action] = down;
      this.justPressed[action] = down && !prev[action];
    }
    this.held = next;
    this._updateMotionAndHistory(frame, facing);
  }

  /** 由 AI 虚拟输入帧更新状态 */
  applySynthetic(synthState, frame, facing) {
    const prev = this.held;
    this.prevHeld = { ...prev };
    const next = { ...this._emptyState(), ...synthState };
    for (const k of Object.keys(next)) {
      this.justPressed[k] = next[k] && !prev[k];
    }
    this.held = next;
    this._updateMotionAndHistory(frame, facing);
  }

  getRelativeDir(facing) {
    const up = this.held.up ? 1 : 0;
    const down = this.held.down ? 1 : 0;
    const right = this.held.right ? 1 : 0;
    const left = this.held.left ? 1 : 0;
    const rawX = right - left; // -1 left, +1 right
    const relX = rawX * facing; // +1 forward, -1 back
    const y = up - down; // +1 up, -1 down

    if (y > 0) return relX > 0 ? 9 : relX < 0 ? 7 : 8;
    if (y < 0) return relX > 0 ? 3 : relX < 0 ? 1 : 2;
    return relX > 0 ? 6 : relX < 0 ? 4 : 5;
  }

  _updateMotionAndHistory(frame, facing) {
    const dir = this.getRelativeDir(facing);
    // 检测双击 →→ 前冲 Dash 与 ←← 疾退 Backdash（须经过回中 5）
    if (dir !== this.lastDir) {
      if (dir === 6 && this.lastDir === 5) {
        if (frame - this.lastTap6Frame <= 15) {
          this.dashPending = 'DASH';
          this.lastTap6Frame = -99;
        } else {
          this.lastTap6Frame = frame;
        }
      } else if (dir === 4 && this.lastDir === 5) {
        if (frame - this.lastTap4Frame <= 15) {
          this.dashPending = 'BACKDASH';
          this.lastTap4Frame = -99;
        } else {
          this.lastTap4Frame = frame;
        }
      }
    }
    if (this.dirRing.length === 0 || this.dirRing[this.dirRing.length - 1].dir !== dir) {
      this.dirRing.push({ dir, frame });
      if (this.dirRing.length > 36) this.dirRing.shift();
    }

    const pressedBtns = [];
    if (this.justPressed.lp) pressedBtns.push('LP');
    if (this.justPressed.hp) pressedBtns.push('HP');
    if (this.justPressed.lk) pressedBtns.push('LK');
    if (this.justPressed.hk) pressedBtns.push('HK');
    if (this.justPressed.sp) pressedBtns.push('SP');
    if (this.justPressed.super) pressedBtns.push('SU');
    if (this.justPressed.roll) pressedBtns.push('RL');
    if (this.justPressed.throw) pressedBtns.push('TH');

    if (dir !== this.lastDir || pressedBtns.length > 0) {
      this.historyEntries.unshift({
        dir,
        absDir: this.getRelativeDir(1),
        buttons: pressedBtns,
        frame,
        age: 0,
      });
      if (this.historyEntries.length > INPUT_HISTORY_MAX) {
        this.historyEntries.length = INPUT_HISTORY_MAX;
      }
      this.lastDir = dir;
    }

    for (const item of this.historyEntries) {
      item.age = frame - item.frame;
    }
  }

  _matchSeq(pattern, frame, windowFrames) {
    let pIdx = pattern.length - 1;
    for (let i = this.dirRing.length - 1; i >= 0; i--) {
      const entry = this.dirRing[i];
      if (frame - entry.frame > windowFrames) break;
      const expected = pattern[pIdx];
      if (expected.includes(entry.dir)) {
        pIdx--;
        if (pIdx < 0) return true;
      }
    }
    return false;
  }

  /** 解析当前帧的最高优先级攻击/技能意图（含 12 帧搓招缓冲与一键必杀） */
  resolveAction(frame, facing) {
    const jp = this.justPressed;
    const h = this.held;
    const wantEx = h.exMod || (jp.sp && (h.hp || jp.hp)) || (h.sp && jp.hp);

    // U+I 同时按或直接按 Y 触发超必杀
    if (jp.super || (jp.lp && h.hp) || (jp.hp && h.lp)) {
      return this._pushBuffer('SUPER', frame);
    }

    const attackPunch = jp.lp || jp.hp;
    const attackKick = jp.lk || jp.hk;

    if (attackPunch && this._matchSeq([[2], [3], [6], [2], [3], [6]], frame, MOTION_WINDOW * 2.5)) {
      return this._pushBuffer('SUPER', frame);
    }

    if (jp.throw) return this._pushBuffer('THROW', frame);
    if (jp.roll) return this._pushBuffer('ROLL', frame);

    // 搓招必杀（升龙 623 优先于 236）
    if ((attackPunch || attackKick) && this._matchSeq([[6], [2], [3]], frame, MOTION_WINDOW + 3)) {
      return this._pushBuffer(((jp.hp || jp.hk) && wantEx) ? 'SP2_EX' : 'SP2', frame);
    }
    if (attackPunch && this._matchSeq([[2], [3], [6]], frame, MOTION_WINDOW)) {
      return this._pushBuffer(jp.hp && wantEx ? 'SP1_EX' : 'SP1', frame);
    }
    if ((attackPunch || attackKick) && this._matchSeq([[2], [1], [4]], frame, MOTION_WINDOW)) {
      return this._pushBuffer((jp.hp || jp.hk) && wantEx ? 'SP3_EX' : 'SP3', frame);
    }

    // 一键必杀 SP
    if (jp.sp) {
      const rel = this.getRelativeDir(facing);
      if (rel === 6 || rel === 9) return this._pushBuffer(wantEx ? 'SP2_EX' : 'SP2', frame);
      if (rel === 4 || rel === 1 || rel === 2) return this._pushBuffer(wantEx ? 'SP3_EX' : 'SP3', frame);
      return this._pushBuffer(wantEx ? 'SP1_EX' : 'SP1', frame);
    }

    // 普通技
    const crouching = h.down;
    if (jp.hp) return this._pushBuffer('HP', frame);
    if (jp.hk) return this._pushBuffer(crouching ? '2HK' : 'HK', frame);
    if (jp.lp) return this._pushBuffer(crouching ? '2LP' : 'LP', frame);
    if (jp.lk) return this._pushBuffer('LK', frame);

    if (this.buffer && frame <= this.buffer.expiresAt) {
      return this.buffer.action;
    }
    this.buffer = null;
    return null;
  }

  _pushBuffer(action, frame) {
    this.buffer = { action, expiresAt: frame + BUFFER_WINDOW };
    return action;
  }

  consumeBuffer() {
    this.buffer = null;
  }

  consumeDash() {
    const d = this.dashPending;
    this.dashPending = null;
    return d;
  }
}
