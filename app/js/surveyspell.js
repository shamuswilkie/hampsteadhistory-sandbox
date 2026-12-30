// Spelling for the house survey review window (surveyreview.js).
//
// Two checks on each field:
//   1. The transcription (survey-data.json's v: the 2-7 reading, copied
//      verbatim) against a word list: sources/1980s-survey/words.txt (the
//      hunspell US English dictionary, every form spelled out),
//      words-survey.txt (the survey's own vocabulary and local names) and the
//      words added with "Add to dictionary" (review.json's words). A word the
//      list doesn't know is a misspelling; a capitalized one (a name, most
//      likely) only when it's a slip of a known word ("Raod", "Unkown").
//      Then each copy's OCR (straight/fieldwords.json: tesseract's words and
//      where they are on every straightened front and second page) says which
//      copy has it: a copy whose OCR reads a correctly spelled word there has
//      it right; the others have the mistake.
//   2. Each copy's OCR against the transcription: a word OCR reads that isn't
//      in the list but is one slip (two letters swapped, one missing, extra
//      or, read with confidence, wrong) from a word in the transcription is a
//      possible typo on that copy ("hsitoric" on 2-18 where 2-7 has
//      "historic"). OCR misreads look like typos too, so these are only
//      possible.
// Editor only, not published.

let known = null;          // Set of lowercase words
let added = new Set();     // Lowercase words added in the window
let ocr = {};              // "set|file|page" → [[word, x0, y0, x1, y1, conf]]
let ready = false;

export async function loadSpelling(readText, readJson, extra) {
    const [words, survey, fw] = await Promise.all([readText("words.txt"), readText("words-survey.txt"), readJson("fieldwords.json", "straight")]);
    if (!words) { ready = false; return false; }
    known = new Set(words.split(/\r?\n/).filter(Boolean));
    (survey || "").split(/\r?\n/).forEach(function (w) { w = w.trim(); if (w && !w.startsWith("#")) known.add(w.toLowerCase()); });
    ocr = fw || {};
    setAdded(extra || []);
    ready = true;
    return true;
}
export function spellingReady() { return ready; }
export function setAdded(list) { added = new Set((list || []).map(w => String(w).toLowerCase())); }

const letters = w => w.toLowerCase().replace(/[^a-z']/g, "");
function isKnown(w) {
    const l = w.toLowerCase().replace(/’/g, "'");
    if (known.has(l) || added.has(l)) return true;
    const bare = l.replace(/'s$|s'$/, "");
    return bare !== l && (known.has(bare) || added.has(bare));
}

// The words of a text worth checking: { w, i } (its start in the text).
// Numbers, single letters, abbreviations (a short word with a period:
// "Rd.", "mls.") and all-capital codes (SRRC, HSTD) are left alone; hyphenated
// words are checked part by part.
export function tokens(text) {
    const out = [];
    const re = /[A-Za-z][A-Za-z'’]*/g;
    let m;
    text = text || "";
    while ((m = re.exec(text))) {
        const w = m[0].replace(/['’]+$/, "");
        const abbrev = text.charAt(m.index + m[0].length) === "." && w.length <= 4;
        if (w.length >= 2 && !abbrev && !(w.length <= 5 && w === w.toUpperCase())) out.push({ w: w, i: m.index });
    }
    return out;
}

// Edit distance with swaps (optimal string alignment); stops early past max
function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const d = [];
    for (let i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (let j = 0; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        let best = Infinity;
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            best = Math.min(best, d[i][j]);
        }
        if (best > max) return max + 1;
    }
    return d[a.length][b.length];
}
// The one slip between an OCR word and a word of ours, if it's the kind a
// typist makes rather than one OCR makes: two letters swapped ("hsitoric"),
// a letter missing or doubled inside the word ("chimey", "Chimmey"), or a
// wrong letter that OCR doesn't confuse. Not a letter lost or gained at either
// end (OCR clips words at the edge of an answer box, and reads a checkmark
// as an "x" on the end), nor n/r, k/l, h/b and the like.
const CONFUSED = ["nr", "kl", "hb", "ec", "ao", "ag", "uy", "il", "it", "lt", "ij", "cs", "nh", "un", "uv", "dl", "pb", "qg", "ce", "fl", "ft", "mn", "vy", "ea"];
function slip(o, t) {
    if (o.length === t.length) {
        const diff = [];
        for (let i = 0; i < o.length; i++) if (o[i] !== t[i]) diff.push(i);
        if (diff.length === 2 && diff[1] === diff[0] + 1 && o[diff[0]] === t[diff[1]] && o[diff[1]] === t[diff[0]]) return "swap";
        if (diff.length === 1) {
            const pair = [o[diff[0]], t[diff[0]]].sort().join("");
            return CONFUSED.includes(pair) || diff[0] === 0 ? null : "sub";
        }
        return null;
    }
    const [a, b] = o.length < t.length ? [o, t] : [t, o];
    if (b.length - a.length !== 1) return null;
    for (let i = 0; i < b.length; i++) {
        if (b.slice(0, i) + b.slice(i + 1) === a) return i > 0 && i < b.length - 1 ? "gap" : null;
    }
    return null;
}

// A known word one slip from w (for capitalized words, which are names unless they're that close)
function nearKnown(l) {
    // Swaps and single gaps are cheap to try exhaustively
    for (let i = 0; i < l.length - 1; i++) { const s = l.slice(0, i) + l[i + 1] + l[i] + l.slice(i + 2); if (known.has(s)) return s; }
    if (l.length >= 6) {
        for (let i = 0; i < l.length; i++) { const s = l.slice(0, i) + l.slice(i + 1); if (known.has(s)) return s; }
        for (let i = 0; i <= l.length; i++) for (const ch of "abcdefghijklmnopqrstuvwxyz") { const s = l.slice(0, i) + ch + l.slice(i); if (known.has(s)) return s; }
    }
    return null;
}

// Misspelled words in a text: [{ w, i, near }]
export function misspelled(text) {
    if (!ready) return [];
    return tokens(text).filter(function (t) {
        if (isKnown(t.w)) return false;
        if (/^[A-Z]/.test(t.w)) { t.near = nearKnown(t.w.toLowerCase()); return !!t.near; }
        return true;
    });
}

// The OCR words of one copy inside a field's boxes
function wordsIn(id, boxes) {
    return (ocr[id] || []).filter(function (o) {
        const cx = (o[1] + o[3]) / 2, cy = (o[2] + o[4]) / 2;
        return boxes.some(b => cx >= b[0] - 0.01 && cx <= b[2] + 0.01 && cy >= b[1] - 0.006 && cy <= b[3] + 0.006);
    });
}

// A field's spelling: { wrong: [{ w, i, near }] (in the transcription),
// copies: { id: [{ w, box, right, kind: "transcribed" | "possible" }] } (the
// mistakes OCR places on each copy), right: { w: the spelling a copy has } }
export function fieldSpelling(text, boxes, ids) {
    const res = { wrong: [], copies: {}, right: {}, read: {} };
    ids.forEach(function (id) { res.copies[id] = []; res.read[id] = !!ocr[id]; });
    if (!ready || !text || !text.trim()) return res;
    res.wrong = misspelled(text);
    const seen = {};
    ids.forEach(function (id) { seen[id] = wordsIn(id, boxes); res.copies[id] = []; res.read[id] = !!ocr[id]; });
    // 1. A misspelling in the transcription is in the text, whichever copy it
    // came from, so every copy is marked; the word is outlined where OCR finds
    // something close to it. OCR "reads" known words into smudged or misspelled
    // ones (tesseract leans on its own dictionary), so a copy whose OCR has the
    // right spelling there is only a hint (rightBy), not proof.
    res.rightBy = {};
    const inText = new Set(tokens(text).map(t => letters(t.w)));
    res.wrong.forEach(function (m) {
        const ml = letters(m.w);
        const near = Math.min(3, Math.max(1, Math.floor(ml.length / 4)));
        ids.forEach(function (id) {
            let best = null, bestD = 99;
            seen[id].forEach(function (o) {
                const ol = letters(o[0]);
                if (!ol) return;
                const d = dist(ml, ol, 4);
                if (d < bestD) { bestD = d; best = o; }
                // Not a word the text has elsewhere ("this" later in the line, for "htis")
                if (d >= 1 && d <= 2 && ol.length >= 3 && isKnown(ol) && !inText.has(ol)) {
                    (res.rightBy[id] = res.rightBy[id] || {})[m.w] = (res.rightBy[id] || {})[m.w] || o[0].replace(/[^A-Za-z'-]/g, "");
                }
            });
            res.copies[id].push({ w: m.w, box: best && bestD <= near ? best.slice(1, 5) : null, right: null, kind: "transcribed" });
        });
        const hint = ids.map(id => (res.rightBy[id] || {})[m.w]).find(Boolean);
        if (hint) res.right[m.w] = hint;
    });
    // 2. Possible typos that the transcription doesn't have
    const ours = tokens(text).map(t => letters(t.w)).filter(l => l.length >= 4 && isKnown(l));
    const oursAll = new Set(tokens(text).map(t => letters(t.w)));
    ids.forEach(function (id) {
        seen[id].forEach(function (o) {
            const raw = o[0].replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
            // Letters only, and no capital after the first letter (OCR's "pLywoo", "DAWis")
            if (!/^[A-Za-z][a-z]+$/.test(raw) || raw.length < 4 || o[5] < 60) return;
            const ol = raw.toLowerCase();
            if (isKnown(ol) || oursAll.has(ol)) return;
            for (const t of ours) {
                const k = slip(ol, t);
                if (!k) continue;
                if (k === "sub" && o[5] < 88) continue;     // A wrong letter: OCR's usual mistake, so only when it's sure
                res.copies[id].push({ w: raw, box: o.slice(1, 5), right: t, kind: "possible" });
                break;
            }
        });
    });
    return res;
}

// Suggested spellings for a misspelled word (for the popup): close known words
export function suggest(w, n) {
    if (!ready) return [];
    const l = w.toLowerCase(), out = [];
    const near = nearKnown(l);
    if (near) out.push(near);
    for (const k of known) {
        if (out.length >= (n || 3)) break;
        if (Math.abs(k.length - l.length) <= 1 && k[0] === l[0] && !out.includes(k) && dist(l, k, 1) <= 1) out.push(k);
    }
    // Nothing one slip away: two, for longer words ("enviorment")
    if (!out.length && l.length >= 6) {
        for (const k of known) {
            if (out.length >= (n || 3)) break;
            if (Math.abs(k.length - l.length) <= 2 && k[0] === l[0] && dist(l, k, 2) <= 2) out.push(k);
        }
    }
    return out.map(s => /^[A-Z]/.test(w) ? s.charAt(0).toUpperCase() + s.slice(1) : s);
}
