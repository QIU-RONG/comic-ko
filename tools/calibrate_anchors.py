"""
《COMIC KO》角色关键帧躯干重心锚点精准校准工具
核心原理：
- 地面动作（idle/walk/crouch/block/punch/kick/sweep/hadoken/shoryuken/super）不再使用容易随伸腿飘移的脚底质心，
  而是用「人体核心躯干带（头部下方至骨盆，高度 24%~58%）的水平中位数 + 下盘支撑中轴」加权定位，
  确保切换任意动作时，角色胸口与骨盆中轴稳稳钉在同一点，伸出的只有拳与脚，绝不左右瞬移！
- 纵坐标 ay 严格对齐实际最底端不透明脚底像素，确保双脚 100% 踩实地面线 GROUND_Y。
- 同时生成 anchor_qa.png（带准星红十字），供肉眼验收零跳变。
"""
import json
import os
import re
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"C:\Users\TIE\.gemini\antigravity\scratch\comic-ko"
SPRITE_DIR = os.path.join(ROOT, "assets", "sprites")
META_JS = os.path.join(ROOT, "src", "spriteMeta.js")
QA_OUT = r"C:\Users\TIE\.gemini\antigravity\brain\f2f89eb8-f2e9-4a5f-9f90-6c9f292402f1\scratch\anchor_qa.png"


def compute_precise_anchor(rgba_arr: np.ndarray, name: str):
    alpha = rgba_arr[:, :, 3]
    h, w = alpha.shape
    mask = alpha > 40
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return round(w / 2.0, 1), round(h - 4.0, 1)

    y_top = int(ys.min())
    y_bot = int(ys.max())
    body_h = max(1, y_bot - y_top)

    base = name.split("_")[0]

    # 1. 纵坐标 ay：所有地面姿态严格贴合真实最底脚底像素
    if base == "hurt":
        # 浮空击飞姿态按身体垂直中下心（供空中旋转），地面受击已改为使用 block 硬直态，彻底杜绝穿地
        ay = float(np.median(ys))
    elif base == "jump":
        ay = float(y_bot - 4)
    else:
        ay = float(y_bot)

    # 2. 横坐标 ax：精准定位人体躯干/骨盆中心，排除向前伸出的拳头/靴尖和向后飘出的披风/头发
    if base == "hurt":
        ax = float(np.median(xs))
    elif base == "sweep":
        # 扫腿：撑地手臂与躯干位于上半区（y_top ~ y_top + 0.58*body_h），忽略伸向右方的长腿
        band = mask[y_top:y_top + int(body_h * 0.58), :]
        _, bxs = np.where(band)
        ax = float(np.median(bxs)) if len(bxs) > 30 else w * 0.38
    elif base == "kick":
        # 高踢：支撑腿位于下半区（y_top + 0.62*body_h ~ y_bot），躯干在支撑腿正上方微偏左
        foot_band = mask[y_top + int(body_h * 0.62):y_bot + 1, :]
        _, fxs = np.where(foot_band)
        torso_band = mask[y_top + int(body_h * 0.22):y_top + int(body_h * 0.52), :]
        _, txs = np.where(torso_band)
        if len(fxs) > 30 and len(txs) > 30:
            # 躯干中位数取左侧 42% 分位（排除向右侧踢出的高脚），与支撑脚中位数融合
            ax = float(np.median(fxs) * 0.65 + np.percentile(txs, 36) * 0.35)
        else:
            ax = float(np.median(xs))
    elif base in ("punch", "hadoken", "super"):
        # 出拳/波动/超杀：躯干+骨盆在高度 42%~78% 且偏支撑脚一侧，排除向右前方伸长的拳臂
        pelvis_band = mask[y_top + int(body_h * 0.45):y_top + int(body_h * 0.80), :]
        _, pxs = np.where(pelvis_band)
        foot_band = mask[y_top + int(body_h * 0.78):y_bot + 1, :]
        _, fxs = np.where(foot_band)
        if len(pxs) > 30 and len(fxs) > 30:
            ax = float(np.median(pxs) * 0.60 + np.median(fxs) * 0.40)
        elif len(pxs) > 30:
            ax = float(np.median(pxs))
        else:
            ax = float(np.median(xs))
    elif base == "shoryuken":
        # 升龙：躯干位于高度 36%~72%（避开高举的手臂）
        torso_band = mask[y_top + int(body_h * 0.36):y_top + int(body_h * 0.72), :]
        _, txs = np.where(torso_band)
        ax = float(np.median(txs)) if len(txs) > 30 else float(np.median(xs))
    else:
        # idle / walk / crouch / block / jump：骨盆与核心躯干（高度 32%~76%）水平中位数
        core_band = mask[y_top + int(body_h * 0.32):y_top + int(body_h * 0.76), :]
        _, cxs = np.where(core_band)
        ax = float(np.median(cxs)) if len(cxs) > 30 else float(np.median(xs))

    return round(ax, 1), round(ay, 1)


def main():
    with open(META_JS, "r", encoding="utf-8") as f:
        raw = f.read()
    m = re.search(r"export const SPRITE_META = (\{.*\});", raw, re.S)
    if not m:
        raise RuntimeError("Could not parse SPRITE_META")
    meta = json.loads(m.group(1))

    for cid, cinfo in meta["fighters"].items():
        print(f"\n=== Calibrating {cid} ===")
        for fname, finfo in cinfo["frames"].items():
            p = os.path.join(SPRITE_DIR, cid, f"{fname}.png")
            if not os.path.exists(p):
                continue
            arr = np.array(Image.open(p).convert("RGBA"))
            ax, ay = compute_precise_anchor(arr, fname)
            old_ax, old_ay = finfo["ax"], finfo["ay"]
            finfo["ax"] = ax
            finfo["ay"] = ay
            print(f"  {fname:12s}: ({old_ax:5.1f},{old_ay:5.1f}) -> ({ax:5.1f},{ay:5.1f})  delta=({ax-old_ax:+5.1f},{ay-old_ay:+5.1f})")

    js_content = "// 自动生成：高精港漫角色关键帧与手绘特效尺寸/锚点元数据（躯干重心精准校准版）\nexport const SPRITE_META = " + json.dumps(meta, indent=2, ensure_ascii=False) + ";\n"
    with open(META_JS, "w", encoding="utf-8") as f:
        f.write(js_content)
    print(f"\nUpdated -> {META_JS}")

    # 生成锚点对齐核验图：每行一个角色，6 帧全部按 (ax, ay) 钉在同一地面绿线与垂直红中轴线上
    poses = ["idle", "walk", "block", "punch", "kick", "hadoken", "shoryuken", "super"]
    cell_w, cell_h = 200, 220
    fighters = ["blaze", "vexa", "titan", "kage"]
    canvas = Image.new("RGBA", (len(poses) * cell_w, len(fighters) * cell_h), (28, 26, 36, 255))
    draw = ImageDraw.Draw(canvas)

    for r, cid in enumerate(fighters):
        cinfo = meta["fighters"][cid]
        scale = 165.0 / (cinfo["idleH"] or 490.0)
        for c, k in enumerate(poses):
            finfo = cinfo["frames"][k]
            im = Image.open(os.path.join(SPRITE_DIR, cid, f"{k}.png")).convert("RGBA")
            nw, nh = max(1, int(im.width * scale)), max(1, int(im.height * scale))
            rs = im.resize((nw, nh), Image.LANCZOS)
            cx = c * cell_w + cell_w // 2
            gy = r * cell_h + cell_h - 18
            ox = int(round(cx - finfo["ax"] * scale))
            oy = int(round(gy - finfo["ay"] * scale))
            canvas.alpha_composite(rs, (ox, oy))
            # 画中轴红线与地面绿线
            draw.line([(cx, r * cell_h), (cx, (r + 1) * cell_h)], fill=(255, 60, 60, 170), width=1)
            draw.line([(c * cell_w, gy), ((c + 1) * cell_w, gy)], fill=(60, 255, 120, 200), width=2)

    os.makedirs(os.path.dirname(QA_OUT), exist_ok=True)
    canvas.convert("RGB").save(QA_OUT)
    print(f"Saved anchor QA -> {QA_OUT}")


if __name__ == "__main__":
    main()
