/**
 * 统一 WebP Sprite Atlas 区域对象与散装 HTMLImageElement / HTMLCanvasElement 绘制适配。
 * 图集区域对象结构：{ img, sx, sy, sw, sh, width, height, naturalWidth, naturalHeight }
 */

export function isAtlasSprite(sp) {
  return Boolean(sp && sp.img && typeof sp.sx === 'number');
}

export function getSpriteSize(sp) {
  if (!sp) return { w: 0, h: 0 };
  return {
    w: sp.sw ?? sp.naturalWidth ?? sp.width ?? 0,
    h: sp.sh ?? sp.naturalHeight ?? sp.height ?? 0,
  };
}

export function drawSprite(ctx, sp, dx, dy, dw, dh) {
  if (!sp) return;
  if (isAtlasSprite(sp)) {
    ctx.drawImage(sp.img, sp.sx, sp.sy, sp.sw, sp.sh, dx, dy, dw ?? sp.sw, dh ?? sp.sh);
  } else if (dw !== undefined) {
    ctx.drawImage(sp, dx, dy, dw, dh);
  } else {
    ctx.drawImage(sp, dx, dy);
  }
}

export function drawSpriteSub(ctx, sp, subX, subY, subW, subH, dx, dy, dw, dh) {
  if (!sp) return;
  if (isAtlasSprite(sp)) {
    ctx.drawImage(
      sp.img,
      sp.sx + subX,
      sp.sy + subY,
      subW,
      subH,
      dx,
      dy,
      dw ?? subW,
      dh ?? subH
    );
  } else {
    ctx.drawImage(sp, subX, subY, subW, subH, dx, dy, dw ?? subW, dh ?? subH);
  }
}
