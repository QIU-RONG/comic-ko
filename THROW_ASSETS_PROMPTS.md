# 《COMIC KO》投技「抓取 → 投出」美术素材清单

逻辑已经做完（命中后对手被抓 12 帧、跟随抓取者、到点按原参数击飞），但画面上投技还在用**出拳图**。这份清单列出要补的图，你出图后我接进渲染器并重截验证。

现有管线不用改：**16:9 绿幕/洋红幕 3×2 序列图 → 存进 `assets/raw/` → 我切图**。和 `ASSETS_PROMPTS.md`、`MULTI_FRAME_PROMPTS.md` 是同一套做法。

---

## 通用出图规格（两张图都适用）

- **画幅**：16:9 横屏，最高分辨率。
- **构图**：恰好 6 个全身姿势，3 列 × 2 行，彼此留足空白，任何手脚、头发、衣摆都**不能碰到相邻格或画面边缘**。
- **背景**：纯色平涂，无渐变、无地面阴影、无文字、无特效。
  - 炎刃 / 铁岳 / 夜鸦用纯荧光绿 `#00FF00`；岚用纯洋红 `#FF00FF`（她的发带和腕带含青绿色，绿幕会撞色）。
- **朝向**：全部**面朝右**。
- **比例**：与该角色现有序列图**完全相同的人物比例和大小**（站直约 480px 高）。请把现有的 `assets/raw/blaze_core.jpg`、`assets/raw/vexa_core.jpg` 连同头像一起作为参考图上传。
- **画风**：港漫 × 蜘蛛侠纵横宇宙，粗黑墨线、交叉排线阴影、赛璐璐上色，与现有图一致。
- **关键限制**：每格里**只有一个人**。投技双方是两张独立贴图由引擎叠在一起，所以炎刃的投技帧里**不能画出对手**，手部姿势要做成"正抓着看不见的东西"；被抓图里也**不能画出抓人的一方**。
- **参考图位置**：`D:\ui\comic-ko\assets\refs\`
- **输出位置**：`D:\ui\comic-ko\assets\raw\`

---

## 图 1（必做）：炎刃投技 6 帧 → 存为 `blaze_throw_seq.jpg`

**参考图**：`blaze_portrait.jpg` + `assets/raw/blaze_core.jpg`

```text
Create a 16:9 2D fighting game animation sprite sheet of the exact same fighter (BLAZE: crimson leather jacket, white tank top, white hand bandages, dark cargo pants, brown combat boots, spiky black hair) in bold Hong Kong manhua × Spider-Verse comic art style with thick black ink outlines and crisp cel shading.
Arrange 6 full-body poses cleanly in a 3-column × 2-row grid facing RIGHT, completely separated with wide empty space between figures, on a SOLID PURE FLAT NEON GREEN background (#00FF00), zero shadows, zero ground, zero text, zero VFX.
IMPORTANT: every cell shows ONLY this one fighter alone — no opponent, no second character, no body being carried or thrown. His hands must be posed as if gripping something invisible.

TOP ROW (grappling sequence):
- Top-left (throw_0 — Grab reach): lunging half-step forward, both arms thrust straight forward with open hands and spread fingers, ready to seize an opponent.
- Top-center (throw_1 — Grab contact): both hands clamped shut at chest height in front of him as if gripping an opponent's collar, elbows bent, knees bent low, pulling backward.
- Top-right (throw_2 — Hoist): bent forward at the waist, both arms swung up and back over his own shoulders as if hauling a heavy body onto his back.

BOTTOM ROW (carry and throw):
- Bottom-left (throw_3 — Back carry): standing upright with a heavy load across his shoulders, both arms hooked up and back gripping it, torso twisted, knees bent, bracing.
- Bottom-center (throw_4 — Throw release): explosive forward twist, both arms whipping down and forward to the right, torso fully rotated, jacket flying back.
- Bottom-right (throw_5 — Follow-through): recovering from the throw, leaning forward with both arms swinging down, settling back toward fighting guard.
```

### 帧段对照（炎刃投技：前摇 5 / 判定 3 / 收招 16，被抓 12 帧）

| 帧 | 阶段 | 用哪张图 |
|---|---|---|
| 0–4 | 前摇：探手 | `throw_0` |
| 5–7 | 判定：扣住（第 5 帧命中，顿帧 8 帧都停在这张） | `throw_1` |
| 8–12 | 收招前半：把对手扛上肩 | `throw_2` |
| 13–16 | 收招中段：背负蓄力 | `throw_3` |
| 17–19 | **第 17 帧释放**，甩出 | `throw_4` |
| 20–23 | 收势 | `throw_5` |

---

## 图 2（必做）：岚「被抓」6 帧 → 存为 `vexa_grabbed_seq.jpg`

QA 里的对手固定是岚，所以先出她的。被打的那一方在抓取期需要一套"被抓住 / 被扛起"的姿势。

**参考图**：`vexa_portrait.jpg` + `assets/raw/vexa_core.jpg`

```text
Create a 16:9 2D fighting game animation sprite sheet of the exact same fighter (VEXA: high black ponytail with flowing cyan-gold ribbon, cobalt-blue sleeveless mandarin-collar tunic with gold frog buttons and gold trim, dark athletic martial arts pants, black-and-cyan wrist wraps, agile combat boots) in bold Hong Kong manhua × Spider-Verse comic art style with thick black ink outlines and crisp cel shading.
Arrange 6 full-body poses cleanly in a 3-column × 2-row grid, completely separated with wide empty space between figures, on a SOLID PURE FLAT MAGENTA background (#FF00FF), zero shadows, zero ground, zero text, zero VFX.
IMPORTANT: every cell shows ONLY this one fighter alone — no opponent, no second character, no hands gripping her. She is the victim being grabbed and thrown.

TOP ROW (being seized):
- Top-left (grabbed_0 — Seized): yanked forward by the collar, body pulled off balance, both feet just leaving the ground, arms flailing, shocked expression.
- Top-center (grabbed_1 — Lifted): hanging limp in mid-air as if lifted by the waist, arms and legs dangling downward, head toward the right.
- Top-right (grabbed_2 — Draped face-down): body horizontal, belly down, head toward the RIGHT, feet toward the LEFT, arms and legs dangling down, as if draped over an invisible shoulder.

BOTTOM ROW (being thrown):
- Bottom-left (grabbed_3 — Draped face-up): body horizontal, belly up, head toward the RIGHT, feet toward the LEFT, limbs dangling, as if being flipped over an invisible shoulder.
- Bottom-center (grabbed_4 — Held overhead): body horizontal and stiff, belly up, head toward the RIGHT, feet toward the LEFT, held high above an invisible opponent's head, limbs slightly spread.
- Bottom-right (grabbed_5 — Flipped upside-down): body inverted with head down and feet up, limbs loose, as if mid-flip through the air.
```

### 哪个投技用哪张被抓图

| 投技 | 被抓姿势 |
|---|---|
| 炎刃 背负炎投 | `grabbed_2` 俯卧横搭在肩上 |
| 岚 云手过肩摔 | `grabbed_3` 仰面翻过肩 |
| 铁岳 山崩重摔 | `grabbed_4` 高举过头 |
| 夜鸦 暗影噬魂投 | `grabbed_5` 倒挂翻转 |
| 通用过渡（刚抓住、刚拎起） | `grabbed_0`、`grabbed_1` |

被抓图的锚点我会改成**身体中心（腰腹）**而不是脚底，这样才能钉在投技者的肩上。

---

## 选做：铁岳 / 夜鸦的被抓图

把图 2 的提示词里角色外貌换掉即可，背景仍用纯绿 `#00FF00`：

- 铁岳 → `titan_grabbed_seq.jpg`：swept-back dark hair, orange-and-charcoal zip tactical vest, massive gunmetal-and-orange armored mechanical gauntlets, dark armored cargo pants, heavy combat boots
- 夜鸦 → `kage_grabbed_seq.jpg`：spiky black hair with silver-violet streaks, dark high-collared long split trench coat, tattered crimson scarf, dark fingerless gloves, sleek dark tactical trousers and boots

---

## 出图后我做什么

1. 给 `tools/slice_sprites.py` 加一个只处理投技图的模式（切图 + 写 `spriteMeta.js`），**不动现有帧**。
2. `fighterRig.js`：投技的三个阶段改用 `throw_0..5`；被抓状态改用 `grabbed_*`，并调整叠放顺序（被抓者画在投技者身后）。
3. `spriteTuning.js`：给新帧标定手部打击点，让命中星形落在手上。
4. `roster.js`：把被抓者的跟随锚点（`offsetX` / `offsetY`）调到投技者肩部。
5. 重截投技三组，逐帧核对并确认 0 报错。

> **注意**：`python tools/slice_sprites.py` 现在会从头重建 `spriteMeta.js`，而它的任务表里没有 `dash_*`、`super_*`、`hadoken_charge/push/hold` 这几张图，直接跑会把这些帧从元数据里删掉。所以出图后**先别自己跑切图脚本**，交给我处理。
