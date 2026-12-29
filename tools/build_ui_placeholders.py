"""Generate aligned face thumbnails and placeholder transparent cutouts for Step 4 Select Screen.

Replace assets/ui/{id}_cutout.png with dedicated green-screen artwork later without changing code.
"""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'assets'
OUT = ASSETS / 'ui'
QA_DIR = Path(r'C:\Users\TIE\.gemini\antigravity\brain\f2f89eb8-f2e9-4a5f-9f90-6c9f292402f1\scratch')

# Eye center (cx, cy) and face crop box scale (normalized on 1024x1024 portraits)
# Target: eyes sit uniformly at y = 0.38 of the 320x320 face crop, showing brow-to-chin cleanly.
FIGHTERS = {
    'blaze': {
        'cx': 0.475, 'cy': 0.365, 'box': 0.44, 'bg_color': (0xD8, 0x34, 0x1F),
        'rect': (45, 25, 920, 999),
        'bg_dist': 28,
        # Extra definite-foreground ellipses (cx, cy, rx, ry) in normalized 0..1 coords
        'fg_blobs': [
            (0.24, 0.68, 0.16, 0.24),  # left red jacket shoulder & sleeve
            (0.32, 0.85, 0.16, 0.14),  # lower left forearm/fist
            (0.76, 0.62, 0.12, 0.16),  # flaming right fist
            (0.84, 0.85, 0.10, 0.14),  # right forearm
        ],
        'bg_blobs': [
            (0.10, 0.32, 0.08, 0.18),  # upper-left burst
            (0.88, 0.22, 0.10, 0.18),  # upper-right burst
        ],
    },
    'vexa': {
        'cx': 0.530, 'cy': 0.328, 'box': 0.34, 'bg_color': (0x1F, 0x7F, 0xA8),
        'rect': (60, 20, 900, 1004),
        'bg_dist': 54,
        'fg_blobs': [
            (0.28, 0.64, 0.14, 0.12),  # left shoulder & upper arm
            (0.18, 0.78, 0.10, 0.11),  # left bracer/hand
            (0.45, 0.77, 0.14, 0.13),  # center front claw hand
            (0.61, 0.72, 0.11, 0.15),  # right waist & hip
            (0.80, 0.50, 0.11, 0.12),  # raised right arm/hand
        ],
        'bg_blobs': [
            (0.14, 0.44, 0.11, 0.08),  # left cyan radial burst behind hair/shoulder
            (0.14, 0.90, 0.08, 0.07),  # lower-left blue gap
            (0.90, 0.80, 0.09, 0.14),  # lower-right cyan radial burst
        ],
    },
    'titan': {
        'cx': 0.530, 'cy': 0.278, 'box': 0.36, 'bg_color': (0xC9, 0x8A, 0x1B),
        'rect': (35, 30, 950, 994),
        'bg_dist': 42,
        'fg_blobs': [
            (0.24, 0.58, 0.14, 0.22),  # muscular left arm/vest
            (0.74, 0.64, 0.18, 0.16),  # giant gauntleted fist
        ],
        'bg_blobs': [],
    },
    'kage': {
        'cx': 0.445, 'cy': 0.305, 'box': 0.40, 'bg_color': (0x6B, 0x3F, 0xA0),
        'rect': (50, 25, 925, 999),
        'bg_dist': 42,
        'fg_blobs': [
            (0.26, 0.78, 0.16, 0.18),  # left dark coat sleeve
            (0.76, 0.74, 0.16, 0.20),  # right coat shoulder
            (0.55, 0.70, 0.14, 0.14),  # claw hand & purple energy
        ],
        'bg_blobs': [],
    },
}


def build_face(img_rgb: np.ndarray, cfg: dict) -> Image.Image:
    h, w = img_rgb.shape[:2]
    side = int(round(w * cfg['box']))
    cx = int(round(w * cfg['cx']))
    cy = int(round(h * cfg['cy']))
    x0 = max(0, min(w - side, cx - side // 2))
    y0 = max(0, min(h - side, cy - int(round(side * 0.40))))
    crop = img_rgb[y0:y0 + side, x0:x0 + side]
    return Image.fromarray(crop).resize((320, 320), Image.Resampling.LANCZOS)


def build_cutout(img_bgr: np.ndarray, cfg: dict) -> Image.Image:
    h, w = img_bgr.shape[:2]
    # Run GrabCut at half resolution for speed & cleaner region coherence, then refine
    scale = 0.5
    small = cv2.resize(img_bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    sh, sw = small.shape[:2]

    # Build seed mask: border corners are definite background; central torso/head definite foreground
    mask = np.full((sh, sw), cv2.GC_PR_BGD, dtype=np.uint8)
    rx, ry, rw, rh = [int(v * scale) for v in cfg['rect']]
    mask[ry:min(sh, ry + rh), rx:min(sw, rx + rw)] = cv2.GC_PR_FGD

    # Top/left/right outer borders are definite background
    b = 14
    mask[:b, :] = cv2.GC_BGD
    mask[:, :b] = cv2.GC_BGD
    mask[:, sw - b:] = cv2.GC_BGD
    # Upper corners are definite background
    mask[:int(sh * 0.16), :int(sw * 0.16)] = cv2.GC_BGD
    mask[:int(sh * 0.16), int(sw * 0.84):] = cv2.GC_BGD

    # Definite foreground: face + upper torso center + character-specific limb/clothing seeds
    fcx = int(cfg['cx'] * sw)
    fcy = int(cfg['cy'] * sh)
    cv2.ellipse(mask, (fcx, fcy), (int(sw * 0.11), int(sh * 0.12)), 0, 0, 360, int(cv2.GC_FGD), -1)
    cv2.ellipse(mask, (int(sw * 0.48), int(sh * 0.72)), (int(sw * 0.22), int(sh * 0.24)), 0, 0, 360, int(cv2.GC_FGD), -1)
    for bx, by, brx, bry in cfg.get('fg_blobs', []):
        cv2.ellipse(mask, (int(bx * sw), int(by * sh)), (int(brx * sw), int(bry * sh)), 0, 0, 360, int(cv2.GC_FGD), -1)
    for bx, by, brx, bry in cfg.get('bg_blobs', []):
        cv2.ellipse(mask, (int(bx * sw), int(by * sh)), (int(brx * sw), int(bry * sh)), 0, 0, 360, int(cv2.GC_BGD), -1)

    # Background color sample from corners to mark obvious background radial burst pixels
    corners = np.concatenate([
        small[:20, :20].reshape(-1, 3),
        small[:20, -20:].reshape(-1, 3),
    ], axis=0)
    bg_med = np.median(corners, axis=0)
    dist = np.linalg.norm(small.astype(np.float32) - bg_med[None, None, :], axis=2)
    # Mark border-connected low-distance regions as definite background
    bg_cand = (dist < cfg.get('bg_dist', 42)).astype(np.uint8)
    num_lbl, labels = cv2.connectedComponents(bg_cand)
    border_labels = set(np.unique(labels[:6, :])) | set(np.unique(labels[:, :6])) | set(np.unique(labels[:, -6:]))
    border_labels.discard(0)
    if border_labels:
        is_bg_conn = np.isin(labels, list(border_labels))
        # Don't overwrite definite foreground
        mask[is_bg_conn & (mask != cv2.GC_FGD)] = cv2.GC_BGD

    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    cv2.grabCut(small, mask, None, bgd_model, fgd_model, 6, cv2.GC_INIT_WITH_MASK)

    fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)

    # Keep only the largest connected foreground component (removes stray radial debris)
    num_fg, fg_labels, stats, _ = cv2.connectedComponentsWithStats(fg)
    if num_fg > 1:
        areas = stats[1:, cv2.CC_STAT_AREA]
        keep = 1 + int(np.argmax(areas))
        fg = np.where(fg_labels == keep, 255, 0).astype(np.uint8)

    # Close tiny interior holes & smooth edge slightly
    k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, k_close)
    fg_full = cv2.resize(fg, (w, h), interpolation=cv2.INTER_LINEAR)
    fg_full = cv2.GaussianBlur(fg_full, (5, 5), 0)
    # Tighten alpha curve so manhua ink edges stay crisp without halo
    alpha = np.clip((fg_full.astype(np.float32) - 96.0) * (255.0 / 120.0), 0, 255).astype(np.uint8)

    # Trim transparent margins horizontally, keep bottom aligned cleanly
    ys, xs = np.where(alpha > 20)
    if len(xs) > 0:
        x0 = max(0, int(xs.min()) - 8)
        x1 = min(w, int(xs.max()) + 8)
        y0 = max(0, int(ys.min()) - 8)
        y1 = h
    else:
        x0, y0, x1, y1 = 0, 0, w, h

    rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
    rgba = np.dstack([rgb, alpha])[y0:y1, x0:x1]
    return Image.fromarray(rgba, mode='RGBA')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    QA_DIR.mkdir(parents=True, exist_ok=True)

    faces = []
    cutouts = []
    for fid, cfg in FIGHTERS.items():
        src_path = ASSETS / f'{fid}_portrait.jpg'
        bgr = cv2.imread(str(src_path))
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)

        face = build_face(rgb, cfg)
        face.save(OUT / f'{fid}_face.jpg', quality=92)
        faces.append((fid, face))

        cutout = build_cutout(bgr, cfg)
        cutout.save(OUT / f'{fid}_cutout.png')
        cutouts.append((fid, cutout, cfg['bg_color']))
        print(f'{fid}: face=320x320, cutout={cutout.size}')

    # Build QA preview sheet (top: 4 aligned faces with eye line; bottom: 4 cutouts on hero bg colors)
    qa = Image.new('RGB', (1280, 680), (21, 23, 28))
    draw = ImageDraw.Draw(qa)
    for i, (fid, face) in enumerate(faces):
        thumb = face.resize((220, 220), Image.Resampling.LANCZOS)
        ox = 110 + i * 270
        qa.paste(thumb, (ox, 24))
        draw.rectangle([ox, 24, ox + 220, 244], outline=(243, 241, 236), width=2)
    # Horizontal eye alignment guide at 40% of 220 = 88px -> y = 112
    draw.line([(90, 24 + 88), (1190, 24 + 88)], fill=(255, 90, 60), width=2)

    for i, (fid, cutout, bg) in enumerate(cutouts):
        ox = 20 + i * 315
        oy = 270
        panel = Image.new('RGBA', (295, 390), (*bg, 255))
        cw, ch = cutout.size
        s = min(295 / cw, 385 / ch)
        nw, nh = int(cw * s), int(ch * s)
        resized = cutout.resize((nw, nh), Image.Resampling.LANCZOS)
        panel.alpha_composite(resized, ((295 - nw) // 2, 390 - nh))
        qa.paste(panel.convert('RGB'), (ox, oy))
        draw.rectangle([ox, oy, ox + 295, oy + 390], outline=(243, 241, 236), width=2)

    qa_path = QA_DIR / 'step4_assets_qa.png'
    qa.save(qa_path)
    print('QA saved:', qa_path)


if __name__ == '__main__':
    main()
