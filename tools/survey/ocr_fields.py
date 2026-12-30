"""OCR of both copies of every front and second page, for the survey editor's spell check.
Writes straight/fieldwords.json: "set|file|page" -> [[word, x0, y0, x1, y1, conf], ...] (fractions of the page)."""
import json, os, sys
from multiprocessing import Pool
import pypdfium2 as pdfium
import pytesseract

import build_pdfs as _B   # Where the survey's files are
ROOT, DATA = _B.ROOT, _B.DATA
OUT = os.path.join(ROOT, "straight", "fieldwords.json")
_docs = {}

def run(job):
    k, path, page = job
    if path not in _docs:
        _docs[path] = pdfium.PdfDocument(path)
    img = _docs[path][page - 1].render(scale=150 / 72).to_pil().convert("L")
    W, H = img.size
    d = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT, config="--psm 4")
    return k, [[t, round(d["left"][i] / W, 4), round(d["top"][i] / H, 4), round((d["left"][i] + d["width"][i]) / W, 4),
                round((d["top"][i] + d["height"][i]) / H, 4), int(float(d["conf"][i]))]
               for i, t in enumerate(d["text"]) if t.strip()]

if __name__ == "__main__":
    idx = json.load(open(os.path.join(DATA, "review-index.json")))
    done = json.load(open(OUT)) if os.path.exists(OUT) else {}
    jobs = []
    for s in idx["surveys"]:
        for r in s["rows"]:
            if r["label"] not in ("Front page", "Second page"):
                continue
            for st, es in r["cells"].items():
                for e in es:
                    k = f"{e['set']}|{e['file']}|{e['page']}"
                    if k not in done:
                        jobs.append((k, os.path.join(ROOT, "straight", e["set"], e["file"]), e["page"]))
    print(len(jobs), "pages to read", flush=True)
    with Pool(2) as pool:
        for n, (k, words) in enumerate(pool.imap_unordered(run, jobs), 1):
            done[k] = words
            if n % 50 == 0 or n == len(jobs):
                json.dump(done, open(OUT, "w"), separators=(",", ":"))
                print(n, flush=True)
