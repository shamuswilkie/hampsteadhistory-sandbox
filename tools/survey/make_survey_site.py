"""The site's copy of the SRRC survey of Hampstead (1981-83): app/data/Survey.json and
each survey's photo and survey sketch in assets/images/survey/.

    python3 tools/survey/make_survey_site.py <site folder> [--houses 2,54] [--no-images]

From the review's files (sources/1980s-survey: survey-data.json, review.json,
review-index.json, straight/regions.json; build_pdfs.py finds them) and the straightened
scans (straight/): the same facts as the clean PDF (corrections win, a correction with only
a source blanks the field), the photo turned upright (photo-turns.json, beside this) and the
sketch turned a quarter turn clockwise, empty ones left out. Areas: villages.json (draft).
Each surveyed building is a landmark (app/data/Landmarks.geojson, Survey: its number): every
survey's place, old site (its timeline's last move), gone and check come from its landmark.

Survey.json:
  { "note", "built": date, "surveys": [ {
      key, title, name (historic name), common, address (today's, else as surveyed),
      surveyed (the address as the form gives it, when today's differs), street, number,
      area, lat, lng (its landmark's pin), placed ("building" | "near": approximate | "moved" | "": no landmark), check (its landmark's To check), date (as written), year (a number to
      sort and group by, from the date), style, type (functional type), use, gone (true/false),
      photo: [w, h] | null, sketch: [w, h] | null,
      landmark: { id, name, lat, lng, sure } | null,
      moved: { from: { lat, lng, label, sure }, to: { label, sure }, when, note } | null (its landmark's last move),
      bytes: { pages: the form pages' images (make_survey_pages.py), pics: photo + sketch }
          (for the PDF dialog's estimate),
      facts: { building, maps, survey: [[label, value, corr]], description:
               [[section, circa, [[label, value, corr]]]], comments, continuation },
      corr: [what the form says, source] or null } ] }
"""
import json, os, re, sys, io, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_pdfs as B
from straighten_photo import straighten
from PIL import Image

ROOT = B.ROOT
PHOTO_W, SKETCH_W, THUMB_W = 1000, 900, 240
_TURNS = json.load(open(os.path.join(B.HERE, "photo-turns.json"), encoding="utf-8"))
PHOTO_AS_IS = set(_TURNS.get("asIs", []))      # Not straightened
PHOTO_TILT = _TURNS.get("tilt", {})            # Tilts set by hand

def fact_rows(house, items):
    out = []
    for part, key, label in items:
        v = B.value(house, part, key) if part != "meta" else B.meta_value(house, key)
        if not v:
            continue
        cor = B.correction(house, part, key) if part != "meta" else None
        out.append([label, v, list(cor) if cor else None])
    return out

def year_of(text):
    """A year to sort and group by: the first four-digit year, else a century ("late 19th C." → 1885)"""
    t = (text or "").lower()
    m = re.search(r"\b(1[6-9]\d\d|20[0-2]\d)\b", t)
    if m:
        return int(m.group(1))
    m = re.search(r"\b(1[7-9]|20)(?:th|st)\b", t)
    if m:
        base = (int(m.group(1)) - 1) * 100
        if "early" in t: return base + 15
        if "late" in t: return base + 85
        if "mid" in t: return base + 50
        return base + 50
    return None

class Scans(B.Scans):
    """Pages rendered sharper than the PDFs' (the photos are small on the form), and not kept"""
    def page(self, e):
        import pypdfium2 as pdfium
        path = os.path.join(self.folder, e["set"], e["file"])
        if path not in self.pdfs:
            self.pdfs[path] = pdfium.PdfDocument(path)
        if self.cache.get("k") != B.id_of(e):
            self.cache = {"k": B.id_of(e), "img": self.pdfs[path][e["page"] - 1].render(scale=300 / 72).to_pil().convert("RGB")}
        return self.cache["img"]

def save_jpeg(img, path, width, quality=82):
    img = img.convert("RGB")
    if img.width > width:
        img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
    img.save(path, "JPEG", quality=quality, optimize=True, progressive=True)
    return [img.width, img.height]

def apply_place(entry, f, landmarks):
    """A survey's place from its landmark (Landmarks.geojson; None: no landmark yet, not on the map)."""
    entry.update({"lat": None, "lng": None, "placed": "", "check": [], "moved": None, "landmark": None})
    if not f:
        return
    p, g = f["properties"], f.get("geometry") or {}
    c = g.get("coordinates")
    if g.get("type") == "MultiPoint":
        c = c[0] if c else None
    if c:
        entry["lng"], entry["lat"] = c[0], c[1]
        entry["placed"] = "near" if p.get("Approx") else "building"
    if p.get("ToCheck"):
        entry["check"] = [x.strip() for x in str(p.get("CheckWhy") or "still to be checked").split(";") if x.strip()]
    tl = p.get("Timeline") or []
    entry["gone"] = any(r.get("kind") == "gone" for r in tl)
    moves = [r for r in tl if r.get("kind") == "move" and r.get("lat") is not None]
    if moves:   # The last move: from its old site to where it stands
        m = moves[-1]
        entry["moved"] = {"from": {"lat": m["lat"], "lng": m["lng"], "label": m.get("site") or "", "sure": not m.get("approx")},
                          "to": {"label": p.get("Address") or "", "sure": True}, "when": m.get("year") or "", "note": ""}
        entry["placed"] = "moved"
    lname, lc = landmarks.get(p["id"], ("", None))
    entry["landmark"] = {"id": p["id"], "name": lname or entry["title"], "lat": entry["lat"], "lng": entry["lng"], "sure": True}


def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    site = args[0]
    only = None
    if "--houses" in args:
        only = set(args[args.index("--houses") + 1].split(","))
    images = "--no-images" not in args
    D = B.load(B.DATA)
    scans = Scans(os.path.join(ROOT, "straight"))
    villages = json.load(open(os.path.join(B.HERE, "villages.json"), encoding="utf-8"))
    landmarks = {}
    for f in json.load(open(os.path.join(site, "app", "data", "Landmarks.geojson"), encoding="utf-8"))["features"]:
        g = f.get("geometry") or {}
        c = g.get("coordinates") if g.get("type") == "Point" else (g.get("coordinates") or [None])[0] if g.get("type") == "MultiPoint" else None
        landmarks[f["properties"]["id"]] = (f["properties"].get("Name") or "", c)
    # Each surveyed building is a landmark (app/data/Landmarks.geojson, Survey: its number): its
    # pin, old site, gone and check come from it
    sp = {}
    for f in json.load(open(os.path.join(site, "app", "data", "Landmarks.geojson"), encoding="utf-8"))["features"]:
        if f["properties"].get("Survey"):
            sp[str(f["properties"]["Survey"])] = f
    img_dir = os.path.join(site, "assets", "images", "survey")
    os.makedirs(img_dir, exist_ok=True)
    out_path = os.path.join(site, "app", "data", "Survey.json")
    old = {}
    if (only or not images) and os.path.exists(out_path):
        old = {s["key"]: s for s in json.load(open(out_path, encoding="utf-8"))["surveys"]}
    reviews = D["review"].get("surveys", {})
    houses = D["data"]["houses"]
    surveys = []
    for _, s in B.ordered(D["index"]["surveys"], houses):
        key = s["key"]
        if only and key not in only:
            if key in old: surveys.append(old[key])
            continue
        house = houses.get(key, {})
        st = reviews.get(key, {})
        addr = B.address_of(s, house)
        street, num, suffix = B.parse_address(addr)
        name = B.value(house, "front", "historic")
        common = B.value(house, "front", "common")
        title = name or common or s.get("name") or addr
        date = B.value(house, "front", "date")
        lat = lng = None   # From its landmark (apply_place)
        placed = ""
        check = []
        entry = {
            "key": key, "title": title, "name": name, "common": common,
            "address": addr, "surveyed": s.get("address") if s.get("address") and s.get("address") != addr else "",
            "street": street, "number": num, "suffix": suffix,
            "area": B.village_of(street, num, villages),
            "lat": lat, "lng": lng, "placed": placed, "check": check,
            "date": date, "year": year_of(date) or year_of(B.meta_value(house, "taxYear")),
            "style": B.value(house, "front", "style") or B.value(house, "second", "style"),
            "type": B.value(house, "front", "functional_type"),
            "use": B.value(house, "front", "present_use"),
            "gone": bool(B.meta_value(house, "gone")),
            "photo": None, "sketch": None, "landmark": None, "moved": None,
        }
        apply_place(entry, sp.get(key), landmarks)
        facts = {"building": fact_rows(house, B.FRONT_FACTS), "maps": fact_rows(house, B.MAPS),
                 "survey": fact_rows(house, B.SURVEY), "description": []}
        for title_, _, items, circa in B.SECTIONS:
            rows = fact_rows(house, [("second", k, l) for k, l in items])
            if not rows:
                continue
            cs = [B.value(house, "second", c) for c in ([circa] if isinstance(circa, str) else (circa or []))]
            facts["description"].append([title_, "; ".join(x for x in cs if x), rows])
        facts["comments"] = B.value(house, "front", "comments")
        cont = house.get("continuation") or {}
        facts["continuation"] = str(cont.get("c") or cont.get("v") or "").strip()
        entry["facts"] = facts

        # The photo and sketch, from the copies chosen in the review (as the clean PDF)
        front = next((r for r in s["rows"] if B.kind(r) == "front" and B.entries(r)), None)
        if front and images:
            c = B.choice(st, front)
            reg = D["regions"]
            pb = (reg.get(B.id_of(c["photo"])) or {}).get("photoBox") or (reg.get(B.id_of(c["photo"])) or {}).get("photo")
            mb = (reg.get(B.id_of(c["map"])) or {}).get("map")
            try:
                if pb:
                    part = B.cut(scans, c["photo"], pb)
                    if not B.blank(part):
                        turn = B.TURNS["except"].get(key, B.TURNS["turn"])
                        if turn: part = part.rotate(-turn, expand=True)
                        # Straightened and cut out of its box (straighten_photo.py), unless that's turned off for it
                        if key not in PHOTO_AS_IS:
                            cut_out, how = straighten(part, tilt=PHOTO_TILT.get(key))
                            if how.get("ok"): part = cut_out
                            else: print(f"#{key}: photo left as it is ({how.get('why')})", file=sys.stderr)
                        entry["photo"] = save_jpeg(part, os.path.join(img_dir, f"{key}.jpg"), PHOTO_W)
                        save_jpeg(part, os.path.join(img_dir, f"{key}-t.jpg"), THUMB_W, 78)
                if mb:
                    part = B.cut(scans, c["map"], mb)
                    if not B.blank(part):
                        part = part.rotate(-90, expand=True).convert("L")
                        entry["sketch"] = save_jpeg(part, os.path.join(img_dir, f"{key}-sketch.jpg"), SKETCH_W, 80)
            except Exception as err:
                print(f"#{key}: pictures skipped ({err})", file=sys.stderr)
        elif key in old or not images:
            # Pictures not made this time: the ones already there (their sizes from the files)
            for what, name in (("photo", f"{key}.jpg"), ("sketch", f"{key}-sketch.jpg")):
                path = os.path.join(img_dir, name)
                if os.path.exists(path):
                    with Image.open(path) as im:
                        entry[what] = [im.width, im.height]
        pages_dir = os.path.join(img_dir, "pages")
        n, total = 1, 0
        while os.path.exists(os.path.join(pages_dir, f"{key}-{n}.jpg")):
            total += os.path.getsize(os.path.join(pages_dir, f"{key}-{n}.jpg")); n += 1
        if os.path.exists(os.path.join(pages_dir, f"{key}.json")):
            total += os.path.getsize(os.path.join(pages_dir, f"{key}.json"))
        pics = sum(os.path.getsize(os.path.join(img_dir, f)) for f in (f"{key}.jpg", f"{key}-sketch.jpg") if os.path.exists(os.path.join(img_dir, f)))
        entry["bytes"] = {"pages": total, "pics": pics}
        surveys.append(entry)
    out = {
        "note": "The 1980s Survey: the SRRC survey of Hampstead (1981-83), one entry a survey, generated by tools/survey/make_survey_site.py from the review's files. Don't edit by hand: correct the survey in the editor's House survey window and regenerate.",
        "built": datetime.date.today().isoformat(),
        "surveys": surveys,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{out_path}: {len(surveys)} surveys, {sum(1 for x in surveys if x['lat'] is not None)} placed, "
          f"{sum(1 for x in surveys if x['photo'])} photos, {sum(1 for x in surveys if x['sketch'])} sketches, "
          f"{os.path.getsize(out_path) // 1024} KB")

if __name__ == "__main__":
    main()
