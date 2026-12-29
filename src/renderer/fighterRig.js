import { getAttackTipWorld, SPRITE_TUNING } from '../spriteTuning.js';
import { getAltFighterSprites } from '../assets.js';
import { drawSprite } from './spriteDraw.js';

/**
 * 《COMIC KO》高精港漫位图关键帧渲染器
 * 负责多帧序列轮播、三段式动作动力学、破风弧线与局部受光合成。
 */
export class FighterRenderer {
  constructor() {
    this._lightCanvas = null;
    this._lightCtx = null;
  }

  renderFighter(ctx, fighter, camX, time, assetsOrAtlases, lights = null, ambient = null) {
    const assets = assetsOrAtlases && assetsOrAtlases.sprites ? assetsOrAtlases : {};
    let charSprites = assets.sprites?.[fighter.data.id];
    if (fighter.useAltPalette && fighter.data.altPalette?.recolor) {
      charSprites = getAltFighterSprites(assets, fighter.data.id, fighter.data.altPalette.recolor) || charSprites;
    }
    const charMeta = assets.spriteMeta?.fighters?.[fighter.data.id];
    if (!charSprites || !charMeta) return;
    this._renderBitmapFighter(ctx, fighter, camX, time, charSprites, charMeta, assets.vfxSprites || {}, lights, ambient);
  }

  /**
   * 支持真正的多帧序列 PNG（如 idle_0..3 / walk_0..3 / punch_0..2）自动轮播，
   * 尚未补多帧时自动无缝回退到单帧 + 三段式动作动力学引擎。
   */
  _pickSequenceKey(charSprites, baseKey, index = 0) {
    let count = 0;
    while (charSprites[`${baseKey}_${count}`]) count++;
    if (count > 0) {
      return `${baseKey}_${Math.abs(index) % count}`;
    }
    return baseKey;
  }

  _computeBitmapMotion(src, time, charSprites, fallbackCharId = 'blaze') {
    const state = src.state || 'idle';
    const m = src.currentMove || src.move || null;
    const pose = m?.pose || src.pose || state;
    const f = src.stateFrame || 0;
    const vx = src.vx || 0;
    const facing = src.facing || 1;
    const slot = src.slot || 0;
    const grounded = src.grounded !== undefined ? src.grounded : (src.y >= 611);
    const cid = src.charId || src.data?.id || fallbackCharId;
    const hurtCfg = SPRITE_TUNING[cid]?.hurt || { flip: false, downRot: -0.58, downY: -68 };

    let key = 'idle';
    let sx = 1.0;
    let sy = 1.0;
    let skewX = 0;
    let nudgeX = 0;
    let nudgeY = 0;
    let rot = 0;
    let rotPivot = 'mid';
    let flipX = false;
    let smear = null;

    if (state === 'idle') {
      // 格斗备战微沉（~0.87s/周，体积守恒微缩放，脚底像素级锚定零滑步、零错切）
      const breath = Math.sin(time * 0.0072 + slot * 1.9) * 0.5 + 0.5;
      sy = 1.0 - breath * 0.018;
      sx = 1.0 + breath * 0.009;
      key = this._pickSequenceKey(charSprites, 'idle', Math.floor((time / 160) + slot));
    } else if (state === 'walk') {
      const forward = vx * facing >= 0;
      if (forward) {
        key = charSprites.walk_0 ? this._pickSequenceKey(charSprites, 'walk', Math.floor(f / 6)) : 'walk';
        nudgeY = -Math.abs(Math.sin(f * 0.28)) * 2.0;
      } else {
        if (charSprites.walk_back_0 && charSprites.walk_back_1 && charSprites.walk_back_2) {
          key = this._pickSequenceKey(charSprites, 'walk_back', Math.floor(f / 6));
          nudgeY = -Math.abs(Math.sin(f * 0.24)) * 1.5;
        } else {
          // 后退采用护架警戒步态，一眼区分前进与退防，且零闪切
          key = 'block';
          nudgeY = -Math.abs(Math.sin(f * 0.24)) * 1.5;
        }
      }
    } else if (state === 'dash') {
      if (charSprites.run_0 && charSprites.run_1 && charSprites.run_2) {
        key = this._pickSequenceKey(charSprites, 'run', Math.floor(f / 4));
        nudgeY = -Math.abs(Math.sin(f * 0.42)) * 2.5;
      } else {
        key = charSprites.walk_0 ? this._pickSequenceKey(charSprites, 'walk', Math.floor(f / 4)) : 'walk';
        nudgeY = -Math.abs(Math.sin(f * 0.42)) * 3.0;
      }
    } else if (state === 'backdash') {
      if (charSprites.backdash_0 && charSprites.backdash_1 && charSprites.backdash_2) {
        if (f < 4) key = 'backdash_0';
        else if (f < 11) key = 'backdash_1';
        else key = 'backdash_2';
      } else {
        key = 'jump';
      }
    } else if (state === 'jumpsquat') {
      key = this._pickSequenceKey(charSprites, 'crouch', Math.floor(time / 180));
      if (f >= 1) {
        sy = 0.94;
        sx = 1.04;
      }
    } else if (state === 'landing') {
      key = this._pickSequenceKey(charSprites, 'crouch', Math.floor(time / 180));
      if (f <= 1) {
        sy = 0.92;
        sx = 1.05;
      }
    } else if (state === 'crouch') {
      const breath = Math.sin(time * 0.0072 + slot * 1.9) * 0.5 + 0.5;
      sy = 1.0 - breath * 0.014;
      sx = 1.0 + breath * 0.007;
      key = this._pickSequenceKey(charSprites, 'crouch', Math.floor(time / 180));
    } else if (state === 'jump') {
      if (charSprites.jump_0 && charSprites.jump_1 && charSprites.jump_2) {
        const curVy = src.vy ?? 0;
        if (curVy < -3) key = 'jump_0';
        else if (curVy > 3 || (grounded && f > 2)) key = 'jump_2';
        else key = 'jump_1';
      } else {
        key = this._pickSequenceKey(charSprites, 'jump', Math.floor(f / 7));
      }
    } else if (state === 'roll') {
      if (charSprites.roll_0 && charSprites.roll_1 && charSprites.roll_2 && charSprites.roll_3) {
        if (f < 4) key = 'roll_0';
        else if (f < 10) key = 'roll_1';
        else if (f < 16) key = 'roll_2';
        else key = 'roll_3';
        rot = 0;
        nudgeY = 0;
      } else {
        key = 'jump';
        rot = f * 0.42;
        nudgeY = -70;
      }
    } else if (state === 'blockstun') {
      if (src.hitCrouching && charSprites.crouch_block) {
        key = 'crouch_block';
      } else if (f < 6 && charSprites.block_hit) {
        key = 'block_hit';
      } else {
        key = 'block';
      }
      if (f < 4) {
        const r = (4 - f) / 4;
        nudgeX = -r * 3.0;
        rot = -r * 0.045;
        rotPivot = 'foot';
      }
    } else if (state === 'guardBreak') {
      if (charSprites.guard_break_0 && charSprites.guard_break_1 && charSprites.guard_break_2) {
        const total = Math.max(6, src.hitstunTotal || 20);
        const rem = Math.max(0, src.hitstunTimer ?? (total - f));
        if (f < 5) {
          key = 'guard_break_0';
        } else if (rem > 6) {
          key = 'guard_break_1';
          nudgeX = Math.sin(f * 1.35) * 2.0;
        } else {
          key = 'guard_break_2';
        }
        rot = 0;
      } else {
        key = src.hitCrouching ? 'crouch' : 'idle';
        rotPivot = 'foot';
        const maxAngle = src.hitMaxAngle || 0.314;
        const total = Math.max(4, src.hitstunTotal || 14);
        const rem = Math.max(0, src.hitstunTimer ?? (total - f));
        const ratio = f <= 2 ? 1.0 : Math.min(1, rem / Math.max(1, total - 2));
        rot = -maxAngle * Math.pow(ratio, 0.85);
      }
    } else if (state === 'hitstun') {
      if (charSprites.hit_high && charSprites.hit_mid && charSprites.crouch_hit) {
        const total = Math.max(4, src.hitstunTotal || 14);
        const heavy = total >= 16 || (src.hitMaxAngle || 0) >= 0.2;
        if (src.hitCrouching) {
          key = 'crouch_hit';
        } else {
          key = heavy ? 'hit_mid' : 'hit_high';
        }
        rot = 0;
        if (f < 3) {
          const r = (3 - f) / 3;
          nudgeX = -r * (heavy ? 5.0 : 3.5);
        }
      } else {
        // A3：挨打不再借用防御图 block；绕脚底原点后仰，首 0–2 帧达最大角后逐渐回正
        key = src.hitCrouching ? 'crouch' : 'idle';
        rotPivot = 'foot';
        const maxAngle = src.hitMaxAngle || 0.16;
        const total = Math.max(4, src.hitstunTotal || 14);
        const rem = Math.max(0, src.hitstunTimer ?? (total - f));
        const ratio = f <= 2 ? 1.0 : Math.min(1, rem / Math.max(1, total - 2));
        rot = -maxAngle * Math.pow(ratio, 0.85);
      }
    } else if (state === 'grabbed') {
      if (charSprites.grabbed_0 && charSprites.grabbed_1 && charSprites.grabbed_2) {
        const gf = src.grabFrame || 0;
        const grabberId = src.grabbedBy?.data?.id || src.grabbedBy?.charId || 'blaze';
        const carryKey = grabberId === 'vexa' && charSprites.grabbed_3
          ? 'grabbed_3'
          : grabberId === 'titan' && charSprites.grabbed_4
            ? 'grabbed_4'
            : grabberId === 'kage' && charSprites.grabbed_5
              ? 'grabbed_5'
              : 'grabbed_2';
        if (gf <= 2) {
          key = 'grabbed_0';
          flipX = false;
          nudgeY = -160;
        } else if (gf <= 4) {
          key = 'grabbed_1';
          flipX = false;
          nudgeY = -145;
        } else {
          key = carryKey;
          flipX = carryKey !== 'grabbed_5';
          nudgeY = -102;
        }
      } else {
        key = 'hurt';
        flipX = Boolean(hurtCfg.flip);
        rot = -0.22;
        nudgeY = -40;
      }
    } else if (state === 'launch') {
      if (charSprites.launch_0 && charSprites.launch_1 && charSprites.launch_2) {
        const curVy = src.vy ?? 0;
        if (curVy < -3) key = 'launch_0';
        else if (curVy > 3 || (grounded && f > 2)) key = 'launch_2';
        else key = 'launch_1';
        flipX = false;
        rot = 0;
        nudgeY = -110;
      } else {
        // A1/A2：四角色统一击飞朝向（头远离对手、脚朝对手），旋转上限 30°（0.52 rad）
        key = 'hurt';
        flipX = Boolean(hurtCfg.flip);
        rot = -0.14 - Math.min(0.38, f * 0.025);
        nudgeY = -110;
      }
    } else if (state === 'knockdown' || (state === 'ko' && grounded)) {
      const groundF = state === 'ko' ? (src.koGroundFrame ?? 5) : f;
      if (charSprites.down_0 && charSprites.down_1 && charSprites.ko_0) {
        if (groundF < 5) {
          key = 'down_0';
          nudgeY = -Math.sin((groundF / 4) * Math.PI) * 6;
        } else {
          key = state === 'ko' ? 'ko_0' : 'down_1';
          nudgeY = 0;
        }
        flipX = false;
        rot = 0;
      } else {
        // A1/A2：贴背倒地，第 1–4 帧做一次约 14px 轻弹回落，随后静止
        key = 'hurt';
        flipX = Boolean(hurtCfg.flip);
        rot = hurtCfg.downRot;
        const bounceY = groundF <= 4 ? -Math.sin((groundF / 4) * Math.PI) * 14 : 0;
        nudgeY = hurtCfg.downY + bounceY;
      }
    } else if (state === 'ko') {
      if (charSprites.launch_0 && charSprites.launch_1 && charSprites.launch_2) {
        const curVy = src.vy ?? 0;
        if (curVy < -3) key = 'launch_0';
        else if (curVy <= 3) key = 'launch_1';
        else key = 'launch_2';
        flipX = false;
        rot = 0;
        nudgeY = -110;
      } else {
        key = 'hurt';
        flipX = Boolean(hurtCfg.flip);
        rot = -0.16 - Math.min(0.36, f * 0.028);
        nudgeY = -110;
      }
    } else if (state === 'wakeup') {
      if (charSprites.wakeup_0) {
        key = f < 5 ? 'wakeup_0' : f < 8 ? 'crouch' : 'idle';
      } else {
        key = f < 5 ? 'crouch' : 'idle';
      }
    } else if (state === 'victory') {
      if (charSprites.victory_0 && charSprites.victory_1 && charSprites.victory_2) {
        if (f < 8) key = 'victory_0';
        else if (f < 16) key = 'victory_1';
        else key = 'victory_2';
      } else {
        key = 'shoryuken';
      }
    } else if (state === 'attack' && m) {
      // ==================== 严谨三段式格斗状态帧映射（Startup 蓄架 -> Active 出击 -> Recovery 收招） ====================
      const st = Math.max(1, m.startup || 5);
      const ac = Math.max(1, m.active || 4);
      const rec = Math.max(1, m.recovery || 8);

      let attackKey = 'punch';
      if (pose === 'shoryuken') attackKey = 'shoryuken';
      else if (pose === 'hadoken') attackKey = 'hadoken';
      else if (pose === 'lp' && charSprites.lp_0 && charSprites.lp_1 && charSprites.lp_2) attackKey = 'lp';
      else if (pose === 'hp' && charSprites.hp_0 && charSprites.hp_1 && charSprites.hp_2) attackKey = 'hp';
      else if (pose === 'crouchLp' && charSprites.crouch_lp_0 && charSprites.crouch_lp_1 && charSprites.crouch_lp_2) attackKey = 'crouch_lp';
      else if (pose === 'lk' && charSprites.lk_0 && charSprites.lk_1 && charSprites.lk_2) attackKey = 'lk';
      else if (pose === 'hk' && charSprites.hk_0 && charSprites.hk_1 && charSprites.hk_2) attackKey = 'hk';
      else if (pose === 'jumpKick' && charSprites.jhp_0 && charSprites.jhp_1 && charSprites.jhp_2) attackKey = 'jhp';
      else if (pose === 'throw' && charSprites.throw_0 && charSprites.throw_1 && charSprites.throw_2 && charSprites.throw_3 && charSprites.throw_4 && charSprites.throw_5) attackKey = 'throw';
      else if (pose === 'dashStrike' && charSprites.dash_0 && charSprites.dash_1 && charSprites.dash_2) attackKey = 'dash';
      else if (pose === 'super' || pose === 'dashStrike') attackKey = 'super';
      else if (pose === 'sweep') attackKey = 'sweep';
      else if (pose === 'lk' || pose === 'hk' || pose === 'jumpKick') attackKey = 'kick';

      // A4：全招式统一配置清晰蓄力图 windupKey，前摇保到判定前 1 帧拉伸 8%，收招保持后切过渡帧
      let windupKey = 'idle';
      if (pose === 'sweep' || pose === 'crouchLp' || pose === 'shoryuken') windupKey = 'crouch';
      else if (pose === 'lp' || pose === 'hp' || pose === 'hadoken' || pose === 'super' || pose === 'dashStrike' || pose === 'throw') windupKey = 'block';
      else if (pose === 'lk' || pose === 'hk') windupKey = 'idle';
      else if (pose === 'jumpKick') windupKey = 'jump';

      if (f < st) {
        // 阶段 1：Startup（前摇蓄力；炎刃波动拳采用 3 段街机过桥：腰间抱球 -> 沉腰压缩 -> 前冲半推）
        if (attackKey === 'hadoken' && charSprites.hadoken_charge && charSprites.hadoken_push) {
          const pushStart = Math.max(1, st - 2);
          const chargeStart = Math.max(1, Math.floor(pushStart * 0.6));
          if (f >= pushStart) {
            key = 'hadoken_push';
            sx = 1.04;
            sy = 0.97;
          } else if (f >= chargeStart) {
            key = 'hadoken_charge';
            sy = 0.98;
            nudgeX = -5;
          } else {
            key = 'hadoken_0';
            const wt = f / Math.max(1, chargeStart);
            nudgeX = -wt * 6;
          }
        } else if (attackKey === 'shoryuken' && charSprites.shoryuken_0 && charSprites.shoryuken_1) {
          if (f < st - 1) {
            key = 'shoryuken_0';
          } else {
            key = 'shoryuken_1';
            sx = 0.96;
            sy = 1.06;
          }
        } else if (attackKey === 'dash' && charSprites.dash_0 && charSprites.dash_1) {
          if (f < st - 1) {
            key = 'dash_0';
            const wt = f / Math.max(1, st - 1);
            sx = 1.0 + wt * 0.03;
            sy = 1.0 - wt * 0.05;
          } else {
            key = 'dash_1';
            sx = 1.07;
            sy = 0.96;
          }
        } else if (attackKey === 'super' && charSprites.super_0 && charSprites.super_1) {
          if (f < st - 1) {
            key = 'super_0';
            const wt = f / Math.max(1, st - 1);
            sx = 1.0 + wt * 0.03;
            sy = 1.0 - wt * 0.05;
            nudgeX = -wt * 8;
          } else {
            key = 'super_1';
            sx = 1.08;
            sy = 0.96;
          }
        } else if (attackKey === 'lp' && charSprites.lp_0 && charSprites.lp_1) {
          if (f < st - 1) {
            key = 'lp_0';
          } else {
            key = 'lp_1';
            sx = 1.04;
            sy = 0.98;
          }
        } else if (attackKey === 'hp' && charSprites.hp_0 && charSprites.hp_1) {
          if (f < st - 1) {
            key = 'hp_0';
            const wt = f / Math.max(1, st - 1);
            sx = 1.0 + wt * 0.03;
            sy = 1.0 - wt * 0.05;
            nudgeX = -wt * 8;
          } else {
            key = 'hp_1';
            sx = 1.07;
            sy = 0.96;
          }
        } else if (attackKey === 'lk' && charSprites.lk_0 && charSprites.lk_1) {
          if (f < st - 1) {
            key = 'lk_0';
          } else {
            key = 'lk_1';
            sx = 1.04;
            sy = 0.98;
          }
        } else if (attackKey === 'hk' && charSprites.hk_0 && charSprites.hk_1) {
          if (f < st - 1) {
            key = 'hk_0';
            const wt = f / Math.max(1, st - 1);
            sx = 1.0 + wt * 0.03;
            sy = 1.0 - wt * 0.05;
            nudgeX = -wt * 6;
            rot = -wt * 0.04;
          } else {
            key = 'hk_1';
            sx = 1.07;
            sy = 0.96;
          }
        } else if (attackKey === 'crouch_lp' && charSprites.crouch_lp_0 && charSprites.crouch_lp_1) {
          if (f < st - 1) {
            key = 'crouch_lp_0';
          } else {
            key = 'crouch_lp_1';
            sx = 1.04;
            sy = 0.98;
          }
        } else if (attackKey === 'sweep' && charSprites.sweep_0 && charSprites.sweep_1) {
          if (f < st - 1) {
            key = 'sweep_0';
            const wt = f / Math.max(1, st - 1);
            sx = 1.0 + wt * 0.04;
            sy = 1.0 - wt * 0.05;
            nudgeX = -wt * 6;
            skewX = -wt * 0.04;
          } else {
            key = 'sweep_1';
            sx = 1.06;
            sy = 0.96;
          }
        } else if (attackKey === 'jhp' && charSprites.jhp_0 && charSprites.jhp_1) {
          if (f < st - 1) {
            key = 'jhp_0';
            const wt = f / Math.max(1, st - 1);
            rot = -wt * 0.06;
            sx = 1.0 + wt * 0.03;
            sy = 1.0 - wt * 0.04;
          } else {
            key = 'jhp_1';
            sx = 1.05;
            sy = 0.96;
          }
        } else if (charSprites[`${attackKey}_0`]) {
          key = `${attackKey}_0`;
        } else if (f < st - 1) {
          key = windupKey;
          if (cid === 'blaze' && pose === 'sweep') {
            // 2HK 蓄力下沉蓄势，消除准备姿势定格感
            const wt = f / Math.max(1, st - 1);
            sx = 1.0 + wt * 0.05;
            sy = 1.0 - wt * 0.07;
            nudgeX = -wt * 8;
            skewX = -wt * 0.06;
          } else if (cid === 'blaze' && pose === 'jumpKick') {
            // JHP 空中收腿蓄势
            const wt = f / Math.max(1, st - 1);
            rot = -wt * 0.11;
            sx = 1.0 + wt * 0.04;
            sy = 1.0 - wt * 0.05;
          } else if (cid === 'blaze' && pose === 'hadoken') {
            // 波动弹前摇后拉下沉蓄势：既显出聚气动作，也在贴身时让出胸口空隙露出聚气火苗
            const wt = f / Math.max(1, st - 1);
            sx = 1.0 + wt * 0.03;
            sy = 1.0 - wt * 0.06;
            nudgeX = -wt * 14;
            skewX = -wt * 0.07;
          }
        } else {
          // 判定前 1 帧提前切出招图并前探拉伸约 8%（不额外平移 nudgeX）
          key = attackKey;
          sx = 1.08;
          sy = pose === 'crouchLp' ? 0.86 * 0.96 : 0.96;
        }
        if (key === 'punch' && pose === 'crouchLp' && f < st - 1) {
          sy = 0.86;
        }
      } else if (f < st + ac) {
        // 阶段 2：Active（判定生效帧，正常比例 + 港漫破风速度弧线）
        const ap = (f - st) / ac;
        key = this._pickSequenceKey(charSprites, attackKey, 1);
        sx = 1.0;
        sy = (pose === 'crouchLp' && attackKey !== 'crouch_lp') ? 0.86 : 1.0;

        if (pose === 'lp') {
          smear = { kind: 'jab', progress: ap };
        } else if (pose === 'crouchLp') {
          smear = { kind: 'lowJab', progress: ap };
        } else if (pose === 'hp') {
          smear = ((cid === 'blaze' || cid === 'vexa' || cid === 'titan' || cid === 'kage') && attackKey === 'hp') ? null : { kind: 'heavyPunch', progress: ap };
        } else if (pose === 'throw') {
          if (attackKey === 'throw') {
            smear = null;
          } else {
            if (cid === 'blaze') nudgeX = -22;
            smear = { kind: 'heavyPunch', progress: ap };
          }
        } else if (pose === 'lk') {
          smear = { kind: 'lowKick', progress: ap };
        } else if (pose === 'hk') {
          smear = ((cid === 'blaze' || cid === 'vexa' || cid === 'titan' || cid === 'kage') && attackKey === 'hk') ? null : { kind: 'highKick', progress: ap };
        } else if (pose === 'sweep') {
          if (cid === 'blaze') {
            sx = 1.04 - ap * 0.04;
            nudgeX = Math.sin(ap * Math.PI) * 8;
          }
          smear = ((cid === 'blaze' || cid === 'vexa' || cid === 'titan' || cid === 'kage') && charSprites.sweep_1) ? null : { kind: 'sweep', progress: ap };
        } else if (pose === 'jumpKick') {
          if (attackKey === 'jhp') {
            const arc = Math.sin(ap * Math.PI);
            rot = arc * 0.05;
            sx = 1.03 - ap * 0.03;
            sy = 0.98 + ap * 0.02;
            nudgeX = arc * 4;
            smear = null;
          } else if (cid === 'blaze') {
            // JHP 滞空下压踢击动态，避免 10 帧全程定格
            const arc = Math.sin(ap * Math.PI);
            rot = 0.08 + arc * 0.14;
            sx = 1.06 - ap * 0.06;
            sy = 0.96 + ap * 0.04;
            nudgeX = arc * 8;
            smear = { kind: 'jumpKick', progress: ap };
          } else {
            rot = 0.14;
            smear = { kind: 'jumpKick', progress: ap };
          }
        } else if (pose === 'shoryuken') {
          smear = (cid === 'blaze' || cid === 'vexa' || cid === 'titan' || cid === 'kage') ? null : { kind: 'upper', progress: ap };
        } else if (pose === 'hadoken' || (pose === 'dashStrike' && attackKey === 'dash') || (pose === 'super' && charSprites.super_1)) {
          smear = null;
        } else {
          smear = { kind: 'heavyPunch', progress: ap };
        }
      } else {
        // 阶段 3：Recovery（前 60% 保持微收 -> 2–3 帧过渡 windupKey -> 回待机）
        const recF = f - st - ac;
        // 炎刃 SP1_EX 顿帧结束时第二发刚从掌心推出，延长推掌保持帧，避免硬切收招架势
        const recHoldEnd = cid === 'blaze' && pose === 'hadoken' && m.isEx ? Math.max(12, Math.ceil(rec * 0.8)) : Math.ceil(rec * 0.6);
        const transFrames = cid === 'blaze' && pose === 'hadoken' && m.isEx ? 2 : Math.min(3, Math.max(2, Math.round(rec * 0.25)));
        if (attackKey === 'hadoken' && charSprites.hadoken_hold && charSprites.hadoken_2) {
          const holdFrames = m.isEx ? Math.max(10, Math.ceil(rec * 0.65)) : Math.max(6, Math.ceil(rec * 0.45));
          if (recF < holdFrames) {
            key = 'hadoken_hold';
          } else if (recF < holdFrames + Math.max(4, Math.ceil(rec * 0.35))) {
            key = 'hadoken_2';
          } else {
            key = 'idle';
          }
        } else if (attackKey === 'shoryuken' && charSprites.shoryuken_1 && charSprites.shoryuken_2) {
          const vy = src.vy ?? 0;
          if (!grounded) {
            key = vy < 0 ? 'shoryuken_1' : 'shoryuken_2';
          } else if (recF < rec - 3) {
            key = 'crouch';
          } else {
            key = 'idle';
          }
        } else if (attackKey === 'throw' && charSprites.throw_2 && charSprites.throw_3 && charSprites.throw_4 && charSprites.throw_5) {
          if (src.moveHasHit) {
            if (recF < 5) key = 'throw_2';
            else if (recF < 9) key = 'throw_3';
            else if (recF < 12) key = 'throw_4';
            else key = 'throw_5';
          } else {
            key = recF < recHoldEnd ? 'throw_5' : 'idle';
          }
        } else if (charSprites[`${attackKey}_2`] && recF < recHoldEnd) {
          key = `${attackKey}_2`;
        } else if (recF < recHoldEnd) {
          key = attackKey;
          sx = 1.0 - (recF / Math.max(1, recHoldEnd)) * 0.025;
          if (pose === 'crouchLp') sy = 0.86;
          if (cid === 'blaze' && pose === 'throw') nudgeX = -22 * (1 - recF / Math.max(1, recHoldEnd));
        } else if (recF < recHoldEnd + transFrames) {
          key = ((cid === 'blaze' || cid === 'vexa' || cid === 'titan' || cid === 'kage') && (pose === 'hadoken' || attackKey === 'dash' || attackKey === 'lp' || attackKey === 'hp' || attackKey === 'lk' || attackKey === 'hk' || (pose === 'super' && charSprites.super_2))) ? 'idle' : windupKey;
        } else {
          key = (pose === 'crouchLp' || pose === 'sweep') ? 'crouch' : 'idle';
        }
      }
    }

    return { key, sx, sy, skewX, nudgeX, nudgeY, rot, rotPivot, flipX, smear };
  }

  /**
   * 港漫高速破风速度弧线（A9：从真实手脚像素标定坐标 (tx, ty) 出发）
   */
  _drawCombatSmear(ctx, fighter, camX, smear, charMeta) {
    if (!smear) return;
    const t = Math.max(0, 1 - smear.progress);
    const col = fighter.data.colors;
    const accent = fighter.currentMove?.isEx ? '#FFD43B' : col.accent;
    const primary = fighter.currentMove?.isSuper ? '#A97BE0' : (fighter.data.ui?.base || col.primary);

    const rawPose = fighter.currentMove?.pose;
    const smearTipPose = rawPose === 'lk' && charMeta?.frames?.lk_1
      ? 'lk_1'
      : rawPose === 'lp' && charMeta?.frames?.lp_1
        ? 'lp_1'
        : rawPose === 'crouchLp' && charMeta?.frames?.crouch_lp_1
          ? 'crouch_lp_1'
          : rawPose;
    const tipInfo = charMeta
      ? getAttackTipWorld(fighter, { fighters: { [fighter.data.id]: charMeta } }, smearTipPose)
      : null;

    const k = smear.kind;
    const fallbackTips = {
      jab: [184, -214],
      lowJab: [180, -136],
      heavyPunch: [220, -205],
      push: [210, -200],
      lowKick: [198, -124],
      highKick: [224, -268],
      sweep: [224, -34],
      jumpKick: [218, -92],
      upper: [118, -330],
    };
    const [tx, ty] = tipInfo ? [tipInfo.lx, tipInfo.ly] : (fallbackTips[k] || [190, -200]);

    ctx.save();
    ctx.translate(fighter.x - camX, fighter.y);
    ctx.scale(fighter.facing, 1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawStreakArc = (x0, y0, cx, cy, x1, y1, width, color, alpha) => {
      ctx.save();
      ctx.globalAlpha = alpha * t;
      ctx.strokeStyle = 'rgba(21, 23, 28, 0.72)';
      ctx.lineWidth = width + 2.8;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.2, width * 0.42);
      ctx.beginPath();
      ctx.moveTo((x0 + cx) * 0.5, (y0 + cy) * 0.5);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();
      ctx.restore();
    };

    const ext = smear.progress * 26;
    if (k === 'jab' || k === 'lowJab') {
      drawStreakArc(tx - 95, ty - 12, tx - 38, ty - 9, tx + 16 + ext * 0.7, ty - 4, 2.8, accent, 0.82);
      drawStreakArc(tx - 102, ty, tx - 40, ty, tx + 20 + ext * 0.7, ty, 3.8, '#FFFFFF', 0.9);
      drawStreakArc(tx - 90, ty + 12, tx - 36, ty + 9, tx + 14 + ext * 0.7, ty + 4, 2.4, primary, 0.74);
    } else if (k === 'heavyPunch' || k === 'push') {
      drawStreakArc(tx - 110, ty - 52, tx - 28, ty - 34, tx + 26 + ext, ty - 14, 4.8, primary, 0.88);
      drawStreakArc(tx - 102, ty - 24, tx - 20, ty - 10, tx + 28 + ext, ty + 2, 3.8, accent, 0.92);
      drawStreakArc(tx - 94, ty + 4, tx - 18, ty + 12, tx + 22 + ext, ty + 18, 3.0, '#FFFFFF', 0.85);
      drawStreakArc(tx - 106, ty + 28, tx - 32, ty + 26, tx + 16 + ext, ty + 14, 2.4, accent, 0.65);
    } else if (k === 'lowKick') {
      drawStreakArc(tx - 108, ty + 42, tx - 38, ty + 18, tx + 14 + ext * 0.7, ty, 3.8, accent, 0.86);
      drawStreakArc(tx - 96, ty + 54, tx - 28, ty + 26, tx + 18 + ext * 0.7, ty + 6, 2.8, '#FFFFFF', 0.88);
      drawStreakArc(tx - 112, ty + 24, tx - 44, ty + 6, tx + 10 + ext * 0.7, ty - 8, 2.4, primary, 0.72);
    } else if (k === 'highKick') {
      drawStreakArc(tx - 135, ty + 140, tx - 46, ty + 62, tx + 22 + ext, ty - 12, 5.2, primary, 0.88);
      drawStreakArc(tx - 118, ty + 126, tx - 34, ty + 52, tx + 28 + ext, ty - 2, 3.8, accent, 0.92);
      drawStreakArc(tx - 142, ty + 114, tx - 56, ty + 40, tx + 14 + ext, ty - 16, 2.6, '#FFFFFF', 0.82);
      drawStreakArc(tx - 102, ty + 132, tx - 24, ty + 58, tx + 18 + ext, ty + 14, 2.2, accent, 0.65);
    } else if (k === 'sweep') {
      drawStreakArc(tx - 155, ty + 8, tx - 64, ty + 10, tx + 24 + ext, ty - 10, 4.6, accent, 0.88);
      drawStreakArc(tx - 138, ty - 4, tx - 52, ty + 2, tx + 28 + ext, ty - 18, 3.2, primary, 0.84);
      drawStreakArc(tx - 152, ty + 16, tx - 72, ty + 18, tx + 14 + ext, ty - 2, 2.4, '#FFFFFF', 0.78);
    } else if (k === 'jumpKick') {
      drawStreakArc(tx - 122, ty - 118, tx - 42, ty - 58, tx + 20 + ext, ty + 6, 4.6, primary, 0.88);
      drawStreakArc(tx - 104, ty - 102, tx - 28, ty - 46, tx + 24 + ext, ty + 16, 3.4, accent, 0.92);
      drawStreakArc(tx - 130, ty - 92, tx - 52, ty - 38, tx + 12 + ext, ty - 4, 2.4, '#FFFFFF', 0.8);
    } else if (k === 'upper') {
      drawStreakArc(tx - 38, ty + 168, tx + 18, ty + 78, tx + 8, ty - 42 - ext, 4.8, accent, 0.9);
      drawStreakArc(tx - 20, ty + 150, tx + 30, ty + 62, tx + 18, ty - 52 - ext, 3.2, '#FFFFFF', 0.85);
      drawStreakArc(tx - 54, ty + 142, tx + 2, ty + 54, tx - 8, ty - 30 - ext, 2.6, primary, 0.75);
    }
    ctx.restore();
  }

  _drawLitSprite(ctx, fighter, img, fm, flipX, drawFilter, lights, baseScale = 1, sx = 1, sy = 1, ambient = null) {
    const useAmbient = Boolean(ambient && fighter.flashRemainMs <= 0 && typeof document !== 'undefined');
    if (!useAmbient && (!lights || lights.length === 0 || typeof document === 'undefined')) {
      if (drawFilter !== 'none') ctx.filter = drawFilter;
      drawSprite(ctx, img, -fm.ax, -fm.ay, fm.w, fm.h);
      ctx.filter = 'none';
      return;
    }

    const cx = fighter.x;
    const cy = fighter.y - 185 * fighter.data.stats.scale;
    const active = [];
    if (lights && lights.length > 0) {
      for (let i = 0; i < lights.length; i++) {
        const l = lights[i];
        const maxD = l.radius * 1.45;
        const dist = Math.hypot(l.x - cx, l.y - cy);
        if (dist < maxD) {
          const strength = Math.min(0.42, l.power * (1 - dist / maxD) * 0.78);
          if (strength > 0.03) active.push({ l, strength });
        }
      }
    }

    if (!useAmbient && active.length === 0) {
      if (drawFilter !== 'none') ctx.filter = drawFilter;
      drawSprite(ctx, img, -fm.ax, -fm.ay, fm.w, fm.h);
      ctx.filter = 'none';
      return;
    }

    const cw = Math.ceil(fm.w);
    const ch = Math.ceil(fm.h);
    if (!this._lightCanvas) {
      this._lightCanvas = document.createElement('canvas');
      this._lightCanvas.width = cw;
      this._lightCanvas.height = ch;
      this._lightCtx = this._lightCanvas.getContext('2d');
    } else if (this._lightCanvas.width < cw || this._lightCanvas.height < ch) {
      this._lightCanvas.width = Math.max(this._lightCanvas.width, cw);
      this._lightCanvas.height = Math.max(this._lightCanvas.height, ch);
    }

    const lctx = this._lightCtx;
    lctx.clearRect(0, 0, cw, ch);
    lctx.globalCompositeOperation = 'source-over';
    if (drawFilter !== 'none') lctx.filter = drawFilter;
    drawSprite(lctx, img, 0, 0, fm.w, fm.h);
    lctx.filter = 'none';

    lctx.globalCompositeOperation = 'source-atop';

    // 黄昏逆光微漫射（~9% 顶部暖橙向脚部衰减，决胜局偏暮紫红，保留纯黑墨线锐度）
    if (useAmbient) {
      const tw = Math.max(0, Math.min(1, ambient.twilight || 0));
      const r = Math.round(255 - tw * 38);
      const g = Math.round(148 - tw * 62);
      const b = Math.round(68 + tw * 56);
      const ambGrad = lctx.createLinearGradient(0, 0, 0, fm.h);
      ambGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(0.105 + tw * 0.015).toFixed(3)})`);
      ambGrad.addColorStop(0.55, `rgba(${r}, ${Math.max(40, g - 18)}, ${b}, 0.055)`);
      ambGrad.addColorStop(1, `rgba(${r}, ${Math.max(30, g - 28)}, ${b}, 0.018)`);
      lctx.fillStyle = ambGrad;
      lctx.fillRect(0, 0, fm.w, fm.h);
    }

    // 要求 7：以光源世界坐标逆变换至局部画布 (lx, ly) 为圆心的暖橙径向渐变，仅照亮靠近火的部位，腿绝不发白
    const invScaleX = Math.max(0.05, baseScale * Math.max(0.1, sx));
    const invScaleY = Math.max(0.05, baseScale * Math.max(0.1, sy));
    for (let i = 0; i < active.length; i++) {
      const { l, strength } = active[i];
      let dxPx = ((l.x - fighter.x) * fighter.facing) / invScaleX;
      if (flipX) dxPx = -dxPx;
      const lx = fm.ax + dxPx;
      const ly = fm.ay + (l.y - fighter.y) / invScaleY;
      const rPx = Math.max(60, (l.radius * 0.70) / baseScale);
      const grad = lctx.createRadialGradient(lx, ly, rPx * 0.08, lx, ly, rPx);
      grad.addColorStop(0, `rgba(255, 152, 58, ${strength.toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(255, 98, 28, ${(strength * 0.45).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 72, 16, 0)');
      lctx.fillStyle = grad;
      lctx.fillRect(0, 0, fm.w, fm.h);
    }
    lctx.globalCompositeOperation = 'source-over';

    ctx.drawImage(this._lightCanvas, 0, 0, fm.w, fm.h, -fm.ax, -fm.ay, fm.w, fm.h);
  }

  _renderBitmapFighter(ctx, fighter, camX, time, charSprites, charMeta, vfxSprites, lights = null, ambient = null) {
    const id = fighter.data.id;
    const baseScale = (322 * fighter.data.stats.scale) / (charMeta.idleH || 490);

    // 1. 高精动态位图残影（精准还原每一残影瞬间的错切倾斜与动作幅度，带纵横宇宙色散）
    for (let i = 0; i < fighter.afterimages.length; i++) {
      const g = fighter.afterimages[i];
      const gm = this._computeBitmapMotion(g, time - (fighter.afterimages.length - i) * 32, charSprites, id);
      const gImg = charSprites[gm.key] || charSprites.idle;
      const gMeta = charMeta.frames[gm.key] || charMeta.frames.idle;
      if (!gImg || !gMeta) continue;
      const isSuperG = g.color === '#FF007F';
      const offX = isSuperG ? (i % 2 === 0 ? -14 : 14) : 0;
      ctx.save();
      ctx.globalAlpha = g.alpha * (isSuperG ? 0.52 : 0.36);
      ctx.translate(g.x - camX + offX + g.facing * gm.nudgeX, g.y + gm.nudgeY);
      ctx.scale(g.facing * baseScale * gm.sx, baseScale * gm.sy);
      if (gm.skewX !== 0) {
        ctx.transform(1, 0, -gm.skewX, 1, 0, 0);
      }
      if (gm.rot !== 0) {
        if (gm.rotPivot === 'foot') {
          ctx.rotate(gm.rot);
        } else {
          ctx.translate(0, -gMeta.ay * 0.45);
          ctx.rotate(gm.rot);
          ctx.translate(0, gMeta.ay * 0.45);
        }
      }
      if (gm.flipX) {
        ctx.scale(-1, 1);
      }
      if (isSuperG) {
        ctx.filter = i % 2 === 0 ? 'hue-rotate(155deg) saturate(2.2)' : 'hue-rotate(-35deg) saturate(2.4)';
      } else if (g.color === '#FFD43B') {
        ctx.filter = 'sepia(0.85) saturate(2.6) brightness(1.18)';
      } else if (g.color === '#FFF3BF') {
        ctx.filter = 'brightness(1.85) sepia(0.45) saturate(1.8)';
      } else if (g.color === '#FFFDF0') {
        ctx.filter = 'brightness(2.1) contrast(0.9)';
      }
      drawSprite(ctx, gImg, -gMeta.ax, -gMeta.ay, gMeta.w, gMeta.h);
      ctx.filter = 'none';
      ctx.restore();
    }

    // 2. 地面柔和椭圆投影（随离地高度与前探重心联动缩放移动）
    const motion = this._computeBitmapMotion(fighter, time, charSprites);
    const img = charSprites[motion.key] || charSprites.idle;
    const fm = charMeta.frames[motion.key] || charMeta.frames.idle;
    if (!img || !fm) return;

    const shadowScale = Math.max(0.36, 1 - (612 - fighter.y) / 300);
    ctx.save();
    ctx.fillStyle = 'rgba(10, 8, 16, 0.54)';
    ctx.beginPath();
    ctx.ellipse(
      fighter.x - camX + fighter.facing * motion.nudgeX * 0.55,
      616,
      86 * fighter.data.stats.scale * shadowScale * (0.94 + motion.sx * 0.06),
      15 * shadowScale,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    // 2.5 街机最终觉醒首领脚底常驻光环（纯视觉层，不影响碰撞体）
    if (fighter.isBossAwakened && fighter.state !== 'ko') {
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.0085);
      const ax = fighter.x - camX;
      const ay = 614;
      const rx = (94 + pulse * 14) * fighter.data.stats.scale;
      const ry = (18 + pulse * 4);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createRadialGradient(ax, ay, 8, ax, ay, rx);
      grad.addColorStop(0, 'rgba(255, 212, 59, 0.55)');
      grad.addColorStop(0.55, 'rgba(174, 62, 201, 0.42)');
      grad.addColorStop(1, 'rgba(174, 62, 201, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(ax, ay, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 212, 59, ${0.45 + pulse * 0.35})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(ax, ay, rx * 0.82, ry * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 上升的暗紫/金焰火星
      for (let k = 0; k < 5; k++) {
        const phase = ((time * 0.0022 + k * 0.21) % 1);
        const px = ax + Math.sin(k * 2.3 + time * 0.004) * (rx * 0.62);
        const py = ay - 6 - phase * 125;
        const alpha = (1 - phase) * 0.72;
        ctx.fillStyle = k % 2 === 0 ? `rgba(255, 212, 59, ${alpha})` : `rgba(204, 93, 232, ${alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, 2.2 + (1 - phase) * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 受击定格微颤：严格限受击态，幅度 ±2.5px 水平微颤，攻击方 100% 静止
    const isHurtJitter =
      fighter.shakeTimer > 0 &&
      ['hitstun', 'blockstun', 'guardBreak', 'launch', 'ko'].includes(fighter.state);
    const jitterX = isHurtJitter ? (Math.floor(time / 24) % 2 === 0 ? -2.5 : 2.5) : 0;
    const jitterY = 0;

    // 3. A8：彻底移除炎刃脚边常驻火焰；改为刚攒满 2 格/3 格气时脚底闪一次瞬闪环
    const isAtkActive =
      fighter.state === 'attack' &&
      fighter.currentMove &&
      fighter.stateFrame >= fighter.currentMove.startup &&
      fighter.stateFrame <= fighter.currentMove.startup + fighter.currentMove.active + 4;

    if (fighter.meterFlashTimer > 0) {
      const p = 1 - fighter.meterFlashTimer / 14;
      const ringColor = fighter.data.ui?.bright || fighter.data.colors.accent;
      ctx.save();
      ctx.translate(fighter.x - camX, fighter.y + 4);
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = Math.max(1.5, 4.5 * (1 - p));
      ctx.beginPath();
      ctx.ellipse(0, 0, 48 + p * 92, 11 + p * 18, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. 绘制高精港漫角色本体（含 2D 错切力学倾身 + 旋转 + 弹性拉伸 + 霸体金晕）
    ctx.save();
    ctx.translate(
      fighter.x - camX + jitterX + fighter.facing * motion.nudgeX,
      fighter.y + jitterY + motion.nudgeY
    );
    ctx.scale(fighter.facing * baseScale * motion.sx, baseScale * motion.sy);
    if (motion.skewX !== 0) {
      ctx.transform(1, 0, -motion.skewX, 1, 0, 0);
    }
    if (motion.rot !== 0) {
      if (motion.rotPivot === 'foot') {
        ctx.rotate(motion.rot);
      } else {
        ctx.translate(0, -fm.ay * 0.45);
        ctx.rotate(motion.rot);
        ctx.translate(0, fm.ay * 0.45);
      }
    }
    if (motion.flipX) {
      ctx.scale(-1, 1);
    }

    let drawFilter = 'none';
    if (fighter.flashRemainMs > 0) {
      drawFilter = 'brightness(2.2) contrast(1.2)';
    } else if (fighter.armorHits > 0 && fighter.state === 'attack') {
      drawFilter = 'drop-shadow(0 0 12px #FFD43B) drop-shadow(0 0 4px #FF922B)';
    } else if (fighter.state === 'attack' && fighter.currentMove?.isEx && fighter.currentMoveKey !== 'SP1_EX') {
      drawFilter = 'drop-shadow(0 0 12px #FFD43B)';
    }

    this._drawLitSprite(ctx, fighter, img, fm, motion.flipX, drawFilter, lights, baseScale, motion.sx, motion.sy, ambient);
    ctx.restore();

    // 5. 港漫拳脚挥击动态弧光（A9：传入 charMeta 计算真实手脚标定坐标）
    if (motion.smear) {
      this._drawCombatSmear(ctx, fighter, camX, motion.smear, charMeta);
    }

    // 6. 主动帧贴身手绘港漫招式缠绕（1:1 概念图 1 炎刃升龙火蛇 / 岚青蓝风刃 / 铁岳地裂 / 夜鸦紫雷爪）
    if (isAtkActive) {
      const m = fighter.currentMove;
      ctx.save();
      ctx.translate(fighter.x - camX + fighter.facing * motion.nudgeX * 0.5, fighter.y + motion.nudgeY * 0.5);
      ctx.scale(fighter.facing, 1);
      const flick = 0.95 + Math.sin(time * 0.04) * 0.08;

      // Stage 3：炎刃升龙 / 突进 / 超必杀已由 SkillFxManager 通用播放器接管；普通重击仅在主动帧加贴手/贴脚紧凑火焰
      const inStrictActive = fighter.stateFrame >= m.startup && fighter.stateFrame < m.startup + m.active;
      if (id === 'blaze' && vfxSprites.fire_stream && inStrictActive && (m.pose === 'hp' || m.pose === 'sweep' || m.pose === 'jumpKick')) {
        ctx.save();
        if (m.pose === 'hp') {
          // 紧凑包覆重拳拳锋，避免贴身时横盖对手胸口和手臂
          ctx.translate(108, -206);
          ctx.rotate(Math.PI * 0.48);
          drawSprite(ctx, vfxSprites.fire_stream, -46, -98, 92 * flick, 118 * flick);
        } else if (m.pose === 'sweep') {
          // 2HK 火焰扫腿：低位贴地沿扫腿方向拖出火焰
          ctx.translate(122, -46);
          ctx.rotate(Math.PI * 0.52);
          drawSprite(ctx, vfxSprites.fire_stream, -42, -110, 84 * flick, 138 * flick);
        } else if (m.pose === 'jumpKick') {
          // JHP 飞跃重击：沿下压腿部贴身包覆火焰
          ctx.translate(106, -96);
          ctx.rotate(Math.PI * 0.62);
          drawSprite(ctx, vfxSprites.fire_stream, -40, -96, 80 * flick, 118 * flick);
        }
        ctx.restore();
      }
      ctx.restore();
    }

    // 7. 防御蓝盾
    if (fighter.state === 'blockstun') {
      ctx.save();
      ctx.translate(fighter.x - camX, fighter.y);
      ctx.scale(fighter.facing, 1);
      ctx.strokeStyle = '#74C0FC';
      ctx.fillStyle = 'rgba(77, 171, 247, 0.24)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(78, -275);
      ctx.lineTo(126, -180);
      ctx.lineTo(78, -85);
      ctx.lineTo(44, -180);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
