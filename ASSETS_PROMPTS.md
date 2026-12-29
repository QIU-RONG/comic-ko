# 《COMIC KO》1:1 概念图级美术资产生成指南（外部出图直接复制用）

## 使用说明（极简 3 步）
1. **上传参考图**：所有参考图已统一拷贝到同一个文件夹，直接选就行：
   `C:\Users\TIE\.gemini\antigravity\scratch\comic-ko\assets\refs\`
2. **设置画幅**：**全部 16:9 横屏，最高分辨率**（PNG / JPG / WEBP 均可）。
3. **保存输出图**：按下方对应文件名存入：
   `C:\Users\TIE\.gemini\antigravity\scratch\comic-ko\assets\raw\`
   放完后在对话里回复 **「放好了」**，我立刻运行 Python Pillow 全自动抠图去边、对齐脚底锚点切片，并重构渲染器与 1:1 HUD。

> **抠图防撞色设计**：
> - `blaze` / `titan` / `kage` / `vfx_comic_atlas` 使用 **纯荧光绿 `#00FF00`** 背景；
> - `vexa`（因发带/腕带含青绿色）使用 **纯亮洋红 `#FF00FF`** 背景，100% 不撞色。

---

## 第一批（必出 8 张：先打通“会动的概念图 1 & 2” 炎刃 vs 岚 标杆）

### 1. 纯净港漫涂鸦天台全景背景 → 保存为 `stage_rooftop.png`（或 `.jpg`）
- **垫图参考**：`ref_concept_battle.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen 2D fighting game stage background image strictly matching the Hong Kong manhua × Spider-Man: Across the Spider-Verse art style, color palette, camera angle, and rooftop environment of the reference image.
CRITICAL REQUIREMENTS:
- Pure EMPTY STAGE BACKGROUND ONLY: ZERO characters, ZERO fighters, ZERO flames/sparks/explosions, ZERO comic sound effects (no BAM/破/HITS), ZERO HUD/health bars/timer/meters/input history.
- Reproduce the exact iconic rooftop fighting arena from the reference with rich hand-inked Hong Kong manhua craftsmanship: bold black ink outlines, cross-hatching shadows, Ben-Day halftone dots in the sky, subtle comic print texture.
- Dramatic dusk sunset sky transitioning from deep violet-indigo at top through magenta clouds to fiery orange-gold glow behind the skyline.
- Dense Hong Kong-style city skyline with detailed skyscraper windows, rooftop water tower on the left, glowing colorful neon signs on mid-ground buildings.
- Chain-link rooftop security fence running across the back with rusted hanging chains and concrete pillars.
- Low weathered concrete parapet wall in front of the fence covered with vibrant street graffiti ("KO" in yellow on left, "COMIC" in blue/pink near center-right).
- Rusted corrugated metal barrel, scattered cardboard debris, concrete cracks, and rooftop AC unit on the far edges, leaving the wide central concrete rooftop fighting floor completely clear and unobstructed.
- 16:9 landscape, crisp high resolution.
```

---

### 2. 炎刃 BLAZE 基础动作表（3×2 绿幕）→ 保存为 `blaze_core.png`
- **垫图参考**：`blaze_portrait.jpg` + `ref_concept_battle.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen 2D arcade fighting game character SPRITE SHEET (Core Stances) strictly matching the character design, face, spiky black hair, crimson leather jacket with rolled sleeves, white t-shirt, white hand wraps/bandages, dark cargo tactical pants, brown combat boots, and gritty Hong Kong manhua × Spider-Verse hand-inked comic line art (bold black ink outlines, cross-hatching shadows, vibrant cel shading) of the reference images.
CRITICAL LAYOUT REQUIREMENTS FOR SPRITE SLICING:
- Background MUST be 100% FLAT SOLID UNIFORM CHROMA-KEY BRIGHT GREEN (#00FF00) everywhere — NO gradients, NO floor shadows, NO grid lines, NO borders, NO text labels, NO numbers, NO flames or particle effects.
- Arrange EXACTLY 6 full-body sprites in a clean, evenly spaced 3 columns × 2 rows grid, with generous empty green margin between every sprite and around the outer edges so NO limbs ever touch another sprite or get cropped.
- ALL 6 sprites MUST face RIGHT, keep IDENTICAL character scale and realistic 7.5-head athletic martial artist proportions:
  - Row 1, Col 1 (Top-Left): Classic fighting IDLE stance — knees bent, wrapped fists raised in boxing/karate guard, fierce focused expression.
  - Row 1, Col 2 (Top-Center): Aggressive FORWARD DASH / STEP stance — torso leaning forward, trailing leg pushing off, ready to strike.
  - Row 1, Col 3 (Top-Right): Low CROUCH guard stance — crouched low on balls of feet, arms tucked in protective guard.
  - Row 2, Col 1 (Bottom-Left): Mid-air JUMP pose — body tucked dynamically in mid-air leap, knees bent, jacket flaring upward.
  - Row 2, Col 2 (Bottom-Center): Defensive BLOCK stance — bracing backward slightly, forearms crossed tightly in front of chest/face, teeth gritted.
  - Row 2, Col 3 (Bottom-Right): HITSTUN / LAUNCHED knockback pose — leaning back dramatically in mid-air pain with arms thrown open and head snapped back (like the knocked-back fighter in the battle concept art).
- 16:9 landscape, crisp high resolution, hand-inked Hong Kong manhua quality matching the portrait 1:1.
```

---

### 3. 炎刃 BLAZE 进攻必杀动作表（3×2 绿幕）→ 保存为 `blaze_combat.png`
- **垫图参考**：`blaze_portrait.jpg` + `ref_concept_battle.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen 2D arcade fighting game character SPRITE SHEET (Combat & Special Attacks) strictly matching the character design, face, spiky black hair, crimson leather jacket with rolled sleeves, white t-shirt, white hand wraps/bandages, dark cargo tactical pants, brown combat boots, and gritty Hong Kong manhua × Spider-Verse hand-inked comic line art of the reference images.
CRITICAL LAYOUT REQUIREMENTS FOR SPRITE SLICING:
- Background MUST be 100% FLAT SOLID UNIFORM CHROMA-KEY BRIGHT GREEN (#00FF00) everywhere — NO gradients, NO floor shadows, NO grid lines, NO borders, NO text labels, NO numbers, NO external fire/explosion effects (keep character silhouette clean so dynamic VFX can be layered in-engine).
- Arrange EXACTLY 6 full-body action sprites in a clean, evenly spaced 3 columns × 2 rows grid, with generous empty green margin between every sprite and around the outer edges so NO extended fist or foot touches another sprite or gets clipped.
- ALL 6 sprites MUST face RIGHT, keep IDENTICAL character scale and realistic 7.5-head athletic Hong Kong comic proportions:
  - Row 1, Col 1 (Top-Left): HEAVY STRAIGHT PUNCH — full-extension power cross punch to the right, torso twisted powerfully, fierce shouting face.
  - Row 1, Col 2 (Top-Center): HIGH ROUNDHOUSE KICK — dynamic high martial arts kick extending right leg straight out to the right, upper body leaning back for balance.
  - Row 1, Col 3 (Top-Right): LOW SWEEP KICK — low crouching sweep with one hand braced near the ground and front leg sweeping sharply to the right.
  - Row 2, Col 1 (Bottom-Left): FIREBALL CAST (Hadoken pose) — both open wrapped palms thrust forward together to the right in a deep wide martial arts stance, shouting fiercely.
  - Row 2, Col 2 (Bottom-Center): RISING DRAGON UPPERCUT (Shoryuken pose) — iconic soaring uppercut matching the hero pose in the battle concept art: dynamic back-side twist, right wrapped fist thrust high straight upward, left fist pulled back, knees coiled.
  - Row 2, Col 3 (Bottom-Right): SUPER FINISHER LUNGE PUNCH — extreme lunging forward powerhouse punch to the right, dramatic leaning momentum, jacket flying back, maximum intensity.
- 16:9 landscape, crisp high resolution.
```

---

### 4. 岚 VEXA 基础动作表（3×2 纯洋红幕 `#FF00FF`）→ 保存为 `vexa_core.png`
- **垫图参考**：`vexa_portrait.jpg` + `ref_concept_battle.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen 2D arcade fighting game character SPRITE SHEET (Core Stances) strictly matching the Neo-Chinese martial artist heroine design in the portrait reference: sharp focused eyes, high black ponytail with flowing cyan-gold ribbon, cobalt-blue sleeveless mandarin-collar tunic with gold frog buttons and gold trim, dark athletic martial arts pants, black-and-cyan wrist wraps, agile combat boots, and gritty Hong Kong manhua × Spider-Verse hand-inked comic line art (bold black ink outlines, cross-hatching shadows, cel shading).
CRITICAL LAYOUT REQUIREMENTS FOR SPRITE SLICING:
- Background MUST be 100% FLAT SOLID UNIFORM CHROMA-KEY BRIGHT MAGENTA (#FF00FF) everywhere (use pure magenta so her blue outfit and cyan ribbons separate cleanly!) — NO gradients, NO floor shadows, NO grid lines, NO borders, NO text labels, NO numbers, NO wind/lightning VFX.
- Arrange EXACTLY 6 full-body sprites in a clean, evenly spaced 3 columns × 2 rows grid, with generous empty magenta margin between every sprite and around the edges so NO limbs or ponytail touch another sprite or get cropped.
- ALL 6 sprites MUST face RIGHT, keep IDENTICAL character scale and agile athletic martial artist proportions:
  - Row 1, Col 1 (Top-Left): Classic agile Neo-Chinese martial arts IDLE stance — balanced horse/tiger stance, one open palm forward, one guard hand near chest, ponytail flowing back.
  - Row 1, Col 2 (Top-Center): High-speed FORWARD DASH stance — low aerodynamic sprint forward to the right, ponytail and ribbons streaming behind.
  - Row 1, Col 3 (Top-Right): Low CROUCH guard stance — crouched low and coiled like a panther, hands guarding forward.
  - Row 2, Col 1 (Bottom-Left): Mid-air ACROBATIC JUMP pose — nimble mid-air leap with knees tucked, ribbon trailing dynamically.
  - Row 2, Col 2 (Bottom-Center): Defensive BLOCK stance — bracing backward with forearms crossed firmly in front of torso, sharp determined glare.
  - Row 2, Col 3 (Bottom-Right): HITSTUN / LAUNCHED knockback pose — thrown backward in mid-air impact with arms splayed and hair/ribbons flying (matching the knocked-back pose in the battle concept art).
- 16:9 landscape, crisp high resolution, hand-inked Hong Kong manhua quality matching the portrait 1:1.
```

---

### 5. 岚 VEXA 进攻必杀动作表（3×2 纯洋红幕 `#FF00FF`）→ 保存为 `vexa_combat.png`
- **垫图参考**：`vexa_portrait.jpg` + `ref_concept_battle.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen 2D arcade fighting game character SPRITE SHEET (Combat & Special Attacks) strictly matching the Neo-Chinese martial artist heroine design in the portrait reference: high black ponytail with flowing cyan-gold ribbon, cobalt-blue sleeveless mandarin-collar tunic with gold frog buttons and gold trim, dark athletic martial arts pants, black-and-cyan wrist wraps, agile combat boots, and gritty Hong Kong manhua × Spider-Verse hand-inked comic line art.
CRITICAL LAYOUT REQUIREMENTS FOR SPRITE SLICING:
- Background MUST be 100% FLAT SOLID UNIFORM CHROMA-KEY BRIGHT MAGENTA (#FF00FF) everywhere — NO gradients, NO floor shadows, NO grid lines, NO borders, NO text labels, NO numbers, NO external wind/lightning VFX (keep silhouette clean for in-engine VFX layering).
- Arrange EXACTLY 6 full-body action sprites in a clean, evenly spaced 3 columns × 2 rows grid, with generous empty magenta margin between every sprite and around the edges so NO limbs or ponytail touch another sprite or get clipped.
- ALL 6 sprites MUST face RIGHT, keep IDENTICAL character scale and agile athletic proportions:
  - Row 1, Col 1 (Top-Left): FIERCE TIGER-CLAW PALM STRIKE — rapid forward thrusting open-palm/claw strike to the right, torso rotated sharply.
  - Row 1, Col 2 (Top-Center): FLYING SWALLOW HIGH KICK — razor-sharp high side/crescent kick extending leg high to the right, graceful explosive form.
  - Row 1, Col 3 (Top-Right): LOW WHIRLWIND SWEEP — low martial arts sweeping leg kick along the ground to the right, one hand braced low.
  - Row 2, Col 1 (Bottom-Left): WIND BLADE CAST — graceful yet powerful double-palm forward thrust to the right unleashing a wind wave.
  - Row 2, Col 2 (Bottom-Center): RISING CYCLONE KICK — soaring upward spinning dragon kick reaching high upward, body coiled dynamically in mid-air.
  - Row 2, Col 3 (Bottom-Right): SUPER FINISHER AZURE TEMPEST PALM — extreme forward lunging twin-palm / piercing thrust to the right with dramatic forward momentum, ribbons whipping back.
- 16:9 landscape, crisp high resolution.
```

---

### 6. 岚 VEXA 专属超必杀 16:9 切屏主图 → 保存为 `vexa_super.jpg`（或 `.png`）
- **垫图参考**：`vexa_portrait.jpg` + `ref_concept_super.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen dramatic Hong Kong manhua × Spider-Verse SUPER MOVE CUT-IN illustration of the Neo-Chinese martial artist heroine from the portrait reference (high black ponytail with cyan-gold ribbon, cobalt-blue sleeveless gold-trim frog-button tunic, dark wrist wraps).
COMPOSITION (matching the central panel energy of the super move reference, WITHOUT panel borders and WITHOUT any text/letters):
- Position her on the left-to-center of the frame, launching an explosive extreme-foreshortened open-palm "Azure Tempest" strike straight toward the right-front camera.
- Swirling razor-sharp cobalt-blue cyclone wind blades and golden-yellow lightning arcs erupting from her thrusting palm toward the right side of the frame (leave the right ~35% dramatic cobalt/gold comic burst energy space for in-game "K.O.! / MAX!" typography overlay).
- Bold black hand-inked outlines, dense cross-hatching shadows, Ben-Day halftone dots, dynamic speed lines, fierce triumphant battle expression.
- ZERO text, ZERO letters, ZERO UI borders. 16:9 landscape, crisp high resolution.
```

---

### 7. 港漫手绘特效图集（3×2 绿幕 `#00FF00`）→ 保存为 `vfx_comic_atlas.png`
- **垫图参考**：`ref_concept_battle.jpg` + `ref_concept_super.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen 2D arcade fighting game HAND-INKED COMIC VFX SPRITE ATLAS strictly matching the Hong Kong manhua × Spider-Man: Across the Spider-Verse ink & flame art style of the references.
CRITICAL REQUIREMENTS FOR CLEAN SPRITE SLICING:
- Background MUST be 100% FLAT SOLID UNIFORM CHROMA-KEY BRIGHT GREEN (#00FF00) everywhere — NO gradients, NO grid lines, NO borders, NO text/letters, NO characters/hands.
- Every VFX asset MUST have bold hand-inked black comic outlines, expressive ragged brushstroke flame/energy tails, Ben-Day halftone accents, and crisp white-hot inner cores (NOT smooth 3D CGI, NOT basic geometric triangles).
- Arrange EXACTLY 6 distinct, isolated, non-overlapping VFX elements in a clean 3 columns × 2 rows grid with generous pure green spacing between each element:
  - Row 1, Col 1 (Top-Left): Hand-inked COMIC IMPACT STARBURST — huge jagged spiky white-and-yellow comic explosion flash with bold black outlines and scattered sharp yellow lightning sparks (just like the central hit flash behind "破!" in the battle concept art, WITHOUT any text).
  - Row 1, Col 2 (Top-Center): SWIRLING RISING FIRE STREAM — dynamic flowing Hong Kong manhua flame ribbon curving upward from bottom to top with licking fiery orange/red/yellow tongues and floating embers (like the flame wrapping the hero's uppercut arm in the battle concept art).
  - Row 1, Col 3 (Top-Right): FIERY COMET FIREBALL PROJECTILE (moving right) — fierce roaring orange-red-yellow comic fireball comet with jagged trailing flame tails, white core, and bold black ink strokes.
  - Row 2, Col 1 (Bottom-Left): AZURE WIND CRESCENT SLASH (moving right) — razor-sharp cobalt-blue and sky-blue hand-inked martial arts wind crescent blade with bright white edge, swirling wind streaks, and sharp golden-yellow lightning sparks (NO green tints inside the wind).
  - Row 2, Col 2 (Bottom-Center): SEISMIC ROCK & LAVA GROUND WAVE (moving right) — dramatic erupting jagged dark grey-brown comic boulders and jagged magma-orange crack shockwaves bursting upward from a flat ground base.
  - Row 2, Col 3 (Bottom-Right): SHADOW ECLIPSE CLAW SLASH & PURPLE LIGHTNING — three fierce diagonal violet-purple and neon-magenta hand-inked energy claw slash arcs tangled with dark ink feathers and jagged purple lightning bolts.
- 16:9 landscape, crisp high resolution.
```

---

### 8. 切屏右下角：黑白港漫人体击飞剪影整图 → 保存为 `ko_silhouette.png`（或 `.jpg`）
- **垫图参考**：`ref_concept_super.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen high-contrast BLACK-AND-WHITE Hong Kong manhua comic action panel strictly recreating the exact style and drama of the bottom-right diagonal panel in the super move reference image.
REQUIREMENTS:
- Pure monochrome black ink, stark white highlights, and comic halftone screening ONLY (NO color, NO text, NO panel border frames).
- A dramatic full-body silhouette of a defeated martial artist violently blasted backward through mid-air on the right-center of the frame — arms flailing, legs flying up, intense impact burst behind their torso.
- Exploding chunks of jagged concrete debris, flying ink droplets, and razor-sharp radial black-and-white manga speed lines converging toward the center-right impact point.
- 16:9 landscape, crisp high resolution.
```

---

## 第二批（可选：如果您方便，可顺手一起出完铁岳 & 夜鸦，共 4 张）

### 9. 铁岳 TITAN 基础动作表（3×2 绿幕 `#00FF00`）→ 保存为 `titan_core.png`
- **垫图参考**：`titan_portrait.jpg` + `ref_concept_battle.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen 2D arcade fighting game character SPRITE SHEET (Core Stances) strictly matching the heroic heavyweight powerhouse champion design in the portrait reference: swept-back dark hair, confident heroic grin, broad muscular frame, orange-and-charcoal zip tactical vest over dark undershirt, massive gunmetal-and-orange armored mechanical gauntlets, dark armored cargo pants, heavy combat boots, and gritty Hong Kong manhua × Spider-Verse hand-inked comic line art.
CRITICAL LAYOUT REQUIREMENTS FOR SPRITE SLICING:
- Background MUST be 100% FLAT SOLID UNIFORM CHROMA-KEY BRIGHT GREEN (#00FF00) everywhere — NO gradients, NO floor shadows, NO grid lines, NO borders, NO text labels, NO numbers, NO external VFX.
- Arrange EXACTLY 6 full-body sprites in a clean, evenly spaced 3 columns × 2 rows grid with generous empty green margin between every sprite and edges. ALL 6 sprites MUST face RIGHT with IDENTICAL heavy muscular scale:
  - Row 1, Col 1: Heavyweight IDLE stance — grounded wide stance, huge armored fists raised confidently, heroic grin.
  - Row 1, Col 2: Heavy FORWARD MARCH / CHARGE step — leaning forward powerfully, massive shoulders driving ahead.
  - Row 1, Col 3: Heavy CROUCH guard stance — low immovable fortress crouch, armored gauntlets guarding front.
  - Row 2, Col 1: Heavy JUMP pose — powerful mid-air leap with knees pulled up, fists clenched.
  - Row 2, Col 2: Heavy BLOCK stance — huge armored gauntlets crossed like a steel shield in front of chest.
  - Row 2, Col 3: HITSTUN / LAUNCHED knockback pose — knocked back in mid-air with arms wide and jaw clenched.
- 16:9 landscape, crisp high resolution.
```

### 10. 铁岳 TITAN 进攻必杀动作表（3×2 绿幕 `#00FF00`）→ 保存为 `titan_combat.png`
- **垫图参考**：`titan_portrait.jpg` + `ref_concept_battle.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen 2D arcade fighting game character SPRITE SHEET (Combat & Special Attacks) strictly matching the heroic heavyweight powerhouse champion design in the portrait reference (swept-back hair, orange-and-charcoal zip vest, massive gunmetal-and-orange armored gauntlets, dark cargo pants, heavy boots, Hong Kong manhua hand-inked art).
CRITICAL LAYOUT REQUIREMENTS:
- Background MUST be 100% FLAT SOLID UNIFORM CHROMA-KEY BRIGHT GREEN (#00FF00) everywhere — NO gradients, NO floor shadows, NO grid lines, NO borders, NO text, NO external rock/fire VFX.
- Arrange EXACTLY 6 full-body action sprites in a clean 3 columns × 2 rows grid with generous green margins. ALL 6 sprites MUST face RIGHT at IDENTICAL heavyweight scale:
  - Row 1, Col 1: TITAN HOOK PUNCH — devastating wide armored right hook punch swinging forward to the right.
  - Row 1, Col 2: HEAVY FRONT BOOT KICK — crushing high front kick extending heavy boot straight to the right.
  - Row 1, Col 3: LOW GROUND SWEEP — heavy crouching sweep slamming low to the right.
  - Row 2, Col 1: GROUND SLAM (Seismic Wave cast) — driving massive armored fist straight down into the floor to unleash a ground shockwave.
  - Row 2, Col 2: SKYWARD HAMMER UPPERCUT — titanic upward armored uppercut thrusting straight toward the sky.
  - Row 2, Col 3: ARMORED SHOULDER RAM / SUPER PUNCH — unstoppable forward charging shoulder tackle / mega-punch surging to the right.
- 16:9 landscape, crisp high resolution.
```

### 11. 夜鸦 KAGE 基础动作表（3×2 绿幕 `#00FF00`）→ 保存为 `kage_core.png`
- **垫图参考**：`kage_portrait.jpg` + `ref_concept_battle.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen 2D arcade fighting game character SPRITE SHEET (Core Stances) strictly matching the sleek shadow assassin design in the portrait reference: spiky black hair with subtle silver-violet streaks, sharp glowing violet eyes, dark high-collared long split trench coat, tattered crimson scarf, dark fingerless gloves, sleek dark tactical trousers and boots, and gritty Hong Kong manhua × Spider-Verse hand-inked comic line art.
CRITICAL LAYOUT REQUIREMENTS:
- Background MUST be 100% FLAT SOLID UNIFORM CHROMA-KEY BRIGHT GREEN (#00FF00) everywhere — NO gradients, NO floor shadows, NO grid lines, NO borders, NO text, NO external purple VFX.
- Arrange EXACTLY 6 full-body sprites in a clean 3 columns × 2 rows grid with generous green margins so coat tails and scarf never touch neighbors or edges. ALL 6 sprites MUST face RIGHT at IDENTICAL lean athletic scale:
  - Row 1, Col 1: Cool assassin IDLE stance — poised half-turned stance, one clawed hand raised forward, crimson scarf and dark coat tails swaying back.
  - Row 1, Col 2: Phantom FORWARD GLIDE / DASH — low rapid forward dash to the right, trench coat and crimson scarf streaming sharply behind.
  - Row 1, Col 3: Low CROUCH stance — crouched shadow-stalker posture, low profile ready to strike.
  - Row 2, Col 1: Mid-air ACROBATIC JUMP — sleek airborne leap with trench coat billowing dramatically.
  - Row 2, Col 2: Defensive BLOCK stance — high coat collar raised, arms crossed defensively across torso.
  - Row 2, Col 3: HITSTUN / LAUNCHED knockback pose — blasted backward in mid-air with coat and scarf flaring wildly.
- 16:9 landscape, crisp high resolution.
```

### 12. 夜鸦 KAGE 进攻必杀动作表（3×2 绿幕 `#00FF00`）→ 保存为 `kage_combat.png`
- **垫图参考**：`kage_portrait.jpg` + `ref_concept_battle.jpg`
- **复制 Prompt**：
```text
Generate a 16:9 widescreen 2D arcade fighting game character SPRITE SHEET (Combat & Special Attacks) strictly matching the sleek shadow assassin design in the portrait reference (spiky dark hair with silver-violet streaks, violet eyes, dark high-collared split trench coat, tattered crimson scarf, dark gloves and boots, Hong Kong manhua hand-inked art).
CRITICAL LAYOUT REQUIREMENTS:
- Background MUST be 100% FLAT SOLID UNIFORM CHROMA-KEY BRIGHT GREEN (#00FF00) everywhere — NO gradients, NO floor shadows, NO grid lines, NO borders, NO text, NO external purple lightning/claw VFX.
- Arrange EXACTLY 6 full-body action sprites in a clean 3 columns × 2 rows grid with generous green margins. ALL 6 sprites MUST face RIGHT at IDENTICAL lean athletic scale:
  - Row 1, Col 1: SHADOW CLAW SLASH — ferocious forward raking claw swipe to the right, fingers spread like blades.
  - Row 1, Col 2: ECLIPSE WHIP KICK — razor-sharp high whip kick extending leg out to the right, coat flaring.
  - Row 1, Col 3: LOW SHADOW SWEEP — low sweeping blade-kick along the ground to the right.
  - Row 2, Col 1: SHADOW WAVE CAST — extending one dramatic clawed hand forward to the right to fire a shadow orb, other hand pulling coat back.
  - Row 2, Col 2: RISING LIGHTNING CLAW — soaring upward diagonal slash thrusting clawed hand high into the air.
  - Row 2, Col 3: ECLIPSE PHANTOM SUPER LUNGE — explosive forward lunging twin-claw strike to the right with dramatic coat and scarf trails.
- 16:9 landscape, crisp high resolution.
```
