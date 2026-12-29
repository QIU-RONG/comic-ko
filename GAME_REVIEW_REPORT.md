# 《激斗 COMIC KO》完整游戏审查与实机评测报告

> 评测时间：2026-12-29
> 评测范围：全量源码走读（`src/` 全部 19 个模块、`index.html`、`styles.css`、`server.mjs`）、美术与特效元数据静态审计、无头 Chrome 全流程真实输入试玩（PC `1280×720` + 手机横屏 `844×390` 共 13 个关键界面与战斗场景逐像素核查）。

---

## 1. 总体结论

**《激斗 COMIC KO》是一款完成度极高、视觉风格高度统一、零第三方运行时依赖的原生 HTML5 Canvas 2D 港漫街机格斗游戏。**

此前制定的三份核心改版方案（`UI_REDESIGN_PLAN.md`、`COMBAT_MOTION_PLAN.md`、`VFX_REDESIGN_PLAN.md`）中的主要目标均已高质量落地：
- **视觉与 UI**：从早期“斜切红黄贴纸堆砌”成功转型为真正的港漫分格美学——12° 斜切纸面封面、竖排手写书法大字、双色对峙选人框、极简纸白梯形血条、超必杀两格分镜与 KO 三格分镜极具张力。
- **美术与特效资产**：角色已由早期“每人 12 张静态图”扩充至 **394 张透明动作序列帧**，特效由“6 张静态贴图”升级为 **140 张手绘序列帧 + 连通域碎块物理消散 + 局部受光渲染**。
- **实机运行稳定性**：全流程试玩 **0 控制台报错、0 运行时异常、0 美术资源 404**（仅浏览器默认请求 `/favicon.ico` 返回 404）。

与此同时，通过源码交叉比对与帧级实机测试，定位到 **4 个确切的游戏逻辑/判定缺陷**、**2 项线上部署性能与架构冗余问题**，以及 **4 处跨端 UI 细节瑕疵**，详见第 4～6 节。

---

## 2. 工程架构与资产盘点

### 2.1 静态资产审计结果

| 资产类别 | 目录 / 元数据 | 数量 | 校验结果 |
|---|---|---|---|
| 角色动作序列帧 | `assets/sprites/{blaze,vexa,titan,kage}/` | **394 张**（炎刃 103，岚/铁岳/夜鸦各 97） | 100% 匹配 `SPRITE_META.fighters`，0 缺失、0 未索引文件 |
| 技能手绘特效帧 | `assets/vfx/*.png` | **140 张**（20 组 `SKILL_FX_CLIPS` + 基础图） | 100% 匹配 `SPRITE_META.vfx`，四角色均覆盖 8 个核心重招/必杀 |
| 立绘 / 分镜 / 舞台 | `assets/*.jpg`、`assets/ui/*` | **18 张**（立绘 4、超杀图 4、抠图 4、头像 4、天台 1、剪影 1） | 全部正常加载，裁切比例已做防拉伸适配 |
| 本地子集化字体 | `assets/fonts/*.woff2` | **16 个字体分片**（`KO Brush` / `KO Sans` / `KO Num`） | 首帧通过 `document.fonts.load` 预热，含 SIL OFL 许可 |
| 音频资源 | `src/audio.js`（Web Audio API） | **0 外部音频文件** | 纯实时合成音效 + 132/148 BPM 动态加速 BGM |

### 2.2 核心代码模块职责

| 模块 | 文件 | 规模 | 核心职责与评价 |
|---|---|---|---|
| 入口与界面交互 | `index.html` / `styles.css` / `src/main.js` | ~3,350 行 | 标题、选人、多层暂停（出招表/设置/训练设置/二次确认）、结算、320ms 斜切分格转场、全键盘导航与移动端虚拟摇杆/按键 |
| 主循环与对局规则 | `src/game.js` | 1,259 行 | 60fps 固定步长（`FIXED_DT = 16.67ms`）、DPR 自适应画布、1V1（BO3）/ 3V3 车轮战（胜方留气回血 20%）/ 双人同机 / 训练场、碰撞结算、Trauma² 震屏、QA 确定性采样 |
| 角色状态机与物理 | `src/fighter.js` | 982 行 | 15 种角色状态、3f 起跳预备与 4f 落地缓冲、前冲/无敌疾退/翻滚、连段伤害递减（保底 45%）、破招（1.2×）、霸体（40% 承伤）、破防槽与眩晕、弹地/弹壁、投技抓取跟随、弹道视觉平滑追帧 |
| 输入与搓招解析 | `src/input.js` / `src/constants.js` | 293 行 | 相对朝向 1～9 方向换算、15f 双击前冲/疾退、12f 环形队列搓招匹配（`623` > `236` / `214` / `236236`）、`SP` 一键必杀与 6f 动作缓冲 |
| 角色与招式数据 | `src/roster.js` / `src/spriteTuning.js` | 499 行 | 四名角色基础三维、15 招完整帧数表（启动/持续/收招/伤害/削血/破防值/硬直/击退/取消表）及手工标定的手脚打击点像素坐标 |
| 拟人 AI 与木桩 | `src/ai.js` | 173 行 | 15f（普通）/ 8f（困难）感知延迟队列（杜绝 0 帧读指令）、远/中/近立回、概率防空与命中确认接超杀；4 种训练木桩行为 |
| 角色与特效渲染 | `src/renderer/{fighterRig,skillFx,skillFxDefs,vfx}.js` | ~7,130 行 | 三段式动作帧映射、破风速度弧线、残影色散、`source-atop` 局部受光、数据驱动技能特效播放器（蓄力/爆发/飞行/命中冲击/连通域碎块消散） |
| 舞台、HUD 与分镜 | `src/renderer/{stage,hud,superCutin}.js` | ~1,546 行 | 宽幅涂鸦天台平移与地面裂痕、12° 梯形血条与帧数优势面板、超必杀两格 / KO 三格港漫切屏分镜 |
| 离线生产与 QA 工具 | `tools/`、`tools/qa/` | 24 个脚本 | 序列帧切图去底、锚点标定、字体构建、全角色 32 招/19 非攻击状态逐帧自动化连拍审查器 |

---

## 3. 角色设计与核心体验亮点

### 3.1 四名角色差异化矩阵

| 角色 | 定位 | 血量 | 前走 / 后退 / 跳跃 | 体型系数 | 核心机制特色 |
|---|---|---|---|---|---|
| **炎刃 (BLAZE)** | 均衡炎拳主角 | 1000 | `5.4` / `4.3` / `-20.5` | `1.00` | 标准波动 + 无敌升龙（弹地）+ 突进肘（EX 弹壁），全能易上手 |
| **岚 (VEXA)** | 高速武道侠女 | 940 | `6.5` / `5.2` / `-21.8` | `0.96` | 全场最快 3f 轻拳、`14.5` 高速风刃、高机动穿透突进 |
| **铁岳 (TITAN)** | 重装霸体铁拳 | 1160 | `4.6` / `3.7` / `-19.2` | `1.14` | 贴地下段碎岩波逼跳、`SP2`/`SP3`/`SUPER` 自带 1～3 Hit 霸体、148 伤弹地重投 |
| **夜鸦 (KAGE)** | 暗影控场刺客 | 960 | `6.0` / `4.9` / `-20.9` | `1.02` | EX 三连冥界影波、`SP3` 无敌绕背瞬移（可取消接普攻/超杀，EX 自带绕背斩击弹壁） |

### 3.2 值得肯定的格斗手感细节
1. **Hitstop 零吞键**：`src/game.js` 在顿帧冻结物理期间依然逐帧执行 `input.sampleFromKeys()`，连段取消输入手感顺畅。
2. **命中点与特效锚定统一**：通过 `src/spriteTuning.js` 标定真实手脚像素坐标，命中火花、破风速度线与飞行道具出手点三者合一；且 `Projectile.getVisualPos()` 在不改动逻辑判定框的前提下实现了掌心平滑追帧。
3. **受击闪白与震屏按真实时间衰减**：受击闪白（`flashRemainMs = 32ms`）与 `Trauma²` 相机微震均使用渲染真实时间 `realDt` 衰减，彻底消除了高顿帧重招期间“人物长时间惨白曝光”和“画面停偏抖动”的老问题。
4. **贴身防闪翻与同帧拆投**：自动转向设有 `26px` 滞后死区（`src/fighter.js:415`）防止越顶鬼畜镜像；同帧双方投技互抓自动相杀（`src/game.js:874`），符合街机格斗规范。

---

## 4. 确切缺陷清单（建议优先修复）

### Bug 1 [P0·判定]：浮空击飞（`launch` / 空中 `ko`）人物画面与物理受击框垂直错位约 110px
- **现象**：实机测试开启 `F2` 判定框时（如岚超必杀挑飞铁岳），被击飞角色在半空中整个人物贴图悬浮在绿色受击框（`Hurtbox`）上方一大截，受击框挂在角色小腿以下的空气中，整个胸口和头部完全裸露在受击框外。
- **原因**：
  - `src/renderer/fighterRig.js` 第 1355 行与第 1384 行在 `state === 'launch'` 和空中 `state === 'ko'` 时，对画面精灵硬编码上移了 `nudgeY = -110`；
  - 但 `src/fighter.js` 第 224～229 行的 `getHurtbox()` 完全未感知该视觉偏移，仍按站立态 `[this.y - 228 * s, this.y]` 计算受击框。
- **影响**：实战进行浮空追击或弹地追击（Juggle）时，攻击对手身体会挥空，攻击对手脚底下方空气反而命中。
- **修法**：校准 `launch_0/1/2` 精灵锚点 `ay` 以去掉或减小 `nudgeY = -110`，或在 `getHurtbox()` 中当 `this.state === 'launch'` 时同步上移受击框 `y` 区间，使绿框严格包裹浮空人体躯干。

### Bug 2 [P0·输入]：搓招 `→↓↘ + 重拳/重脚` 未按 `Shift` 也会强制耗气出 EX 升龙
- **现象**：开局默认赠送 100 气（1 格），玩家在不按 `Shift` 的情况下用键盘搓出普通重升龙（`623 + I` 或 `623 + K`），会直接消耗 100 气放出 `SP2_EX`（单元测试实测 `resolveAction` 返回 `'SP2_EX'`，而同样不按 `Shift` 搓 `236 + I` 返回 `'SP1'`）。
- **原因**：`src/input.js` 第 181～190 行运算符漏了 `&& wantEx`：
  ```js
  // 现状（src/input.js:182）：只要按了 HP 或 HK 就恒为 true，无视了 wantEx
  if ((attackPunch || attackKick) && this._matchSeq([[6], [2], [3]], frame, MOTION_WINDOW + 3)) {
    return this._pushBuffer(jp.hp || jp.hk || wantEx ? 'SP2_EX' : 'SP2', frame);
  }
  ```
  对比第 185 行 `236`（`jp.hp && wantEx`）和第 188 行 `214`（`(jp.hp || jp.hk) && wantEx`），以及出招表文案“搓招版按住 `Shift` + 重拳 / 重脚”，此处明显是布尔条件笔误。
- **修法**：将第 182 行改为 `((jp.hp || jp.hk) && wantEx) ? 'SP2_EX' : 'SP2'`（或直接 `wantEx ? 'SP2_EX' : 'SP2'`）。

### Bug 3 [P1·连段]：全角色波动技 `SP1` 配置的 `cancelInto: ['SUPER']` 永远无法触发
- **现象**：`src/roster.js` 为四名角色的 `SP1` 全部配置了 `cancelInto: ['SUPER']`（第 92、157、222、287 行），设计意图是支持经典的“发波命中/被防确认接超必杀（Super Cancel）”。但实机在训练场满气贴身放 `SP1` 命中对手后，于 `SP1` 收招帧内按超必杀键 `Y`，完全无法取消。
- **原因**：
  - `src/fighter.js` 第 290 行 `canStartMove()` 要求 `this.state === 'attack' && this.currentMove && (this.moveHasHit || this.moveWasBlocked)` 才允许触发 `cancelInto`；
  - 近战命中 `_resolveMeleeHit`（`src/game.js:886-887`）更新了 `attacker.moveHasHit` / `moveWasBlocked`，但飞行道具命中 `_resolveProjectileHits`（`src/game.js:970-1018`）漏掉了该标记。
- **修法**：在 `_resolveProjectileHits` 判定生效后，若 `attacker.state === 'attack' && attacker.currentMove === pr.move`（或匹配 `pr.moveKey`），同步设置 `attacker.moveHasHit = !res.blocked; attacker.moveWasBlocked = Boolean(res.blocked);`。

### Bug 4 [P1·统计]：结算页战绩漏算所有飞行道具伤害/连击，且双人模式胜方数据错位
- **现象**：
  1. 用波动弹（`SP1` / `SP1_EX`）打出的伤害，或以波动弹收尾创造的最高连击数，均未被计入结算页“最高 X 连击 · 伤害 Y”；
  2. 在 `1v1_pvp` 双人同机模式下若 2P 获胜，结算页标题显示“XX(2P) 胜”，下方展示的却是 1P 的连击与伤害。
- **原因**：
  - `src/game.js` 第 919～922 行仅在 `_resolveMeleeHit` 中写了 `if (attacker.slot === 0) { this.matchStats.totalDamage += ... }`；
  - `_resolveProjectileHits` 中没有任何 `matchStats` 统计逻辑；
  - `matchStats` 未按 `[slot0, slot1]` 分别记录，`_finishMatch(winnerSlot)`（`src/game.js:1058`）始终只传 1P 的统计。
- **修法**：将 `matchStats` 改为按 `[0, 1]` 双槽位统计，抽一个公共 `_recordHitStats(attacker, damage)` 在近战与飞行道具命中处统一调用；双人模式结算展示胜方槽位数据，人机模式展示 1P 数据（若惜败可明确标注“本局战绩：……”避免与右上角电脑胜者台词混淆）。

---

## 5. 性能、工程瘦身与线上部署建议

### 5.1 首屏 550+ 散装请求带来的“菜单交互静默期”（线上部署高优先级）
- **现状实测**：`src/main.js` 第 32 行在 `bootstrap()` 顶部直接 `await loadAssets(ctx)`，一次性并发请求 **552 个静态图片文件**，并在主线程同步执行 `bakeSkillClips`（像素遍历去杂边 + 连通域碎块切分）与 `buildFighterPartAtlases`。
- **风险**：本地回环（`127.0.0.1`）实测就绪耗时约 **2,580ms**；而 `#screen-title` 是静态 DOM，页面打开第 100ms 就已完整渲染在屏幕上，但所有菜单点击和键盘监听都要等 `await loadAssets(ctx)` 结束后才挂载。一旦部署到公网服务器，首次访问在普通网速下会出现 **5～15 秒“标题菜单看得见却点不动”的假死期**。
- **优化建议**：
  1. **最小改动方案**：在 `#stage-frame` 内加一个极简港漫风加载进度条/遮罩（在 `loadAssets` 中按 `Promise` 完成计数实时刷新百分比），加载完毕后再揭开标题菜单；或者先绑定标题/选人 UI 事件，仅在进入对战前确保所选角色序列帧加载完成。
  2. **进阶打包方案**：用 `tools/` 脚本将每名角色的 ~100 张序列帧合并为 1～2 张 WebP Sprite Atlas 图集，HTTP 请求数可从 550+ 直接降至 **20 个以内**，体积也可再降 50%～70%。

### 5.2 清理已退役的旧版回退渲染代码
目前四名角色与天台背景均已拥有完整高精原画，以下早期程序化回退代码在正常游玩中已不再执行，但仍在增加启动耗时与维护成本：
1. **`src/renderer/spriteParts.js`（约 25KB）+ `src/assets.js:97`**：每次启动仍在后台栅格化 4 名角色的全套 2× SVG 骨骼部件 Canvas，而 `FighterRenderer.renderFighter`（`src/renderer/fighterRig.js:540-545`）检测到位图序列帧后直接走 `_renderBitmapFighter` 返回，这套离屏图集完全闲置。
2. **`src/renderer/fighterRig.js` 第 1～765 行**：旧版关节骨骼姿态表与装配绘制函数已不再触发，拆分或移除后该文件体积可减少约 37%。
3. **`src/renderer/stage.js` 第 77～455 行**：`stage_rooftop.jpg` 加载成功后在第 75 行直接 `return`，下方 380 行几何楼宇/涂鸦绘制代码已不再执行。

---

## 6. UI 与跨端交互细节打磨清单

1. **暂停菜单与结算页按钮的焦点双层边框**
   - **位置**：`styles.css`（`.pause-action-item:focus-visible` 与第 1515 行 `.result-btn:focus-visible`）
   - **现象**：键盘方向键切换或鼠标移入调用 `.focus()` 时，按钮已拥有 `.active` 的不规则纸白墨刷高亮底，同时又触发了 `:focus-visible` 的 `2px solid` 直角白线外框，在实机画面上呈现“白墨刷外面套一圈直角白框”的双重描边。
   - **建议**：对 `.title-menu-item.active:focus-visible`、`.pause-action-item.active:focus-visible`、`.result-btn.active:focus-visible` 设置 `outline: none;`（保留未激活按钮在纯 Tab 聚焦时的 `focus-visible` 即可）。

2. **手机横屏（`844×390`）右下角触控键压住 2P 气槽**
   - **位置**：`styles.css` 第 1574～1708 行 `#touch-controls`、`src/renderer/hud.js` 第 368 行 `_drawBottomMeters`
   - **现象**：在 `844×390` 手机横屏实机截图中，16:9 舞台两侧黑边能容纳部分虚拟键，但右下角 `LK` 键仍压在 2P 气槽右段与气槽数字上；顶部 `44×44` 暂停按钮（`#battle-menu-tag`）在 `390px` 高度屏幕上占比略大。
   - **建议**：触屏模式开启时，可将底部 HUD 气槽向画面内侧微移或上提少许，或微调 `#touch-controls` 在超窄高视口下的缩放比例。

3. **残留未用字段文案不一致**
   - **位置**：`src/roster.js` 第 260 行
   - **现象**：夜鸦的 `signatureList` 写着 `暗影蚀波（轻快/重慢双速控场紫炎）`，实际代码中 `SP1` 为固定单速 `11.5`（当前 UI 出招表读取的是 `moveGuide`，不受影响，但建议清理或对齐 `signatureList` 以免后续误用）。

4. **缺少网站图标（`favicon`）**
   - **位置**：`index.html` `<head>`
   - **现象**：全流程唯一一条 HTTP 404 来自浏览器自动请求的 `/favicon.ico`。补一行 `<link rel="icon" href="data:..." />` 或本地图标即可实现彻底零 404。

---

## 7. 建议迭代优先级

| 优先级 | 任务项 | 涉及文件 | 预估改动量 |
|---|---|---|---|
| **P0** | 修复 `623 + 重拳/重脚` 无 `Shift` 误耗气出 EX 升龙 | `src/input.js` | 1 行 |
| **P0** | 对齐 `launch` / 空中 `ko` 浮空人物贴图与 `getHurtbox()` 垂直位置 | `src/fighter.js` / `src/renderer/fighterRig.js` | ~15 行 |
| **P1** | 补齐飞行道具命中对 `moveHasHit` / `moveWasBlocked` 的标记，打通 `SP1 -> SUPER` 取消 | `src/game.js` | ~8 行 |
| **P1** | 补齐飞行道具伤害/连击统计，并按槽位区分 1P / 2P 结算战绩 | `src/game.js` / `src/main.js` | ~30 行 |
| **P1** | 增加首屏资源加载进度遮罩，并移除启动时废弃的 `buildFighterPartAtlases()` 调用 | `index.html` / `styles.css` / `src/main.js` / `src/assets.js` | ~60 行 |
| **P2** | 消除 `.active:focus-visible` 双层外框、微调手机横屏触控与气槽避让、补 `favicon` | `styles.css` / `index.html` | ~20 行 |
| **P3** | 清理 `spriteParts.js`、`fighterRig.js` 旧骨骼段与 `stage.js` 几何天台死代码；评估序列帧合并图集 | `src/renderer/*` / `tools/*` | 结构瘦身 |
