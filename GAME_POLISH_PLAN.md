# 《激斗 COMIC KO》深度打磨方案（包 1 + 包 2）

> **文档定位**：面向下一阶段开发的执行级游戏设计方案，涵盖 **包一【打击感与博弈巅峰包】** 与 **包二【单人上头与教学包】**。  
> **基准版本**：已完成 P0–P3 缺陷修复、WebP Sprite Atlas 图集化、首屏分阶段懒加载与 `localStorage` 持久化。  
> **设计约束**：保持零第三方运行时依赖（原生 HTML5 Canvas 2D + ES Modules）、不破坏既有 `window.__COMIC_KO__` 与 `?qa=1` 自动化采样链路、`storage.js` 数据向后兼容。

---

## 目录

- [一、前置发现：代码内两个值得顺手根治的隐藏问题](#一前置发现代码内两个值得顺手根治的隐藏问题)
- [二、包一：打击感与攻防博弈巅峰包](#二包一打击感与攻防博弈巅峰包)
  - [2.1 攻防博弈闭环（拆投 / 防反 / 确反 / 倒地受身）](#21-攻防博弈闭环拆投--防反--确反--倒地受身)
  - [2.2 港漫级打击感与演出升级](#22-港漫级打击感与演出升级)
  - [2.3 2P 镜像异色配色](#23-2p-镜像异色配色)
- [三、包二：单人上头与新手教学包](#三包二单人上头与新手教学包)
  - [3.1 街机闯关模式（Arcade Ladder）](#31-街机闯关模式arcade-ladder)
  - [3.2 训练场「连段试炼（Combo Trials）」](#32-训练场连段试炼combo-trials)
  - [3.3 4 档分角色性格 AI](#33-4-档分角色性格-ai)
- [四、实施顺序、文件影响面与验收标准](#四实施顺序文件影响面与验收标准)

---

## 一、前置发现：代码内两个值得顺手根治的隐藏问题

在梳理现状代码制定方案时，额外核实到两处影响真实格斗平衡与训练场准确性的隐藏细节，建议在包一/包二施工时一并修复：

1. **连段伤害递减未生效**（[src/fighter.js](file:///d:/ui/comic-ko/src/fighter.js#L899)）：
   - 现状：`const scaleMult = Math.max(0.45, 1 - this.comboCount * 0.08);` 读取了受击方 `this.comboCount`（每次受击前已清零为 `0`），导致多段连招始终按 `1.0×` 满额结算。
   - 修正：改为 `attacker.comboCount`（首击 `0` → `1.0×`，后续每段递减 `8%`，保底 `0.45×`，超杀最低保底 `0.55×` 以保证连段收尾爽感）。
2. **AI 反应队列取值方向 & 训练场「受击后防」判定偏差**（[src/ai.js](file:///d:/ui/comic-ko/src/ai.js#L35) & [L160](file:///d:/ui/comic-ko/src/ai.js#L160)）：
   - 现状 L35：`this.reactionQueue.find((r) => r.executeAt >= frame)` 会命中尚未到期的最早项而非“已到期最新项”，拟人延迟形同虚设；
   - 现状 L160：`blockAfterHit` 判断 `aiFighter.comboCount >= 1`，但木桩受击时连段计数累在 `opponent.comboCount` 上，导致受击后防逻辑偏依赖 `opponent.state === 'attack'`。
   - 修正：按 `executeAt <= frame` 取最新到达项；`blockAfterHit` 改判 `opponent.comboCount >= 1 && (aiFighter.state === 'hitstun' || aiFighter.state === 'blockstun' || opponent.state === 'attack')`。

---

## 二、包一：打击感与攻防博弈巅峰包

目标：把《激斗 COMIC KO》的近身立回从“拼先手/赌无敌”升级为有来有回的街机攻防循环，同时把港漫视觉冲击力拉满。

### 2.1 攻防博弈闭环（拆投 / 防反 / 确反 / 倒地受身）

#### 1. 拆投（Throw Tech）
- **触发条件**：在 [src/game.js](file:///d:/ui/comic-ko/src/game.js) `_resolveMeleeHit` 判定投技（`move.type === 'throw'`）命中前，或在被抓前 `7` 帧（`grabFrame <= 7`）窗口内，若守方满足以下任一条件即触发拆投：
  - 守方正处于 `THROW` 攻击前摇/主动帧；
  - 守方在 `7` 帧拆投窗内按下 `throw`（`H` / 2P `Numpad0` / 触屏 `投`）。
- **物理与表现**：
  - 双方立即中断当前投技/被抓态，各获 `invulnTimer = 10`；
  - 双方反向弹开（`vx = -facing * 9.5`，短暂进入 `10` 帧不可攻击后撤硬直）；
  - 画面中点炸出青白交叉双环火花 + 漫画拟声 `拆!`，HUD 弹 `拆投` 徽标，播放清脆金属弹开音效（`sound.playThrowTech()`）。
- **收益**：消除近身压起身纯投无解的问题，且拆投不耗气、不伤血。

#### 2. 防御反击（Guard Cancel Blowback）
- **触发条件**：守方处于 `blockstun`（防御硬直）状态、在地面、且 `superMeter >= 100`（1 格气）时，输入 `前 + SP`（或 `HP + HK` 同按）。
- **机制数值**（写入角色通用招式或 `fighter.js` 专用分支 `GUARD_CANCEL`）：
  - 消耗 `100` 气；
  - `startup: 6`，`active: 5`，`recovery: 18`，`1–14` 帧全身无敌；
  - 命中造成低伤（`40` 血，不可致死，最低留 `1 HP`），强横推击飞（`knockbackX: 15`, `knockbackY: -9`, `knockdown: true`），瞬间解除角落压制；
  - 被防后处于 `-12f` 巨大破绽，防止无脑滥用。
- **视听表现**：触发瞬间闪 4 帧冷白护盾爆波 + 角色金白描边残影 + 徽标 `防反` + 专属低沉震波音。

#### 3. 确反（Punish Counter）与反击（Counter）分层
在 [src/fighter.js](file:///d:/ui/comic-ko/src/fighter.js) `receiveHit` 中将破招拆分为两级：

| 判定类型 | 触发条件 | 伤害倍率 | 额外受击硬直 | 额外顿帧 | 额外加气 | 视觉与徽标 |
|---|---|---:|---:|---:|---:|---|
| **反击（Counter）** | 命中对手 `Startup / Active` 帧 | `1.15×` | `+4f` | `+3f` | `+6` | 橙红徽标 `反击` |
| **确反（Punish）** | 命中对手 `Recovery` 收招帧（含升龙/投技/超杀打空或被防后收招） | `1.20×` | `+6f`（可接更重连段） | `+5f`（重击触发 2 帧微闪） | `+15`（并扣对手 `25` 破防槽） | 金红徽标 `确反` + 专属高频破甲音 |

- **设计目的**：明确奖励“防住大招后反打收招”的立回意识，自然教会玩家少乱凹升龙。

#### 4. 倒地受身（Quick Rise / Back Roll）
在 [src/fighter.js](file:///d:/ui/comic-ko/src/fighter.js) `launch → knockdown` 落地切换处扩展受身窗口：
- **输入窗口**：角色因击飞（非超杀终结、非投技硬倒地 `hardKnockdown`）触地前 `6` 帧至触地后 `4` 帧内：
  - 按 `↓` 或任意攻击键 → **原地快速受身**：跳过 `knockdown` 长趴地，直接进入 `12` 帧 `wakeup`（`invulnTimer = 12`），角色瞬间撑地弹起并闪白色残影；
  - 按 `←`（远离对手方向）→ **后滚受身**：进入 `18` 帧受身翻滚（`vx = -facing * 9.8`，前 `14` 帧无敌），快速拉开与压起身对手的距离；
  - 不按键 → 维持原 `KNOCKDOWN_FRAMES` 延迟起身（同样可用于打乱对手压起身节奏）。
- **视觉提示**：触发受身时脚底弹出 `受身` 小字与尘土环，让攻守双方一眼看清起身节奏变化。

---

### 2.2 港漫级打击感与演出升级

严格遵循 `game-feel` 规范（分等级反馈、绝不影响碰撞体、提供无障碍调节）：

#### 1. 港漫黑白网点冲击帧（Impact Frame）+ 动态镜头推近（Dynamic Zoom）
- **触发时机**：
  - 超必杀（`SUPER`）命中瞬间；
  - 任意招式触发 `KO` 瞬间；
  - 破防（`guardBreak`）触发瞬间（仅 1 帧）。
- **实现方案**（[src/game.js](file:///d:/ui/comic-ko/src/game.js) `_render`）：
  - **Impact Frame**：维持 `2` 帧（33ms），在角色与特效层之上叠加高对比反色滤镜（`grayscale(1) contrast(3.2) invert(1)` 1 帧 + `grayscale(1) contrast(2.8)` 1 帧）并覆一层半调网点与集中线，随后立即恢复全彩画面；
  - **Dynamic Zoom**：在 [src/game.js](file:///d:/ui/comic-ko/src/game.js) 引入平滑镜头缩放 `camZoom`（默认 `1.0`，围绕命中点 `(zoomFocusX, zoomFocusY)` 缩放，KO 慢放期间推至 `1.09×`，超杀命中瞬推 `1.06×` 后以 `ease-out` 在 240ms 内回落 `1.0`；`HUD` 与 `SuperCutin` 绘制在缩放矩阵之外，保证血条字号绝不抖动变形）。
- **无障碍舒适度开关**（同步写入 [src/storage.js](file:///d:/ui/comic-ko/src/storage.js) 并在暂停「设置」中开放）：
  - `震屏强度`：`标准 (100%)` / `柔和 (50%)` / `关闭 (0%)`；
  - `减弱闪光`：`关` / `开`（开启时禁用黑白反色 Impact Frame，并将全屏 `flashIntensity` 上限压至 `0.15`，满足光敏玩家需求且同时遵守 `prefers-reduced-motion`）。

#### 2. 补齐“小层级”触地、位移与防御反馈
| 事件 | 视觉粒子（[vfx.js](file:///d:/ui/comic-ko/src/renderer/vfx.js)） | 音效（[audio.js](file:///d:/ui/comic-ko/src/audio.js)） | 顿帧 / 震屏 |
|---|---|---|---|
| **起跳 / 落地** | 脚底左右溅开 4–6 枚灰白港漫墨点尘团（重角色铁岳规模 `1.35×`） | 轻沉脚步闷响（按体重区分低频） | 无顿帧 / 铁岳落地 `trauma 0.06` |
| **前冲 / 后撤急停** | 脚后跟拉出 3 道斜向摩擦速度丝 + 2 颗小火星 | 短促鞋底擦地高频噪音 | 无 |
| **重拳/重脚/必杀挥空** | 无多余特效（保持画面干净） | 补齐轻/重分档破空风声（`playWhiff`） | 无 |
| **飞行道具被防** | 已有防御蓝盾 + 火花 | 已有 `playBlock` | 补齐 **`2–3` 帧轻顿帧**（`_resolveProjectileHits` 的 `res.blocked` 分支），让挡波有“顶住冲击”的手感 |
| **低血量残血危机（Danger）** | 气槽微脉动 | `sound.setDanger(true)` 实装：BGM 节奏微提速 `1.12×` 并升高半音烘托决胜气氛 | 无 |

---

### 2.3 2P 镜像异色配色

- **触发规则**：
  - 当 1P 与 2P 选择同一角色（如 炎刃 vs 炎刃）时，2P 自动启用该角色的 **2P 异色方案（`altPalette`）**；
  - 选人页允许在选定角色前按 `Shift` / 点击配色小圆点主动切换 `原色 / 异色`（单机也能玩异色皮）。
- **4 套克制港漫异色滤镜与主题色**（定义在 [src/roster.js](file:///d:/ui/comic-ko/src/roster.js)，在 [src/renderer/fighterRig.js](file:///d:/ui/comic-ko/src/renderer/fighterRig.js) `_drawLitSprite` 叠加 `altFilter`，无需重画任何序列帧）：

| 角色 | 原色定位 | 2P 异色定位 | Canvas 滤镜方案（保留肤色可读、色相鲜明） | UI / 气槽配色 |
|---|---|---|---|---|
| **炎刃 (blaze)** | 烈火红夹克 | **苍炎蓝黑夹克** | `hue-rotate(195deg) saturate(1.12)` | `#1F6FD8` / `#55A8FF` |
| **岚 (vexa)** | 青蓝武道服 | **绯樱朱红武道服** | `hue-rotate(138deg) saturate(1.15)` | `#C83E5B` / `#FF6B8A` |
| **铁岳 (titan)** | 橘黄重装背心 | **军绿钢甲背心** | `hue-rotate(72deg) saturate(0.95) brightness(0.96)` | `#4F8A3A` / `#82C95E` |
| **夜鸦 (kage)** | 紫黑暗影风衣 | **血月猩红围巾风衣** | `hue-rotate(-78deg) saturate(1.22)` | `#B8293D` / `#FF526B` |

- **注意**：残影与命中闪白叠加滤镜时做字符串拼接，不覆盖原有 `brightness` 闪白效果。

---

## 三、包二：单人上头与新手教学包

目标：解决“单人打两局不知下一步干嘛”和“新手不会用取消打连段”两大核心留存问题。

### 3.1 街机闯关模式（Arcade Ladder）

#### 1. 入口与流程
- 在标题页 `#arcade-menu` 新增第 2 项 **`街机闯关`**（说明：`四关连战，挑战终极觉醒首领`），顺序调整为：
  1. `街机闯关`（单人核心循环，置顶或紧随 `1V1 对战`）
  2. `1V1 对战`
  3. `3V3 车轮战`
  4. `双人对战`
  5. `训练场`
- 玩家仅需选 1 名己方角色，点击开战直接生成 **4 关闯关表**：

| 关卡 | 对手编排 | 难度阶梯（以玩家所选基准难度为底） | 特殊机制与演出 |
|---|---|---|---|
| **STAGE 1** | 其余 3 名角色之一（随机打乱） | `easy` / 基准 -1 档 | 开局横幅 `第一关 · 炎刃 vs 岚` |
| **STAGE 2** | 其余第 2 名角色 | 基准档 | 常规三局两胜 |
| **STAGE 3** | 其余第 3 名角色 | 基准 +1 档 | 高压立回 |
| **FINAL BOSS** | **觉醒首领**（宿敌角色异色皮：炎刃↔夜鸦、岚↔铁岳） | `master`（封顶） | 血量 `1.15×`、每回合开局自带 `200` 气、脚底常驻暗紫/金焰觉醒光环、专属 Boss 开场竖排挑衅台词 |

#### 2. 续关与通关评级（S / A / B / C）
- **战败续关**：闯关中途落败时，结算页提供 **`续关再战（当前第 N 关）`**，允许原关重打（记录 `continuesUsed` 次数）。
- **4 关全通结算**：展示港漫通关大海报 + 综合评级：
  - 计分项：基础通关分 + 剩余血量加分 + 完胜局（Perfect）加分 + 最高连击加分 − 续关扣分；
  - 评级阈值：
    - **`S`**：0 续关，且 ≥ 2 次完胜或高连击高血量通关；
    - **`A`**：0 续关通关；
    - **`B`**：1–2 次续关通关；
    - **`C`**：3 次及以上续关通关。
- **持久化**（[src/storage.js](file:///d:/ui/comic-ko/src/storage.js)）：`arcadeBestByHero[heroId] = { bestGrade, bestScore, bestTimeSec, clears }`，在选人界面该角色卡片右上角可亮出已获得的最高评级徽章（如金色 `S`）。

---

### 3.2 训练场「连段试炼（Combo Trials）」

#### 1. 核心机制与交互
- **入口**：在训练场暂停页「训练设置」中新增 **`连段试炼`** 按钮（以及选人进训练场时可选「自由训练 / 连段试炼」）。
- **HUD 步骤条**（独立于对战血条下方的紧凑横向卡片条，不遮挡角色）：
  - 显示当前关卡名称（如 `炎刃 · 试炼 3/4：炎肘弹壁追击`）与招式步骤卡片序列；
  - 当前待接招式高亮边框并提示快捷按键（支持显示键位如 `I → 后/下+O(EX) → Y`）；
  - 监听 [src/game.js](file:///d:/ui/comic-ko/src/game.js) 命中事件（`attacker.slot === 0` 且命中未断连）：每成功衔接一步，对应卡片翻绿打勾 + 轻脆确认音效；
  - **断连自动重置**：一旦对手退出受击/浮空态（`comboCount` 归零），未完成步骤自动灰复，可随时按快捷复位键（或自动回满气槽与位置）零等待重试；
  - **通关演出**：最后一步命中瞬间，画布右上炸出港漫红色「**极意达成！**」印章 + 胜利音效，自动记录至 `storage.js`（`trialsCompleted`），1.4 秒后可一键进入下一关。
- **自动环境配置**：每关自动设置合适起始距离（如角落试炼直接把木桩置于右墙角）、自动补满气槽、木桩设为站立靶。

#### 2. 4 角色 × 4 关 = 16 套官方试炼清单（全部经 [src/roster.js](file:///d:/ui/comic-ko/src/roster.js) `cancelInto` 合法路径核验）

| 角色 | Lv.1 基础确认 | Lv.2 必杀取消 | Lv.3 进阶取消 / EX 追击 | Lv.4 终极超杀连段 |
|---|---|---|---|---|
| **炎刃 (blaze)** | `LP → HP`<br>刺拳 → 重直拳 | `2LP → HP → SP1`<br>蹲轻拳 → 重直拳 → 烈焰波动弹 | `JHP → HP → SP3_EX → SP2`<br>飞跃重拳 → 重直拳 → EX 流星爆炎击（弹壁）→ 炽炎升龙拳 | `LP → HP → SP1 → SUPER`<br>刺拳 → 重直拳 → 烈焰波动弹 → 烈焰崩天拳 |
| **岚 (vexa)** | `LK → HK`<br>疾步踢 → 凌空燕踢 | `LP → HP → SP3`<br>快掌 → 虎爪连击 → 残影突进掌 | `JHP → HP → SP3_EX → SP2`<br>飞燕踹 → 虎爪连击 → EX 惊雷瞬步掌（弹壁）→ 旋风升空腿 | `2LP → HP → SP1 → SUPER`<br>下盘快掌 → 虎爪连击 → 疾风月牙刃 → 苍龙裂空掌 |
| **铁岳 (titan)** | `LP → HP`<br>重装刺拳 → 铁甲摆拳 | `2LP → HP → SP1`<br>蹲铁槌 → 铁甲摆拳 → 碎地冲击波 | `HP → SP3_EX → SP2`<br>铁甲摆拳 → EX 战车贯山撞（弹壁）→ 擎天重锤拳 | `LK → HK → SP2 → SUPER`<br>重靴蹬击 → 山岳裂踢 → 擎天重锤拳 → 山岳碎地轰 |
| **夜鸦 (kage)** | `LP → HP`<br>影刺 → 紫炎裂爪 | `2LP → HP → SP1`<br>暗影扫刺 → 紫炎裂爪 → 暗影蚀波 | `SP3 → LP → HP → SP2`<br>鸦影瞬移（绕背）→ 影刺 → 紫炎裂爪 → 紫雷裂爪 | `LP → HP → SP1 → SUPER`<br>影刺 → 紫炎裂爪 → 暗影蚀波 → 暗影蚀月破 |

*(注：实装后将用无头 Chrome 逐关实测 16 套连段，确保每套在正常帧数与距离下 100% 可稳定打出，若第 3 关弹壁后追击高度需微调起步位置，则在试炼配置中预设墙角起点 `startX`)*。

---

### 3.3 4 档分角色性格 AI

重写 [src/ai.js](file:///d:/ui/comic-ko/src/ai.js)，从“单套随机概率表”升级为 **难度参数表 + 角色性格权重表 + 反应状态机**。

#### 1. 四档难度阶梯（同步更新标题页难度开关与 `storage.js` 白名单）

| 难度档 | 拟人反应延迟 | 防御率 | 防空率 | 连段确认 | 拆投/受身/防反 | 目标玩家 |
|---|---:|---:|---:|---|---|---|
| **简单 (`easy`)** | `24f`（400ms） | `15%` | `5%` | 不主动接必杀/超杀，经常留收招破绽 | 无 | 纯新手体验爽打与练确反 |
| **普通 (`normal`)** | `15f`（250ms） | `35%` | `20%` | 偶发 `LP/HP → SP` 或超杀收尾 | `20%` 受身 | 默认街机轻松对局 |
| **困难 (`hard`)** | `9f`（150ms） | `58%` | `48%` | 稳定普攻接必杀 + 命中确认超杀 | `45%` 受身 / `30%` 拆投 / `25%` 防反 | 动作/格斗爱好者 |
| **宗师 (`master`)** | `6f`（100ms，仍绝不 0 帧读指令） | `74%` | `68%` | 完整压制、主动抓确反、墙角 EX 弹壁追击 + 超杀斩杀 | `70%` 受身 / `55%` 拆投 / `50%` 防反 | 高手与街机最终 Boss |

#### 2. 4 名角色战术画像（`AI_PROFILES`）
- **炎刃（均衡波升）**：中远距离高权重 `SP1` 波动牵制 → 对手跳波立刻 `SP2` 炽炎升龙防空 → 贴身 `LP → HP → SP3` 压制。
- **岚（高速压制）**：高频率前冲 `DASH` 与快节奏低踢 `LK` / `2LP` 贴脸，偏好 `SP3` 突进穿插与 `HK` 差合，后撤拉开再二次突进。
- **铁岳（霸体重装）**：中距频繁释放下段 `SP1` 碎地波逼对手起跳；看到对手出招前摇时，有针对性使出带霸体的 `SP3` 烈冲撞或 `SP2` 硬抗换血；贴身极高投技（`THROW`）权重。
- **夜鸦（控场刺客）**：远距高频 `SP1` 紫炎波控场，监测到对手发波或处于远/中距停顿时触发 `SP3` 鸦影瞬移绕背，落地立刻接 `LP/HP` 奇袭或 `THROW` 心理择。

---

## 四、实施顺序、文件影响面与验收标准

### 4.1 推荐分批实施路线（零冲突并行）

| 阶段 | 包含内容 | 核心涉及文件 |
|---|---|---|
| **Phase 1：战斗核心与打击感（包一）** | 修连段递减 Bug + 拆投/防反/确反/受身 + Impact Frame/Dynamic Zoom + 小层级尘埃与防波顿帧 + 舒适度设置 + 2P 镜像异色 | [fighter.js](file:///d:/ui/comic-ko/src/fighter.js), [game.js](file:///d:/ui/comic-ko/src/game.js), [roster.js](file:///d:/ui/comic-ko/src/roster.js), [audio.js](file:///d:/ui/comic-ko/src/audio.js), [vfx.js](file:///d:/ui/comic-ko/src/renderer/vfx.js), [fighterRig.js](file:///d:/ui/comic-ko/src/renderer/fighterRig.js), [hud.js](file:///d:/ui/comic-ko/src/renderer/hud.js), [storage.js](file:///d:/ui/comic-ko/src/storage.js), [main.js](file:///d:/ui/comic-ko/src/main.js), [index.html](file:///d:/ui/comic-ko/index.html), [styles.css](file:///d:/ui/comic-ko/styles.css) |
| **Phase 2：AI 重写与街机闯关（包二前半）** | 修 `ai.js` 队列与训练桩 Bug + 4 档分角色 AI + 街机 4 关闯关流程、Boss 觉醒态、续关与 S/A/B/C 评级持久化 | [ai.js](file:///d:/ui/comic-ko/src/ai.js), [game.js](file:///d:/ui/comic-ko/src/game.js), [storage.js](file:///d:/ui/comic-ko/src/storage.js), [main.js](file:///d:/ui/comic-ko/src/main.js), [index.html](file:///d:/ui/comic-ko/index.html), [styles.css](file:///d:/ui/comic-ko/styles.css) |
| **Phase 3：训练场连段试炼（包二后半）** | 新建 `src/trials.js`（16 套试炼配置与推进判定器）+ 顶部步骤条 HUD + 印章通关演出与进度持久化 | `src/trials.js`（新建）, [game.js](file:///d:/ui/comic-ko/src/game.js), [main.js](file:///d:/ui/comic-ko/src/main.js), [storage.js](file:///d:/ui/comic-ko/src/storage.js), [index.html](file:///d:/ui/comic-ko/index.html), [styles.css](file:///d:/ui/comic-ko/styles.css) |

### 4.2 实机验收硬指标（每阶段完成后用无头 Chrome 自动化复测）
1. **包一验收**：
   - 单元测试验证：连段递减生效（第 2 段 < 原伤、不低于 `0.45×`）；双人同步按投触发拆投弹开且 0 伤；防硬直中 `前+SP` 扣 100 气出防反；打中对手 `recovery` 返回 `punish: true`；触地按 `←` 进入后滚受身。
   - 实机截图验证：KO/超杀 2 帧冲击帧与镜头推近无 HUD 变形；减弱闪光开启后 0 全屏反色；炎刃 vs 炎刃镜像战 2P 呈现苍炎蓝黑异色且轮廓锐利；落地尘土与防御波顿帧生效。
2. **包二验收**：
   - 实机验证 4 档难度切换持久化、AI 反应延迟队列正确读取历史帧、不同角色 AI 招式分布显著分化；
   - 跑通 1 轮街机 4 关流程（验证 Boss 血量/开局 200 气/通关评级写入 `localStorage`）；
   - 自动化脚本实测全部 **16 套连段试炼** 均可被正常输入打通并触发通关印章与进度保存；
   - 全流程 `consoleErrors: 0`、`pageExceptions: 0`、`httpErrors: 0`，`?qa=1` 采样模式零回归。
