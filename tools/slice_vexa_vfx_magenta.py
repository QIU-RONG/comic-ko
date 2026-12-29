"""Slice 3x2 pure magenta (#FF00FF) chroma-key VFX sheets for Vexa and merge into src/spriteMeta.js."""
import json
import os
import re
import sys
from PIL import Image
import numpy as np

PROJECT_ROOT = r"D:\ui\comic-ko"
VFX_DIR = os.path.join(PROJECT_ROOT, "assets", "vfx")
META_PATH = os.path.join(PROJECT_ROOT, "src", "spriteMeta.js")


def key_magenta(img_rgba: Image.Image) -> Image.Image:
    """Remove pure #FF00FF magenta background with smooth anti-aliased alpha and magenta despill."""
    arr = np.array(img_rgba, dtype=np.float32)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]

    # Magenta score: both R and B much higher than G
    rb_min = np.minimum(r, b)
    mag_excess = rb_min - g  # Pure #FF00FF -> 255; cyan/white/yellow/black -> <= 0

    # Smooth alpha ramp: mag_excess >= 135 -> transparent; <= 32 -> opaque
    alpha = np.clip((135.0 - mag_excess) / (135.0 - 32.0), 0.0, 1.0)

    # Also suppress dark-purple anti-aliased fringe where R and B both exceed G noticeably
    fringe_mask = (mag_excess > 12.0) & (alpha > 0.0) & (alpha < 1.0)
    # Despill: clamp R and B toward G proportionally where magenta spills
    spill = np.maximum(0.0, mag_excess - 8.0)
    # Keep cyan/blue/yellow/white intact: only despill pixels where R > G + 10 AND B > G + 10
    is_mag_tint = (r > g + 8.0) & (b > g + 8.0)
    r_clean = np.where(is_mag_tint, np.maximum(g, r - spill * 0.92), r)
    b_clean = np.where(is_mag_tint, np.maximum(g, b - spill * 0.92), b)

    # Zero out very faint noise
    alpha = np.where(alpha < 0.05, 0.0, alpha)

    out = np.zeros_like(arr, dtype=np.uint8)
    out[..., 0] = np.clip(r_clean, 0, 255).astype(np.uint8)
    out[..., 1] = np.clip(g, 0, 255).astype(np.uint8)
    out[..., 2] = np.clip(b_clean, 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def crop_tight(img: Image.Image, pad: int = 8) -> Image.Image:
    arr = np.array(img)
    ys, xs = np.where(arr[..., 3] > 20)
    if len(xs) == 0:
        return img
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(img.width, int(xs.max()) + pad + 1)
    y1 = min(img.height, int(ys.max()) + pad + 1)
    return img.crop((x0, y0, x1, y1))


def slice_sheet(sheet_path: str, prefix: str, anchors: list, max_dim: int = 440):
    img = Image.open(sheet_path).convert("RGBA")
    w, h = img.size
    cw, ch = w / 3.0, h / 2.0
    entries = {}
    for idx in range(6):
        row, col = divmod(idx, 3)
        x0 = int(round(col * cw))
        y0 = int(round(row * ch))
        x1 = int(round((col + 1) * cw))
        y1 = int(round((row + 1) * ch))
        cell = img.crop((x0, y0, x1, y1))
        keyed = key_magenta(cell)
        cropped = crop_tight(keyed, pad=8)

        # Normalize max dimension for consistent runtime memory/scale
        scale = min(1.0, max_dim / max(cropped.width, cropped.height))
        if scale < 1.0:
            nw = max(1, int(round(cropped.width * scale)))
            nh = max(1, int(round(cropped.height * scale)))
            cropped = cropped.resize((nw, nh), Image.LANCZOS)

        key_name = f"{prefix}_{idx}"
        out_path = os.path.join(VFX_DIR, f"{key_name}.png")
        cropped.save(out_path, "PNG")

        ax_ratio, ay_ratio = anchors[idx]
        ax = int(round(cropped.width * ax_ratio))
        ay = int(round(cropped.height * ay_ratio))
        entries[key_name] = {"w": cropped.width, "h": cropped.height, "ax": ax, "ay": ay}
        print(f"  saved {key_name}.png ({cropped.width}x{cropped.height}, ax={ax}, ay={ay})")
    return entries


def merge_vfx_meta(new_entries: dict):
    with open(META_PATH, "r", encoding="utf-8") as f:
        text = f.read()

    # Locate vfx: { ... } block and parse/update entries incrementally
    m = re.search(r'("vfx"\s*:\s*\{)(.*?)(\n  \})', text, flags=re.DOTALL)
    if not m:
        raise RuntimeError("Could not find vfx block in spriteMeta.js")

    body = m.group(2)
    existing_lines = [ln for ln in body.splitlines() if ln.strip()]
    ordered = []
    seen = set()
    for ln in existing_lines:
        km = re.match(r'\s*"([^"]+)"\s*:', ln)
        if km:
            k = km.group(1)
            if k in new_entries:
                v = new_entries[k]
                ordered.append(f'    "{k}": {{ "w": {v["w"]}, "h": {v["h"]}, "ax": {v["ax"]}, "ay": {v["ay"]} }}')
                seen.add(k)
            else:
                ordered.append(ln.rstrip(","))
                seen.add(k)

    for k, v in new_entries.items():
        if k not in seen:
            ordered.append(f'    "{k}": {{ "w": {v["w"]}, "h": {v["h"]}, "ax": {v["ax"]}, "ay": {v["ay"]} }}')

    new_body = "\n" + ",\n".join(ordered)
    new_text = text[:m.start(2)] + new_body + text[m.end(2):]
    with open(META_PATH, "w", encoding="utf-8") as f:
        f.write(new_text)
    print(f"Merged {len(new_entries)} VFX entries into spriteMeta.js (total vfx: {len(ordered)})")


def main():
    tmp_dir = os.path.join(PROJECT_ROOT, "tmp_vfx")
    all_entries = {}

    print("1) Slicing vexa_kick_arc...")
    all_entries.update(slice_sheet(
        os.path.join(tmp_dir, "vexa_kick_arc_sheet.jpg"),
        "vexa_kick_arc",
        # Diagonal upward-right arcs: anchor near lower-left/mid so it sweeps cleanly off boot tip
        [(0.45, 0.55), (0.52, 0.48), (0.54, 0.46), (0.54, 0.46), (0.50, 0.50), (0.50, 0.50)],
        max_dim=420,
    ))

    print("2) Slicing vexa_palm_thrust...")
    all_entries.update(slice_sheet(
        os.path.join(tmp_dir, "vexa_palm_thrust_sheet.jpg"),
        "vexa_palm_thrust",
        # Frame 0 core center; Frame 1 ground puff bottom-center; Frames 2-5 left-edge anchored so thrust shoots strictly forward!
        [(0.50, 0.50), (0.50, 0.86), (0.12, 0.50), (0.12, 0.50), (0.10, 0.50), (0.15, 0.50)],
        max_dim=440,
    ))

    print("3) Slicing vexa_dragon_beam...")
    all_entries.update(slice_sheet(
        os.path.join(tmp_dir, "vexa_dragon_beam_sheet.jpg"),
        "vexa_dragon_beam",
        # Frame 0 vortex center; Frame 1 sonic ring center; Frames 2-5 left-edge anchored so dragon beam shoots strictly forward!
        [(0.50, 0.50), (0.50, 0.50), (0.06, 0.50), (0.06, 0.50), (0.06, 0.50), (0.10, 0.50)],
        max_dim=480,
    ))

    merge_vfx_meta(all_entries)


if __name__ == "__main__":
    main()
