"""Straighten a survey photo and cut it out of its form box (the PHOTO: label, the frame, the
paper around it), for make_survey_site.py.

    straighten(img) -> (photo, info)

The photo is found as the largest solid area of ink once thin things are opened away
(frame lines, the PHOTO: label, writing): its tilt from the rectangle that best fits that
area, then it's turned straight and cut to that rectangle. A photocopied sky is as white as
the paper, so the top edge is often invisible: the cut goes up as far as dark detail (a
steeple, a chimney, branches) continues above the area, within the box. Rounded corners are
trimmed by cutting a little inside the edge. Tilts over 12 degrees, or an area under a fifth
of the box, are taken as a failure: the box is returned as it is (info["ok"] False).
"""
import cv2
import numpy as np
from PIL import Image

def _fit(xs, ys):
    """A line through the points, robustly: the slope and how far the points stray from it"""
    if len(xs) < 20:
        return None
    k, b = np.polyfit(xs, ys, 1)
    for _ in range(3):        # Drop the points far off the line (a tree past the edge, a notch) and fit again
        r = np.abs(ys - (k * xs + b))
        keep = r <= max(2.0, np.percentile(r, 70))
        if keep.sum() < 20: break
        xs, ys = xs[keep], ys[keep]
        k, b = np.polyfit(xs, ys, 1)
    r = np.abs(ys - (k * xs + b))
    return k, float(np.median(r)), len(xs)

def edge_tilt(region):
    """The photo's tilt in degrees (as cv2's rotation angle), from its straightest edge: the
    bottom (dark ground against the paper), the left or the right; the top only as a last resort
    (a white sky leaves no edge there)"""
    H, W = region.shape
    cols = np.arange(int(W * .1), int(W * .9))
    rows = np.arange(int(H * .1), int(H * .9))
    edges = []
    has = region[:, cols].any(axis=0)
    bottom = H - 1 - np.argmax(region[::-1, cols], axis=0)
    f = _fit(cols[has].astype(float), bottom[has].astype(float))
    if f: edges.append(("bottom", np.degrees(np.arctan(f[0])), f[1], f[2]))
    has = region[rows, :].any(axis=1)
    left = np.argmax(region[rows, :], axis=1)
    right = W - 1 - np.argmax(region[rows, ::-1], axis=1)
    for name, v in (("left", left), ("right", right)):
        f = _fit(rows[has].astype(float), v[has].astype(float))
        if f: edges.append((name, -np.degrees(np.arctan(f[0])), f[1], f[2]))
    if not edges:
        return None
    # The edge that runs straightest (smallest stray), over enough of its length. A big tilt
    # (over 5 degrees) only when another edge agrees: one edge alone can be a slope in the picture
    edges.sort(key=lambda e: e[2] / max(1, e[3]) ** .5)
    best = edges[0][1]
    if abs(best) > 5 and not any(abs(e[1] - best) < 1.5 for e in edges[1:]):
        best = min(edges, key=lambda e: abs(e[1]))[1]
    return float(best)

def straighten(img, inset=0.012, tilt=None):
    """tilt: the tilt to undo, set by hand (photo-turns.json), in place of the one found.
    The first way; when it fails or cuts away much of the box, a second with gaps closed
    harder (for photos that are mostly white: sky, snow, a white house)"""
    out, info = _straighten(img, inset, close=60, least=0.2, tilt=tilt)
    W, H = img.size
    if info.get("ok"):
        x0, y0, x1, y1 = info["box"]
        if (x1 - x0) * (y1 - y0) >= 0.45 * W * H and (x1 - x0) >= 0.55 * W and (y1 - y0) >= 0.45 * H:
            return out, info
    out2, info2 = _straighten(img, inset, close=22, least=0.12, tilt=tilt)
    if info2.get("ok"):
        info2["second"] = True
        return out2, info2
    return (out, info) if info.get("ok") else (img, info2)

def _straighten(img, inset, close, least, tilt=None):
    rgb = np.asarray(img.convert("RGB"))
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    H, W = gray.shape
    k = max(3, int(round(min(H, W) / close)))
    ink = (gray < 170).astype(np.uint8) * 255
    solid = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (k, k)))
    o = max(3, int(round(min(H, W) / 60)))      # Opening away lines and the label: the same either way
    solid = cv2.morphologyEx(solid, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (o * 2 + 1, o * 2 + 1)))
    n, labels, stats, _ = cv2.connectedComponentsWithStats(solid, 8)
    if n < 2:
        return img, {"ok": False, "why": "no ink"}
    big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    if stats[big, cv2.CC_STAT_AREA] < least * H * W:
        return img, {"ok": False, "why": "too small"}
    region = (labels == big)
    pts = cv2.findNonZero(region.astype(np.uint8))
    (cx, cy), _, _ = cv2.minAreaRect(pts)
    ang = edge_tilt(region) if tilt is None else float(tilt)
    if ang is None or abs(ang) > 16:
        return img, {"ok": False, "why": f"tilt {ang:.1f}"}
    M = cv2.getRotationMatrix2D((cx, cy), ang, 1.0)
    straight = cv2.warpAffine(rgb, M, (W, H), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))
    mask = cv2.warpAffine((labels == big).astype(np.uint8) * 255, M, (W, H), flags=cv2.INTER_NEAREST)
    ys, xs = np.nonzero(mask > 0)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    # Up as far as dark detail continues above (a white sky hides the edge); lines across the
    # whole width (the box's frame) stop it
    g2 = cv2.cvtColor(straight, cv2.COLOR_RGB2GRAY)
    span = g2[:, x0 + int((x1 - x0) * .03):x1 - int((x1 - x0) * .03)]
    dark = (span < 140).mean(axis=1)
    y = y0
    gap = 0
    while y > 0:
        row = dark[y - 1]
        if row > 0.35:         # A rule across: the frame
            break
        gap = gap + 1 if row < 0.004 else 0
        if gap > H * 0.02:      # A clear band of paper: the photo ended
            break
        y -= 1
    y0 = min(y0, y + gap)
    w, h = x1 - x0, y1 - y0
    a, b = int(round(w * inset)), int(round(h * inset))
    out = straight[y0 + b:y1 - b + 1, x0 + a:x1 - a + 1]
    return Image.fromarray(out), {"ok": True, "tilt": round(float(ang), 2), "box": [int(x0), int(y0), int(x1), int(y1)]}
