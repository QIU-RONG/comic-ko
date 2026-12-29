import argparse
import json
import os
from collections import deque
import numpy as np
from PIL import Image


def remove_white_bg(arr):
    H, W = arr.shape[:2]
    r = arr[:, :, 0].astype(np.int16)
    g = arr[:, :, 1].astype(np.int16)
    b = arr[:, :, 2].astype(np.int16)
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    is_bg_cand = (r > 232) & (g > 232) & (b > 232) & (sat < 22)

    visited = np.zeros((H, W), dtype=bool)
    q = deque()

    seed_ys = [0, H - 1]
    seed_xs = [0, W - 1]
    for x in range(W):
        for y in seed_ys:
            if is_bg_cand[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(H):
        for x in seed_xs:
            if is_bg_cand[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))

    while q:
        y, x = q.popleft()
        if y > 0 and not visited[y - 1, x] and is_bg_cand[y - 1, x]:
            visited[y - 1, x] = True
            q.append((y - 1, x))
        if y + 1 < H and not visited[y + 1, x] and is_bg_cand[y + 1, x]:
            visited[y + 1, x] = True
            q.append((y + 1, x))
        if x > 0 and not visited[y, x - 1] and is_bg_cand[y, x - 1]:
            visited[y, x - 1] = True
            q.append((y, x - 1))
        if x + 1 < W and not visited[y, x + 1] and is_bg_cand[y, x + 1]:
            visited[y, x + 1] = True
            q.append((y, x + 1))

    alpha = np.where(visited, 0, 255).astype(np.uint8)
    pad = np.pad(visited, 1, mode='constant', constant_values=True)
    adj_bg = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
    lum = (r + g + b) / 3.0
    fringe = (~visited) & adj_bg & (lum > 195) & (sat < 28)
    alpha[fringe] = np.clip((255 - lum[fringe]) * 3.0, 0, 255).astype(np.uint8)
    out = arr.copy()
    out[:, :, 3] = alpha
    return out


def keep_main_components(cell, min_area=40):
    alpha = cell[:, :, 3]
    mask = alpha > 20
    H, W = mask.shape
    visited = np.zeros((H, W), dtype=bool)
    cleaned = np.zeros((H, W), dtype=bool)
    for y in range(H):
        for x in range(W):
            if mask[y, x] and not visited[y, x]:
                comp = []
                q = deque([(y, x)])
                visited[y, x] = True
                while q:
                    cy, cx = q.popleft()
                    comp.append((cy, cx))
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            q.append((ny, nx))
                if len(comp) >= min_area:
                    for cy, cx in comp:
                        cleaned[cy, cx] = True
    out = cell.copy()
    out[~cleaned, 3] = 0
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
    p.add_argument('--cols', type=int, default=4)
    p.add_argument('--names', required=True)
    p.add_argument('--ref-frame', required=True)
    p.add_argument('--ref-ratio', type=float, default=0.95)
    p.add_argument('--char', default='titan')
    p.add_argument('--ay-offset', type=int, default=7)
    args = p.parse_args()

    names = [x.strip() for x in args.names.split(',') if x.strip()]
    assert len(names) == args.rows * args.cols, f'Expected {args.rows * args.cols} names, got {len(names)}'

    root = r'D:\ui\comic-ko'
    out_dir = os.path.join(root, 'assets', 'sprites', args.char)
    meta_path = os.path.join(root, 'src', 'spriteMeta.js')

    with open(meta_path, 'r', encoding='utf-8') as f:
        src = f.read()
    prefix = 'export const SPRITE_META = '
    idx = src.index(prefix)
    header = src[:idx + len(prefix)]
    body = src[idx + len(prefix):].strip()
    has_semi = body.endswith(';')
    if has_semi:
        body = body[:-1]
    data = json.loads(body)

    idle_h = data['fighters'][args.char]['idleH']
    im = Image.open(args.sheet).convert('RGBA')
    arr = remove_white_bg(np.array(im))
    H, W = arr.shape[:2]
    print(f'Sheet {os.path.basename(args.sheet)}: {W}x{H}, idleH={idle_h}')

    row_proj = (arr[:, :, 3] > 20).sum(axis=1)
    ys_splits = find_splits(row_proj, H, args.rows)
    print('Row splits:', ys_splits)

    cells = {}
    k_idx = 0
    for ri in range(args.rows):
        y0, y1 = ys_splits[ri], ys_splits[ri + 1]
        col_proj = (arr[y0:y1, :, 3] > 20).sum(axis=0)
        xs_splits = find_splits(col_proj, W, args.cols)
        print(f'Row {ri} col splits:', xs_splits)
        for ci in range(args.cols):
            name = names[k_idx]
            k_idx += 1
            cell = keep_main_components(arr[y0:y1, xs_splits[ci]:xs_splits[ci + 1]])
            mask = cell[:, :, 3] > 20
            ys, xxs = np.where(mask)
            cropped = Image.fromarray(cell[int(ys.min()):int(ys.max()) + 1, int(xxs.min()):int(xxs.max()) + 1], 'RGBA')
            cells[name] = cropped
            print(f'  raw {name}: {cropped.size}')

    scale = (idle_h * args.ref_ratio) / cells[args.ref_frame].height
    print(f'Uniform scale (from {args.ref_frame} -> {idle_h * args.ref_ratio:.1f}px): {scale:.4f}')

    new_meta = {}
    for name, img in cells.items():
        nw = max(1, int(round(img.width * scale)))
        nh = max(1, int(round(img.height * scale)))
        resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
        ra = np.array(resized)[:, :, 3]
        ys, xxs = np.where(ra > 15)
        resized = resized.crop((int(xxs.min()), int(ys.min()), int(xxs.max()) + 1, int(ys.max()) + 1))
        rw, rh = resized.size
        _, ox = np.where(np.array(resized)[:, :, 3] > 15)
        ax = round(float(np.median(ox)), 1)
        ay = rh - args.ay_offset
        resized.save(os.path.join(out_dir, f'{name}.png'))
        new_meta[name] = {'w': rw, 'h': rh, 'ax': ax, 'ay': ay}
        print(f'  saved {name}.png: w={rw}, h={rh}, ax={ax}, ay={ay}')

    frames = data['fighters'][args.char]['frames']
    before_cnt = len(frames)
    for k, v in new_meta.items():
        frames[k] = v
    after_cnt = len(frames)

    out_js = header + json.dumps(data, indent=2, ensure_ascii=False) + (';\n' if has_semi else '\n')
    with open(meta_path, 'w', encoding='utf-8') as f:
        f.write(out_js)
    print(f'Merged {args.char} frames: {before_cnt} -> {after_cnt}')


if __name__ == '__main__':
    main()
