import json
import os
import sys
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"D:\ui\comic-ko"
RAW_DIR = os.path.join(ROOT, "assets", "raw")
SPRITE_DIR = os.path.join(ROOT, "assets", "sprites")
VFX_DIR = os.path.join(ROOT, "assets", "vfx")
META_JS = os.path.join(ROOT, "src", "spriteMeta.js")
PREVIEW_OUT = os.path.join(ROOT, "tools", "matte_qa_preview.png")


def chroma_key_rgba(img_rgb: Image.Image, mode: str) -> Image.Image:
    """高精色度软抠图 + 边缘 Despill 溢色净化，保留港漫粗黑墨线锐度"""
    arr = np.array(img_rgb.convert("RGB"), dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    if mode == "green":
        excess = g - np.maximum(r, b)
        # 纯荧光绿背景及 JPG 压缩过渡带软抠
        lo, hi = 22.0, 74.0
        alpha = np.clip((hi - excess) / (hi - lo), 0.0, 1.0)
        # 防止极暗像素误透明
        alpha = np.where((g < 55.0) & (excess < 40.0), 1.0, alpha)
        alpha = np.where(alpha < 0.08, 0.0, alpha)

        # Despill：消除边缘及亮部绿光反射，保留纯黑墨线与暖黄/天蓝
        max_rb = np.maximum(r, b)
        spill = np.maximum(0.0, g - max_rb)
        g_clean = np.where(spill > 6.0, max_rb + np.minimum(spill * 0.15, 4.0), g)
        # 半透明边缘轻微压暗绿晕，贴近漫画黑墨线
        edge = (alpha > 0.0) & (alpha < 0.92)
        r_out = np.where(edge, r * (0.45 + 0.55 * alpha), r)
        g_out = np.where(edge, g_clean * (0.45 + 0.55 * alpha), g_clean)
        b_out = np.where(edge, b * (0.45 + 0.55 * alpha), b)
    elif mode == "blue":
        excess = b - np.maximum(r, g)
        lo, hi = 20.0, 72.0
        alpha = np.clip((hi - excess) / (hi - lo), 0.0, 1.0)
        # 保护黑墨线
        alpha = np.where((b < 58.0) & (excess < 40.0), 1.0, alpha)
        alpha = np.where(alpha < 0.08, 0.0, alpha)

        # 蓝溢色 Despill
        max_rg = np.maximum(r, g)
        spill = np.maximum(0.0, b - max_rg)
        b_clean = np.where(spill > 6.0, max_rg + np.minimum(spill * 0.12, 3.0), b)
        # 半透明边缘压暗向黑墨靠近，零蓝晕
        edge = (alpha > 0.0) & (alpha < 0.92)
        r_out = np.where(edge, r * (0.42 + 0.58 * alpha), r)
        g_out = np.where(edge, g * (0.42 + 0.58 * alpha), g)
        b_out = np.where(edge, b_clean * (0.42 + 0.58 * alpha), b_clean)
    elif mode == "magenta":
        excess = np.minimum(r, b) - g
        lo, hi = 22.0, 74.0
        alpha = np.clip((hi - excess) / (hi - lo), 0.0, 1.0)
        alpha = np.where((r < 60.0) & (b < 60.0) & (excess < 40.0), 1.0, alpha)
        alpha = np.where(alpha < 0.08, 0.0, alpha)

        # Magenta Despill：消除边缘粉红/洋红晕边
        spill = np.maximum(0.0, np.minimum(r, b) - g)
        mask_spill = spill > 6.0
        r_clean = np.where(mask_spill, r - spill * 0.88, r)
        b_clean = np.where(mask_spill, b - spill * 0.88, b)
        edge = (alpha > 0.0) & (alpha < 0.92)
        r_out = np.where(edge, r_clean * (0.45 + 0.55 * alpha), r_clean)
        g_out = np.where(edge, g * (0.45 + 0.55 * alpha), g)
        b_out = np.where(edge, b_clean * (0.45 + 0.55 * alpha), b_clean)
    else:
        raise ValueError(f"Unknown mode: {mode}")

    rgba = np.stack([
        np.clip(r_out, 0, 255),
        np.clip(g_out, 0, 255),
        np.clip(b_out, 0, 255),
        np.clip(alpha * 255.0, 0, 255),
    ], axis=-1).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def clean_green_fringe_rgba(img_rgba: Image.Image) -> Image.Image:
    """专门彻底清理火焰贴图（fireball / fire_stream）边缘残留的暗绿浮渣与绿溢色。"""
    arr = np.array(img_rgba.convert("RGBA"), dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]

    # 1. 清除半透明/低饱和暗绿浮渣
    drop_mask = (a > 0) & (
        ((a < 155.0) & (g > r + 4.0) & (g >= b)) |
        ((g - np.maximum(r, b) > 10.0) & (g > 45.0))
    )
    a = np.where(drop_mask, 0.0, a)

    # 2. 压除火焰中任何高于 max(r, b) 的绿色溢色
    max_rb = np.maximum(r, b)
    g = np.where(a > 0, np.minimum(g, max_rb), g)

    # 3. 暗橄榄绿半透明毛边进一步压暗转黑墨色并轻微降 alpha
    olive = (a > 0) & (a < 180.0) & (g > r * 0.92) & (r < 140.0) & (g > b + 8.0)
    r = np.where(olive, r * 0.25, r)
    g = np.where(olive, g * 0.20, g)
    b = np.where(olive, b * 0.25, b)
    a = np.where(olive, a * 0.65, a)

    out = np.stack([
        np.clip(r, 0, 255),
        np.clip(g, 0, 255),
        np.clip(b, 0, 255),
        np.clip(a, 0, 255),
    ], axis=-1).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def find_components(mask: np.ndarray, min_area: int = 4):
    """8 连通域标记，返回 (keep_mask, comp_count)。去除面积 < min_area 的孤立噪点。"""
    h, w = mask.shape
    visited = np.zeros((h, w), dtype=bool)
    keep = np.zeros((h, w), dtype=bool)
    comp_count = 0
    ys_all, xs_all = np.where(mask)
    for y0, x0 in zip(ys_all.tolist(), xs_all.tolist()):
        if visited[y0, x0]:
            continue
        stack = [(y0, x0)]
        visited[y0, x0] = True
        pixels = []
        while stack:
            cy, cx = stack.pop()
            pixels.append((cy, cx))
            for dy in (-1, 0, 1):
                ny = cy + dy
                if ny < 0 or ny >= h:
                    continue
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    nx = cx + dx
                    if 0 <= nx < w and mask[ny, nx] and not visited[ny, nx]:
                        visited[ny, nx] = True
                        stack.append((ny, nx))
        if len(pixels) >= min_area:
            comp_count += 1
            for py, px in pixels:
                keep[py, px] = True
    return keep, comp_count


def slice_grid_4x2_vfx(rgba: Image.Image, names: list[str], out_dir: str):
    """4×2 网格 VFX 切图：谷底切分 + 保留离散碎块去孤点 + 核心锚点自动校准。"""
    os.makedirs(out_dir, exist_ok=True)
    arr = np.array(rgba)
    alpha = arr[:, :, 3]
    h, w = alpha.shape

    row_proj = (alpha > 30).sum(axis=1)
    y_split = find_valley(row_proj, h // 2, int(h * 0.12))
    y_ranges = [(0, y_split), (y_split, h)]

    results = {}
    comp_counts = {}
    idx = 0
    for y0, y1 in y_ranges:
        band = alpha[y0:y1, :]
        col_proj = (band > 30).sum(axis=0)
        x_s1 = find_valley(col_proj, w // 4, int(w * 0.08))
        x_s2 = find_valley(col_proj, w // 2, int(w * 0.08))
        x_s3 = find_valley(col_proj, (w * 3) // 4, int(w * 0.08))
        x_ranges = [(0, x_s1), (x_s1, x_s2), (x_s2, x_s3), (x_s3, w)]

        for x0, x1 in x_ranges:
            name = names[idx]
            idx += 1
            cell_arr = arr[y0:y1, x0:x1].copy()
            valid = cell_arr[:, :, 3] > 28
            keep, n_comp = find_components(valid, min_area=4)
            # 清理 1–3px 孤立噪点，完整保留全部真实离散碎块
            cell_arr[~keep & (cell_arr[:, :, 3] <= 255), 3] = 0
            ys, xs = np.where(keep)
            if len(xs) == 0:
                print(f"WARNING: empty 4x2 cell {name}")
                continue

            pad = 6
            bx0 = max(0, int(xs.min()) - pad)
            by0 = max(0, int(ys.min()) - pad)
            bx1 = min(cell_arr.shape[1], int(xs.max()) + pad + 1)
            by1 = min(cell_arr.shape[0], int(ys.max()) + pad + 1)
            sub = cell_arr[by0:by1, bx0:bx1]
            cropped = Image.fromarray(sub, mode="RGBA")
            cw, ch = cropped.size
            out_path = os.path.join(out_dir, f"{name}.png")
            cropped.save(out_path, optimize=True)

            # 核心锚点计算
            sa = sub[:, :, 3]
            sr = sub[:, :, 0]
            sg = sub[:, :, 1]
            all_ys, all_xs = np.where(sa > 28)
            if name in ("fireball_seq_0", "fireball_seq_1", "fireball_seq_2"):
                core = (sa > 180) & (sr > 205) & (sg > 165)
                cys, cxs = np.where(core)
                if len(cxs) >= 12:
                    ax, ay = float(np.median(cxs)), float(np.median(cys))
                else:
                    ax, ay = float(np.median(all_xs)), float(np.median(all_ys))
            elif name in ("fireball_seq_3", "fireball_seq_4", "fireball_seq_5"):
                core = (sa > 180) & (sr > 220) & (sg > 195)
                cys, cxs = np.where(core)
                if len(cxs) >= 12:
                    ax, ay = float(np.median(cxs)), float(np.median(cys))
                else:
                    ax, ay = cw * 0.82, ch * 0.50
            else:
                # fireball_seq_6 / 7 消散帧：整体有效像素中位数
                ax, ay = float(np.median(all_xs)), float(np.median(all_ys))

            results[name] = {
                "w": cw,
                "h": ch,
                "ax": round(ax, 1),
                "ay": round(ay, 1),
            }
            comp_counts[name] = n_comp
            print(f"  [4x2] sliced {name:16s} -> {cw}x{ch}  anchor=({results[name]['ax']}, {results[name]['ay']})  comps={n_comp}")
    return results, comp_counts


def build_fireball_qa_preview(meta, out_path):
    """生成高清棋盘格质检拼图：fireball / fire_stream + fireball_seq_0..7（含红十字锚点与尺寸标签）"""
    names = ["fireball", "fire_stream"] + [f"fireball_seq_{i}" for i in range(8)]
    cols = 5
    rows = 2
    tw, th = 280, 260
    canvas = make_checker(cols * tw, rows * th, cell=14)
    draw = ImageDraw.Draw(canvas)

    for idx, name in enumerate(names):
        p = os.path.join(VFX_DIR, f"{name}.png")
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert("RGBA")
        info = meta.get("vfx", {}).get(name, {"w": im.width, "h": im.height, "ax": im.width / 2, "ay": im.height / 2})
        r, c = divmod(idx, cols)
        x0, y0 = c * tw, r * th
        pad_top, pad_side, pad_bot = 30, 14, 14
        scale = min((tw - pad_side * 2) / im.width, (th - pad_top - pad_bot) / im.height)
        nw, nh = max(1, int(im.width * scale)), max(1, int(im.height * scale))
        rs = im.resize((nw, nh), Image.LANCZOS)
        ox = x0 + (tw - nw) // 2
        oy = y0 + pad_top + (th - pad_top - pad_bot - nh) // 2
        canvas.alpha_composite(rs, (ox, oy))

        # 边框与文字背景
        draw.rectangle([x0, y0, x0 + tw - 1, y0 + th - 1], outline=(40, 40, 48, 255), width=2)
        draw.rectangle([x0 + 2, y0 + 2, x0 + tw - 3, y0 + 26], fill=(21, 23, 28, 230))
        draw.text((x0 + 8, y0 + 7), f"{name} ({info['w']}x{info['h']}) ax={info['ax']} ay={info['ay']}", fill=(243, 241, 236, 255))

        # 红十字核心锚点
        px = int(round(ox + info["ax"] * scale))
        py = int(round(oy + info["ay"] * scale))
        draw.line([(px - 12, py), (px + 12, py)], fill=(255, 40, 40, 255), width=2)
        draw.line([(px, py - 12), (px, py + 12)], fill=(255, 40, 40, 255), width=2)
        draw.ellipse([px - 4, py - 4, px + 4, py + 4], outline=(255, 255, 255, 255), width=1)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    canvas.convert("RGB").save(out_path)
    print(f"Fireball QA preview saved -> {out_path}")


def load_existing_meta():
    """读取现有 src/spriteMeta.js，解析出 JSON 对象（完整保留 fighters）。"""
    with open(META_JS, "r", encoding="utf-8") as f:
        text = f.read().strip()
    marker = "export const SPRITE_META ="
    pos = text.find(marker)
    if pos == -1:
        raise ValueError("Cannot find SPRITE_META export in spriteMeta.js")
    json_str = text[pos + len(marker):].strip()
    if json_str.endswith(";"):
        json_str = json_str[:-1].strip()
    return json.loads(json_str)


def run_vfx_only():
    meta = load_existing_meta()
    fighters_before = json.dumps(meta.get("fighters", {}), sort_keys=True, ensure_ascii=False)
    meta.setdefault("vfx", {})

    # 1. 净化现有火焰贴图绿边
    for name in ("fireball", "fire_stream"):
        p = os.path.join(VFX_DIR, f"{name}.png")
        if os.path.exists(p):
            cleaned = clean_green_fringe_rgba(Image.open(p))
            cleaned.save(p, optimize=True)
            cw, ch = cleaned.size
            meta["vfx"].setdefault(name, {"w": cw, "h": ch, "ax": round(cw / 2, 1), "ay": round(ch / 2, 1)})
            print(f"  [clean] {name}.png -> {cw}x{ch} green fringe purged")

    # 2. 切分 4×2 蓝底手绘火球序列
    seq_src = os.path.join(RAW_DIR, "blaze_fireball_seq.jpg")
    if not os.path.exists(seq_src):
        seq_src = os.path.join(RAW_DIR, "blaze_fireball_seq.png")
    if os.path.exists(seq_src):
        print(f"Processing {os.path.basename(seq_src)} with blue chroma key...")
        rgba = chroma_key_rgba(Image.open(seq_src), "blue")
        names = [f"fireball_seq_{i}" for i in range(8)]
        seq_res, comp_counts = slice_grid_4x2_vfx(rgba, names, VFX_DIR)
        meta["vfx"].update(seq_res)
        print(f"  fireball_seq_7 connected components: {comp_counts.get('fireball_seq_7', 0)}")
    else:
        print("WARNING: assets/raw/blaze_fireball_seq.(jpg|png) not found")

    # 3. 断言 fighters 逐字节无差异并写回 spriteMeta.js
    fighters_after = json.dumps(meta.get("fighters", {}), sort_keys=True, ensure_ascii=False)
    assert fighters_before == fighters_after, "fighters metadata must not change in --vfx-only mode!"

    js_content = "// 自动生成：高精港漫角色关键帧与手绘特效尺寸/锚点元数据\nexport const SPRITE_META = " + json.dumps(meta, indent=2, ensure_ascii=False) + ";\n"
    with open(META_JS, "w", encoding="utf-8") as f:
        f.write(js_content)
    print(f"Updated VFX metadata -> {META_JS} (fighters untouched)")

    qa_out = r"C:\Users\TIE\.gemini\antigravity\brain\1b8cc461-f957-4773-9ac0-2135bfb9953c\scratch\fireball_seq_qa.png"
    build_fireball_qa_preview(meta, qa_out)


def find_valley(profile: np.ndarray, nominal: int, search_rad: int) -> int:
    lo = max(0, nominal - search_rad)
    hi = min(len(profile), nominal + search_rad)
    seg = profile[lo:hi]
    zeros = np.where(seg == 0)[0]
    if len(zeros) > 0:
        # 取空白谷底中点，最大化留白
        return int(lo + zeros[len(zeros) // 2])
    return int(lo + np.argmin(seg))


def extract_components_3x2(alpha: np.ndarray):
    """基于 2x 下采样连通域的智能 3x2 角色切分：绝不裁断高举的升龙拳，也不串格到相邻格"""
    h, w = alpha.shape
    # 2x 下采样 + 3x3 膨胀，防止极细断线裂开，同时不会把相邻独立角色粘连
    sh, sw = h // 2, w // 2
    small = (alpha[:sh * 2, :sw * 2].reshape(sh, 2, sw, 2).max(axis=(1, 3)) > 24)
    dil = small.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy == 0 and dx == 0:
                continue
            y0, y1 = max(0, dy), min(sh, sh + dy)
            x0, x1 = max(0, dx), min(sw, sw + dx)
            dil[y0:y1, x0:x1] |= small[y0 - dy:y1 - dy, x0 - dx:x1 - dx]

    labels = np.zeros((sh, sw), dtype=np.int32)
    comps = []  # (label_id, area, cx, cy, min_x, min_y, max_x, max_y)
    cur_label = 0
    ys_all, xs_all = np.where(dil)
    for y0, x0 in zip(ys_all.tolist(), xs_all.tolist()):
        if labels[y0, x0] != 0:
            continue
        cur_label += 1
        stack = [(y0, x0)]
        labels[y0, x0] = cur_label
        area = 0
        sum_x = 0.0
        sum_y = 0.0
        mnx = mxx = x0
        mny = mxy = y0
        while stack:
            cy, cx = stack.pop()
            area += 1
            sum_x += cx
            sum_y += cy
            if cx < mnx: mnx = cx
            if cx > mxx: mxx = cx
            if cy < mny: mny = cy
            if cy > mxy: mxy = cy
            if cy > 0 and dil[cy - 1, cx] and labels[cy - 1, cx] == 0:
                labels[cy - 1, cx] = cur_label
                stack.append((cy - 1, cx))
            if cy + 1 < sh and dil[cy + 1, cx] and labels[cy + 1, cx] == 0:
                labels[cy + 1, cx] = cur_label
                stack.append((cy + 1, cx))
            if cx > 0 and dil[cy, cx - 1] and labels[cy, cx - 1] == 0:
                labels[cy, cx - 1] = cur_label
                stack.append((cy, cx - 1))
            if cx + 1 < sw and dil[cy, cx + 1] and labels[cy, cx + 1] == 0:
                labels[cy, cx + 1] = cur_label
                stack.append((cy, cx + 1))
        comps.append({
            "id": cur_label,
            "area": area,
            "cx": sum_x / area,
            "cy": sum_y / area,
            "bbox": (mnx, mny, mxx, mxy),
        })

    # 取面积最大的 6 个主体角色
    comps_sorted = sorted(comps, key=lambda c: c["area"], reverse=True)
    if len(comps_sorted) < 6:
        return None
    mains = comps_sorted[:6]
    # 合理性检查：最小主体至少占最大主体 25% 面积，确保 6 个都是完整人物而非误粘连
    if mains[-1]["area"] < mains[0]["area"] * 0.25:
        return None

    # 上排 3 个（cy 较小）、下排 3 个（cy 较大），每排内按 cx 从左到右
    mains_by_y = sorted(mains, key=lambda c: c["cy"])
    top_row = sorted(mains_by_y[:3], key=lambda c: c["cx"])
    bot_row = sorted(mains_by_y[3:], key=lambda c: c["cx"])
    ordered_mains = top_row + bot_row

    # 其余零散小碎片（例如极细发丝/围巾尖）归并到最近的主体
    slot_for_label = {}
    for slot_idx, m in enumerate(ordered_mains):
        slot_for_label[m["id"]] = slot_idx
    for c in comps_sorted[6:]:
        if c["area"] < 4:
            continue
        best_slot = min(
            range(6),
            key=lambda i: (c["cx"] - ordered_mains[i]["cx"]) ** 2 + (c["cy"] - ordered_mains[i]["cy"]) ** 2,
        )
        # 只合并距离主体边界较近的碎片
        mnx, mny, mxx, mxy = ordered_mains[best_slot]["bbox"]
        if mnx - 45 <= c["cx"] <= mxx + 45 and mny - 45 <= c["cy"] <= mxy + 45:
            slot_for_label[c["id"]] = best_slot

    # 映射回原分辨率的 slot 掩码（-1 表示背景，0..5 表示对应格子）
    small_slot = np.full((sh, sw), -1, dtype=np.int8)
    for lid, sidx in slot_for_label.items():
        small_slot[labels == lid] = sidx

    full_slot = np.full((h, w), -1, dtype=np.int8)
    full_slot[:sh * 2, :sw * 2] = np.repeat(np.repeat(small_slot, 2, axis=0), 2, axis=1)
    return full_slot


def compute_precise_anchor(rgba_arr: np.ndarray, name: str):
    """人体躯干核心带（骨盆/胸肩中轴）+ 真实脚底基准校准，确保切帧零水平瞬移"""
    alpha = rgba_arr[:, :, 3]
    h, w = alpha.shape
    mask = alpha > 40
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return round(w / 2.0, 1), round(h - 4.0, 1)

    y_top, y_bot = int(ys.min()), int(ys.max())
    body_h = max(1, y_bot - y_top)
    base = name.split("_")[0]

    if base == "hurt":
        ay = float(np.median(ys))
    elif base == "jump":
        ay = float(y_bot - 4)
    else:
        ay = float(y_bot)

    if base == "hurt":
        ax = float(np.median(xs))
    elif base == "sweep":
        band = mask[y_top:y_top + int(body_h * 0.58), :]
        _, bxs = np.where(band)
        ax = float(np.median(bxs)) if len(bxs) > 30 else w * 0.38
    elif base == "kick":
        foot_band = mask[y_top + int(body_h * 0.62):y_bot + 1, :]
        _, fxs = np.where(foot_band)
        torso_band = mask[y_top + int(body_h * 0.22):y_top + int(body_h * 0.52), :]
        _, txs = np.where(torso_band)
        ax = float(np.median(fxs) * 0.65 + np.percentile(txs, 36) * 0.35) if (len(fxs) > 30 and len(txs) > 30) else float(np.median(xs))
    elif base in ("punch", "hadoken", "super"):
        pelvis_band = mask[y_top + int(body_h * 0.45):y_top + int(body_h * 0.80), :]
        _, pxs = np.where(pelvis_band)
        foot_band = mask[y_top + int(body_h * 0.78):y_bot + 1, :]
        _, fxs = np.where(foot_band)
        ax = float(np.median(pxs) * 0.60 + np.median(fxs) * 0.40) if (len(pxs) > 30 and len(fxs) > 30) else float(np.median(xs))
    elif base == "shoryuken":
        torso_band = mask[y_top + int(body_h * 0.36):y_top + int(body_h * 0.72), :]
        _, txs = np.where(torso_band)
        ax = float(np.median(txs)) if len(txs) > 30 else float(np.median(xs))
    else:
        core_band = mask[y_top + int(body_h * 0.32):y_top + int(body_h * 0.76), :]
        _, cxs = np.where(core_band)
        ax = float(np.median(cxs)) if len(cxs) > 30 else float(np.median(xs))

    return round(ax, 1), round(ay, 1)


def slice_grid_3x2(rgba: Image.Image, names: list[str], out_dir: str, is_vfx: bool = False):
    os.makedirs(out_dir, exist_ok=True)
    arr = np.array(rgba)
    alpha = arr[:, :, 3]
    h, w = alpha.shape

    full_slot = None if is_vfx else extract_components_3x2(alpha)

    if full_slot is not None:
        results = {}
        for idx, name in enumerate(names):
            mask = (full_slot == idx) & (alpha > 10)
            ys, xs = np.where(mask)
            if len(xs) == 0:
                print(f"WARNING: empty component {name}")
                continue
            pad = 6
            bx0 = max(0, int(xs.min()) - pad)
            by0 = max(0, int(ys.min()) - pad)
            bx1 = min(w, int(xs.max()) + pad + 1)
            by1 = min(h, int(ys.max()) + pad + 1)

            sub_arr = arr[by0:by1, bx0:bx1].copy()
            sub_mask = (full_slot[by0:by1, bx0:bx1] == idx)
            sub_arr[~sub_mask, 3] = 0
            cropped = Image.fromarray(sub_arr, mode="RGBA")
            cw, ch = cropped.size
            out_path = os.path.join(out_dir, f"{name}.png")
            cropped.save(out_path, optimize=True)

            ax, ay = compute_precise_anchor(sub_arr, name)
            results[name] = {"w": cw, "h": ch, "ax": ax, "ay": ay}
            print(f"  [CC] sliced {name:12s} -> {cw}x{ch}  anchor=({ax}, {ay})")
        return results

    # Fallback / VFX: 按行列投影谷底切分
    row_proj = (alpha > 30).sum(axis=1)
    y_split = find_valley(row_proj, h // 2, int(h * 0.12))
    y_ranges = [(0, y_split), (y_split, h)]

    results = {}
    idx = 0
    for r_idx, (y0, y1) in enumerate(y_ranges):
        band = alpha[y0:y1, :]
        col_proj = (band > 30).sum(axis=0)
        x_s1 = find_valley(col_proj, w // 3, int(w * 0.10))
        x_s2 = find_valley(col_proj, (w * 2) // 3, int(w * 0.10))
        x_ranges = [(0, x_s1), (x_s1, x_s2), (x_s2, w)]

        for c_idx, (x0, x1) in enumerate(x_ranges):
            name = names[idx]
            idx += 1
            cell = rgba.crop((x0, y0, x1, y1))
            ca = np.array(cell)[:, :, 3]
            ys, xs = np.where(ca > 28)
            if len(xs) == 0:
                print(f"WARNING: empty cell {name}")
                continue
            pad = 6
            bx0 = max(0, int(xs.min()) - pad)
            by0 = max(0, int(ys.min()) - pad)
            bx1 = min(cell.width, int(xs.max()) + pad + 1)
            by1 = min(cell.height, int(ys.max()) + pad + 1)
            cropped = cell.crop((bx0, by0, bx1, by1))

            cw, ch = cropped.size
            out_path = os.path.join(out_dir, f"{name}.png")
            cropped.save(out_path, optimize=True)

            if is_vfx:
                results[name] = {"w": cw, "h": ch, "ax": round(cw / 2, 1), "ay": round(ch / 2, 1)}
            else:
                # 精确计算战斗锚点：
                # 站立/进攻动作按底部 32%（双脚/下盘重心）求水平质心，保证出拳时身体不后退滑步；
                # 空中/受击按整体水平质心与偏下纵坐标对齐。
                ca_crop = np.array(cropped)[:, :, 3] > 35
                if name in ("hurt", "jump"):
                    all_ys, all_xs = np.where(ca_crop)
                    ax = float(np.mean(all_xs))
                    ay = float(ch - 12) if name == "jump" else float(ch * 0.72)
                elif name in ("punch", "kick", "hadoken", "super"):
                    # 底部 28% 是支撑脚位置，保证站稳发力、拳脚向前探出
                    foot_band = ca_crop[int(ch * 0.72):, :]
                    _, fxs = np.where(foot_band)
                    ax = float(np.mean(fxs)) if len(fxs) > 20 else cw * 0.36
                    ay = float(ch - 5)
                elif name == "sweep":
                    # 低扫腿支撑手/重心在左侧约 38%
                    upper_band = ca_crop[:int(ch * 0.55), :]
                    _, uxs = np.where(upper_band)
                    ax = float(np.mean(uxs)) if len(uxs) > 20 else cw * 0.38
                    ay = float(ch - 5)
                else:
                    foot_band = ca_crop[int(ch * 0.68):, :]
                    _, fxs = np.where(foot_band)
                    ax = float(np.mean(fxs)) if len(fxs) > 20 else cw * 0.5
                    ay = float(ch - 5)

                results[name] = {
                    "w": cw,
                    "h": ch,
                    "ax": round(ax, 1),
                    "ay": round(ay, 1),
                }
            print(f"  sliced {name:12s} -> {cw}x{ch}  anchor=({results[name]['ax']}, {results[name]['ay']})")
    return results


def make_checker(w, h, cell=16):
    y, x = np.indices((h, w))
    c = ((x // cell) + (y // cell)) % 2
    bg = np.where(c[:, :, None] == 0, 210, 165).astype(np.uint8)
    bg = np.repeat(bg, 3, axis=2)
    return Image.fromarray(bg, mode="RGB").convert("RGBA")


def build_preview(meta):
    """生成透明抠图质量检查拼贴图（棋盘格底），用于肉眼检查绿边/洋红边/裁切"""
    items = []
    for cid in ("titan", "kage"):
        if cid in meta["fighters"]:
            for k in ("idle", "walk", "block", "hurt", "punch", "kick", "sweep", "hadoken", "shoryuken", "super"):
                p = os.path.join(SPRITE_DIR, cid, f"{k}.png")
                if os.path.exists(p):
                    items.append((f"{cid}:{k}", Image.open(p)))

    cols = 5
    rows = (len(items) + cols - 1) // cols
    tw, th = 220, 220
    canvas = make_checker(cols * tw, rows * th, cell=14)
    for idx, (_label, im) in enumerate(items):
        r, c = divmod(idx, cols)
        scale = min((tw - 16) / im.width, (th - 16) / im.height)
        nw, nh = max(1, int(im.width * scale)), max(1, int(im.height * scale))
        rs = im.resize((nw, nh), Image.LANCZOS)
        ox = c * tw + (tw - nw) // 2
        oy = r * th + (th - nh) // 2
        canvas.alpha_composite(rs, (ox, oy))
    os.makedirs(os.path.dirname(PREVIEW_OUT), exist_ok=True)
    canvas.convert("RGB").save(PREVIEW_OUT)
    print(f"Preview saved -> {PREVIEW_OUT}")


def main():
    meta = {"fighters": {}, "vfx": {}}

    jobs = [
        ("blaze", "green", "blaze_core.jpg", ["idle", "walk", "crouch", "jump", "block", "hurt"]),
        ("blaze", "green", "blaze_combat.jpg", ["punch", "kick", "sweep", "hadoken", "shoryuken", "super"]),
        ("vexa", "magenta", "vexa_core.jpg", ["idle", "walk", "crouch", "jump", "block", "hurt"]),
        ("vexa", "magenta", "vexa_combat.jpg", ["punch", "kick", "sweep", "hadoken", "shoryuken", "super"]),
        ("titan", "green", "titan_core.jpg", ["idle", "walk", "crouch", "jump", "block", "hurt"]),
        ("titan", "green", "titan_combat.jpg", ["punch", "kick", "sweep", "hadoken", "shoryuken", "super"]),
        ("kage", "green", "kage_core.jpg", ["idle", "walk", "crouch", "jump", "block", "hurt"]),
        ("kage", "green", "kage_combat.jpg", ["punch", "kick", "sweep", "hadoken", "shoryuken", "super"]),
        # 方案 C 第二步：可选高帧率多帧连贯序列图（放入 assets/raw/ 后重跑本脚本即可零代码自动启用真多帧动画！）
        ("blaze", "green", "blaze_loco_seq.jpg", ["idle_0", "idle_1", "idle_2", "walk_0", "walk_1", "walk_2"]),
        ("blaze", "green", "blaze_atk_seq.jpg", ["punch_0", "punch_1", "punch_2", "kick_0", "kick_1", "kick_2"]),
        ("blaze", "green", "blaze_sp_seq.jpg", ["hadoken_0", "hadoken_1", "hadoken_2", "shoryuken_0", "shoryuken_1", "shoryuken_2"]),
        ("vexa", "magenta", "vexa_loco_seq.jpg", ["idle_0", "idle_1", "idle_2", "walk_0", "walk_1", "walk_2"]),
        ("vexa", "magenta", "vexa_atk_seq.jpg", ["punch_0", "punch_1", "punch_2", "kick_0", "kick_1", "kick_2"]),
        ("titan", "green", "titan_loco_seq.jpg", ["idle_0", "idle_1", "idle_2", "walk_0", "walk_1", "walk_2"]),
        ("titan", "green", "titan_atk_seq.jpg", ["punch_0", "punch_1", "punch_2", "kick_0", "kick_1", "kick_2"]),
        ("kage", "green", "kage_loco_seq.jpg", ["idle_0", "idle_1", "idle_2", "walk_0", "walk_1", "walk_2"]),
        ("kage", "green", "kage_atk_seq.jpg", ["punch_0", "punch_1", "punch_2", "kick_0", "kick_1", "kick_2"]),
    ]

    for cid, mode, fname, names in jobs:
        src = os.path.join(RAW_DIR, fname)
        if not os.path.exists(src):
            # 兼容 png
            alt = os.path.join(RAW_DIR, fname.replace(".jpg", ".png"))
            if os.path.exists(alt):
                src = alt
            else:
                continue
        print(f"Processing {cid} ({fname}) with {mode} chroma key...")
        rgba = chroma_key_rgba(Image.open(src), mode)
        res = slice_grid_3x2(rgba, names, os.path.join(SPRITE_DIR, cid), is_vfx=False)
        meta["fighters"].setdefault(cid, {"idleH": 0, "frames": {}})
        meta["fighters"][cid]["frames"].update(res)
        if "idle" in res:
            meta["fighters"][cid]["idleH"] = res["idle"]["h"]

    # VFX Atlas
    vfx_src = os.path.join(RAW_DIR, "vfx_comic_atlas.jpg")
    if not os.path.exists(vfx_src):
        vfx_src = os.path.join(RAW_DIR, "vfx_comic_atlas.png")
    if os.path.exists(vfx_src):
        print("Processing vfx_comic_atlas...")
        rgba = chroma_key_rgba(Image.open(vfx_src), "green")
        meta["vfx"] = slice_grid_3x2(
            rgba,
            ["starburst", "fire_stream", "fireball", "wind_slash", "earth_wave", "shadow_claw"],
            VFX_DIR,
            is_vfx=True,
        )
        for name in ("fireball", "fire_stream"):
            p = os.path.join(VFX_DIR, f"{name}.png")
            if os.path.exists(p):
                clean_green_fringe_rgba(Image.open(p)).save(p, optimize=True)

    js_content = "// 自动生成：高精港漫角色关键帧与手绘特效尺寸/锚点元数据\nexport const SPRITE_META = " + json.dumps(meta, indent=2, ensure_ascii=False) + ";\n"
    with open(META_JS, "w", encoding="utf-8") as f:
        f.write(js_content)
    print(f"Saved metadata -> {META_JS}")

    build_preview(meta)


if __name__ == "__main__":
    if "--vfx-only" in sys.argv[1:]:
        run_vfx_only()
    else:
        main()
