"""An even fade around a scanned map's ink: solid out to MARGIN past the ink
(and over everything the ink encloses), fading to clear over FADE beyond it,
and always clear at the image's own edge (EDGE). Sizes in full-size pixels.
fade.py src.png out_alpha.png [margin fade edge close]"""
import sys, numpy as np, cv2
from scipy import ndimage as ndi
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]
MARGIN, FADE, EDGE, CLOSE = [float(x) for x in (sys.argv[3:7] + ["90", "260", "70", "160"][len(sys.argv[3:7]):])]
im = Image.open(src)
alpha_in = np.asarray(im.convert("RGBA"))[..., 3] if im.mode in ("RGBA", "LA") else None
g = np.asarray(im.convert("L")).astype(np.float32)
H, W = g.shape
S = 4   # Worked at a quarter size
THRESH, MINSIZE = 60, 40
gs = cv2.resize(g, (W // S, H // S), interpolation=cv2.INTER_AREA)
if alpha_in is not None:
    gs[cv2.resize(alpha_in, (W // S, H // S), interpolation=cv2.INTER_AREA) < 128] = 255
# Ink: darker than the paper around it
paper = cv2.medianBlur(gs.astype(np.uint8), 51).astype(np.float32)
ink = (paper - gs) > THRESH
ink = ndi.binary_opening(ink, iterations=1)
lab, n = ndi.label(ink)
sizes = ndi.sum(ink, lab, range(1, n + 1))
ink = np.isin(lab, 1 + np.nonzero(sizes >= MINSIZE)[0])   # No specks
# What the ink covers: closed over small gaps, holes filled
r = int(CLOSE / S)
k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
body = cv2.morphologyEx(ink.astype(np.uint8), cv2.MORPH_CLOSE, k) > 0
body = ndi.binary_fill_holes(body)
# Its outline smoothed: no fingers between nearby strokes
k2 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
body = cv2.morphologyEx(body.astype(np.uint8), cv2.MORPH_CLOSE, k2) > 0
body = ndi.binary_fill_holes(body)
d = ndi.distance_transform_edt(~body) * S
t = np.clip((d - MARGIN) / FADE, 0, 1)
a = 1 - t * t * (3 - 2 * t)
# Clear at the image's edge
yy = np.minimum(np.arange(H // S), H // S - 1 - np.arange(H // S))[:, None] * S
xx = np.minimum(np.arange(W // S), W // S - 1 - np.arange(W // S))[None, :] * S
e = np.clip(np.minimum(xx, yy) / EDGE, 0, 1)
a = a * e * e * (3 - 2 * e)
a = cv2.GaussianBlur(a.astype(np.float32), (0, 0), 3)
A = cv2.resize(a, (W, H), interpolation=cv2.INTER_LINEAR)
if alpha_in is not None:
    A = np.minimum(A, alpha_in / 255.0)
Image.fromarray((A * 255).astype(np.uint8), "L").save(out)
Image.fromarray((ink * 255).astype(np.uint8)).save(out.replace(".png", "_ink.png"))
print("saved", out, W, H)
