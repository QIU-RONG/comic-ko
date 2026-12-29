"""Proportionally downscale Vexa shoryuken_0..2 by 0.85x so SP2 matches idle/hk body scale."""
import json
import os
from PIL import Image

ROOT = r"D:\ui\comic-ko"
SCALE = 0.85
META_PATH = os.path.join(ROOT, "src", "spriteMeta.js")
SPRITE_DIR = os.path.join(ROOT, "assets", "sprites", "vexa")

with open(META_PATH, "r", encoding="utf-8") as f:
    src = f.read()

prefix = "export const SPRITE_META = "
idx = src.index(prefix)
header = src[: idx + len(prefix)]
body = src[idx + len(prefix) :].strip()
has_semi = body.endswith(";")
if has_semi:
    body = body[:-1]
data = json.loads(body)

vf = data["fighters"]["vexa"]["frames"]
for name in ("shoryuken_0", "shoryuken_1", "shoryuken_2"):
    p = os.path.join(SPRITE_DIR, f"{name}.png")
    im = Image.open(p).convert("RGBA")
    nw = max(1, int(round(im.width * SCALE)))
    nh = max(1, int(round(im.height * SCALE)))
    resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
    resized.save(p, "PNG")
    old = vf[name]
    vf[name] = {
        "w": nw,
        "h": nh,
        "ax": round(old["ax"] * SCALE, 1),
        "ay": int(round(old["ay"] * SCALE)),
    }
    print(f"Scaled vexa/{name}.png: {im.width}x{im.height} -> {nw}x{nh}, meta={vf[name]}")

out_js = header + json.dumps(data, indent=2, ensure_ascii=False) + (";\n" if has_semi else "\n")
with open(META_PATH, "w", encoding="utf-8") as f:
    f.write(out_js)
print("Updated spriteMeta.js for vexa shoryuken_0..2")
