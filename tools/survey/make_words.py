"""words.txt for the survey editor's spell check: the hunspell en_US dictionary
with its prefixes and suffixes applied, lowercased, one word a line."""
import re, os, sys
AFF, DIC = "/usr/share/hunspell/en_US.aff", "/usr/share/hunspell/en_US.dic"
rules = {}   # flag -> (kind, cross, [(strip, add, cond)])
for line in open(AFF, encoding="utf-8"):
    p = line.split()
    if len(p) >= 4 and p[0] in ("PFX", "SFX"):
        if p[0] not in rules.get(p[1], ("", "", [], ))[0:1] or len(p) == 4 and p[3].isdigit():
            if len(p) == 4 and p[3].isdigit():
                rules[p[1]] = (p[0], p[2] == "Y", [])
                continue
        if len(p) >= 5:
            strip = "" if p[2] == "0" else p[2]
            add = "" if p[3] == "0" else p[3].split("/")[0]
            rules[p[1]][2].append((strip, add, re.compile(("^" + p[4]) if p[0] == "PFX" else (p[4] + "$"))))
words = set()
for i, line in enumerate(open(DIC, encoding="utf-8")):
    if i == 0: continue
    w, _, flags = line.strip().partition("/")
    if not w: continue
    words.add(w)
    sfx, pfx = [], []
    for f in flags:
        r = rules.get(f)
        if not r: continue
        kind, cross, lst = r
        for strip, add, cond in lst:
            if kind == "SFX" and cond.search(w) and (not strip or w.endswith(strip)):
                nw = (w[:-len(strip)] if strip else w) + add
                words.add(nw); sfx.append((nw, cross))
            if kind == "PFX" and cond.search(w) and (not strip or w.startswith(strip)):
                nw = add + (w[len(strip):] if strip else w)
                words.add(nw); pfx.append((add, strip, cross))
    for add, strip, c1 in pfx:
        if not c1: continue
        for nw, c2 in sfx:
            if c2: words.add(add + (nw[len(strip):] if strip else nw))
out = sorted({w.lower() for w in words if not re.search(r"\d", w)})
open(sys.argv[1], "w").write("\n".join(out) + "\n")
print(len(out), "words")
