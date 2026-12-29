# 《COMIC KO》高频核心动作真多帧动画补图指南（方案 C 第二步）

游戏引擎与切帧脚本现已**原生支持多帧连播动画**：
- 你无需改任何一行代码，只要为任意想升级成“真《拳皇》多帧连播”的角色生成下面 **2 张 3×2 序列图**，发给我或放进 `assets/raw/` 后运行 `python tools/slice_sprites.py`，游戏就会自动切换为真正的多帧动画（同时叠加三段式动力学错切、残影与港漫挥击弧光）！
- **建议先从最常玩的主角 炎刃（BLAZE）开始试验 2 张图**，看到明显差异后再补其他 3 位。

---

## 角色 1：炎刃 BLAZE（先上传 `assets/refs/blaze_portrait.jpg` + `assets/raw/blaze_core.jpg` 作为参考）

### 图 1：`blaze_loco_seq.jpg`（待机 3 帧呼吸律动 + 冲刺跑步 3 帧循环）
```text
Create a 16:9 2D fighting game animation sprite sheet of the exact same fighter (BLAZE: crimson leather jacket, white tank top, white hand bandages, dark cargo pants, brown combat boots, spiky black hair) in bold Hong Kong manhua × Spider-Verse comic art style with thick black ink outlines and crisp cel shading.
Arrange 6 full-body poses cleanly in a 3-column × 2-row grid facing RIGHT, completely separated with wide empty space between figures, on a SOLID PURE FLAT NEON GREEN background (#00FF00), zero shadows, zero ground, zero text, zero VFX.

TOP ROW (3-frame looping fighting idle stance animation — subtle rhythmic martial arts bounce):
- Top-left (idle_0): fighting stance, knees bent low, fists raised near guard, leaning slightly back.
- Top-center (idle_1): fighting stance mid-bounce, torso slightly taller, lead fist bobbing forward, jacket flaps lifting slightly.
- Top-right (idle_2): fighting stance peak anticipation, shoulders slightly coiled forward, ready to strike.

BOTTOM ROW (3-frame looping forward sprint/dash run cycle):
- Bottom-left (walk_0): contact stride, right leg reaching far forward, left leg pushing off behind, torso leaning forward aggressively.
- Bottom-center (walk_1): passing stride, body low and compressed, left knee driving forward past right leg, arms pumping tightly.
- Bottom-right (walk_2): opposite contact stride, left leg reaching far forward, right leg extended behind, jacket flying backward.
```

### 图 2：`blaze_atk_seq.jpg`（重拳 3 帧「蓄力→出拳→收势」+ 鞭腿 3 帧「提膝→鞭腿→收腿」）
```text
Create a 16:9 2D fighting game attack animation sprite sheet of the exact same fighter (BLAZE: crimson leather jacket, white tank top, white hand bandages, dark cargo pants, brown combat boots, spiky black hair) in bold Hong Kong manhua × Spider-Verse comic art style with thick black ink outlines and crisp cel shading.
Arrange 6 full-body poses cleanly in a 3-column × 2-row grid facing RIGHT, completely separated with wide empty space between figures, on a SOLID PURE FLAT NEON GREEN background (#00FF00), zero shadows, zero ground, zero text, zero VFX.

TOP ROW (3-frame Heavy Punch sequence):
- Top-left (punch_0 — Startup windup): torso twisted away, right fist cocked far back behind shoulder, knees bent deep for power.
- Top-center (punch_1 — Active impact): explosive full-extension cross punch straight to the right, shoulder driven forward, back foot pivoting hard.
- Top-right (punch_2 — Recovery follow-through): arm retracting with momentum, torso easing back toward fighting guard.

BOTTOM ROW (3-frame High Roundhouse Kick sequence):
- Bottom-left (kick_0 — Startup chamber): pivoting on left standing foot, right knee snapped high across body ready to whip out.
- Bottom-center (kick_1 — Active impact): full-extension high roundhouse kick whipping straight up-right, torso leaned back for balance.
- Bottom-right (kick_2 — Recovery landing): kicking leg folding back down toward ground, arms stabilizing guard.
```

---

## 其他 3 位角色快速复用规则
把上面两段提示词中的角色外貌描述替换掉，并匹配背景色即可：
- **岚 VEXA**（存为 `vexa_loco_seq.jpg` / `vexa_atk_seq.jpg`）：背景必须用 **`#FF00FF` 纯洋红（SOLID PURE FLAT MAGENTA）**，参考图传 `assets/refs/vexa_portrait.jpg` + `assets/raw/vexa_core.jpg`。
- **铁岳 TITAN**（存为 `titan_loco_seq.jpg` / `titan_atk_seq.jpg`）：背景用 `#00FF00` 纯绿，参考图传 `assets/refs/titan_portrait.jpg` + `assets/raw/titan_core.jpg`。
- **夜鸦 KAGE**（存为 `kage_loco_seq.jpg` / `kage_atk_seq.jpg`）：背景用 `#00FF00` 纯绿，参考图传 `assets/refs/kage_portrait.jpg` + `assets/raw/kage_core.jpg`。
