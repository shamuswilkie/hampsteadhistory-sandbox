"""Make the Noyes 1899 map's images from its cleaned scan and its labels.

1. A break in the map's ink under each name whose label has Paper ticked: the
   ink there painted over with the map's own paper (its local colour, with the
   grain of assets/oldmaps/noyes-paper.webp), PaperMetres past the name
   (12 m when blank), with soft edges; and a narrow one along every leader
   line (a line's width clear each side of it, fading over another), so a
   leader crossing a road reads as its own line.
2. Paper around every label, as if the labels were ink: the whole image is
   faded out evenly around its ink and its labels (fade.py's rule), so a label
   off the scanned page still sits on the map's paper, which fades out around
   it like it does around a river or a name printed on the map. Past the
   scan's own edges the paper is made from the grain sample, so the map can
   reach out to labels placed beyond them.
3. The labels themselves, inked: names, squares (corners rounded a pixel) and
   leaders, with ragged edges and uneven ink like the map's own printing, in an
   image of their own laid on the ground (out-labels.png, north up, not bent by
   the pins, so the names keep their shapes); the website lays it over the map
   (the editor draws live labels instead while its 1899 Noyes layer is edited).

The image grows by PAD pixels on every side for that; the map's placement in
basemaps.js (place.b, size, bounds) and each label's Px, Py go with it. Run it
again whenever labels move, then retile:

  python bake_noyes.py cleaned.png site_folder out.png
  python tile_noyes.py out.png site_folder/assets/oldmaps/noyes-1899 --rgba
  python tile_noyes.py out-labels.png site_folder/assets/oldmaps/noyes-1899-labels --rgba
  python bake_noyes.py cleaned.png site_folder out-nobreaks.png --no-breaks
  python tile_noyes.py out-nobreaks.png site_folder/assets/oldmaps/noyes-1899-nobreaks --rgba

--no-breaks: the same fade, with the ink left whole and no labels inked in
(the editor shows this under its live labels).

site_folder is the website folder (its app/data/NoyesLabels.geojson,
NoyesStyle.json, OldMapPins.geojson and assets/fonts/IMFellEnglish-Regular.ttf
are read). The placement below is the cleaned image's own (PAD = 0).
"""
import json, math, sys
import numpy as np, cv2
from scipy import ndimage as ndi
from PIL import Image, ImageFont
Image.MAX_IMAGE_PIXELS = None

PAD = 1000                     # Pixels of paper added on every side (fixed: basemaps.js and the labels' Px, Py assume it)
PLACE_A = (1.3222712040197722, -0.3759067795838025)   # web metres = a × (x − i·y) + b, x, y in the cleaned image's pixels
PLACE_B = (-7928467.963419953, 5299606.87549203)
MAP = "Noyes 1899"
KEEP_RADIUS, KEEP_COUNT = 12000, 16
PAPER_REACH = 12               # Metres past a name, when its PaperMetres is blank (noyes.js PAPER_REACH)
LEADER_WIDTH = 0.12            # A leader's width, as a share of the names' size (noyes.js LEADER_WIDTH)
SQ_LINE = 0.13                 # An open square's line, as a share of its size (noyes.js)
# The fade (metres on the ground), as fade.py and basemaps.js inkFade
MARGIN, WIDTH, CLOSE, EDGE = 90, 260, 160, 70
WORLD_HALF = 20037508.342789244

def web(lng, lat):
    x = lng * WORLD_HALF / 180
    y = math.log(math.tan((90 + lat) * math.pi / 360)) * WORLD_HALF / math.pi
    return x, y

def fit_warp(points):
    """basemaps.js fitWarp: ground web metres -> old-map web metres (thin-plate spline)."""
    ground, shift = [], []
    for lng, lat, olng, olat in points:
        g, o = web(lng, lat), web(olng, olat)
        ground.append(g); shift.append((o[0] - g[0], o[1] - g[1]))
    cx = sum(p[0] for p in ground) / len(ground); cy = sum(p[1] for p in ground) / len(ground)
    for i in range(KEEP_COUNT):
        a = 2 * math.pi * i / KEEP_COUNT
        ground.append((cx + KEEP_RADIUS * math.cos(a), cy + KEEP_RADIUS * math.sin(a))); shift.append((0, 0))
    P = np.array([((x - cx) / 1000, (y - cy) / 1000) for x, y in ground])
    N = len(P)
    U = lambda r: np.where(r > 0, r * r * np.log(np.where(r > 0, r, 1)), 0)
    A = np.zeros((N + 3, N + 3))
    A[:N, :N] = U(np.hypot(P[:, None, 0] - P[None, :, 0], P[:, None, 1] - P[None, :, 1]))
    A[:N, N] = A[N, :N] = 1; A[:N, N + 1] = A[N + 1, :N] = P[:, 0]; A[:N, N + 2] = A[N + 2, :N] = P[:, 1]
    S = np.array(shift)
    wx = np.linalg.solve(A, np.concatenate([S[:, 0], [0, 0, 0]]))
    wy = np.linalg.solve(A, np.concatenate([S[:, 1], [0, 0, 0]]))
    f0, f1 = KEEP_RADIUS / 1000, 1.5 * KEEP_RADIUS / 1000
    def warp(mx, my):
        mx = np.asarray(mx, float); my = np.asarray(my, float)
        x = (mx - cx) / 1000; y = (my - cy) / 1000; r = np.hypot(x, y)
        u = U(np.hypot(x[..., None] - P[:, 0], y[..., None] - P[:, 1]))
        dx = wx[N] + wx[N + 1] * x + wx[N + 2] * y + (u * wx[:N]).sum(-1)
        dy = wy[N] + wy[N + 1] * x + wy[N + 2] * y + (u * wy[:N]).sum(-1)
        t = np.clip((r - f0) / (f1 - f0), 0, 1); keep = 1 - t * t * (3 - 2 * t)
        return mx + dx * keep, my + dy * keep
    return warp

def ink_label(parts, font, font_w, mpp, to_image, lw, W, H):
    """Names, squares and leaders (in pixels of the image they go in, to_image
    from the screen frame) drawn into one mask (4× over, then down), then made
    to look printed: edges roughened by fine noise, the ink a little uneven, a
    touch of spread. Returns the ink's alpha."""
    SS = 4
    mask = np.zeros((H, W), np.uint8)
    fpx = font_w / mpp                                    # The names' size in image pixels
    big = ImageFont.truetype(font.path, int(round(fpx * SS)))
    for part in parts:
        if part[0] == "text":
            _, text, start, turn, left = part
            tw = big.getlength(text)
            pad = int(fpx * SS * 0.6)
            w_, h_ = int(tw) + 2 * pad, int(fpx * SS * 1.6) + 2 * pad
            img = Image.new("L", (w_, h_), 0)
            from PIL import ImageDraw
            ox, oy = (w_ - pad, h_ / 2) if left else (pad, h_ / 2)
            ImageDraw.Draw(img).text((ox, oy), text, font=big, fill=255, anchor="rm" if left else "lm")
            # Local (4× pixels, from the name's start) -> image: the turn, then the map's bend there
            c = np.array(to_image(start[0], start[1])).ravel()
            e = 1.0
            jx = (np.array(to_image(start[0] + e, start[1])).ravel() - c) / e
            jy = (np.array(to_image(start[0], start[1] + e)).ravel() - c) / e
            J = np.stack([jx, jy], 1)
            r = math.radians(turn)
            R = np.array([[math.cos(r), -math.sin(r)], [math.sin(r), math.cos(r)]])
            A = J @ R * (mpp / SS)
            corners = np.array([[0, 0], [w_, 0], [0, h_], [w_, h_]], float) - [ox, oy]
            pts = corners @ A.T + c
            x0, y0 = np.floor(pts.min(0)).astype(int); x1, y1 = np.ceil(pts.max(0)).astype(int)
            x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
            if x1 <= x0 or y1 <= y0: continue
            # Drawn at 4× then brought down: warp to a 4× crop, then shrink
            A4 = A * SS
            t4 = (c - [x0, y0]) * SS - A4 @ np.array([ox, oy])
            crop = cv2.warpAffine(np.asarray(img), np.hstack([A4, t4[:, None]]), ((x1 - x0) * SS, (y1 - y0) * SS),
                                  flags=cv2.INTER_LINEAR, borderValue=0)
            crop = cv2.resize(crop, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
            mask[y0:y1, x0:x1] = np.maximum(mask[y0:y1, x0:x1], crop)
        else:
            pts = part[1]
            x0, y0 = np.floor(pts.min(0) - lw - 2).astype(int); x1, y1 = np.ceil(pts.max(0) + lw + 2).astype(int)
            x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
            if x1 <= x0 or y1 <= y0: continue
            crop = np.zeros(((y1 - y0) * SS, (x1 - x0) * SS), np.uint8)
            q = np.round((pts - [x0, y0]) * SS * 4).astype(np.int32)   # shift=2: quarter steps of the 4× crop
            if part[0] == "square":
                cv2.fillPoly(crop, [q], 255, cv2.LINE_AA, shift=2)
                if part[2] is not None:
                    cv2.fillPoly(crop, [np.round((part[2] - [x0, y0]) * SS * 4).astype(np.int32)], 0, cv2.LINE_AA, shift=2)
            else:   # A leader: round ends
                cv2.polylines(crop, [q], False, 255, max(1, int(round(lw * SS))), cv2.LINE_AA, shift=2)
            crop = cv2.resize(crop, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
            mask[y0:y1, x0:x1] = np.maximum(mask[y0:y1, x0:x1], crop)

    # Printed, not drawn: returned as how much ink there is at each pixel (0–255)
    out = np.zeros((H, W), np.uint8)
    if not mask.any(): return out
    rng = np.random.default_rng(1899)
    for y0 in range(0, H, 1024):
        y1 = min(H, y0 + 1024)
        band = mask[max(0, y0 - 16):min(H, y1 + 16)]
        if not band.any(): continue
        top = y0 - max(0, y0 - 16)
        m = band.astype(np.float32) / 255
        hh, ww = m.shape
        fine = cv2.GaussianBlur(rng.standard_normal((hh, ww)).astype(np.float32), (0, 0), 0.9)
        fine /= fine.std() + 1e-6
        coarse = cv2.GaussianBlur(rng.standard_normal((hh, ww)).astype(np.float32), (0, 0), 5)
        coarse /= coarse.std() + 1e-6
        # Ragged edges: the soft shape, nudged by fine noise, cut again
        soft = cv2.GaussianBlur(m, (0, 0), 0.8)
        edge = np.clip((soft + 0.16 * fine - 0.5) / 0.3 + 0.5, 0, 1)
        edge = edge * edge * (3 - 2 * edge)
        # Uneven ink: a little lighter here and there, with specks of paper showing through
        density = np.clip(0.97 + 0.03 * coarse - 0.08 * np.clip(fine - 2.2, 0, None), 0.8, 1)
        a = cv2.GaussianBlur(edge * density, (0, 0), 0.45)[top:top + (y1 - y0)]
        out[y0:y1] = (np.clip(a, 0, 1) * 255).astype(np.uint8)
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    src, site, out = args[:3]
    breaks = "--no-breaks" not in sys.argv
    labels = json.load(open(f"{site}/app/data/NoyesLabels.geojson", encoding="utf-8"))["features"]
    style = json.load(open(f"{site}/app/data/NoyesStyle.json", encoding="utf-8"))
    pins = []
    for f in json.load(open(f"{site}/app/data/OldMapPins.geojson", encoding="utf-8"))["features"]:
        if f["properties"].get("Map") != MAP or not f.get("geometry"): continue
        g = f["geometry"]; line = g["coordinates"][0] if g["type"] == "MultiLineString" else g["coordinates"]
        if len(line) == 2: pins.append((line[1][0], line[1][1], line[0][0], line[0][1]))
    warp = fit_warp(pins)
    font = ImageFont.truetype(f"{site}/assets/fonts/IMFellEnglish-Regular.ttf", 1000)

    im = np.asarray(Image.open(src).convert("RGB"))
    H0, W0 = im.shape[:2]
    H, W = H0 + 2 * PAD, W0 + 2 * PAD
    ar, ai = PLACE_A; br, bi = PLACE_B
    mpp = math.hypot(ar, ai)   # Web metres per image pixel

    def to_image(X, Y):
        """Screen-like ground coordinates (web x, −web y) -> padded image pixels, through the pins' bend."""
        ox, oy = warp(np.asarray(X), -np.asarray(Y))
        # o − b = a·(x − i·y)  ->  x − i·y = (o − b)/a
        zr, zi = ox - br, oy - bi
        d = ar * ar + ai * ai
        qr, qi = (zr * ar + zi * ai) / d, (zi * ar - zr * ai) / d
        return qr + PAD, -qi + PAD

    lat0 = 42.88
    k = 1 / math.cos(math.radians(lat0))           # Web metres per ground metre
    font_w = style["fontMetres"] * k; sq_w = style["squareMetres"] * k

    def screen(lat, lng):
        x, y = web(lng, lat); return np.array([x, -y])

    def rect(cx, cy, ux, uy, x0, x1, y0, y1, steps=None):
        """A box along u from x0 to x1 and across from y0 to y1 (screen frame), its edges densified
        (every 4 image pixels or so, unless steps is given)."""
        vx, vy = -uy, ux
        pts = []
        for (a0, b0), (a1, b1) in [((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))]:
            n = steps or max(2, int(math.hypot(a1 - a0, b1 - b0) / (4 * mpp)))
            for t in np.linspace(0, 1, n, endpoint=False):
                a = a0 + (a1 - a0) * t; b = b0 + (b1 - b0) * t
                pts.append((cx + ux * a + vx * b, cy + uy * a + vy * b))
        return np.array(pts)

    def rounded(cx, cy, ux, uy, x0, x1, y0, y1, r, steps=8):
        """The same box with corners rounded r (noyes.js draws its preview patch so: rx = its reach),
        its sides cut into short steps too: where the pins bend the map sharply a long straight side
        would not follow the bend once it is carried into the image."""
        r = max(0.0, min(r, (x1 - x0) / 2, (y1 - y0) / 2))
        vx, vy = -uy, ux
        local = []
        corners = [(x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)]
        for n_, (ax, ay, a0) in enumerate(corners):
            for t in np.linspace(a0, a0 + 90, steps):
                local.append((ax + r * math.cos(math.radians(t)), ay + r * math.sin(math.radians(t))))
            # The side to the next corner
            bx, by, b0 = corners[(n_ + 1) % 4]
            p0 = (ax + r * math.cos(math.radians(a0 + 90)), ay + r * math.sin(math.radians(a0 + 90)))
            p1 = (bx + r * math.cos(math.radians(b0)), by + r * math.sin(math.radians(b0)))
            n = max(1, int(math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / (4 * mpp)))
            for t in np.linspace(0, 1, n + 1)[1:-1]:
                local.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t))
        return np.array([(cx + ux * a + vx * b_, cy + uy * a + vy * b_) for a, b_ in local])

    ink_shapes, break_shapes, leader_breaks = [], [], []
    drawn_labels = []   # What is inked, on the ground (screen frame): ("text", text, start, turn, left), ("square", poly, inner or None), ("leader", line)   # Polygons in padded image pixels; breaks with their soft edge (pixels)
    for f in labels:
        p = f["properties"]
        g = f.get("geometry")
        if not g: continue
        c = g["coordinates"][0] if g["type"] == "MultiPoint" else g["coordinates"]
        P0 = screen(c[1], c[0])
        kind = p.get("Kind") or "house"
        has_sq = kind not in ("corner", "place")
        s = sq_w if has_sq else 0
        ang = math.radians(p.get("TextAngle") or 0); u = (math.cos(ang), math.sin(ang))
        if isinstance(p.get("Label"), list):
            A = screen(p["Label"][0], p["Label"][1]); gap = font_w * 0.15
            via = screen(p["Via"][0], p["Via"][1]) if isinstance(p.get("Via"), list) else (P0 + A) / 2
            ctrl = 2 * via - (P0 + A) / 2
            ts = np.linspace(0, 1, 40)[:, None]
            line = (1 - ts) ** 2 * P0 + 2 * (1 - ts) * ts * ctrl + ts ** 2 * A
            ink_shapes.append(("line", np.stack(to_image(line[:, 0], line[:, 1]), 1), max(2, font_w * 0.05 / mpp)))
            # The leader as noyes.js draws it (curve()): from the square's edge to just short of the name
            # It leaves the square a clear gap from its edge, whichever way it goes (noyes.js)
            r2 = font_w * 0.25
            if s:
                toward = ctrl if isinstance(p.get("Via"), list) else A
                tt_ = math.atan2(toward[1] - P0[1], toward[0] - P0[0]) - math.radians(p.get("Angle") or 0)
                r1 = (s / 2) / max(abs(math.cos(tt_)), abs(math.sin(tt_))) + font_w * LEADER_WIDTH * 1.5
            else:
                r1 = font_w * 0.3
            if isinstance(p.get("Via"), list):
                drawn = [q for q in line if np.hypot(*(q - P0)) >= r1 and np.hypot(*(q - A)) >= r2]
            else:
                L_ = np.hypot(*(A - P0))
                drawn = [P0 + (A - P0) * r1 / L_, A + (P0 - A) * r2 / L_] if L_ > r1 + r2 else []
            if len(drawn) >= 2:
                drawn = np.array(drawn)
                if len(drawn) == 2:   # A straight leader, in short steps so it follows the bend into the image
                    n = max(2, int(np.hypot(*(drawn[1] - drawn[0])) / (4 * mpp)))
                    drawn = drawn[0] + (drawn[1] - drawn[0]) * np.linspace(0, 1, n + 1)[:, None]
                line_px = np.stack(to_image(drawn[:, 0], drawn[:, 1]), 1)
                leader_breaks.append(line_px)
                drawn_labels.append(("leader", drawn))
        else:
            A = P0; gap = s * 0.75 + font_w * 0.15 if s else font_w * 0.25
        start = A + np.array(u) * gap
        text = str(p.get("Text") or "")
        if kind == "corner": text = text.upper()
        if text:
            tw = font.getlength(text) / 1000 * font_w
            pad = font_w * 0.15
            box = rect(start[0], start[1], u[0], u[1], -pad, tw + pad, -font_w / 2 - pad, font_w / 2 + pad)
            ink_shapes.append(("poly", np.stack(to_image(box[:, 0], box[:, 1]), 1), 0))
            turn = math.degrees(ang); left = math.cos(ang) < -1e-6
            drawn_labels.append(("text", text, start, (turn + 180) if left else turn, left))
            if p.get("Paper") is True:
                reach = p.get("PaperMetres"); reach = PAPER_REACH if reach is None else max(0, float(reach))
                rw = reach * k + font_w * 0.1
                box = rounded(start[0], start[1], u[0], u[1], -rw, tw + rw, -font_w / 2 - rw, font_w / 2 + rw, rw)
                break_shapes.append((np.stack(to_image(box[:, 0], box[:, 1]), 1), max(1.2, reach * k * 0.45 / mpp)))
        if has_sq:
            sa = math.radians(p.get("Angle") or 0); su = (math.cos(sa), math.sin(sa))
            box = rect(P0[0], P0[1], su[0], su[1], -s / 2, s / 2, -s / 2, s / 2, 2)
            ink_shapes.append(("poly", np.stack(to_image(box[:, 0], box[:, 1]), 1), 0))
            # Inked: corners rounded a pixel; an open one is a line SQ_LINE of its size wide, inside its edge
            outer = rounded(P0[0], P0[1], su[0], su[1], -s / 2, s / 2, -s / 2, s / 2, mpp, 4)
            inner = None
            if kind != "house":
                sw = max(mpp, s * SQ_LINE)
                inner = rounded(P0[0], P0[1], su[0], su[1], -s / 2 + sw, s / 2 - sw, -s / 2 + sw, s / 2 - sw, mpp * 0.5, 4)
            drawn_labels.append(("square", outer, inner))

    # ---- The canvas: the scan in the middle, paper grain round it (uint8, in strips: it is large) ----
    grain = np.asarray(Image.open(f"{site}/assets/oldmaps/noyes-paper.webp").convert("RGB"))
    gh, gw = grain.shape[:2]
    gmean = grain.reshape(-1, 3).mean(0).astype(np.float32)
    def grain_at(y0, y1, x0, x1):
        return grain[np.arange(y0, y1)[:, None] % gh, np.arange(x0, x1)[None, :] % gw]
    canvas = np.empty((H, W, 3), np.uint8)
    for y0 in range(0, H, 512):
        y1 = min(H, y0 + 512)
        canvas[y0:y1] = grain_at(y0, y1, 0, W)
    # The scan, meeting the grain softly over its outer EDGE_PX
    S = 4
    small = cv2.resize(im, (W0 // S, H0 // S), interpolation=cv2.INTER_AREA)
    paper_small = cv2.medianBlur(small, 51)          # The scan's paper colour, without its ink
    edge_px = 60
    xx = np.minimum(np.arange(W0), W0 - 1 - np.arange(W0))[None, :]
    for y0 in range(0, H0, 512):
        y1 = min(H0, y0 + 512)
        yy = np.minimum(np.arange(y0, y1), H0 - 1 - np.arange(y0, y1))[:, None]
        keep = np.clip(np.minimum(xx, yy) / edge_px, 0, 1).astype(np.float32)[..., None]
        keep = keep * keep * (3 - 2 * keep)
        part = canvas[PAD + y0:PAD + y1, PAD:PAD + W0].astype(np.float32)
        canvas[PAD + y0:PAD + y1, PAD:PAD + W0] = (im[y0:y1] * keep + part * (1 - keep)).astype(np.uint8)

    # ---- 1. Breaks in the ink: the map's paper there, clean ----
    # The paper grain, brought to the paper's own colour nearby (the scan's, each
    # colour judged from its lighter parts so ink and hatching don't darken it)
    level_small = np.dstack([cv2.GaussianBlur(ndi.percentile_filter(small[..., c].astype(np.float32), 80, size=15), (0, 0), 12)
                             for c in range(3)])
    glevel = grain.reshape(-1, 3).astype(np.float32).mean(0)
    def paper_at(x0, y0, x1, y1):
        g = grain_at(y0, y1, x0, x1).astype(np.float32)
        scale = np.ones((y1 - y0, x1 - x0, 3), np.float32)
        sx0, sy0 = max(0, x0 - PAD), max(0, y0 - PAD); sx1, sy1 = min(W0, x1 - PAD), min(H0, y1 - PAD)
        if sx1 > sx0 and sy1 > sy0:
            sub = level_small[sy0 // S:sy1 // S + 2, sx0 // S:sx1 // S + 2]
            sub = cv2.resize(sub, ((sx1 // S + 2 - sx0 // S) * S, (sy1 // S + 2 - sy0 // S) * S), interpolation=cv2.INTER_LINEAR)
            ox, oy = sx0 - (sx0 // S) * S, sy0 - (sy0 // S) * S
            scale[sy0 + PAD - y0:sy1 + PAD - y0, sx0 + PAD - x0:sx1 + PAD - x0] = np.clip(sub[oy:oy + sy1 - sy0, ox:ox + sx1 - sx0] / glevel, 0.85, 1.03)
        return np.clip(g * scale, 0, 255)
    def box_of(pts, grow):
        x0, y0 = np.floor(pts.min(0) - grow).astype(int); x1, y1 = np.ceil(pts.max(0) + grow).astype(int)
        return max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    def lay_paper(x0, y0, x1, y1, m):
        m = m[..., None]
        canvas[y0:y1, x0:x1] = (canvas[y0:y1, x0:x1] * (1 - m) + paper_at(x0, y0, x1, y1) * m).astype(np.uint8)

    # Under names with Paper: faded in from the edge as the editor's preview patch is
    # (the box times its own blur), so its corners round off and a 0 m reach still softens
    # The edge fades across a band at least FADE_MIN of the names' size wide,
    # half inside the box and half out, so even a 0 m reach softens into the ink
    fade_min = font_w * 0.15 / mpp
    for poly, soft in (break_shapes if breaks else []):
        band = max(fade_min, 4 * soft)
        x0, y0, x1, y1 = box_of(poly, band + 2)
        if x1 <= x0 or y1 <= y0: continue
        inside = np.zeros((y1 - y0, x1 - x0), np.uint8)
        cv2.fillPoly(inside, [np.round((poly - [x0, y0]) * 4).astype(np.int32)], 255, cv2.LINE_8, shift=2)
        d_out = cv2.distanceTransform(255 - inside, cv2.DIST_L2, 5)
        d_in = cv2.distanceTransform(inside, cv2.DIST_L2, 5)
        tt = np.clip(((d_out - d_in) + band / 2) / band, 0, 1)
        lay_paper(x0, y0, x1, y1, (1 - tt * tt * (3 - 2 * tt)).astype(np.float32))

    # Along leaders: clear for a line's width each side of the line, fading over another
    lw = font_w * LEADER_WIDTH / mpp
    for line in (leader_breaks if breaks else []):
        x0, y0, x1, y1 = box_of(line, 3 * lw + 2)
        if x1 <= x0 or y1 <= y0: continue
        centre = np.full((y1 - y0, x1 - x0), 255, np.uint8)
        cv2.polylines(centre, [np.round(line - [x0, y0]).astype(np.int32)], False, 0, 1)
        d = cv2.distanceTransform(centre, cv2.DIST_L2, 5)
        tt = np.clip((d - 1.5 * lw) / lw, 0, 1)
        lay_paper(x0, y0, x1, y1, (1 - tt * tt * (3 - 2 * tt)).astype(np.float32))

    # ---- The labels, inked: on the ground, in an image of their own (see the end) ----
    sample = canvas[::7, ::7].reshape(-1, 3)
    darkest = sample[sample.sum(1) < np.percentile(sample.sum(1), 1.5)]
    ink_colour = np.median(darkest, 0).astype(np.float32) if len(darkest) else np.array([34, 26, 18], np.float32)

    # ---- 2. The fade, around the ink and the labels ----
    hs, ws = H // S, W // S
    gs = cv2.resize(cv2.cvtColor(canvas, cv2.COLOR_RGB2GRAY), (ws, hs), interpolation=cv2.INTER_AREA).astype(np.float32)
    local = cv2.medianBlur(gs.astype(np.uint8), 51).astype(np.float32)
    ink = (local - gs) > 60
    ink = ndi.binary_opening(ink, iterations=1)
    lab, n = ndi.label(ink)
    sizes = ndi.sum(ink, lab, range(1, n + 1))
    ink = np.isin(lab, 1 + np.nonzero(sizes >= 40)[0])
    marks = np.zeros((hs, ws), np.uint8)
    for kind, pts, width in ink_shapes:
        q = np.round(pts / S).astype(np.int32)
        if kind == "poly": cv2.fillPoly(marks, [q], 1)
        else: cv2.polylines(marks, [q], False, 1, max(1, int(round(width / S))))
    ink = ink | (marks > 0)
    metres = mpp / k * S                             # Ground metres per small pixel
    r = max(1, int(CLOSE / metres))
    kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    body = cv2.morphologyEx(ink.astype(np.uint8), cv2.MORPH_CLOSE, kern) > 0
    body = ndi.binary_fill_holes(body)
    body = cv2.morphologyEx(body.astype(np.uint8), cv2.MORPH_CLOSE, kern) > 0
    body = ndi.binary_fill_holes(body)
    d = ndi.distance_transform_edt(~body) * metres
    t = np.clip((d - MARGIN) / WIDTH, 0, 1); a = 1 - t * t * (3 - 2 * t)
    ey = np.minimum(np.arange(hs), hs - 1 - np.arange(hs))[:, None] * metres
    ex = np.minimum(np.arange(ws), ws - 1 - np.arange(ws))[None, :] * metres
    e = np.clip(np.minimum(ex, ey) / EDGE, 0, 1); a = a * e * e * (3 - 2 * e)
    a = cv2.GaussianBlur(a.astype(np.float32), (0, 0), 3)
    alpha = (cv2.resize(a, (W, H), interpolation=cv2.INTER_LINEAR) * 255).astype(np.uint8)
    rgba = np.dstack([canvas, alpha]); del canvas, alpha
    Image.fromarray(rgba, "RGBA").save(out)
    del rgba

    # The labels' own image, on the ground: not bent by the pins (the website lays
    # it over the map), so the names keep their shapes; MPP web metres a pixel, north up
    labels_out = None
    if breaks:
        pts = []
        for part in drawn_labels:
            if part[0] == "text":
                r_ = (font.getlength(part[1]) / 1000 + 1) * font_w
                pts += [part[2] - r_, part[2] + r_]
            else:
                pts += [part[1].min(0), part[1].max(0)]
        pts = np.array(pts)
        X0, Y0 = pts.min(0) - 40; X1, Y1 = pts.max(0) + 40
        W2, H2 = int(math.ceil((X1 - X0) / mpp)), int(math.ceil((Y1 - Y0) / mpp))
        to_px = lambda X, Y: ((np.asarray(X) - X0) / mpp, (np.asarray(Y) - Y0) / mpp)
        parts_px = []
        for part in drawn_labels:
            if part[0] == "text": parts_px.append(part)
            elif part[0] == "square":
                parts_px.append(("square", np.stack(to_px(part[1][:, 0], part[1][:, 1]), 1),
                                 None if part[2] is None else np.stack(to_px(part[2][:, 0], part[2][:, 1]), 1)))
            else: parts_px.append(("leader", np.stack(to_px(part[1][:, 0], part[1][:, 1]), 1)))
        a2 = ink_label(parts_px, font, font_w, mpp, to_px, lw, W2, H2)
        rgb2 = np.empty((H2, W2, 3), np.uint8); rgb2[:] = ink_colour.astype(np.uint8)
        labels_out = out[:-4] + "-labels.png"
        Image.fromarray(np.dstack([rgb2, a2]), "RGBA").save(labels_out)
        lc = lambda X, Y: (math.degrees(2 * math.atan(math.exp(-Y * math.pi / WORLD_HALF))) - 90, X * 180 / WORLD_HALF)
        labels_info = {"size": [W2, H2], "place": {"a": [mpp, 0], "b": [X0, -Y0]},
                       "bounds": [lc(X0, Y1), lc(X1, Y0)], "file": labels_out}

    # The placement of the padded image: b' = b − a·(PAD − i·PAD)
    nb = (br - (ar * PAD + ai * PAD), bi - (ai * PAD - ar * PAD))
    corners = []
    for x, y in [(0, 0), (W, 0), (0, H), (W, H)]:
        wx_, wy_ = ar * x + ai * y + nb[0], ai * x - ar * y + nb[1]
        corners.append((math.degrees(2 * math.atan(math.exp(wy_ * math.pi / WORLD_HALF))) - 90, wx_ * 180 / WORLD_HALF))
    print(json.dumps({"size": [W, H], "place_b": nb, "bounds": [[min(c[0] for c in corners), min(c[1] for c in corners)],
                      [max(c[0] for c in corners), max(c[1] for c in corners)]], "breaks": len(break_shapes), "leaders": len(leader_breaks), "labels": len(labels),
                      "labels_image": labels_info if labels_out else None}))

if __name__ == "__main__":
    main()
