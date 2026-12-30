"""The clean Noyes map as old-map image tiles (basemaps.js ImageTiles): its own paper and ink,
faded out over its outer edges (FADE pixels at full size). --ink: ink only, paper see-through (the old way);
--alpha=fade.png: a fade made beforehand by fade.py (even around the ink);
--rgba: the image's own see-through (bake_noyes.py's: labels baked in, faded).
{level}/{x}_{y}.webp, level 0 full size, each level half the one before, 256-pixel tiles."""
import os, sys, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
args = [x for x in sys.argv[1:] if not x.startswith("--")]
src, out = args[0], args[1]
FADE = 420
im = None if "--rgba" in sys.argv else np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
if "--rgba" in sys.argv:
    pass
elif "--ink" in sys.argv:
    g = im.mean(axis=2)
    # Paper (light, ~225+) clear, ink (dark) solid; ink drawn in a dark sepia-black
    a = np.clip((215 - g) / (215 - 110), 0, 1)
    rgb = np.empty_like(im); rgb[..., 0] = 34; rgb[..., 1] = 26; rgb[..., 2] = 18
elif any(x.startswith("--alpha=") for x in sys.argv):
    # Its own colours, with a fade made beforehand (tools/oldmaps/fade.py: even around the ink)
    a = np.asarray(Image.open([x for x in sys.argv if x.startswith("--alpha=")][0][8:]).convert("L")).astype(np.float32) / 255
    rgb = im
else:
    # Its own colours; clear at the very edge, solid FADE pixels in (smoothstep), the corners rounded
    h, w = im.shape[:2]
    y = np.arange(h, dtype=np.float32)[:, None]; x = np.arange(w, dtype=np.float32)[None, :]
    dx = np.minimum(x, w - 1 - x); dy = np.minimum(y, h - 1 - y)
    tx = np.clip(dx / FADE, 0, 1); ty = np.clip(dy / FADE, 0, 1)
    s = lambda t: t * t * (3 - 2 * t)
    a = s(tx) * s(ty)
    rgb = im
if "--rgba" in sys.argv:
    img = Image.open(src).convert("RGBA")
else:
    rgba = np.dstack([rgb, a * 255]).astype(np.uint8)
    img = Image.fromarray(rgba, "RGBA")
    del rgba, rgb, im
level, total = 0, 0
while True:
    w, h = img.size
    d = os.path.join(out, str(level)); os.makedirs(d, exist_ok=True)
    for ty in range(0, (h + 255) // 256):
        for tx in range(0, (w + 255) // 256):
            t = img.crop((tx * 256, ty * 256, min(w, tx * 256 + 256), min(h, ty * 256 + 256)))
            if t.getextrema()[3][1] == 0: continue   # Nothing on it
            t.save(os.path.join(d, f"{tx}_{ty}.webp"), "WEBP", quality=80, method=4)
            total += 1
    if max(w, h) <= 256: break
    img = img.resize(((w + 1) // 2, (h + 1) // 2), Image.LANCZOS)
    level += 1
print("levels", level + 1, "tiles", total, "size0", Image.open(src).size)
