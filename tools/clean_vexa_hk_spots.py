"""Clean stray bright-yellow residual spots under Vexa's skirt hem in hk_1.png."""
import os
import numpy as np
from PIL import Image

HK_PATH = r"D:\ui\comic-ko\assets\sprites\vexa\hk_1.png"


def main():
    img = Image.open(HK_PATH).convert("RGBA")
    arr = np.array(img)
    h, w, _ = arr.shape
    r = arr[..., 0].astype(np.int32)
    g = arr[..., 1].astype(np.int32)
    b = arr[..., 2].astype(np.int32)
    a = arr[..., 3]

    # Bright yellow pixels: high R, high G, low B, visible alpha
    # Restrict search strictly to lower half of sprite (under skirt / legs, y >= 0.45 * h)
    # so we never touch face/skin/arms in the upper torso.
    y_grid, x_grid = np.mgrid[0:h, 0:w]
    yellow_mask = (
        (a > 15)
        & (y_grid >= int(h * 0.45))
        & (r >= 170)
        & (g >= 150)
        & (b <= 125)
        & ((r - b) >= 65)
        & ((g - b) >= 55)
    )
    count = int(yellow_mask.sum())
    print(f"hk_1.png size={w}x{h}, found {count} bright-yellow residual pixels in lower half")
    if count > 0:
        ys, xs = np.where(yellow_mask)
        print(f"  yellow bbox: x=[{xs.min()}..{xs.max()}], y=[{ys.min()}..{ys.max()}]")
        # Also remove immediate 1px dark/yellowish halo touching those spots if semi-transparent
        arr[yellow_mask] = [0, 0, 0, 0]
        Image.fromarray(arr, "RGBA").save(HK_PATH, "PNG")
        print("  cleaned and saved hk_1.png")
    else:
        # Fallback diagnostic: check any warm/yellowish disconnected specks in lower half
        warm = (a > 15) & (y_grid >= int(h * 0.45)) & (r > b + 40) & (g > b + 35)
        print(f"  fallback warm pixels in lower half: {int(warm.sum())}")


if __name__ == "__main__":
    main()
