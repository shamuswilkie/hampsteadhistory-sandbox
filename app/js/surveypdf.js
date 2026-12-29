// PDFs of the 1980s Survey (survey.js), made in the visitor's browser: one
// building, a group from the browser (a street, an area...) or every one listed.
//
// Two editions:
//   Clean report  the facts as corrected in the review (Survey.json), laid out
//                 here: the photo and sketch, the building, the old maps, the
//                 architectural description in two columns, comments, the
//                 survey. "For the screen" marks a corrected fact with a †
//                 whose tooltip says what the form says and the source; "for
//                 printing" leaves the marks out.
//   Original      the scanned form pages (assets/images/survey/pages/: the
//                 copies chosen in the review), with our reading of each
//                 answer laid invisibly over it, so it can be searched and
//                 copied (pages/<key>.json, made by TEMP-HouseInventory/tools/
//                 make_survey_pages.py).
// Both have bookmarks: street, then building.
//
// The PDF is written here (no library): standard Times and Courier fonts, the
// pictures as they are (JPEG). The dialog shows how much it will download
// beforehand, then a progress bar with the time left, and Cancel.

import { allSurveys, SURVEY_NAME } from "./survey.js";

const WIDTHS = {   // Times, per WinAnsi code 32-255, in thousandths of the type size (reportlab's metrics)
    "Times-Roman": [250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541,761,500,0,333,500,444,1000,500,500,333,1000,556,333,889,0,611,0,0,333,333,444,444,350,500,1000,333,980,389,333,722,0,444,722,250,333,500,500,500,500,200,500,333,760,276,500,564,333,760,333,400,564,300,300,333,500,453,250,333,300,310,500,750,750,750,444,722,722,722,722,722,722,889,667,611,611,611,611,333,333,333,333,722,722,722,722,722,722,722,564,722,722,722,722,722,722,556,500,444,444,444,444,444,444,667,444,444,444,444,444,278,278,278,278,500,500,500,500,500,500,500,564,500,500,500,500,500,500,500,500],
    "Times-Bold": [250,333,555,500,500,1000,833,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,930,722,667,722,722,667,611,778,778,389,500,778,667,944,722,778,611,778,722,556,667,722,722,1000,722,722,667,333,278,333,581,500,333,500,556,444,556,444,333,500,556,278,333,556,278,833,556,500,556,556,444,389,333,556,500,722,500,500,444,394,220,394,520,761,500,0,333,500,500,1000,500,500,333,1000,556,333,1000,0,667,0,0,333,333,500,500,350,500,1000,333,1000,389,333,722,0,444,722,250,333,500,500,500,500,220,500,333,747,300,500,570,333,747,333,400,570,300,300,333,556,540,250,333,300,330,500,750,750,750,500,722,722,722,722,722,722,1000,722,667,667,667,667,389,389,389,389,722,722,778,778,778,778,778,570,778,722,722,722,722,722,611,556,500,500,500,500,500,500,722,444,444,444,444,444,278,278,278,278,500,556,500,500,500,500,500,570,500,556,556,556,556,500,556,500],
    "Times-Italic": [250,333,420,500,500,833,778,214,333,333,500,675,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,675,675,675,500,920,611,611,667,722,611,611,722,722,333,444,667,556,833,667,722,611,722,611,500,556,722,611,833,611,556,556,389,278,389,422,500,333,500,500,444,500,444,278,500,500,278,278,444,278,722,500,500,500,500,389,389,278,500,444,667,444,444,389,400,275,400,541,761,500,0,333,500,556,889,500,500,333,1000,500,333,944,0,556,0,0,333,333,556,556,350,500,889,333,980,389,333,667,0,389,556,250,389,500,500,500,500,275,500,333,760,276,500,675,333,760,333,400,675,300,300,333,500,523,250,333,300,310,500,750,750,750,500,611,611,611,611,611,611,889,667,611,611,611,611,333,333,333,333,722,667,722,722,722,722,722,675,722,722,722,722,722,556,611,500,500,500,500,500,500,500,667,444,444,444,444,444,278,278,278,278,500,500,500,500,500,500,500,675,500,500,500,500,500,444,500,444],
    "Times-BoldItalic": [250,389,555,500,500,833,778,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,832,667,667,667,722,667,667,722,778,389,500,667,611,889,722,722,611,722,667,556,611,722,667,889,667,611,611,333,278,333,570,500,333,500,500,444,500,444,333,500,556,278,278,500,278,778,556,500,500,500,389,389,278,556,444,667,500,444,389,348,220,348,570,761,500,0,333,500,500,1000,500,500,333,1000,556,333,944,0,611,0,0,333,333,500,500,350,500,1000,333,1000,389,333,722,0,389,611,250,389,500,500,500,500,220,500,333,747,266,500,606,333,747,333,400,570,300,300,333,576,500,250,333,300,300,500,750,750,750,500,667,667,667,667,667,667,944,667,667,667,667,667,389,389,389,389,722,722,722,722,722,722,722,570,722,722,722,722,722,611,611,500,500,500,500,500,500,500,722,444,444,444,444,444,278,278,278,278,500,556,500,500,500,500,500,570,500,556,556,556,556,444,500,444]
};

const IMG = new URL("../../assets/images/survey/", import.meta.url);
const SOURCE_LINE = "SRRC Survey of Hampstead, 1981–83";
const FOOTER = SOURCE_LINE + " · Hampstead History";
const TYPICAL_BPS = 6e6;           // Bytes a second on a typical connection (about 50 Mbps), for the estimate
const IN_FLIGHT = 4;               // Buildings fetched at once

// ---------- Writing a PDF ----------

const WIN = { 0x20AC: 128, 0x201A: 130, 0x0192: 131, 0x201E: 132, 0x2026: 133, 0x2020: 134, 0x2021: 135, 0x02C6: 136, 0x2030: 137,
              0x0160: 138, 0x2039: 139, 0x0152: 140, 0x017D: 142, 0x2018: 145, 0x2019: 146, 0x201C: 147, 0x201D: 148, 0x2022: 149,
              0x2013: 150, 0x2014: 151, 0x02DC: 152, 0x2122: 153, 0x0161: 154, 0x203A: 155, 0x0153: 156, 0x017E: 158, 0x0178: 159 };

// Text as WinAnsi codes (the standard fonts' encoding); anything else as "?"
function codes(text) {
    const out = [];
    for (const ch of String(text == null ? "" : text).replace(/\s+/g, " ")) {
        const c = ch.codePointAt(0);
        out.push(c >= 32 && c < 127 ? c : c >= 160 && c <= 255 ? c : WIN[c] || 63);
    }
    return out;
}
function pdfText(text) {
    return "(" + codes(text).map(c => c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : String.fromCharCode(c)).join("") + ")";
}
function bytes(str) {
    const b = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) b[i] = str.charCodeAt(i) & 255;
    return b;
}
const num = n => (Math.round(n * 100) / 100).toString();
const rgb = hex => [1, 3, 5].map(i => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");

// A JPEG's size and colours, from its frame header
function jpegInfo(b) {
    let i = 2;
    while (i < b.length) {
        if (b[i] !== 0xFF) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xC0 && m <= 0xC3) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], comps: b[i + 9] };
        i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
    return null;
}

const FONT_NAMES = { F1: "Courier", F2: "Times-Roman", F3: "Times-Bold", F4: "Times-Italic", F5: "Times-BoldItalic" };

class Pdf {
    constructor(title) {
        this.parts = [];
        this.size = 0;
        this.offsets = [];
        this.next = 1;
        this.title = title;
        this.catalog = this.reserve();
        this.pagesId = this.reserve();
        this.fonts = {};
        Object.keys(FONT_NAMES).forEach(k => { this.fonts[k] = this.reserve(); });
        this.pageIds = [];
        this.outline = [];       // [{ title, page, kids: [...] }]
        this.fields = [];
        this.write("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
        Object.entries(FONT_NAMES).forEach(([k, name]) =>
            this.obj(this.fonts[k], `<</Type/Font/Subtype/Type1/BaseFont/${name}/Encoding/WinAnsiEncoding>>`));
    }
    reserve() { return this.next++; }
    write(chunk) {
        const b = typeof chunk === "string" ? bytes(chunk) : chunk;
        this.parts.push(b);
        this.size += b.length;
    }
    obj(id, dict, stream) {
        this.offsets[id] = this.size;
        this.write(`${id} 0 obj\n`);
        if (stream != null) {
            const s = typeof stream === "string" ? bytes(stream) : stream;
            this.write(dict.replace(/>>$/, `/Length ${s.length}>>`) + "\nstream\n");
            this.write(s);
            this.write("\nendstream");
        } else {
            this.write(dict);
        }
        this.write("\nendobj\n");
    }
    image(jpeg) {
        const info = jpegInfo(jpeg);
        if (!info) return null;
        const id = this.reserve();
        this.obj(id, `<</Type/XObject/Subtype/Image/Width ${info.w}/Height ${info.h}/ColorSpace/${info.comps === 1 ? "DeviceGray" : "DeviceRGB"}/BitsPerComponent 8/Filter/DCTDecode>>`, jpeg);
        return { id: id, w: info.w, h: info.h };
    }
    // A page: its drawing, the pictures it uses ({ name: id }) and its tooltips ([{ rect, tip }])
    page(w, h, content, images, tips) {
        const id = this.reserve(), cid = this.reserve();
        const annots = (tips || []).map(t => ({ id: this.reserve(), t: t }));
        this.obj(cid, "<<>>", content);
        const fonts = Object.keys(FONT_NAMES).map(k => `/${k} ${this.fonts[k]} 0 R`).join("");
        const xo = Object.entries(images || {}).map(([n, i]) => `/${n} ${i} 0 R`).join("");
        this.obj(id, `<</Type/Page/Parent ${this.pagesId} 0 R/MediaBox[0 0 ${num(w)} ${num(h)}]/Resources<</Font<<${fonts}>>${xo ? `/XObject<<${xo}>>` : ""}>>/Contents ${cid} 0 R` +
            (annots.length ? `/Annots[${annots.map(a => a.id + " 0 R").join(" ")}]` : "") + ">>");
        annots.forEach(a => {
            const r = a.t.rect.map(num).join(" ");
            this.obj(a.id, `<</Type/Annot/Subtype/Widget/FT/Tx/Ff 1/T(c${a.id})/TU${pdfText(a.t.tip)}/Rect[${r}]/F 4/P ${id} 0 R/V()/DA(/F2 0 Tf 0 g)/MK<<>>>>`);
            this.fields.push(a.id);
        });
        this.pageIds.push(id);
        return id;
    }
    finish() {
        // Bookmarks
        let outlineRoot = null;
        if (this.outline.length) {
            outlineRoot = this.reserve();
            const place = (items, parent) => {
                items.forEach(it => { it.id = this.reserve(); });
                items.forEach((it, i) => {
                    const kids = it.kids || [];
                    if (kids.length) place(kids, it.id);
                    this.obj(it.id, `<</Title${pdfText(it.title)}/Parent ${parent} 0 R` +
                        (i > 0 ? `/Prev ${items[i - 1].id} 0 R` : "") + (i < items.length - 1 ? `/Next ${items[i + 1].id} 0 R` : "") +
                        (kids.length ? `/First ${kids[0].id} 0 R/Last ${kids[kids.length - 1].id} 0 R/Count -${kids.length}` : "") +
                        `/Dest[${it.page} 0 R/XYZ null null null]>>`);
                });
            };
            place(this.outline, outlineRoot);
            this.obj(outlineRoot, `<</Type/Outlines/First ${this.outline[0].id} 0 R/Last ${this.outline[this.outline.length - 1].id} 0 R/Count ${this.outline.length}>>`);
        }
        this.obj(this.pagesId, `<</Type/Pages/Kids[${this.pageIds.map(i => i + " 0 R").join(" ")}]/Count ${this.pageIds.length}>>`);
        const form = this.fields.length ? `/AcroForm<</Fields[${this.fields.map(i => i + " 0 R").join(" ")}]/DA(/F2 0 Tf 0 g)/DR<</Font<</F2 ${this.fonts.F2} 0 R>>>>>>` : "";
        this.obj(this.catalog, `<</Type/Catalog/Pages ${this.pagesId} 0 R${outlineRoot ? `/Outlines ${outlineRoot} 0 R/PageMode/UseOutlines` : ""}${form}>>`);
        const info = this.reserve();
        this.obj(info, `<</Title${pdfText(this.title)}/Author(Hampstead History)/Producer(Hampstead History)>>`);
        const xref = this.size;
        let x = `xref\n0 ${this.next}\n0000000000 65535 f \n`;
        for (let i = 1; i < this.next; i++) x += String(this.offsets[i] || 0).padStart(10, "0") + " 00000 n \n";
        this.write(x + `trailer\n<</Size ${this.next}/Root ${this.catalog} 0 R/Info ${info} 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
        return new Blob(this.parts, { type: "application/pdf" });
    }
}

// ---------- Fetching ----------

async function fetchBytes(url, signal, progress) {
    const r = await fetch(url, { signal: signal });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    const b = new Uint8Array(await r.arrayBuffer());
    progress(b.length);
    return b;
}

async function fetchJson(url, signal, progress) {
    const b = await fetchBytes(url, signal, progress);
    return JSON.parse(new TextDecoder().decode(b));
}

// What a building's PDF needs, fetched (several buildings at once, written in order)
async function gather(list, fetchOne, writeOne, signal) {
    const pending = [];
    let next = 0;
    const start = () => { if (next < list.length) pending.push(fetchOne(list[next++])); };
    for (let i = 0; i < IN_FLIGHT; i++) start();
    for (let i = 0; i < list.length; i++) {
        const got = await pending.shift();
        if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
        start();
        writeOne(list[i], got, i);
    }
}

function houseTitle(s) {
    const name = s.title && s.title !== s.address ? ": " + s.title : "";
    return `${s.address}${name} (#${s.key})${s.gone ? " - gone" : ""}`;
}

// Bookmarks: a street, then its buildings
function bookmark(pdf, s, page) {
    const street = s.street || "Location not given";
    let top = pdf.outline[pdf.outline.length - 1];
    if (!top || top.title !== street) { top = { title: street, page: page, kids: [] }; pdf.outline.push(top); }
    top.kids.push({ title: houseTitle(s), page: page });
}

// ---------- The original edition ----------

async function buildOriginal(list, title, signal, progress) {
    const pdf = new Pdf(title + ": the survey forms");
    await gather(list, async function (s) {
        const meta = await fetchJson(new URL("pages/" + encodeURIComponent(s.key) + ".json", IMG), signal, progress);
        const imgs = await Promise.all(meta.pages.map(p => fetchBytes(new URL("pages/" + encodeURIComponent(p.img), IMG), signal, progress)));
        return { meta: meta, imgs: imgs };
    }, function (s, got) {
        got.meta.pages.forEach(function (p, i) {
            const im = pdf.image(got.imgs[i]);
            let c = `q ${num(p.w)} 0 0 ${num(p.h)} 0 0 cm /Im1 Do Q\n`;
            if (p.text && p.text.length) {
                c += "BT 3 Tr\n" + p.text.map(([t, x, y, size, hs]) => `/F1 ${num(size)} Tf ${num(hs)} Tz 1 0 0 1 ${num(x)} ${num(y)} Tm ${pdfText(t)} Tj`).join("\n") + "\nET\n";
            }
            const id = pdf.page(p.w, p.h, c, im ? { Im1: im.id } : {});
            if (i === 0) bookmark(pdf, s, id);
        });
    }, signal);
    return pdf.finish();
}

// ---------- The clean edition ----------

const PAGE_W = 612, PAGE_H = 792, MARGIN = 54, BOTTOM = 60;
const INK = "#222222", MUTED = "#6b6459", RULE = "#c9c1b3", MARK = "#b07a10", GONE = "#8a3b2c";
const FONTS = { roman: ["F2", "Times-Roman"], bold: ["F3", "Times-Bold"], italic: ["F4", "Times-Italic"], bolditalic: ["F5", "Times-BoldItalic"] };

function widthOf(text, font, size) {
    const w = WIDTHS[FONTS[font][1]];
    return codes(text).reduce((sum, c) => sum + (w[c - 32] || 500), 0) * size / 1000;
}

// Lines of at most width (a word too long for a line is cut)
function wrap(text, font, size, width) {
    const lines = [];
    String(text == null ? "" : text).split(/\n/).forEach(function (para) {
        let line = "";
        para.split(/\s+/).filter(Boolean).forEach(function (word) {
            const tryLine = line ? line + " " + word : word;
            if (widthOf(tryLine, font, size) <= width) { line = tryLine; return; }
            if (line) lines.push(line);
            while (widthOf(word, font, size) > width && word.length > 1) {
                let n = word.length - 1;
                while (n > 1 && widthOf(word.slice(0, n), font, size) > width) n--;
                lines.push(word.slice(0, n));
                word = word.slice(n);
            }
            line = word;
        });
        lines.push(line);
    });
    return lines;
}

class CleanDoc {
    constructor(pdf, screen) {
        this.pdf = pdf;
        this.screen = screen;
        this.ops = null;
    }
    newPage() {
        this.flush();
        this.ops = [];
        this.images = {};
        this.tips = [];
        this.y = PAGE_H - MARGIN;
        this.pageNo = (this.pageNo || 0) + 1;
    }
    flush() {
        if (!this.ops) return null;
        this.text(FOOTER, MARGIN, 34, "roman", 8, MUTED);
        const n = String(this.pageNo);
        this.text(n, PAGE_W - MARGIN - widthOf(n, "roman", 8), 34, "roman", 8, MUTED);
        const id = this.pdf.page(PAGE_W, PAGE_H, this.ops.join("\n"), this.images, this.tips);
        this.ops = null;
        if (this.onPage) this.onPage(id);
        return id;
    }
    text(t, x, y, font, size, color) {
        this.ops.push(`BT /${FONTS[font][0]} ${num(size)} Tf ${rgb(color || INK)} rg 1 0 0 1 ${num(x)} ${num(y)} Tm ${pdfText(t)} Tj ET`);
    }
    rule(x0, x1, y, color, w) {
        this.ops.push(`${rgb(color || RULE)} RG ${num(w || 0.25)} w ${num(x0)} ${num(y)} m ${num(x1)} ${num(y)} l S`);
    }
    room(h) {
        if (this.y - h < BOTTOM) this.newPage();
    }
    // A paragraph across the page (or a column)
    para(t, opt) {
        const o = Object.assign({ font: "roman", size: 10.5, color: INK, x: MARGIN, width: PAGE_W - 2 * MARGIN, lead: 1.25, before: 0, after: 4 }, opt || {});
        this.y -= o.before;
        wrap(t, o.font, o.size, o.width).forEach(line => {
            this.room(o.size * o.lead);
            this.y -= o.size * o.lead;
            this.text(line, o.x, this.y + o.size * 0.25, o.font, o.size, o.color);
        });
        this.y -= o.after;
    }
    heading(t) {
        this.room(40);
        this.y -= 12;
        this.y -= 14;
        this.text(t, MARGIN, this.y + 3, "bold", 13, INK);
        this.rule(MARGIN, PAGE_W - MARGIN, this.y - 1, RULE, 0.5);
        this.y -= 6;
    }
    // A table's rows: label and value, how tall each is
    measureRows(rows, width, labelW) {
        return rows.map(([label, v]) => {
            const ll = wrap(label, "roman", 9.5, labelW - 6), vl = wrap(v, "roman", 10.5, width - labelW - 8);
            return { ll: ll, vl: vl, h: Math.max(ll.length * 11.5, vl.length * 13) + 3 };
        });
    }
    // Draw a table at x from the current y (top) down; breaks onto new pages unless fixed
    table(rows, x, width, labelW, fixed) {
        const m = this.measureRows(rows, width, labelW);
        m.forEach((r, i) => {
            if (!fixed) this.room(r.h);
            const top = this.y;
            r.ll.forEach((l, j) => this.text(l, x, top - 10 - j * 11.5, "roman", 9.5, MUTED));
            r.vl.forEach((l, j) => this.text(l, x + labelW, top - 10.5 - j * 13, "roman", 10.5, INK));
            const corr = rows[i][2];
            if (corr && this.screen) {
                const last = r.vl[r.vl.length - 1] || "";
                const lx = x + labelW + widthOf(last, "roman", 10.5) + 1, ly = top - 10.5 - (r.vl.length - 1) * 13 + 4;
                this.text("†", lx, ly, "roman", 7, MARK);
                const [said, source] = corr;
                this.tips.push({ rect: [x + labelW, top - r.h, x + width, top],
                                 tip: "Corrected. The survey form says: " + said + (source ? ". Source: " + source : "") });
            }
            this.y = top - r.h;
            if (i < m.length - 1) this.rule(x, x + width, this.y + 1);
        });
    }
    tableHeight(rows, width, labelW) {
        return this.measureRows(rows, width, labelW).reduce((a, r) => a + r.h, 0);
    }
}

async function buildClean(list, title, screen, signal, progress) {
    const pdf = new Pdf(title + (screen ? "" : " (for printing)"));
    const doc = new CleanDoc(pdf, screen);
    const W = PAGE_W - 2 * MARGIN;
    await gather(list, async function (s) {
        const get = name => fetchBytes(new URL(encodeURIComponent(name), IMG), signal, progress).catch(err => { if (signal.aborted) throw err; return null; });
        return { photo: s.photo ? await get(s.key + ".jpg") : null, sketch: s.sketch ? await get(s.key + "-sketch.jpg") : null };
    }, function (s, got) {
        let first = true;
        doc.onPage = id => { if (first) { bookmark(pdf, s, id); first = false; } };
        doc.newPage();
        const f = s.facts || {};
        doc.para(s.title, { font: "bold", size: 18, lead: 1.15, after: 2 });
        doc.para([s.address, s.common && s.common !== s.title ? s.common : ""].filter(Boolean).join(" · "), { size: 10.5, color: MUTED, after: 4 });
        if (s.gone) doc.para("No longer standing", { font: "bold", size: 10.5, color: GONE, after: 4 });

        // The photo and sketch, one height for both
        const pics = [got.photo, got.sketch].filter(Boolean).map(b => pdf.image(b)).filter(Boolean);
        if (pics.length) {
            const gap = 12;
            const h = Math.min(3.6 * 72, (W - gap * (pics.length - 1)) / pics.reduce((a, p) => a + p.w / p.h, 0));
            doc.room(h + 8);
            let x = MARGIN;
            pics.forEach((p, i) => {
                const w = h * p.w / p.h;
                doc.images["Im" + (i + 1)] = p.id;
                doc.ops.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(doc.y - h)} cm /Im${i + 1} Do Q`);
                x += w + gap;
            });
            doc.y -= h + 6;
        }

        if (f.building && f.building.length) { doc.heading("The building"); doc.table(f.building, MARGIN, W, 2.05 * 72); }
        if (f.maps && f.maps.length) { doc.heading("On the old maps"); doc.table(f.maps, MARGIN, W, 2.05 * 72); }

        // The architectural description: two columns, balanced when it fits, else flowing column by column
        if (f.description && f.description.length) {
            const colW = (W - 18) / 2, labelW = 1.05 * 72;
            const secs = f.description.map(([t, circa, rows]) => ({ t: t, circa: circa, rows: rows, h: 22 + doc.tableHeight(rows, colW, labelW) }));
            const total = secs.reduce((a, x) => a + x.h, 0), tallest = Math.max(...secs.map(x => x.h));
            doc.room(40 + secs[0].h);        // The heading stays with the first section
            doc.heading("Architectural description");
            const drawSec = (sec, x) => {
                doc.y -= 16;
                doc.text(sec.t, x, doc.y + 2, "bold", 11, INK);
                if (sec.circa) doc.text(`(c. ${sec.circa})`, x + widthOf(sec.t, "bold", 11) + 4, doc.y + 2, "roman", 9, MUTED);
                doc.y -= 4;
                doc.table(sec.rows, x, colW, labelW, true);
                doc.y -= 2;
            };
            const startY = doc.y;
            if (total / 2 + tallest <= doc.y - BOTTOM) {
                // Fits on this page: the left column filled to about half, the rest on the right
                let acc = 0, cut = secs.length;
                for (let i = 0; i < secs.length; i++) { if (acc >= total / 2) { cut = i; break; } acc += secs[i].h; }
                secs.slice(0, cut).forEach(sec => drawSec(sec, MARGIN));
                const leftEnd = doc.y;
                doc.y = startY;
                secs.slice(cut).forEach(sec => drawSec(sec, MARGIN + colW + 18));
                doc.y = Math.min(leftEnd, doc.y);
            } else {
                // Down the left column, then the right, then on to the next page
                let col = 0, top = doc.y, low = doc.y;
                secs.forEach(sec => {
                    if (doc.y - sec.h < BOTTOM) {
                        if (col === 0 && top - sec.h >= BOTTOM) { col = 1; doc.y = top; }
                        else { doc.newPage(); col = 0; top = low = doc.y; }
                    }
                    drawSec(sec, MARGIN + col * (colW + 18));
                    low = Math.min(low, doc.y);
                });
                doc.y = low;                  // Below the longer column
            }
        }

        if (f.comments || f.continuation) {
            doc.heading("Comments");
            if (f.comments) doc.para(f.comments);
            if (f.continuation) {
                doc.para("Continuation sheet:", { font: "italic", size: 9.5, color: MUTED, before: 2, after: 1 });
                doc.para(f.continuation);
            }
        }
        if (f.survey && f.survey.length) { doc.heading("The survey"); doc.table(f.survey, MARGIN, W, 2.05 * 72); }
        doc.para(`${SOURCE_LINE}, no. ${s.key}.`, { font: "italic", size: 8.5, color: MUTED, before: 8 });
        doc.flush();
    }, signal);
    return pdf.finish();
}

// ---------- The dialog ----------

const EDITIONS = {
    clean: { label: "Clean report, for reading on screen", note: "The facts as corrected, with the photo and sketch; corrections marked †", file: "clean" },
    print: { label: "Clean report, for printing", note: "The same, without the correction marks", file: "print" },
    original: { label: "Original survey forms", note: "The scanned pages, searchable", file: "forms" }
};

function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function sizeOf(list, edition) {
    return list.reduce((a, s) => a + ((s.bytes || {})[edition === "original" ? "pages" : "pics"] || (edition === "original" ? 820000 : 180000)), 0);
}
const mb = n => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB");
function duration(seconds) {
    if (seconds < 2) return "a moment";
    if (seconds < 60) return Math.round(seconds) + " seconds";
    const m = Math.round(seconds / 60);
    return m === 1 ? "about a minute" : `about ${m} minutes`;
}

let dialog = null;

// options: { building: survey, groups: [{ name, items }], groupLabel, listed: [surveys], group: name of the one to start on }
export function openPdfDialog(options) {
    const o = options || {};
    if (dialog) dialog.remove();
    const groups = (o.groups || []).filter(g => g.items.length);
    const listed = o.listed || allSurveys();
    dialog = document.createElement("div");
    dialog.className = "sv-pdf-backdrop";
    dialog.innerHTML = `
        <div class="sv-pdf" role="dialog" aria-modal="true" aria-labelledby="sv-pdf-title">
            <h2 id="sv-pdf-title">Download a PDF</h2>
            <fieldset class="sv-pdf-which"><legend>Which buildings</legend>
                ${o.building ? `<label><input type="radio" name="sv-which" value="one" checked> This building: ${esc(o.building.title)}</label>` : ""}
                ${groups.length ? `<label><input type="radio" name="sv-which" value="group"${o.building ? "" : " checked"}> One ${esc((o.groupLabel || "group").toLowerCase())}:
                    <select class="sv-pdf-group">${groups.map((g, i) => `<option value="${i}"${g.name === o.group ? " selected" : ""}>${esc(g.name)} (${g.items.length})</option>`).join("")}</select></label>` : ""}
                <label><input type="radio" name="sv-which" value="all"${!o.building && !groups.length ? " checked" : ""}> ${listed.length === allSurveys().length ? "All" : "All listed"} (${listed.length})</label>
            </fieldset>
            <fieldset class="sv-pdf-edition"><legend>Edition</legend>
                ${Object.entries(EDITIONS).map(([k, e], i) => `<label><input type="radio" name="sv-edition" value="${k}"${i === 0 ? " checked" : ""}> ${esc(e.label)}<small>${esc(e.note)}</small></label>`).join("")}
            </fieldset>
            <p class="sv-pdf-estimate"></p>
            <div class="sv-pdf-progress" hidden><div class="sv-pdf-bar"><span></span></div><p class="sv-pdf-status"></p></div>
            <div class="sv-pdf-buttons">
                <button type="button" class="sv-pdf-go">Make the PDF</button>
                <button type="button" class="sv-pdf-close">Close</button>
            </div>
        </div>`;
    document.body.appendChild(dialog);
    if (window.L) { L.DomEvent.disableClickPropagation(dialog); L.DomEvent.disableScrollPropagation(dialog); }
    const $ = sel => dialog.querySelector(sel);
    const chosen = function () {
        const which = (dialog.querySelector('input[name="sv-which"]:checked') || {}).value;
        const edition = dialog.querySelector('input[name="sv-edition"]:checked').value;
        let list = listed, name = "All";
        if (which === "one") { list = [o.building]; name = o.building.address || o.building.title; }
        else if (which === "group") { const g = groups[Number($(".sv-pdf-group").value)]; list = g.items; name = g.name; }
        return { list: list, name: name, edition: edition };
    };
    const estimate = function () {
        const c = chosen();
        const size = sizeOf(c.list, c.edition);
        $(".sv-pdf-estimate").textContent = `${c.list.length} building${c.list.length === 1 ? "" : "s"}: about ${mb(size)} to download, ${duration(size / TYPICAL_BPS)} on a typical connection.`;
    };
    estimate();
    dialog.addEventListener("change", estimate);
    let controller = null, url = null;
    const close = function () {
        if (controller) controller.abort();
        if (url) setTimeout(() => URL.revokeObjectURL(url), 60000);
        dialog.remove();
        dialog = null;
        document.removeEventListener("keydown", onKey);
    };
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    dialog.addEventListener("click", e => { if (e.target === dialog) close(); });
    $(".sv-pdf-close").addEventListener("click", close);
    $(".sv-pdf-go").addEventListener("click", async function () {
        if (controller) { controller.abort(); return; }     // Cancel
        const c = chosen();
        const total = sizeOf(c.list, c.edition);
        controller = new AbortController();
        const signal = controller.signal;
        const go = $(".sv-pdf-go");
        go.textContent = "Cancel";
        dialog.querySelectorAll("fieldset").forEach(f => { f.disabled = true; });
        $(".sv-pdf-progress").hidden = false;
        const bar = $(".sv-pdf-bar span"), status = $(".sv-pdf-status");
        const t0 = performance.now();
        let got = 0;
        const progress = function (n) {
            got += n;
            const frac = Math.min(1, got / total);
            const secs = (performance.now() - t0) / 1000;
            const left = frac > 0.03 && secs > 1 ? secs * (1 - frac) / frac : (total - got) / TYPICAL_BPS;
            bar.style.width = (frac * 100).toFixed(1) + "%";
            status.textContent = `Downloading: ${mb(got)} of about ${mb(total)} · ${duration(left)} left`;
        };
        status.textContent = "Starting…";
        try {
            const title = `${SURVEY_NAME}: ${c.name}`;
            const blob = c.edition === "original" ? await buildOriginal(c.list, title, signal, progress)
                : await buildClean(c.list, title, c.edition === "clean", signal, progress);
            bar.style.width = "100%";
            url = URL.createObjectURL(blob);
            const file = `${SURVEY_NAME} - ${c.name} (${EDITIONS[c.edition].file}).pdf`.replace(/[\\/:*?"<>|#&']+/g, "").replace(/\s+/g, " ");
            const a = document.createElement("a");
            a.href = url;
            a.download = file;
            document.body.appendChild(a);
            a.click();
            a.remove();
            status.innerHTML = `Done: ${esc(mb(blob.size))}. <a href="${url}" download="${esc(file)}">Download it again</a>`;
        } catch (err) {
            status.textContent = err && err.name === "AbortError" ? "Cancelled." : "Something went wrong: " + (err && err.message ? err.message : err);
            bar.style.width = "0";
        }
        controller = null;
        go.textContent = "Make the PDF";
        dialog.querySelectorAll("fieldset").forEach(f => { f.disabled = false; });
    });
}
