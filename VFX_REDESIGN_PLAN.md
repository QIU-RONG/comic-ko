# COMIC KO 技能特效修改方案

> 依据：2026-12-26 下午的代码，以及训练模式连拍。
> 连拍范围：四名角色的 SP1、SP2，炎刃和岚的超必杀。
> SP3、EX 招式，铁岳和夜鸦的超必杀只看了代码。
> 行号会随修改变动，以函数名为准。

---

## 1. 为什么像贴图

**因为它就是贴图：每种特效从出现到消失，始终是同一张静态图。** 原画本身不差，问题在用法。

| # | 原因 | 画面表现 | 代码位置 |
|---|---|---|---|
| 1 | 每种元素只有 1 张图，没有动画帧 | 火舌的形状从头到尾不变，只有整体缩放、旋转、变透明 | `assets/vfx/` 共 6 张图 |
| 2 | 同一张图反复叠加 | 炎刃升龙同时画 3–4 张相同火焰；岚的超必杀同时画 7 张相同风刃 | `vfx.js` `renderWorldBack`、`renderWorld`；`fighterRig.js` `_renderBitmapFighter` |
| 3 | 没有起手和收尾 | 火球第一帧就是完整大小；结束时整张图一起变淡 | 各特效的 `globalAlpha = t * n` |
| 4 | 不从手上发出 | 炎刃的火球出现在腰部，比手掌低约 40px；岚和夜鸦也偏低 | `spawnSkillCast` 的固定偏移、弹道的 `y` |
| 5 | 不影响周围 | 大火就在身边，人物、对手和地面没有任何受光变化 | 没有光照层，也没有使用发光混合 |
| 6 | 盖住人物 | 炎刃超必杀时，火焰盖住他的脸和上半身，看不到出拳 | `fireBeam` 画在人物前面 |
| 7 | 跟着人物平移 | 铁岳跳起来时，地上的碎石也跟着飞上天 | `fighterRig.js` 按人物坐标绘制 `earth_wave` |

所以继续加发光、加粒子、加震屏都解决不了。**必须先让图形本身动起来。**

---

## 2. 目标

每个技能都要经过四个阶段，并且每个阶段的**轮廓不同**：

| 阶段 | 时长 | 要看到什么 |
|---|---|---|
| 蓄力 | 招式的启动帧 | 能量向手或脚聚拢，由小变大 |
| 爆发 | 2–3 帧 | 最大、最亮、最简单的形状，几乎只有白和主色 |
| 持续 | 招式的有效帧 | 形状不断流动，沿出招方向有明显走势 |
| 消散 | 10–14 帧 | 从边缘破碎、断开，变成小块和烟，不整体变淡 |

**节奏**：特效图形每 4–5 帧换一次形状（约 12–15 张/秒），位置仍按 60 帧移动。这样更像手绘漫画动画，也不会像平滑缩放的贴图。

---

## 3. 技术做法

### 3.1 用现有图片生成动画帧（先做这个）

不用等新素材。加载时把每张静态图处理成两组小图：

- **流动帧 8 张**：让像素沿火焰或风的方向弯曲流动，首尾相接循环。
- **消散帧 6 张**：用噪声从边缘咬出缺口，缺口边缘留一圈墨线。

```js
function bakeFlow(img, { width = 320, frames = 8, amp = 12, anchor }) {
  const w = width;
  const h = Math.round((img.naturalHeight / img.naturalWidth) * w);
  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  const sg = src.getContext('2d', { willReadFrequently: true });
  sg.drawImage(img, 0, 0, w, h);
  const from = sg.getImageData(0, 0, w, h).data;

  return Array.from({ length: frames }, (_, f) => {
    const phase = (f / frames) * Math.PI * 2;
    const out = new ImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const v = y / h;
        const k = Math.min(1, Math.hypot(u - anchor[0], v - anchor[1]) * 1.4);
        const dx = (Math.sin(v * 11 + u * 4 - phase) + 0.5 * Math.sin(v * 23 - phase * 2)) * amp * k;
        const dy = (Math.cos(u * 10 - v * 3 - phase) + 0.5 * Math.cos(u * 21 - phase * 2)) * amp * k;
        const sx = Math.round(x + dx);
        const sy = Math.round(y + dy);
        if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
        const a = (sy * w + sx) * 4;
        const b = (y * w + x) * 4;
        out.data[b] = from[a];
        out.data[b + 1] = from[a + 1];
        out.data[b + 2] = from[a + 2];
        out.data[b + 3] = from[a + 3];
      }
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').putImageData(out, 0, 0);
    return c;
  });
}
```

- `anchor` 是不动的一端：火球在球心，火焰柱在底部，风刃在刀尖。越远离它，摆动越大。
- 以上是思路示例，尚未运行验证。`amp` 需要对着画面调，过大会把墨线扯断。
- **岩石不能用这个方法**，石头会像果冻一样扭曲。见 4.3。
- 需要实测加载时间和内存；偏高就把宽度降到 256，或减少帧数。

### 3.2 统一的播放器

新建 `src/renderer/skillFx.js`，每个特效只描述数据，不再在各处手写 `drawImage`：

```js
{
  clip: 'fireball',
  phases: { charge: 11, burst: 3, hold: 10, dissolve: 12 },
  attach: 'hand',
  layer: 'front',
  light: { color: '#FF8A3C', radius: 260, power: 0.5 },
}
```

- `attach: 'hand'` 跟随手部，`'ground'` 固定在世界坐标，`'none'` 自由飞行。
- 消散阶段一律使用 `'none'`，留在原地，不再跟着人物走。
- **同一招只保留一个绘制来源**：移除 `fighterRig.js` 中贴身绘制的火焰、风刃、岩石和爪痕，全部交给播放器。

### 3.3 对准手脚

在 `spriteMeta.js` 为 `hadoken`、`shoryuken`、`punch`、`super` 等姿势补充 `hand: [x, y]`，在图片上直接量取。

弹道的判定位置**不要改**，否则会影响手感。只让画面从手部出现，在 6 帧内平滑移到原有弹道高度。

### 3.4 照亮周围

这是让特效“融进场景”最有效的一步：

- **人物受光**：把人物贴图画到临时画布，用 `source-atop` 叠一层从特效方向来的渐变，再画回去。只亮靠近特效的一侧。
- **地面受光**：在脚下画一个压扁的径向渐变，使用 `lighter` 混合。
- **环境压暗**：爆发的 2–3 帧里背景压暗约 25%，普通必杀不超过 6 帧。
- 光的强弱跟随阶段变化：爆发最强，消散时迅速减弱。

发光只用在核心和环境光上。火焰外形保留墨线，整张图都用 `lighter` 会丢掉漫画感。

### 3.5 前后分层

- 主体的约 70% 放在人物后面，只有少量火舌和碎片从前面掠过。
- **任何时候都不能盖住出招者的脸和出招的手。**
- 超必杀的光束从拳头前方开始，不从身体中心开始。

---

## 4. 逐个角色

### 4.1 炎刃：火要“窜”

| 招式 | 现在 | 改为 |
|---|---|---|
| SP1 波动弹 | 完整火球突然出现在腰部 | 掌心聚火 → 双掌推出时爆开 → 球体小、尾焰长，尾焰不断断裂脱落 |
| SP2 升龙 | 3–4 张 S 形火焰叠在一起 | 一条火带跟着拳头的实际轨迹向上卷，人落下时火留在空中散掉 |
| SP3 突进 | 火球图贴在身前 | 火从肘部向后拖，脚下留一串短暂的地火 |
| 超必杀 | 火球拉长后盖住全身 | 拳头前方先有一帧纯白冲击，再喷出锥形火浪，根部窄、前端宽 |

### 4.2 岚：风要“切”

- 风的主体是**快速划过的细长弧线**，不是一块蓝色月牙。每道弧只存在 4–6 帧，先细、后宽、再断。
- SP1：手刀划过时画出弧线，弧线脱手变成飞刃；飞行中刀身变窄，后面留两道断续风痕。
- SP2：三道弧线按踢腿顺序依次出现，高度逐级上升，不同时出现。
- 超必杀：去掉 7 张叠加，改为 5–6 道方向不同的切线依次闪过，最后一帧同时炸开。人物轮廓始终可见。
- 金色闪电只在命中瞬间出现，平时去掉。

### 4.3 铁岳：石头要“顶出来”

- 把 `earth_wave.png` 拆成 5–8 块独立碎石和一条地裂，每块单独运动。
- SP1：裂缝沿地面向前延伸，石块依次顶起、停顿、下沉。**向前移动的是裂缝，不是整堆石头。**
- SP2：碎石留在起跳点，被冲击力掀起后按重力落下，不跟着人飞。
- 每块石头要有翻转、落地弹跳一次和扬尘。
- 熔岩光只留在裂缝里，石块受到橙色边缘光。

### 4.4 夜鸦：影子要“撕”

- SP1：现在是爪痕图片原地旋转。改为一个黑色核心，外面不断伸出又缩回的尖刺，后面拖羽毛和墨迹。
- SP2：三道爪痕沿挥爪方向**从起点划到终点**，间隔 2 帧依次出现，消失时从起点开始断开。
- 瞬移：人物先碎成墨块，再在另一处聚合。
- 超必杀：蚀月从一条细线张开成圆，再被爪痕撕裂。
- 粉色 `#FF007F` 改用紫 `#A97BE0`，与新的角色色一致。

### 4.5 命中效果

现在所有角色命中都是同一张黄色星爆，新改的纸色拟声字压在上面几乎看不清。

- 前 2 帧为白色加墨色的简单尖刺，方向顺着攻击方向，不做成正圆。
- 之后接各自元素：火星、风切口、碎石、墨羽。
- 拟声字移到星爆侧上方，不重叠。
- 普通攻击只用小号冲击，把大效果留给必杀。

---

## 5. 素材

**第一步不需要新素材。** 样招通过后，再为画面中最重要的几个特效补手绘序列帧：

| 优先级 | 素材 | 帧数 |
|---|---|---|
| 1 | 炎刃火球：聚火、爆开、飞行、散开 | 8 |
| 1 | 通用命中冲击 | 6 |
| 2 | 炎刃升龙火带 | 8 |
| 2 | 岚风刃弧线 | 6 |
| 2 | 铁岳独立碎石 | 8 块，不同角度 |
| 3 | 夜鸦爪痕与蚀月 | 各 6 |

火球序列帧提示词：

```text
2D fighting game VFX sprite sheet, 4 columns x 2 rows, 8 sequential frames of ONE fireball,
Hong Kong manhua hand-inked style, bold black ink contour, flat cel shading, 4 colors only.
Frame 1-2: small sparks gathering inward. Frame 3: explosive white-hot burst, simple spiky shape.
Frame 4-6: compact core flying RIGHT with long torn flame tail, tail shape clearly different in every frame.
Frame 7-8: core gone, flame breaks into separate curled pieces and smoke.
Same scale and same core position in every cell, wide empty margins,
solid flat #0000FF background, no glow outside the ink line, no text, no character.
```

- 火焰用纯蓝底，不用绿底。绿底加发光容易在边缘留下杂色。
- AI 出的序列帧常见问题是每帧大小和位置不一致，导入前要对齐核心位置。

---

## 6. 实施步骤

1. **只做一招样品：炎刃 SP1 波动弹。** 完成流动帧、手部对准、四个阶段、人物和地面受光。
2. **并排对比**：同样的机位连拍，新旧各 6 格。每一格的火焰轮廓都应该不同。
3. 你认可后，再做炎刃 SP2 和超必杀，并移除 `fighterRig.js` 里的重复贴图。
4. 依次做岚、夜鸦、铁岳。铁岳需要拆分碎石，放在最后。
5. 统一命中效果，再做性能检查。

**样品不满意就不要铺开**，先调样品，或者直接改用手绘序列帧。

**文件**

| 文件 | 改动 |
|---|---|
| `src/renderer/skillFx.js` | 新建：阶段播放器、动画帧生成、受光 |
| `src/renderer/vfx.js` | 大型特效和弹道改用播放器 |
| `src/renderer/fighterRig.js` | 移除贴身重复贴图，增加人物受光 |
| `src/spriteMeta.js` | 增加手部坐标 |
| `src/assets.js` | 加载时生成动画帧 |

不改动：伤害、判定框、启动和收招帧数、弹道速度。

---

## 7. 验收

- [ ] 任意技能连拍 6 格，没有两格的轮廓完全相同。
- [ ] 同一时刻，同一张图不重复出现两次以上。
- [ ] 特效从手或脚出现，不从腰部凭空出现。
- [ ] 消散时能看到破碎，不是整体变淡。
- [ ] 出招者的脸和出招的手始终可见。
- [ ] 铁岳起跳后，碎石留在地面。
- [ ] 只看人物身上的光，就能判断特效在哪一侧。
- [ ] 关掉震屏和闪白后，技能依然有力。
- [ ] 双方同时放超必杀时保持 60 帧。
