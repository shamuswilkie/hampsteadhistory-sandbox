"""House survey PDFs: the 1981-83 survey forms, house by house.

Two editions, each ordered by street (A-Z) and house number, with bookmarks
Street > House:

  original  the forms themselves, as chosen in the editor's House survey
            review (review.json): the kept sheet of each page, with the MAP,
            PHOTO and any single fields taken from the other copy laid on it,
            and any other copy kept whole as its own page. Houses not reviewed
            yet get the review window's automatic choices.
  clean     new pages, typeset from the readings (survey-data.json): the
            corrected facts, not a replica of the form (corrections win; a
            correction with a source and no value means blank), the house's
            photo and survey sketch cut from the chosen copy, and the details the
            survey didn't have (Gone, Today's address, Tax card year built, the
            1899 Noyes map name). The 1856 map is the 1857 Chace map and the
            1892 map the 1892 Hurd map.
            --screen (the default) marks corrected fields with a small note
            showing what the form said and the source; --print leaves the page
            plain.

Which houses: all (default), --street "Main Street", --village "West Hampstead"
(villages.json says which streets and house numbers each village takes), or
--houses 1,2,11.

    python tools/build_pdfs.py original --street "East Main Street"
    python tools/build_pdfs.py clean --village "East Hampstead" --print

Inputs (in --data, default live/): review-index.json, review.json,
survey-data.json, regions.json; fields.json beside them or in the folder
above; the straightened scans in --scans (default straight/<set>/<file>).
"""
import argparse, io, json, os, re, sys, warnings
warnings.filterwarnings("ignore", category=DeprecationWarning)
import pikepdf
import pypdfium2 as pdfium
import numpy as np
from PIL import Image
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.platypus import (BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, Table, TableStyle,
                                Flowable, KeepTogether, Image as RLImage, CondPageBreak)
from reportlab.lib import colors
from reportlab.platypus.flowables import BalancedColumns

HERE = os.path.dirname(os.path.abspath(__file__))
# The survey's files: SURVEY_DATA if set; else the folder above these tools if
# it has the scans (Claude's working copy, or the old TEMP-HouseInventory);
# else the website's sources/1980s-survey (these tools in its tools/survey)
def _survey_root():
    if os.environ.get("SURVEY_DATA"):
        return os.environ["SURVEY_DATA"]
    up = os.path.dirname(HERE)
    if os.path.isdir(os.path.join(up, "straight")) or os.path.isdir(os.path.join(up, "live")):
        return up
    return os.path.join(os.path.dirname(up), "sources", "1980s-survey")
ROOT = _survey_root()
# Its review files (review.json, survey-data.json, review-index.json): in live/ in Claude's copy, else right there
DATA = os.path.join(ROOT, "live") if os.path.isdir(os.path.join(ROOT, "live")) else ROOT
SETS = ["2-18", "2-7"]

# ---------- Data ----------

def load(data_dir):
    def j(name, *alts):
        for p in (os.path.join(data_dir, name),) + alts:
            if os.path.exists(p):
                with open(p, encoding="utf-8") as f:
                    return json.load(f)
        raise SystemExit(f"Missing {name}")
    return {
        "index": j("review-index.json"),
        "review": j("review.json"),
        "data": j("survey-data.json"),
        "regions": j("regions.json", os.path.join(ROOT, "straight", "regions.json")),
        "fields": j("fields.json", os.path.join(ROOT, "fields.json")),
    }

def id_of(e):
    return f"{e['set']}|{e['file']}|{e['page']}"

def entries(row):
    return [e for s in SETS for e in row["cells"].get(s, [])]

def kind(row):
    return {"Front page": "front", "Second page": "second"}.get(row["label"], "each")

# The review window's choice for a front or second page row (surveyreview.js choice())
def choice(st, row):
    c = (st.get("rows") or {}).get(row["label"]) or {}
    auto = row.get("auto") or {}
    all_ = entries(row)
    by = {id_of(e): e for e in all_}
    sheet = by.get(c.get("sheet")) or next((e for e in all_ if e.get("include")), all_[0])
    if "also" in c:
        also = by.get(c["also"])
    else:
        also = next((e for e in all_ if id_of(e) != id_of(sheet)), None) if auto.get("also") else None
    if also and id_of(also) == id_of(sheet):
        also = None
    map_ = by.get(c.get("map")) or (by.get(auto.get("map")) if "map" not in c and auto.get("map") else None) or sheet
    photo = by.get(c.get("photo")) or sheet
    if also and id_of(map_) == id_of(also): map_ = sheet
    if also and id_of(photo) == id_of(also): photo = sheet
    cut = {f: by[i] for f, i in (c.get("fields") or {}).items() if i in by and i != id_of(sheet)}
    return {"sheet": sheet, "map": map_, "photo": photo, "also": also, "alsoFirst": bool(c.get("alsoFirst")), "fields": cut}

# The house's pages (surveyreview.js pagesFor()); the saved list when there is one
def pages_for(survey, st, fields):
    out = []
    rot = st.get("rot") or {}
    for row in survey["rows"]:
        if not entries(row):
            continue
        def page_of(e, extra=None, label=None):
            turn = rot.get(id_of(e), 0)
            d = {"set": e["set"], "file": e["file"], "page": e["page"], "turn": turn, "label": label or row["label"]}
            d.update(extra or {})
            return d
        if kind(row) == "each":
            keep = ((st.get("rows") or {}).get(row["label"]) or {}).get("keep") or {}
            for e in entries(row):
                if keep.get(id_of(e), bool(e.get("include"))):
                    out.append(page_of(e))
            continue
        c = choice(st, row)
        extra = {}
        ref = lambda e: {"set": e["set"], "file": e["file"], "page": e["page"]}
        if kind(row) == "front":
            if id_of(c["map"]) != id_of(c["sheet"]): extra["map"] = ref(c["map"])
            if id_of(c["photo"]) != id_of(c["sheet"]): extra["photo"] = ref(c["photo"])
        if c["fields"]:
            extra["fields"] = [dict(ref(e), field=f, boxes=cut_boxes(fields, f, kind(row))) for f, e in c["fields"].items()]
        main = page_of(c["sheet"], extra)
        if not c["also"]:
            out.append(main)
            continue
        other = page_of(c["also"], label=row["label"] + " (other copy)")
        out.extend([other, main] if c["alsoFirst"] else [main, other])
    return out

def cut_boxes(fields, f, part="front"):
    lst = [x for x in fields["second" if part == "second" else "front"] if (x.get("group") == f[6:] if f.startswith("group:") else x["key"] == f)]
    return [[b[0] - 0.003, b[1] - 0.002, b[2] + 0.003, b[3] + 0.002] for x in lst for b in x["boxes"]]

# ---------- Addresses and order ----------

# Locations the survey wrote out instead of a house number and street
STREET_FIX = [
    (r"^Island camp", "Island Pond camps"),
    (r"^Rt\.? ?121A", "Route 121A"),
    (r"^Route 111", "Route 111"),
    (r"^Hadley R", "Hadley Road"),
    (r"Maple Avenue & East Road", "East Road"),
    (r"^Old Meetinghouse, Emerson Avenue", "Emerson Avenue"),
    (r"^School Street", "School Street"),
    (r"Derry Road", "Derry Road"),
]

def address_of(survey, house):
    meta = (house or {}).get("meta") or {}
    a = (meta.get("address") or {}).get("v")
    return (a or survey.get("address") or "").strip()

def parse_address(addr):
    m = re.match(r"^(\d+)\s*([A-Za-z]?)\s+(.+)$", addr)
    if m:
        street = re.sub(r"\s*\(.*\)$", "", m.group(3)).strip()   # "School Street (then corner of Heath Rd.)"
        return street, int(m.group(1)), m.group(2).upper()
    for pat, street in STREET_FIX:
        if re.search(pat, addr, re.I):
            return street, None, ""
    return addr or "Location not given", None, ""

def survey_num(key):
    m = re.match(r"(\d+)(.*)", key)
    return (int(m.group(1)), m.group(2)) if m else (9999, key)

def ordered(surveys, houses):
    rows = []
    for s in surveys:
        street, num, suffix = parse_address(address_of(s, houses.get(s["key"])))
        rows.append((street.lower(), num is None, num or 0, suffix, survey_num(s["key"]), street, s))
    rows.sort(key=lambda r: r[:5])
    return [(r[5], r[6]) for r in rows]

def village_of(street, num, villages):
    for v in villages["villages"]:
        for rule in v["streets"]:
            if rule["street"].lower() != street.lower():
                continue
            lo, hi = rule.get("from"), rule.get("to")
            if num is None and (lo is not None or hi is not None):
                continue
            if lo is not None and num < lo: continue
            if hi is not None and num > hi: continue
            return v["name"]
    return villages.get("default", "Hampstead")

# ---------- Page images ----------

class Scans:
    def __init__(self, folder):
        self.folder = folder
        self.pdfs = {}
        self.cache = {}

    def page(self, e):
        k = id_of(e)
        if k in self.cache:
            return self.cache[k]
        # Rendered, not pulled out: each straightened page is the scan plus the
        # form lines and typing laid over it as a second (masked) layer
        path = os.path.join(self.folder, e["set"], e["file"])
        if path not in self.pdfs:
            self.pdfs[path] = pdfium.PdfDocument(path)
        img = self.pdfs[path][e["page"] - 1].render(scale=150 / 72).to_pil().convert("RGB")
        if len(self.cache) > 12:
            self.cache.pop(next(iter(self.cache)))
        self.cache[k] = img
        return img

def boxes_for(regions, what, a, b):
    out = [r[what] for r in (regions.get(id_of(a)), regions.get(id_of(b))) if r and r.get(what)]
    return out or [[0.04, 0.39, 0.485, 0.85] if what == "map" else [0.505, 0.39, 0.97, 0.88]]

def paste_boxes(base, src, boxes):
    W, H = base.size
    src = src.resize(base.size) if src.size != base.size else src
    for b in boxes:
        box = (int(b[0] * W), int(b[1] * H), int(b[2] * W), int(b[3] * H))
        base.paste(src.crop(box), box[:2])

def page_image(p, scans, regions):
    base = scans.page(p).copy()
    for what in ("map", "photo"):
        if p.get(what):
            paste_boxes(base, scans.page(p[what]), boxes_for(regions, what, p, p[what]))
    for f in p.get("fields") or []:
        paste_boxes(base, scans.page(f), f["boxes"])
    if p.get("turn"):
        base = base.rotate(-p["turn"], expand=True)
    return base

def jpeg(img, quality=72):
    b = io.BytesIO()
    img.save(b, "JPEG", quality=quality, optimize=False)
    b.seek(0)
    return ImageReader(b)

# ---------- The original edition ----------

def build_original(out_path, chosen, D, scans):
    c = rl_canvas.Canvas(out_path, pagesize=letter, pageCompression=1)
    c.setTitle("Hampstead Historic Resources Survey, 1981-83: the survey forms")
    c.setAuthor("Hampstead History")
    st_all = D["review"].get("surveys", {})
    last_street = None
    n = 0
    for street, s in chosen:
        st = st_all.get(s["key"], {})
        pages = st.get("pages") or pages_for(s, st, D["fields"])
        if not pages:
            continue
        for i, p in enumerate(pages):
            img = page_image(p, scans, D["regions"])
            w, h = img.size
            pw, ph = (letter if h >= w else letter[::-1])
            c.setPageSize((pw, ph))
            c.drawImage(jpeg(img), 0, 0, pw, ph)
            hidden_text(c, p, s, D, pw, ph, img)
            if i == 0:
                if street != last_street:
                    c.bookmarkPage("st:" + street)
                    c.addOutlineEntry(street, "st:" + street, level=0, closed=True)
                    last_street = street
                key = "h:" + s["key"]
                c.bookmarkPage(key)
                c.addOutlineEntry(house_title(s, D), key, level=1)
            c.showPage()
            n += 1
    c.showOutline()
    c.save()
    return n

def hidden_text(c, p, s, D, pw, ph, img):
    """Our reading of the form, laid invisibly over each answer, so the scans can be searched
    and copied. It is the form's own wording (not corrections), in the field's place on the page."""
    if p.get("turn"):
        return
    label = p.get("label", "")
    if label.startswith("Continuation sheet"):
        return hidden_continuation(c, p, s, D, pw, ph, img)
    part = "front" if label.startswith("Front page") else "second" if label.startswith("Second page") else None
    if not part:
        return
    house = D["data"]["houses"].get(s["key"], {})
    seen = page_words(p, img)
    t = c.beginText()
    t.setTextRenderMode(3)          # invisible
    for f in D["fields"][part]:
        text = " ".join(str(cell(house, part, f["key"]).get("v") or "").split())
        if not text:
            continue
        if not lay_on_words(t, text, f["boxes"], seen, pw, ph):
            lay_in_boxes(t, text, f["boxes"], pw, ph)
    c.drawText(t)

def place(ours, at, lo, hi, boxes=None):
    """Where each of our words goes: {i: (x0, y0, x1, y1)}. Words OCR matched keep its boxes;
    a run it missed is spread between the matched words on either side, in the typewriter's
    measured letter width; across a line break, what fits goes after the word before and the
    rest leads into the word after. Leading words before a match in a later line of a field
    start that field's first line."""
    widths = sorted((b[2] - b[0]) / max(1, len(norm(ours[i]))) for i, b in at.items() if len(norm(ours[i])) >= 3)
    cw = widths[len(widths) // 2] if widths else 0.009
    hs = sorted(b[3] - b[1] for b in at.values())
    lh = hs[len(hs) // 2] if hs else 0.012
    lines = boxes or []
    def line_of(b):
        cy = (b[1] + b[3]) / 2
        for n, L in enumerate(lines):
            if L[1] - .006 <= cy <= L[3] + .006: return n
        return None
    def bounds(b):
        n = line_of(b)
        return (lines[n][0], lines[n][2]) if n is not None else (0.06, 0.95)
    out = {}
    i = lo
    while i <= hi:
        if i in at:
            out[i] = at[i]; i += 1; continue
        j = i
        while j + 1 <= hi and j + 1 not in at: j += 1
        run = list(range(i, j + 1))
        prev = at.get(i - 1) if i - 1 >= lo else None
        nxt = at.get(j + 1) if j + 1 <= hi else None
        chars = lambda ks: sum(len(ours[k]) + 1 for k in ks)
        if prev and nxt and abs((prev[1] + prev[3]) / 2 - (nxt[1] + nxt[3]) / 2) < lh * 0.6:
            # Same line: spread between them
            room = nxt[0] - prev[2]
            w = min(cw, room / max(1, chars(run) + 1)) if room > 0 else cw
            x = prev[2] + w
            for k in run:
                out[k] = (x, prev[1], x + w * len(ours[k]), prev[3]); x += w * (len(ours[k]) + 1)
        else:
            after, before = [], list(run)
            if prev:
                end = bounds(prev)[1]
                x = prev[2] + cw
                while before and x + cw * len(ours[before[0]]) <= end + cw:
                    k = before.pop(0); out[k] = (x, prev[1], x + cw * len(ours[k]), prev[3]); x += cw * (len(ours[k]) + 1)
            if before and not prev and nxt and lines and (line_of(nxt) or 0) > 0:
                # Leading words of a field whose first match is on a later line: from the field's start
                n = 0
                while before and n < line_of(nxt):
                    L = lines[n]; x = L[0] + cw * 0.5
                    y0, y1 = L[3] - lh * 1.25, L[3] - lh * 0.15
                    while before and x + cw * len(ours[before[0]]) <= L[2]:
                        k = before.pop(0); out[k] = (x, y0, x + cw * len(ours[k]), y1); x += cw * (len(ours[k]) + 1)
                    n += 1
            if before and nxt:
                start = bounds(nxt)[0]
                need = cw * chars(before)
                w = cw if nxt[0] - need >= start else max(cw * 0.4, (nxt[0] - start) / max(1, chars(before)))
                x = nxt[0] - w * chars(before)
                for k in before:
                    out[k] = (x, nxt[1], x + w * len(ours[k]), nxt[3]); x += w * (len(ours[k]) + 1)
                before = []
            if before:   # Nothing after: on new lines below the word before
                ref = prev or (0.06, 0.1, 0.06, 0.1 + lh)
                start, end = bounds(ref) if prev else (0.06, 0.95)
                x, y0 = (out[run[0] - 1][2] + cw if run[0] - 1 in out else start), ref[1]
                for k in before:
                    if x + cw * len(ours[k]) > end:
                        x, y0 = start, y0 + lh * 1.7
                    out[k] = (x, y0, x + cw * len(ours[k]), y0 + lh); x += cw * (len(ours[k]) + 1)
        i = j + 1
    return out

def lay_on_words(t, text, boxes, seen, pw, ph):
    """Each of our words over the word tesseract read inside the field; False when it read
    too little there to go by (then lay_in_boxes)"""
    import difflib
    inside = [w for w in seen if any(b[0] - .01 <= (w[1] + w[3]) / 2 <= b[2] + .01 and
                                      b[1] - .006 <= (w[2] + w[4]) / 2 <= b[3] + .006 for b in boxes)]
    ours = text.split()
    sm = difflib.SequenceMatcher(None, [norm(w) for w in ours], [norm(w[0]) for w in inside], autojunk=False)
    at = {}
    for a, b, n in sm.get_matching_blocks():
        for i in range(n):
            if norm(ours[a + i]):
                at[a + i] = inside[b + i][1:]
    if not at or len(at) < max(1, len(ours) // 3):
        return False
    for i, (x0, y0, x1, y1) in sorted(place(ours, at, 0, len(ours) - 1, boxes).items()):
        lay_word(t, ours[i], x0, y0, x1, y1, pw, ph)
    return True

def lay_word(t, w, x0, y0, x1, y1, pw, ph):
    size = max(4, min(14, (y1 - y0) * ph * 1.15))
    width = pdfmetrics.stringWidth(w, "Courier", size)
    t.setFont("Courier", size)
    t.setHorizScale(max(30, min(200, 100 * (x1 - x0) * pw / width)) if width else 100)
    t.setTextOrigin(x0 * pw, (1 - y1) * ph + (y1 - y0) * ph * 0.15)
    t.textOut(w + " ")

def lay_in_boxes(t, text, boxes, pw, ph):
    """At the field's start in a typewriter size, filling its lines in order"""
    words = text.split(" ")
    for n, b in enumerate(boxes):
        x0, y0, x1, y1 = b[0] * pw, (1 - b[3]) * ph, b[2] * pw, (1 - b[1]) * ph
        size = max(4, min(10.5, (y1 - y0) * 0.75))
        room = x1 - x0 - 4
        if n < len(boxes) - 1:
            line = []
            while words and pdfmetrics.stringWidth(" ".join(line + words[:1]), "Courier", size) <= room:
                line.append(words.pop(0))
            if not line and words:
                line.append(words.pop(0))
        else:
            line, words = words, []
        if not line:
            continue
        line = " ".join(line)
        w = pdfmetrics.stringWidth(line, "Courier", size)
        t.setFont("Courier", size)
        t.setHorizScale(min(100, 100 * room / w) if w else 100)
        t.setTextOrigin(x0 + 2, y0 + (y1 - y0) * 0.22)
        t.textOut(line + " ")

# ---------- Continuation sheets: our text laid over where tesseract finds each word ----------

OCR_CACHE = os.path.join(ROOT, "straight", "contocr.json")
_ocr = None

def page_key(p):
    k = id_of(p)
    for what in ("map", "photo"):
        if p.get(what): k += f"+{what}:{id_of(p[what])}"
    for f in p.get("fields") or []:
        k += f"+{f['field']}:{id_of(f)}"
    return k

def page_words(p, img):
    """[(word, x0, y0, x1, y1)] as fractions of the page as shown, by tesseract; kept in contocr.json"""
    global _ocr
    if _ocr is None:
        _ocr = json.load(open(OCR_CACHE)) if os.path.exists(OCR_CACHE) else {}
    k = page_key(p)
    if k not in _ocr:
        import pytesseract
        img = img.convert("L")
        W, H = img.size
        d = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT, config="--psm 4")
        _ocr[k] = [(t, round(d["left"][i] / W, 4), round(d["top"][i] / H, 4),
                    round((d["left"][i] + d["width"][i]) / W, 4), round((d["top"][i] + d["height"][i]) / H, 4))
                   for i, t in enumerate(d["text"]) if t.strip()]
        with open(OCR_CACHE, "w") as f:
            json.dump(_ocr, f)
    return _ocr[k]

def norm(w):
    return re.sub(r"[^a-z0-9]", "", w.lower())

def hidden_continuation(c, p, s, D, pw, ph, img):
    """Our transcription of the continuation sheet, each word laid over the word tesseract saw there.
    Words it missed sit just after the word before them on the same line. When a house has more
    than one continuation page, each page gets the stretch of text it matches."""
    import difflib
    house = D["data"]["houses"].get(s["key"], {})
    text = str((house.get("continuation") or {}).get("v") or "")
    ours = text.split()
    if not ours:
        return
    seen = page_words(p, img)
    if not seen:
        return
    sm = difflib.SequenceMatcher(None, [norm(w) for w in ours], [norm(w[0]) for w in seen], autojunk=False)
    at = {}
    for a, b, n in sm.get_matching_blocks():
        for i in range(n):
            if norm(ours[a + i]):
                at[a + i] = seen[b + i]
    if len(at) < 3:
        return
    several = sum(1 for r in s["rows"] if r["label"].startswith("Continuation sheet") for e in entries(r)) > 1
    lo, hi = (min(at), max(at)) if several else (0, len(ours) - 1)
    t = c.beginText()
    t.setTextRenderMode(3)
    boxes = {i: tuple(v[1:5]) for i, v in at.items()}
    for i, (x0, y0, x1, y1) in sorted(place(ours, boxes, lo, hi).items()):
        lay_word(t, ours[i], x0, y0, x1, y1, pw, ph)
    c.drawText(t)

def house_title(s, D):
    house = D["data"]["houses"].get(s["key"], {})
    addr = address_of(s, house)
    name = value(house, "front", "historic") or value(house, "front", "common") or s.get("name") or ""
    gone = ((house.get("meta") or {}).get("gone") or {}).get("v")
    return f"{addr}: {name} (#{s['key']}){' - gone' if gone else ''}".replace(": (", " (")

# ---------- Values (corrections win) ----------

def cell(house, part, key):
    return ((house or {}).get(part) or {}).get(key) or {}

def value(house, part, key):
    c = cell(house, part, key)
    if c.get("c"):
        return str(c["c"]).strip()
    if c.get("cnote"):          # A correction with a source and no value: should be blank
        return ""
    return str(c.get("v") or "").strip()

def correction(house, part, key):
    """(what the form said, source) when the field was corrected, else None"""
    c = cell(house, part, key)
    if c.get("c") or c.get("cnote"):
        return (str(c.get("v") or "").strip() or "(blank)", str(c.get("cnote") or "").strip())
    return None

# ---------- The clean edition ----------

TURNS = json.load(open(os.path.join(HERE, "photo-turns.json"), encoding="utf-8"))

FONT_DIR = "/usr/share/fonts/truetype/google-fonts/ofl/crimsontext"
def fonts():
    pdfmetrics.registerFont(TTFont("Body", os.path.join(FONT_DIR, "CrimsonText-Regular.ttf")))
    pdfmetrics.registerFont(TTFont("Body-Bold", os.path.join(FONT_DIR, "CrimsonText-Bold.ttf")))
    pdfmetrics.registerFont(TTFont("Body-Italic", os.path.join(FONT_DIR, "CrimsonText-Italic.ttf")))
    pdfmetrics.registerFont(TTFont("Body-BoldItalic", os.path.join(FONT_DIR, "CrimsonText-BoldItalic.ttf")))
    from reportlab.pdfbase.pdfmetrics import registerFontFamily
    registerFontFamily("Body", normal="Body", bold="Body-Bold", italic="Body-Italic", boldItalic="Body-BoldItalic")

INK = colors.HexColor("#222222")
MUTED = colors.HexColor("#6b6459")
RULE = colors.HexColor("#c9c1b3")
MARK = colors.HexColor("#8a5a00")

def styles():
    base = dict(fontName="Body", textColor=INK, alignment=TA_LEFT)
    return {
        "title": ParagraphStyle("title", fontSize=20, leading=23, fontName="Body-Bold", **{k: v for k, v in base.items() if k != "fontName"}),
        "sub": ParagraphStyle("sub", fontSize=12, leading=15, **base),
        "gone": ParagraphStyle("gone", fontSize=11, leading=14, fontName="Body-Bold", textColor=colors.HexColor("#9b2c2c")),
        "h": ParagraphStyle("h", fontSize=12.5, leading=15, fontName="Body-Bold", textColor=INK, spaceBefore=8, spaceAfter=3),
        "label": ParagraphStyle("label", fontSize=9.5, leading=12, fontName="Body", textColor=MUTED),
        "val": ParagraphStyle("val", fontSize=10.5, leading=13, **base),
        "para": ParagraphStyle("para", fontSize=10.5, leading=13.5, **base),
        "small": ParagraphStyle("small", fontSize=8.5, leading=11, fontName="Body", textColor=MUTED),
    }

def esc(s):
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br/>")

class Outline(Flowable):
    """An invisible bookmark: Street (level 0) or house (level 1)"""
    def __init__(self, key, title, level, closed=False):
        super().__init__()
        self.key, self.title, self.level, self.closed = key, title, level, closed
        self.width = self.height = 0
    def draw(self):
        self.canv.bookmarkPage(self.key)
        self.canv.addOutlineEntry(self.title, self.key, level=self.level, closed=self.closed)

_field_no = [0]
class Corrected(Flowable):
    """Screen edition: a corrected value. A small gold dagger follows it, and
    the value carries a tooltip (an invisible read-only form field) saying what
    the survey form had and where the correction came from"""
    def __init__(self, para, tip):
        super().__init__()
        self.para, self.tip = para, tip
    def wrap(self, aw, ah):
        self.width, self.height = self.para.wrap(aw, ah)
        return self.width, self.height
    def split(self, aw, ah):
        return []
    def draw(self):
        self.para.drawOn(self.canv, 0, 0)
        _field_no[0] += 1
        c = self.canv
        x, y = c.absolutePosition(0, 0)
        c.acroForm.textfield(name=f"correction{_field_no[0]}", tooltip=self.tip, value="", x=x, y=y,
                             width=self.width, height=self.height, borderWidth=0, borderStyle="solid",
                             fillColor=None, borderColor=None, textColor=None, relative=False,
                             fieldFlags="readOnly", annotationFlags="print")

def field_rows(house, items, S, screen):
    """[(label, value-flowable)] for the fields that have a value"""
    rows = []
    for part, key, label in items:
        v = value(house, part, key) if part != "meta" else meta_value(house, key)
        if not v:
            continue
        cor = correction(house, part, key) if part != "meta" else None
        if cor and screen:
            said, src = cor
            para = Paragraph(esc(v) + " <font color='#b07a10' size=8><super>†</super></font>", S["val"])
            cellv = Corrected(para, f"Corrected. The survey form says: {said}" + (f". Source: {src}" if src else ""))
        else:
            cellv = Paragraph(esc(v), S["val"])
        rows.append((Paragraph(esc(label), S["label"]), cellv))
    return rows

def meta_value(house, key):
    v = (((house or {}).get("meta") or {}).get(key) or {}).get("v")
    if v is True: return "Yes"
    return str(v or "").strip()

def table(rows, width, label_w=2.05):
    if not rows:
        return None
    t = Table([list(r) for r in rows], colWidths=[label_w * 72, width - label_w * 72])
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 1.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
        ("LINEBELOW", (0, 0), (-1, -2), 0.25, RULE),
    ]))
    return t

def cut(scans, e, box):
    img = scans.page(e)
    W, H = img.size
    return img.crop((int(box[0] * W), int(box[1] * H), int(box[2] * W), int(box[3] * H)))

def blank(part, limit=0.0016):
    """Nothing drawn or pasted in it: hardly any ink away from its edges (the form's lines)"""
    a = np.asarray(part.convert("L"))
    h, w = a.shape
    a = a[int(h * .1):int(h * .9), int(w * .1):int(w * .9)]
    return (a < 110).mean() < limit

def crop(part, max_w, max_h, turn=0):
    if turn:
        part = part.rotate(-turn, expand=True)
    w, h = part.size
    k = min(max_w / w, max_h / h)
    b = io.BytesIO()
    part.save(b, "JPEG", quality=80)
    b.seek(0)
    return RLImage(b, width=w * k, height=h * k)

FRONT_FACTS = [
    ("front", "historic", "Historic name"), ("front", "common", "Common name (at time of survey)"),
    ("front", "location", "Location (as surveyed)"),
    ("front", "owner", "Owner (at the survey)"), ("front", "owner_address", "Owner's address"),
    ("front", "parcel", "Map & parcel #"),
    ("front", "date", "Date built"), ("front", "date_source", "Source of the date"),
    ("meta", "taxYear", "Tax card year built"),
    ("front", "style", "Style"), ("front", "functional_type", "Functional type"), ("front", "present_use", "Use at the survey"),
    ("front", "architect_builder", "Architect / builder"), ("front", "condition", "Condition"),
    ("front", "site", "Integrity (original site / moved)"), ("front", "alterations", "Major alterations"),
    ("front", "level", "Significance"), ("front", "boundary", "Boundary & acreage"),
]
MAPS = [("second", "map_1856", "1857 Chace map"), ("second", "map_1892", "1892 Hurd map"),
        ("meta", "noyes1899", "1899 Noyes map"), ("second", "map_other", "Other map data")]
# The second page's numbered items, with their circa dates
SECTIONS = [
    ("Form", None, [("style", "Style"), ("building_type", "Building type"), ("stories", "Stories"), ("dimensions", "Dimensions"),
                    ("bays", "Bays"), ("form", "Form")], "circa_2"),
    ("Structure and walls", None, [("foundation", "Foundation"), ("structure", "Structure"), ("walls_sheathing", "Wall sheathing"),
                                   ("ornamentation", "Ornamentation")], ["circa_3", "circa_5"]),
    ("Roof", None, [("roof_type", "Type"), ("roof_sheathing", "Sheathing"), ("dormers", "Dormers / cupolas"), ("roof_details", "Details")], "circa_6"),
    ("Chimneys", None, [("chimney_number", "Number"), ("chimney_location", "Location"), ("chimney_materials", "Materials"),
                        ("chimney_description", "Description")], "circa_7"),
    ("Eaves", None, [("eaves_lateral", "Lateral"), ("eaves_gable", "Gable end")], "circa_8"),
    ("Windows", None, [("window_placement", "Placement"), ("window_shape", "Shape"), ("window_sash", "Sash"), ("window_surrounds", "Surrounds")], "circa_9"),
    ("Entrances", None, [("entry_location", "Main entry"), ("entry_door", "Door"), ("entry_flanked", "Flanked by"), ("entry_topped", "Topped by"),
                         ("entry_framed", "Framed by"), ("other_entries_number", "Other entries"), ("other_entries_location", "Their location"),
                         ("other_entries_surrounds", "Their surrounds")], "circa_10"),
    ("Porches and hoods", None, [("porch_number", "Number"), ("porch_style_roof", "Style / roof"), ("porch_locations", "Location(s)"),
                                 ("porch_supports", "Supports"), ("porch_other", "Other features")], "circa_11"),
    ("Bay windows and towers", None, [("bay_number", "Number"), ("bay_location", "Location"), ("bay_stories", "Stories"), ("bay_shape", "Shape"),
                                      ("bay_description", "Description")], "circa_12"),
    ("Ells and wings", None, [("ells_number", "Number"), ("ells_stories_a", "Stories (A)"), ("ells_stories_b", "Stories (B)"), ("ells_stories_c", "Stories (C)"),
                              ("ells_bays_a", "Bays (A)"), ("ells_bays_b", "Bays (B)"), ("ells_bays_c", "Bays (C)"), ("ells_description", "Description")], "circa_13"),
    ("Storefronts", None, [("storefront_configuration", "Configuration"), ("storefront_windows", "Windows"), ("storefront_doors", "Doors"),
                           ("storefront_materials", "Materials / details"), ("storefront_signage", "Signage")], "circa_14"),
    ("Related structures", None, [("related_number", "Number"), ("related_type", "Type"), ("related_description", "Description")], None),
    ("Landscape", None, [("landscape_built", "Built features"), ("landscape_natural", "Natural features")], None),
    ("Setting and significance", None, [("context", "Context"), ("arch_importance", "Architectural importance"),
                                        ("site_integrity", "Site integrity"), ("historic_associations", "Historic associations"),
                                        ("references", "References")], None),
]
SURVEY = [("front", "surveyor", "Surveyor"), ("front", "survey_date", "Date of survey"), ("front", "photographer", "Photographer"),
          ("front", "view_description", "Photo view"), ("front", "negative_number", "Negative number"),
          ("front", "negative_on_file", "Negative on file with")]

def clean_story(s, house, st, D, scans, S, screen, width, first_of_street, street):
    story = []
    if first_of_street:
        story.append(Outline("st:" + street, street, 0, closed=True))
    story.append(Outline("h:" + s["key"], house_title(s, D), 1))
    addr = address_of(s, house)
    name = value(house, "front", "historic") or value(house, "front", "common") or s.get("name") or addr
    common = value(house, "front", "common")
    story.append(Paragraph(esc(name), S["title"]))
    sub = addr + (f" · {esc(common)}" if common and common != name else "")
    story.append(Paragraph(sub, S["sub"]))
    if meta_value(house, "gone"):
        story.append(Paragraph("No longer standing", S["gone"]))
    story.append(Spacer(1, 6))

    # The photo and the survey sketch, from the copies chosen in the review
    front = next((r for r in s["rows"] if kind(r) == "front" and entries(r)), None)
    pics = []
    if front:
        c = choice(st, front)
        reg = D["regions"]
        pb = (reg.get(id_of(c["photo"])) or {}).get("photoBox") or (reg.get(id_of(c["photo"])) or {}).get("photo")
        mb = (reg.get(id_of(c["map"])) or {}).get("map")
        # The photo turned upright (photo-turns.json), the sketch a quarter turn clockwise; empty ones left out
        try:
            if pb:
                part = cut(scans, c["photo"], pb)
                if not blank(part):
                    turn = TURNS["except"].get(s["key"], TURNS["turn"])
                    pics.append(part.rotate(-turn, expand=True) if turn else part)
            if mb:
                part = cut(scans, c["map"], mb)
                if not blank(part):
                    pics.append(part.rotate(-90, expand=True))
        except Exception as err:
            print(f"  #{s['key']}: no pictures ({err})", file=sys.stderr)
    if pics:
        # One height for both, as large as the width allows: two horizontal pictures come out
        # the same size, and beside an upright photo the sketch takes the room it leaves
        gap = 12
        height = min(3.6 * 72, (width - gap * (len(pics) - 1)) / sum(w / h for w, h in (i.size for i in pics)))
        cells, widths = [], []
        for i in pics:
            b = io.BytesIO()
            i.convert("RGB").save(b, "JPEG", quality=80)
            b.seek(0)
            w = height * i.size[0] / i.size[1]
            cells.append(RLImage(b, width=w, height=height))
            widths.append(w + gap)
        widths[-1] -= gap
        t = Table([cells], colWidths=widths, hAlign="LEFT")
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
        story.append(t)
        story.append(Spacer(1, 8))

    story.append(Paragraph("The building", S["h"]))
    facts = field_rows(house, FRONT_FACTS, S, screen)
    if addr != s.get("address"):
        facts.insert(3, (Paragraph("Today's address", S["label"]), Paragraph(esc(addr), S["val"])))
    t = table(facts, width)
    if t: story.append(t)

    maps = field_rows(house, MAPS, S, screen)
    if maps:
        story.append(Paragraph("On the old maps", S["h"]))
        story.append(table(maps, width))

    desc = []
    for title, _, items, circa in SECTIONS:
        rows = field_rows(house, [("second", k, l) for k, l in items], S, screen)
        if not rows:
            continue
        cs = [value(house, "second", c) for c in ([circa] if isinstance(circa, str) else (circa or []))]
        cs = [x for x in cs if x]
        head = title + (f" <font size=9 color='#6b6459'>(c. {esc('; '.join(cs))})</font>" if cs else "")
        colw = (width - 18) / 2
        desc.append([Paragraph(head, ParagraphStyle("h2", parent=S["h"], fontSize=11, spaceBefore=5)), table(rows, colw, 1.05)])
    if desc:
        story.append(CondPageBreak(2 * 72))
        story.append(Paragraph("Architectural description", S["h"]))
        story.append(two_columns(desc, width))

    comments = value(house, "front", "comments")
    cont = value(house, "continuation", "text") or str(((house.get("continuation") or {}).get("c") or (house.get("continuation") or {}).get("v") or "")).strip()
    if comments or cont:
        story.append(Paragraph("Comments", S["h"]))
        if comments: story.append(Paragraph(esc(comments), S["para"]))
        if cont:
            story.append(Spacer(1, 3))
            story.append(Paragraph("<i>Continuation sheet:</i>", S["label"]))
            story.append(Paragraph(esc(cont), S["para"]))

    sv = field_rows(house, SURVEY, S, screen)
    if sv:
        story.append(Paragraph("The survey", S["h"]))
        story.append(table(sv, width))
    story.append(Paragraph(f"SRRC Survey of Hampstead, 1981–83, no. {esc(s['key'])}.", S["small"]))
    return story

def two_columns(blocks, width, max_h=8.6 * 72):
    """The description's sections in two columns, the left filled first to about
    half the height; one column if they'd be too tall to share a page"""
    colw = (width - 18) / 2
    hs = [sum(f.wrap(colw, max_h)[1] + f.getSpaceBefore() + f.getSpaceAfter() for f in b) for b in blocks]
    if sum(hs) / 2 + max(hs) > max_h:
        # Too long for one page: the sections in pairs, side by side, row by row (rows can go over a page)
        flat = lambda b: [f for f in b]
        rows = [[flat(blocks[i]), flat(blocks[i + 1]) if i + 1 < len(blocks) else ""] for i in range(0, len(blocks), 2)]
        t = Table(rows, colWidths=[colw + 18, colw])
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (0, -1), 18), ("RIGHTPADDING", (1, 0), (1, -1), 0),
                               ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 2)]))
        return t
    half, acc, cut = sum(hs) / 2, 0, len(blocks)
    for i, h in enumerate(hs):
        if acc + h / 2 > half:
            cut = i
            break
        acc += h
    flat = lambda bs: [f for b in bs for f in b]
    t = Table([[flat(blocks[:cut]), flat(blocks[cut:])]], colWidths=[colw + 18, colw])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("RIGHTPADDING", (0, 0), (0, 0), 18), ("RIGHTPADDING", (1, 0), (1, 0), 0),
                           ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    return t

class CleanDoc(BaseDocTemplate):
    def __init__(self, path, **kw):
        super().__init__(path, pagesize=letter, leftMargin=0.8 * 72, rightMargin=0.8 * 72, topMargin=0.7 * 72, bottomMargin=0.7 * 72, **kw)
        frame = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id="f", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
        self.addPageTemplates([PageTemplate(id="p", frames=[frame], onPage=self.foot)])
    def foot(self, c, doc):
        c.saveState()
        c.setFont("Body", 8.5)
        c.setFillColor(MUTED)
        c.drawString(self.leftMargin, 0.4 * 72, "Hampstead Historic Resources Survey, 1981–83 · Hampstead History")
        c.drawRightString(self.leftMargin + self.width, 0.4 * 72, str(c.getPageNumber()))
        c.restoreState()
    def afterFlowable(self, f):
        pass

class NewPage(Flowable):
    def __init__(self): super().__init__(); self.width = self.height = 0
    def wrap(self, *a): return (0, 0)
    def draw(self): pass

def build_clean(out_path, chosen, D, scans, screen):
    fonts()
    S = styles()
    from reportlab.platypus import PageBreak
    doc = CleanDoc(out_path, title="Hampstead Historic Resources Survey, 1981-83" + (" (screen)" if screen else " (print)"),
                   author="Hampstead History")
    story = []
    last = None
    for street, s in chosen:
        house = D["data"]["houses"].get(s["key"], {})
        st = D["review"].get("surveys", {}).get(s["key"], {})
        if story:
            story.append(PageBreak())
        story += clean_story(s, house, st, D, scans, S, screen, doc.width, street != last, street)
        last = street
    doc.build(story, canvasmaker=lambda *a, **k: OutlineCanvas(*a, **k))
    return len(chosen)

class OutlineCanvas(rl_canvas.Canvas):
    def save(self):
        self.showOutline()
        super().save()

# ---------- Main ----------

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("edition", choices=["original", "clean"])
    ap.add_argument("--data", default=os.path.join(ROOT, "live"))
    ap.add_argument("--scans", default=os.path.join(ROOT, "straight"))
    ap.add_argument("--villages", default=os.path.join(HERE, "villages.json"))
    ap.add_argument("--street")
    ap.add_argument("--village")
    ap.add_argument("--houses")
    ap.add_argument("--print", dest="screen", action="store_false", help="clean: no correction notes")
    ap.add_argument("--out")
    ap.add_argument("--list", action="store_true", help="just list the houses, in order, with their villages")
    a = ap.parse_args()

    D = load(a.data)
    houses = D["data"]["houses"]
    villages = json.load(open(a.villages, encoding="utf-8"))
    chosen = ordered(D["index"]["surveys"], houses)
    def vil(s):
        st, num, _ = parse_address(address_of(s, houses.get(s["key"])))
        return village_of(st, num, villages)
    if a.street:
        chosen = [(st, s) for st, s in chosen if st.lower() == a.street.lower()]
    if a.village:
        chosen = [(st, s) for st, s in chosen if vil(s).lower() == a.village.lower()]
    if a.houses:
        want = set(x.strip() for x in a.houses.split(","))
        chosen = [(st, s) for st, s in chosen if s["key"] in want]
    if a.list:
        for st, s in chosen:
            print(f"{vil(s):15} {st:22} #{s['key']:5} {address_of(s, houses.get(s['key']))}")
        print(len(chosen), "houses")
        return
    if not chosen:
        raise SystemExit("No houses match.")
    scope = a.street or a.village or (f"houses {a.houses}" if a.houses else "all")
    slug = re.sub(r"[^A-Za-z0-9]+", "-", scope).strip("-")
    out = a.out or os.path.join(ROOT, "pdf", f"HouseSurvey-{a.edition}{'' if a.edition == 'original' or a.screen else '-print'}-{slug}.pdf")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    scans = Scans(a.scans)
    n = build_original(out, chosen, D, scans) if a.edition == "original" else build_clean(out, chosen, D, scans, a.screen)
    print(f"{out}: {len(chosen)} houses, {os.path.getsize(out) / 1e6:.1f} MB")

if __name__ == "__main__":
    main()
