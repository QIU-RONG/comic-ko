import argparse
import json
import os
import numpy as np
from PIL import Image


def chroma_key_green(arr):
    # Pure #00FF00 green chroma key with soft alpha ramp & green despill (preserves violet/magenta/crimson/black/white)
    r = arr[:, :, 0].astype(np.float32)
    g = arr[:, :, 1].astype(np.float32)
    b = arr[:, :, 2].astype(np.float32)
    rb_max = np.maximum(r, b)
    excess = g - rb_max
    # Soft alpha ramp: excess >= 95 -> transparent; excess <= 22 -> opaque
    alpha = np.clip((95.0 - excess) / (95.0 - 22.0), 0.0, 1.0)
    # Despill residual green on semi-transparent edges
    g_clean = np.minimum(g, rb_max + 6.0)
    out = arr.copy()
    out[:, :, 1] = np.where(excess > 12.0, g_clean, g).astype(np.uint8)
    out[:, :, 3] = (alpha * 255.0).astype(np.uint8)
    return out


def find_splits(proj, total_len, count):
    splits = [0]
    for i in range(1, count):
        frac = i / count
        lo = max(1, int(total_len * (frac - 0.08)))
        hi = min(total_len - 1, int(total_len * (frac + 0.08)))
        splits.append(int(lo + np.argmin(proj[lo:hi])))
    splits.append(total_len)
    return splits


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--sheet', required=True)
    p.add_argument('--rows', type=int, default=2)
    p.add_argument('--cols', type=int, default=3)
    p.add_argument('--prefix', required=True)
    p.add_argument('--target-w', type=int, default=360)
    p.add_argument('--ground-frames', default='')
    p.add_argument('--left-anchor-frames', default='')
    p.add_argument('--head-anchor-frames', default='')
    args = p.parse_args()

    ground_set = set(int(x) for x in args.ground_frames.split(',') if x.strip())
    left_set = set(int(x) for x in args.left_anchor_frames.split(',') if x.strip())
    head_set = set(int(x) for x in args.head_anchor_frames.split(',') if x.strip())
    root = r'D:\ui\comic-ko'
    out_dir = os.path.join(root, 'assets', 'vfx')
    meta_path = os.path.join(root, 'src', 'spriteMeta.js')

    with open(meta_path, 'r', encoding='utf-8') as f:
        src = f.read()
    prefix_str = 'export const SPRITE_META = '
    idx = src.index(prefix_str)
    header = src[:idx + len(prefix_str)]
    body = src[idx + len(prefix_str):].strip()
    has_semi = body.endswith(';')
    if has_semi:
        body = body[:-1]
    data = json.loads(body)

    im = Image.open(args.sheet).convert('RGBA')
    arr = chroma_key_green(np.array(im))
    H, W = arr.shape[:2]
    print(f'VFX Sheet {os.path.basename(args.sheet)}: {W}x{H}')

    row_proj = (arr[:, :, 3] > 24).sum(axis=1)
    ys_splits = find_splits(row_proj, H, args.rows)
    print('Row splits:', ys_splits)

    new_meta = {}
    f_idx = 0
    for ri in range(args.rows):
        y0, y1 = ys_splits[ri], ys_splits[ri + 1]
        col_proj = (arr[y0:y1, :, 3] > 24).sum(axis=0)
        xs_splits = find_splits(col_proj, W, args.cols)
        print(f'Row {ri} col splits:', xs_splits)
        for ci in range(args.cols):
            cell = arr[y0:y1, xs_splits[ci]:xs_splits[ci + 1]]
            mask = cell[:, :, 3] > 24
            ys, xxs = np.where(mask)
            pad = 4
            cy0 = max(0, int(ys.min()) - pad)
            cy1 = min(cell.shape[0], int(ys.max()) + 1 + pad)
            cx0 = max(0, int(xxs.min()) - pad)
            cx1 = min(cell.shape[1], int(xxs.max()) + 1 + pad)
            cropped = Image.fromarray(cell[cy0:cy1, cx0:cx1], 'RGBA')
            scale = args.target_w / max(1, cropped.width)
            nw = max(1, int(round(cropped.width * scale)))
            nh = max(1, int(round(cropped.height * scale)))
            resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
            name = f'{args.prefix}_{f_idx}'
            resized.save(os.path.join(out_dir, f'{name}.png'))
            if f_idx in left_set:
                ax_ratio = 0.12
            elif f_idx in head_set:
                ax_ratio = 0.80
            elif f_idx in ground_set:
                ax_ratio = 0.58
            else:
                ax_ratio = 0.50
            ax = round(nw * ax_ratio, 1)
            ay = round(nh * (0.86 if f_idx in ground_set else 0.50), 1)
            new_meta[name] = {'w': nw, 'h': nh, 'ax': ax, 'ay': ay}
            print(f'  saved {name}.png: w={nw}, h={nh}, ax={ax}, ay={ay}')
            f_idx += 1

    vfx_meta = data.setdefault('vfx', {})
    before_cnt = len(vfx_meta)
    for k, v in new_meta.items():
        vfx_meta[k] = v
    after_cnt = len(vfx_meta)

    out_js = header + json.dumps(data, indent=2, ensure_ascii=False) + (';\n' if has_semi else '\n')
    with open(meta_path, 'w', encoding='utf-8') as f:
        f.write(out_js)
    print(f'Merged VFX frames: {before_cnt} -> {after_cnt}')


if __name__ == '__main__':
    main()
