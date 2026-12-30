"""The survey form pages for the site, for the original-edition PDF made in the visitor's
browser (app/js/surveypdf.js): each page as the original PDF shows it (the copies chosen in
the review, pasted pieces and all), and our reading of it laid over each answer.

    python3 tools/make_survey_pages.py <site repo folder> [--houses 2,54]

Writes assets/images/survey/pages/<key>-<n>.jpg (150 dpi, as build_pdfs.py's original
edition) and assets/images/survey/pages/<key>.json:
  { "key", "pages": [ { "img": "<key>-<n>.jpg", "w", "h" (the PDF page, points),
    "label", "text": [[text, x, y, size, hscale], ...] } ] }
where each text run is invisible Courier at (x, y) points from the bottom left, the same
runs build_pdfs.py writes (hidden_text: word by word over what OCR read there).
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_pdfs as B
from reportlab.lib.pagesizes import letter

class Runs:
    """Stands in for reportlab's text object: keeps each run instead of drawing it"""
    def __init__(self):
        self.runs, self.size, self.hs, self.at = [], 10, 100, (0, 0)
    def setTextRenderMode(self, m): pass
    def setFont(self, name, size): self.size = size
    def setHorizScale(self, hs): self.hs = hs
    def setTextOrigin(self, x, y): self.at = (x, y)
    def textOut(self, text):
        text = text.rstrip()
        if text:
            self.runs.append([text, round(self.at[0], 1), round(self.at[1], 1), round(self.size, 2), round(self.hs, 1)])

class Canvas:
    def __init__(self): self.t = None
    def beginText(self):
        self.t = Runs()
        return self.t
    def drawText(self, t): pass

def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    site = args[0]
    only = set(args[args.index("--houses") + 1].split(",")) if "--houses" in args else None
    D = B.load(B.DATA)
    scans = B.Scans(os.path.join(B.ROOT, "straight"))
    out_dir = os.path.join(site, "assets", "images", "survey", "pages")
    os.makedirs(out_dir, exist_ok=True)
    st_all = D["review"].get("surveys", {})
    total = 0
    for _, s in B.ordered(D["index"]["surveys"], D["data"]["houses"]):
        key = s["key"]
        if only and key not in only:
            continue
        st = st_all.get(key, {})
        pages = st.get("pages") or B.pages_for(s, st, D["fields"])
        out = {"key": key, "pages": []}
        for i, p in enumerate(pages, 1):
            img = B.page_image(p, scans, D["regions"])
            w, h = img.size
            pw, ph = (letter if h >= w else letter[::-1])
            name = f"{key}-{i}.jpg"
            img.save(os.path.join(out_dir, name), "JPEG", quality=72)
            c = Canvas()
            B.hidden_text(c, p, s, D, pw, ph, img)
            out["pages"].append({"img": name, "w": pw, "h": ph, "label": p.get("label", ""),
                                 "text": c.t.runs if c.t else []})
            total += 1
        # Pages a survey no longer has (the review dropped one): gone too
        n = len(pages) + 1
        while os.path.exists(os.path.join(out_dir, f"{key}-{n}.jpg")):
            os.remove(os.path.join(out_dir, f"{key}-{n}.jpg"))
            n += 1
        with open(os.path.join(out_dir, f"{key}.json"), "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        scans.cache.clear()
    print(f"{out_dir}: {total} pages")

if __name__ == "__main__":
    main()
