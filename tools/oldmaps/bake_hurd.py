"""Make the Hurd 1892 map's image from Jim's cleaned crop of the Hampstead panel
(David Rumsey's scan of the atlas page, sources/hurd-1892/hurd-hampstead-clean.png):
PAD pixels of the page's own paper grain added round it (cut from a blank part
of the scan, mirrored so it tiles), then faded out evenly round its ink, as
fade.py and the Noyes map are, so roads that run off the page fade out into
paper instead of stopping at its edge.

  python bake_hurd.py hurd-hampstead-clean.png out.png [grain.png]
  python tile_noyes.py out.png site_folder/assets/oldmaps/hurd-1892 --rgba

The placement (basemaps.js place) is the cleaned crop's own (PAD = 0); the site
adds PAD to it, as this tool prints.
"""
import json, math, sys
import numpy as np, cv2
from scipy import ndimage as ndi
from PIL import Image
Image.MAX_IMAGE_PIXELS = None

PAD = 300                                      # Pixels of paper added on every side
PLACE_A = (0.863268610169145, 3.3615629859268665)   # web metres = a × (x − i·y) + b, in the cleaned crop's pixels
PLACE_B = (-7931094.991153229, 5291272.434449455)
MARGIN, WIDTH, CLOSE, EDGE = 90, 260, 800, 70   # The fade, in metres on the ground (fade.py's rule)
LAT = 42.88

def grain_from(im, ink):
    """A blank 384-pixel square of the page (no ink, near the paper's usual tone), mirrored to tile."""
    g = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY).astype(np.float32)
    B = 384
    bad = cv2.boxFilter(ink.astype(np.float32), -1, (B, B), normalize=False)
    med = np.median(g[~ink])
    best = None
    for y in range(B // 2, im.shape[0] - B // 2, 32):
        for x in range(B // 2, im.shape[1] - B // 2, 32):
            if bad[y, x] > 0: continue
            blk = g[y - B // 2:y + B // 2, x - B // 2:x + B // 2]
            score = abs(blk.mean() - med) + blk.std() * 0.5
            if best is None or score < best[0]: best = (score, y, x)
    if best is None: raise SystemExit("No blank paper found for the grain")
    _, y, x = best
    a = im[y - B // 2:y + B // 2, x - B // 2:x + B // 2]
    top = np.concatenate([a, a[:, ::-1]], 1)
    return np.concatenate([top, top[::-1]], 0)

def main():
    src, out = sys.argv[1:3]
    im = np.asarray(Image.open(src).convert("RGB"))
    H0, W0 = im.shape[:2]
    H, W = H0 + 2 * PAD, W0 + 2 * PAD
    metres = math.hypot(*PLACE_A) * math.cos(math.radians(LAT))   # Ground metres per pixel

    # Ink: darker than the paper round it
    g0 = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY).astype(np.float32)
    local0 = cv2.medianBlur(g0.astype(np.uint8), 31).astype(np.float32)
    # Ink: strong marks, and fainter ones joined to them (thin, light road lines)
    strong, weak = (local0 - g0) > 45, (local0 - g0) > 25
    lab, n = ndi.label(weak, structure=np.ones((3, 3)))
    keep_l = np.zeros(n + 1, bool); keep_l[np.unique(lab[strong])] = True; keep_l[0] = False
    ink0 = keep_l[lab]
    ink0[:10], ink0[-10:], ink0[:, :10], ink0[:, -10:] = False, False, False, False   # Frame scraps at the crop's edges
    grain = np.asarray(Image.open(sys.argv[3]).convert("RGB")) if len(sys.argv) > 3 else grain_from(im, ndi.binary_dilation(strong, iterations=6))
    gh, gw = grain.shape[:2]

    # The canvas: grain all over, the page in the middle meeting it softly over its outer 40 pixels
    canvas = grain[np.arange(H)[:, None] % gh, np.arange(W)[None, :] % gw].copy()
    e = 40
    yy = np.minimum(np.arange(H0), H0 - 1 - np.arange(H0))[:, None]; xx = np.minimum(np.arange(W0), W0 - 1 - np.arange(W0))[None, :]
    keep = np.clip(np.minimum(xx, yy) / e, 0, 1).astype(np.float32)[..., None]; keep = keep * keep * (3 - 2 * keep)
    inner = canvas[PAD:PAD + H0, PAD:PAD + W0].astype(np.float32)
    canvas[PAD:PAD + H0, PAD:PAD + W0] = (im * keep + inner * (1 - keep)).astype(np.uint8)

    # The fade, round the ink (the page's own ink only)
    S = 2
    hs, ws = H // S, W // S
    ink = np.zeros((H, W), bool); ink[PAD:PAD + H0, PAD:PAD + W0] = ink0
    ink = cv2.resize(ink.astype(np.uint8), (ws, hs), interpolation=cv2.INTER_AREA) > 0
    lab, n = ndi.label(ink)
    sizes = ndi.sum(ink, lab, range(1, n + 1))
    ink = np.isin(lab, 1 + np.nonzero(sizes >= 12)[0])
    m = metres * S
    r = max(1, int(CLOSE / m))
    kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    body = ndi.binary_fill_holes(cv2.morphologyEx(ink.astype(np.uint8), cv2.MORPH_CLOSE, kern) > 0)
    body = ndi.binary_fill_holes(cv2.morphologyEx(body.astype(np.uint8), cv2.MORPH_CLOSE, kern) > 0)
    lab, n = ndi.label(body)                     # Stray marks far from the map: no paper of their own
    if n > 1:
        sz = ndi.sum(body, lab, range(1, n + 1)); body = np.isin(lab, 1 + np.nonzero(sz >= 0.05 * sz.max())[0])
    d = ndi.distance_transform_edt(~body) * m
    t = np.clip((d - MARGIN) / WIDTH, 0, 1); a = 1 - t * t * (3 - 2 * t)
    ey = np.minimum(np.arange(hs), hs - 1 - np.arange(hs))[:, None] * m
    ex = np.minimum(np.arange(ws), ws - 1 - np.arange(ws))[None, :] * m
    edge = np.clip(np.minimum(ex, ey) / EDGE, 0, 1); a = a * edge * edge * (3 - 2 * edge)
    a = cv2.GaussianBlur(a.astype(np.float32), (0, 0), 2)
    alpha = (cv2.resize(a, (W, H), interpolation=cv2.INTER_LINEAR) * 255).astype(np.uint8)
    Image.fromarray(np.dstack([canvas, alpha]), "RGBA").save(out)

    ar, ai = PLACE_A; br, bi = PLACE_B
    nb = (br - (ar * PAD + ai * PAD), bi - (ai * PAD - ar * PAD))
    WHm = 20037508.342789244
    ll = lambda x, y: (math.degrees(2 * math.atan(math.exp((ai * x - ar * y + nb[1]) * math.pi / WHm))) - 90, (ar * x + ai * y + nb[0]) * 180 / WHm)
    cs = [ll(x, y) for x, y in [(0, 0), (W, 0), (0, H), (W, H)]]
    print(json.dumps({"size": [W, H], "place_b": nb, "bounds": [[min(c[0] for c in cs), min(c[1] for c in cs)], [max(c[0] for c in cs), max(c[1] for c in cs)]]}))

if __name__ == "__main__":
    main()
