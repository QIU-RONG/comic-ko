import { bakeSkillClips } from './renderer/skillFx.js';
import { SPRITE_META } from './spriteMeta.js';
import { ATLAS_META } from './atlasMeta.js';

const CORE_IMAGE_ENTRIES = [
  ['blaze_portrait', 'assets/blaze_portrait.jpg'],
  ['vexa_portrait', 'assets/vexa_portrait.jpg'],
  ['titan_portrait', 'assets/titan_portrait.jpg'],
  ['kage_portrait', 'assets/kage_portrait.jpg'],
  ['blaze_super', 'assets/blaze_super.jpg'],
  ['vexa_super', 'assets/vexa_super.jpg'],
  ['titan_super', 'assets/titan_super.jpg'],
  ['kage_super', 'assets/kage_super.jpg'],
  ['stage_rooftop', 'assets/stage_rooftop.jpg'],
  ['ko_silhouette', 'assets/ko_silhouette.jpg'],
  ['blaze_cutout', 'assets/ui/blaze_cutout.png'],
  ['vexa_cutout', 'assets/ui/vexa_cutout.png'],
  ['titan_cutout', 'assets/ui/titan_cutout.png'],
  ['kage_cutout', 'assets/ui/kage_cutout.png'],
  ['blaze_face', 'assets/ui/blaze_face.jpg'],
  ['vexa_face', 'assets/ui/vexa_face.jpg'],
  ['titan_face', 'assets/ui/titan_face.jpg'],
  ['kage_face', 'assets/ui/kage_face.jpg'],
];

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function makeAtlasRegion(pageImg, rect) {
  return {
    img: pageImg,
    sx: rect.x,
    sy: rect.y,
    sw: rect.w,
    sh: rect.h,
    width: rect.w,
    height: rect.h,
    naturalWidth: rect.w,
    naturalHeight: rect.h,
  };
}

function createHalftonePattern(ctx, size, radius, color, bg = null, offsetRow = true) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, size, size);
  }
  g.fillStyle = color;
  g.beginPath();
  g.arc(size * 0.25, size * 0.25, radius, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(offsetRow ? size * 0.75 : size * 0.25, size * 0.75, radius, 0, Math.PI * 2);
  g.fill();
  return ctx.createPattern(c, 'repeat');
}

function createSpeedStripePattern(ctx) {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(-10, 48);
  g.lineTo(48, -10);
  g.moveTo(14, 58);
  g.lineTo(58, 14);
  g.stroke();
  return ctx.createPattern(c, 'repeat');
}

/**
 * 首屏核心资产加载：仅 18 张基础图 + 字体 + 基础 Canvas Pattern。
 * 绝不在首屏加载任何角色序列帧或 VFX 图集。
 */
export async function loadCoreAssets(ctx, onProgress) {
  // 预热本地字体，避免 Canvas 首帧回退系统字体
  const fontJobs =
    typeof document !== 'undefined' && document.fonts && document.fonts.load
      ? [
          document.fonts.load('400 48px "KO Brush"', '激斗第一二三回合开战时间到训练场砰'),
          document.fonts.load('700 18px "KO Sans"', '炎刃岚铁岳夜鸦连击超杀伤害暂停启动持续收招帧数数据'),
          document.fonts.load('900 28px "KO Sans"', '炎刃岚铁岳夜鸦'),
          document.fonts.load('600 28px "KO Num"', '0123456789'),
          document.fonts.load('700 56px "KO Num"', '0123456789COMICKO'),
        ]
      : [];

  const total = CORE_IMAGE_ENTRIES.length;
  let loaded = 0;
  const tick = () => {
    loaded += 1;
    onProgress?.(Math.min(loaded, total), total);
  };
  onProgress?.(0, total);

  const [loadedImages] = await Promise.all([
    Promise.all(
      CORE_IMAGE_ENTRIES.map(async ([key, url]) => {
        const img = await loadImage(url);
        tick();
        return [key, img];
      })
    ),
    Promise.allSettled(fontJobs),
  ]);
  onProgress?.(total, total);

  const images = Object.fromEntries(loadedImages);
  const patterns = {
    halftoneDark: createHalftonePattern(ctx, 12, 2.1, 'rgba(12, 10, 20, 0.28)'),
    halftoneLight: createHalftonePattern(ctx, 14, 2.4, 'rgba(255, 255, 255, 0.16)'),
    halftoneRedYellow: createHalftonePattern(ctx, 12, 2.6, 'rgba(230, 46, 45, 0.42)'),
    speedStripe: createSpeedStripePattern(ctx),
  };

  return {
    images,
    patterns,
    partAtlases: {},
    sprites: {},
    altSprites: {},
    vfxSprites: {},
    bakedVfx: { clips: {} },
    spriteMeta: SPRITE_META,
    loadedFighters: new Set(),
    vfxReady: false,
    _pendingFighters: new Map(),
    _pendingVfx: null,
  };
}

function loadFighterAtlasOrFallback(assets, cid, tick) {
  if (assets._pendingFighters.has(cid)) {
    return assets._pendingFighters.get(cid);
  }

  const meta = SPRITE_META.fighters?.[cid];
  const atlas = ATLAS_META.fighters?.[cid];
  const frameKeys = Object.keys(meta?.frames || {});

  const task = (async () => {
    // 1. 优先加载 WebP Sprite Atlas
    if (atlas?.pages?.length && atlas.frames) {
      const pageImgs = await Promise.all(
        atlas.pages.map(async (url) => {
          const img = await loadImage(url);
          tick?.();
          return img;
        })
      );

      if (pageImgs.every(Boolean)) {
        const bucket = {};
        for (const [frameKey, rect] of Object.entries(atlas.frames)) {
          const pageImg = pageImgs[rect.p];
          if (pageImg) {
            bucket[frameKey] = makeAtlasRegion(pageImg, rect);
          }
        }
        assets.sprites[cid] = bucket;
        if (Object.keys(bucket).length > 0 || frameKeys.length === 0) {
          assets.loadedFighters.add(cid);
        }
        return true;
      }
      console.warn(`[COMIC KO] Fighter atlas fallback to PNG for "${cid}"`);
    }

    // 2. 自动回退散装 PNG
    const bucket = {};
    const hadAtlas = Boolean(atlas?.pages?.length && atlas.frames);
    const results = await Promise.all(
      frameKeys.map(async (fk) => {
        const img = await loadImage(`assets/sprites/${cid}/${fk}.png`);
        if (!hadAtlas) tick?.();
        return [fk, img];
      })
    );
    for (const [fk, img] of results) {
      if (img) bucket[fk] = img;
    }
    if (Object.keys(bucket).length > 0 || frameKeys.length === 0) {
      assets.sprites[cid] = bucket;
      assets.loadedFighters.add(cid);
      return true;
    }
    return false;
  })()
    .catch((err) => {
      console.warn(`[COMIC KO] Failed loading fighter "${cid}":`, err);
      return false;
    })
    .finally(() => {
      assets._pendingFighters.delete(cid);
    });

  assets._pendingFighters.set(cid, task);
  return task;
}

function loadVfxAtlasOrFallback(assets, tick) {
  if (assets._pendingVfx) {
    return assets._pendingVfx;
  }

  const vfxKeys = Object.keys(SPRITE_META.vfx || {});
  const atlas = ATLAS_META.vfx;

  const task = (async () => {
    const vfxSprites = {};
    let loadedFromAtlas = false;

    // 1. 优先加载公共 VFX WebP 图集
    if (atlas?.pages?.length && atlas.frames) {
      const pageImgs = await Promise.all(
        atlas.pages.map(async (url) => {
          const img = await loadImage(url);
          tick?.();
          return img;
        })
      );

      if (pageImgs.every(Boolean)) {
        for (const [k, rect] of Object.entries(atlas.frames)) {
          const pageImg = pageImgs[rect.p];
          if (pageImg) {
            vfxSprites[k] = makeAtlasRegion(pageImg, rect);
          }
        }
        loadedFromAtlas = true;
      } else {
        console.warn('[COMIC KO] VFX atlas fallback to PNG');
      }
    }

    // 2. 自动回退散装 PNG
    if (!loadedFromAtlas) {
      const hadAtlas = Boolean(atlas?.pages?.length && atlas.frames);
      const results = await Promise.all(
        vfxKeys.map(async (k) => {
          const img = await loadImage(`assets/vfx/${k}.png`);
          if (!hadAtlas) tick?.();
          return [k, img];
        })
      );
      for (const [k, img] of results) {
        if (img) vfxSprites[k] = img;
      }
    }

    if (Object.keys(vfxSprites).length > 0 || vfxKeys.length === 0) {
      assets.vfxSprites = vfxSprites;
      assets.bakedVfx = bakeSkillClips(assets.vfxSprites, SPRITE_META.vfx);
      assets.vfxReady = true;
      return true;
    }
    return false;
  })()
    .catch((err) => {
      console.warn('[COMIC KO] Failed loading VFX assets:', err);
      return false;
    })
    .finally(() => {
      assets._pendingVfx = null;
    });

  assets._pendingVfx = task;
  return task;
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) * 0.5;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c * 0.5;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

function recolorImagePreserveSkin(img, spec) {
  if (typeof document === 'undefined' || !img) return img;
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return img;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  let imgData;
  try {
    imgData = g.getImageData(0, 0, w, h);
  } catch {
    return img;
  }
  const d = imgData.data;
  const ranges = spec.hueRanges || [];
  const shift = spec.hueShift || 180;
  const satMul = spec.satMul ?? 1.0;
  const lightMul = spec.lightMul ?? 1.0;
  const minSat = spec.minSat ?? 0.2;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 16) continue;
    const [hue, sat, light] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
    // 保留纯黑墨线、低饱和灰白区域
    if (light < 0.14 || light > 0.94 || sat < minSat) continue;
    // 保护自然肤色区间（暖橙肉色中低饱和），避免 2P 变阿凡达/发绿
    if (hue >= 12 && hue <= 42 && sat < 0.52 && light > 0.34 && light < 0.86) continue;
    let match = false;
    for (let r = 0; r < ranges.length; r++) {
      if (hue >= ranges[r][0] && hue <= ranges[r][1]) {
        match = true;
        break;
      }
    }
    if (!match) continue;
    const ns = Math.max(0, Math.min(1, sat * satMul));
    const nl = Math.max(0.08, Math.min(0.92, light * lightMul));
    const [nr, ng, nb] = hslToRgb(hue + shift, ns, nl);
    d[i] = nr;
    d[i + 1] = ng;
    d[i + 2] = nb;
  }
  g.putImageData(imgData, 0, 0);
  return c;
}

/**
 * 获取角色 2P 异色皮肤贴图集（离屏像素级肤色保护换色，一次性烘焙缓存，零逐帧 filter 开销）。
 */
export function getAltFighterSprites(assets, cid, recolorSpec) {
  if (!assets || !cid || !recolorSpec) return null;
  if (!assets.altSprites) assets.altSprites = {};
  if (assets.altSprites[cid]) return assets.altSprites[cid];

  const baseBucket = assets.sprites?.[cid];
  if (!baseBucket) return null;

  const pageCache = new Map();
  const altBucket = {};
  for (const [fk, entry] of Object.entries(baseBucket)) {
    if (!entry) continue;
    if (entry.img && entry.sw && entry.sh) {
      let altPage = pageCache.get(entry.img);
      if (!altPage) {
        altPage = recolorImagePreserveSkin(entry.img, recolorSpec);
        pageCache.set(entry.img, altPage);
      }
      altBucket[fk] = { ...entry, img: altPage };
    } else {
      let altImg = pageCache.get(entry);
      if (!altImg) {
        altImg = recolorImagePreserveSkin(entry, recolorSpec);
        pageCache.set(entry, altImg);
      }
      altBucket[fk] = altImg;
    }
  }
  assets.altSprites[cid] = altBucket;
  return altBucket;
}

/**
 * 同步判断对战所需公共 VFX 与指定角色是否均已就绪。
 */
export function hasMatchAssets(assets, fighterIds = []) {
  if (!assets || !assets.vfxReady) return false;
  for (const cid of fighterIds) {
    if (!cid || !SPRITE_META.fighters?.[cid]) continue;
    if (!assets.loadedFighters?.has(cid)) return false;
  }
  return true;
}

/**
 * 对战阶段按需加载：并发拉取未加载角色图集及公共 VFX 图集（支持并发去重与散装 PNG 回退）。
 */
export async function ensureMatchAssets(assets, fighterIds = [], onProgress) {
  if (!assets) return assets;
  if (!assets.loadedFighters) assets.loadedFighters = new Set();
  if (!assets._pendingFighters) assets._pendingFighters = new Map();

  const missingFighters = [];
  const seen = new Set();
  for (const cid of fighterIds) {
    if (!cid || seen.has(cid) || !SPRITE_META.fighters?.[cid]) continue;
    seen.add(cid);
    if (!assets.loadedFighters.has(cid)) {
      missingFighters.push(cid);
    }
  }
  const needVfx = !assets.vfxReady;

  if (missingFighters.length === 0 && !needVfx) {
    onProgress?.(1, 1);
    return assets;
  }

  // 统计本轮待加载页数（仅统计尚未处于 pending 中的实际新任务，若都在 pending 则至少保证 total >= 1）
  let total = 0;
  for (const cid of missingFighters) {
    if (assets._pendingFighters.has(cid)) continue;
    const atlas = ATLAS_META.fighters?.[cid];
    total += atlas?.pages?.length || Object.keys(SPRITE_META.fighters?.[cid]?.frames || {}).length;
  }
  if (needVfx && !assets._pendingVfx) {
    const atlas = ATLAS_META.vfx;
    total += atlas?.pages?.length || Object.keys(SPRITE_META.vfx || {}).length;
  }
  const effectiveTotal = Math.max(1, total);

  let loaded = 0;
  const tick = () => {
    loaded += 1;
    onProgress?.(Math.min(loaded, effectiveTotal), effectiveTotal);
  };
  onProgress?.(0, effectiveTotal);

  const jobs = missingFighters.map((cid) => loadFighterAtlasOrFallback(assets, cid, tick));
  if (needVfx) {
    jobs.push(loadVfxAtlasOrFallback(assets, tick));
  }

  await Promise.all(jobs);
  onProgress?.(effectiveTotal, effectiveTotal);
  return assets;
}

/**
 * 向后兼容入口：顺序执行核心资源加载与全角色/VFX 加载。
 */
export async function loadAssets(ctx, onProgress) {
  const assets = await loadCoreAssets(ctx, onProgress);
  await ensureMatchAssets(assets, Object.keys(SPRITE_META.fighters || {}));
  return assets;
}
