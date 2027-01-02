// The editor's "House survey review" window: the 1981–83 house survey scans,
// (its "Own window" button moves it into a browser window of its own, for a
// second monitor: it stays in step with the editor there, both ways: going to
// a survey selects its landmark in the editor, and selecting a landmark with
// a survey goes to that survey here; "Back into the editor" brings it back),
// the 2-18 set beside the 2-7 set, one survey at a time, to choose what makes
// up each house's own PDF.
//
// Opened from the editor panel's "House survey…" button. Needs the website
// folder (chosen in the editor): it reads the scans from sources/1980s-survey/
// 2-18 and /2-7 there (drawn with pdf.js), the straightened copies Claude made
// from sources/1980s-survey/straight (every page squared up and centered on one
// reference copy of its form; "Straightened" off shows the scans as they
// are), and each survey's pages from sources/1980s-survey/review-index.json
// (made by Claude from the scan index: each survey's pages, sorted into front
// page, second page, continuation sheets and other pages).
//
// Choosing, row by row:
//   Front page: "Keep sheet" picks the copy the house's PDF uses (and its MAP
//     and PHOTO with it); "Keep MAP" and "Keep PHOTO" can then take either box
//     from the other copy instead. When the three aren't all the same copy, a
//     third picture shows the combined result: the other copy's box laid into
//     the kept sheet (both are lined up on the same reference form, so the
//     boxes match; where a photo was pasted past its box, all of it is taken,
//     from straight/regions.json).
//   Second page: "Keep sheet" on one copy.
//   Either: "Also keep whole sheet" keeps the other copy too, as its own page
//     (for handwritten notes, say), and "First in PDF" picks which comes first.
//   Continuation sheets and other pages: "Keep" on each (both can be kept).
// Every page is marked reviewed on its own (the page buttons show which are
// done; "Reviewed, next" marks this page and goes on to the next one left;
// "Next" goes on to the next page without marking this one),
// and a house is reviewed once all its pages are. Notes are per house. Every change is saved at once to
// sources/1980s-survey/review.json (and kept in this browser too, in case the
// folder can't be written): its "pages" list, in order, is what each house's
// PDF is made from.
//
// Three ways to look, from the switch at the top: Pages (every row, small),
// One page (one row large, side by side) and Overlay (one row's two copies,
// one over the other: 2-18 on the left of the slider, 2-7 on the right).
//
// The text: the master copy of every survey's text is
// sources/1980s-survey/survey-data.json (started by Claude from its readings of
// the scans; this tool keeps it from then on, and the house PDFs' hidden text
// and the site's search come from it). In One page and Overlay, on the
// straightened pages, each field's answer is highlighted (where each sits:
// fields.json):
//   yellow: read with confidence (counts as accepted: nothing to do)
//   orange: the two copies differ there (straight/compare.json: ink on one
//     copy that isn't on the other; straight/textcompare.json: typed words
//     that OCR reads differently on the two copies, like "recnet"/"recent")
//   red: unsure: flagged when read, or written in but not read yet
//   green: reviewed: checked ("Looks right") or edited by hand (unless it's
//     marked Not sure, which keeps it red); hover a highlight for a ✓ that
//     marks it "Looks right" without opening it
//   no fill: nothing written there
//   magenta: a spelling mistake (surveyspell.js): on the copy that has it,
//     the field is magenta and the word itself outlined; ⇄ on the other copy
//     (front and second pages) lays that copy's field on the result, and fixes
//     the text to its spelling. Mistakes on both copies need a correction. In
//     the popup: fix the text, add a word to the dictionary, or Not a mistake.
//     A dashed magenta outline: the copy has the mistake but the result
//     doesn't use it.
// Click one to see and change its text. The map fields keep both what the
// form records and a correction (what the map really shows). H shows and
// hides the highlights.
// Keys: ← → the previous or next survey, ↑ ↓ the previous or next page, H the highlights,
// B blinks the overlay, Esc closes.
// Editor only, not published.

const FOLDER = "sources/1980s-survey";
const OLD_FOLDER = "TEMP-HouseInventory";   // Where it was: still read until it's moved
const INDEX_FILE = "review-index.json";
const SAVE_FILE = "review.json";
const REGIONS_FILE = "regions.json";       // In straight/
const BACKUP_KEY = "hampsteadHistory.edit.surveyReview";
const DATA_FILE = "survey-data.json", FIELDS_FILE = "fields.json";
const DATA_BACKUP_KEY = "hampsteadHistory.edit.surveyData";
const SAVE_VERSION = 2;                    // Saves from before Keep sheet/MAP/PHOTO are set aside
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/";
const SETS = ["2-18", "2-7"];
import { loadSpelling, spellingReady, setAdded, fieldSpelling, suggest } from "./surveyspell.js";
const THUMB_SCALE = 0.6, BIG_SCALE = 2.4;

let api = null;          // From edit.js: websiteFolder()
let index = null;        // review-index.json
let regions = {};        // straight/regions.json: "set|file|page" → { map, photo, photoBox } (fractions of the page)
let saved = null;        // review.json: { version, updated, surveys: { key: { reviewed, done: { rowLabel: true }, notes, rows, rot, align, pages } } }
let el = null;
let view = { show: "all", q: "", key: null, straight: true, mode: "one", r: 0, zoom: false };   // Opens in One page (Jim's usual)
let hasStraight = false;     // sources/1980s-survey/straight is there
let pdfjs = null;
const docs = new Map();      // "set/file" → pdf.js document (promise)
const images = new Map();    // "s|o/set/file/page/rot/scale" → object URL (promise)
let saveTimer = null;
let fields = null;       // fields.json: { front: [{ key, label, box }], second: [...] }
let data = null;         // survey-data.json: { version, updated, houses: { key: { front: { field: { v, t, s, note } }, second, continuation } } }
let dataTimer = null;
let compare = {};        // straight/compare.json: survey → row label → field → [ink 2-18, ink 2-7, differing px, inked px]
let textCompare = {};    // straight/textcompare.json: survey → row label → field → [2-18 text, 2-7 text] where OCR reads different words
let highlights = true;

function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function setupSurveyReview(theApi) {
    api = theApi;
}

// ---------- Files ----------

async function folder() {
    const top = api.websiteFolder();
    if (!top) throw new Error(`Choose your website folder first (Folder… in the editor panel): the survey scans are read from its ${FOLDER} folder.`);
    for (const path of [FOLDER, OLD_FOLDER]) {
        try {
            let dir = top;
            for (const part of path.split("/")) dir = await dir.getDirectoryHandle(part);
            return dir;
        } catch (err) { /* Not there: the next */ }
    }
    throw new Error(`There's no ${FOLDER} folder in your website folder.`);
}

async function readJson(name, sub) {
    let dir = await folder();
    try {
        if (sub) dir = await dir.getDirectoryHandle(sub);
        return JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text());
    } catch (err) { return null; }
}

async function load() {
    if (index) return;
    index = await readJson(INDEX_FILE);
    if (!index) throw new Error(`${FOLDER}/${INDEX_FILE} is missing: ask Claude to put it there.`);
    saved = await readJson(SAVE_FILE);
    try { await (await folder()).getDirectoryHandle("straight"); hasStraight = true; } catch (err) { hasStraight = false; }
    regions = (hasStraight && await readJson(REGIONS_FILE, "straight")) || {};
    fields = await readJson(FIELDS_FILE);
    compare = (hasStraight && await readJson("compare.json", "straight")) || {};
    textCompare = (hasStraight && await readJson("textcompare.json", "straight")) || {};
    data = await readJson(DATA_FILE);
    let dataBackup = null;
    try { dataBackup = JSON.parse(localStorage.getItem(DATA_BACKUP_KEY)); } catch (err) { /* None */ }
    if (dataBackup && dataBackup.houses && dataBackup.version === (data || {}).version && (dataBackup.updated || "") > (data.updated || "")) data = dataBackup;
    let backup = null;
    try { backup = JSON.parse(localStorage.getItem(BACKUP_KEY)); } catch (err) { /* None */ }
    if (saved && saved.version !== SAVE_VERSION) saved = null;
    if (backup && backup.version !== SAVE_VERSION) backup = null;
    // The browser's copy is newer (the folder couldn't be written last time): use it
    if (backup && (!saved || (backup.updated || "") > (saved.updated || ""))) saved = backup;
    if (!saved) saved = { version: SAVE_VERSION, updated: "", surveys: {} };
    try {
        await loadSpelling(readText, readJson, saved.words);
    } catch (err) { console.warn("Spelling not loaded:", err); }
}

async function readText(name) {
    try { return await (await (await (await folder()).getFileHandle(name)).getFile()).text(); }
    catch (err) { return null; }
}

function save() {
    clearTimeout(saveTimer);
    status("Saving…");
    saveTimer = setTimeout(async function () {
        saved.updated = new Date().toISOString();
        const text = JSON.stringify(saved, null, 1);
        try { localStorage.setItem(BACKUP_KEY, text); } catch (err) { /* Full: the folder still has it */ }
        try {
            const dir = await folder();
            const handle = await dir.getFileHandle(SAVE_FILE, { create: true });
            const w = await handle.createWritable();
            await w.write(text);
            await w.close();
            status("Saved");
        } catch (err) {
            status("Couldn't save to the folder (kept in this browser): " + err.message, true);
        }
    }, 600);
}

// Claude may be adding readings to survey-data.json while this window is
// open, so a save doesn't write back the whole copy read at the start: it
// reads the file again and puts in only the fields changed here.
const dirty = new Set();   // "survey|part|field"
function markDirty(key, part, field) { dirty.add(key + "|" + part + "|" + field); saveData(); }

function saveData() {
    clearTimeout(dataTimer);
    status("Saving…");
    dataTimer = setTimeout(async function () {
        let merged = data;
        try {
            const fresh = await readJson(DATA_FILE);
            if (fresh && fresh.houses && fresh.version === data.version) {
                dirty.forEach(function (id) {
                    const [key, part, field] = id.split("|");
                    const mine = data.houses[key] || {};
                    const h = fresh.houses[key] = fresh.houses[key] || { front: {}, second: {} };
                    if (part === "continuation") { if (mine.continuation) h.continuation = mine.continuation; return; }
                    h[part] = h[part] || {};
                    if (mine[part] && mine[part][field]) h[part][field] = mine[part][field];
                });
                merged = fresh;
            }
        } catch (err) { /* Couldn't read it: write this copy */ }
        merged.updated = new Date().toISOString();
        data = merged;
        const text = JSON.stringify(data);
        try { localStorage.setItem(DATA_BACKUP_KEY, text); } catch (err) { /* Too big or full: the folder still has it */ }
        try {
            const dir = await folder();
            const w = await (await dir.getFileHandle(DATA_FILE, { create: true })).createWritable();
            await w.write(text);
            await w.close();
            status("Saved");
        } catch (err) {
            status("Couldn't save the text to the folder (kept in this browser): " + err.message, true);
        }
    }, 800);
}

function status(text, bad) {
    if (!el) return;
    const s = el.querySelector(".sr-status");
    s.textContent = text;
    s.classList.toggle("bad", !!bad);
}

// ---------- Pages ----------

async function loadPdfjs() {
    if (pdfjs) return pdfjs;
    pdfjs = await import(PDFJS + "pdf.min.mjs");
    // The worker comes from the CDN too: started from a small same-site script that imports it
    const boot = URL.createObjectURL(new Blob([`import "${PDFJS}pdf.worker.min.mjs";`], { type: "text/javascript" }));
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(boot, { type: "module" });
    return pdfjs;
}

// The straightened copies (straight/<set>/<file>: same pages, squared up and
// centered on the reference form, already the right way up) or the scans
function useStraight() { return view.straight && hasStraight; }
function baseRot(e) { return useStraight() ? 0 : e.rot; }

function docFor(set, file, straight) {
    const key = (straight ? "straight/" : "") + set + "/" + file;
    if (!docs.has(key)) docs.set(key, (async function () {
        const lib = await loadPdfjs();
        let dir = await folder();
        if (straight) dir = await dir.getDirectoryHandle("straight");
        dir = await dir.getDirectoryHandle(set);
        const data = await (await (await dir.getFileHandle(file)).getFile()).arrayBuffer();
        return lib.getDocument({ data: data }).promise;
    })());
    return docs.get(key);
}

function pageCanvas(entry, rot, scale, straight) {
    const key = [straight ? "s" : "o", entry.set, entry.file, entry.page, rot, scale, "c"].join("/");
    if (!images.has(key)) images.set(key, (async function () {
        const doc = await docFor(entry.set, entry.file, straight);
        const page = await doc.getPage(entry.page);
        const viewport = page.getViewport({ scale: scale, rotation: (page.rotate + rot) % 360 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvasContext: canvas.getContext("2d"), viewport: viewport }).promise;
        return canvas;
    })());
    return images.get(key);
}

function toUrl(canvas) {
    return new Promise(r => canvas.toBlob(r, "image/jpeg", 0.85)).then(blob => URL.createObjectURL(blob));
}

function pageImage(entry, rot, scale) {
    const straight = useStraight();
    const key = [straight ? "s" : "o", entry.set, entry.file, entry.page, rot, scale].join("/");
    if (!images.has(key)) images.set(key, pageCanvas(entry, rot, scale, straight).then(toUrl));
    return images.get(key);
}

// The combined front page: the kept sheet with the MAP and/or PHOTO boxes
// taken from the other copy (always from the straightened copies, where the
// boxes line up). A box is cut wide enough for both copies' photos, so a photo
// that spills past its box on either copy is covered or taken whole.
function boxesFor(key, a, b) {
    const ra = regions[idOf(a)], rb = regions[idOf(b)];
    const out = [];
    [ra, rb].forEach(r => { if (r && r[key]) out.push(r[key]); });
    if (!out.length) out.push(key === "map" ? [0.04, 0.39, 0.485, 0.85] : [0.505, 0.39, 0.97, 0.88]);   // The usual place
    return out;
}

function resultImage(c, scale) {
    const cuts = Object.entries(c.fields || {}).sort();
    const key = ["r", idOf(c.sheet), idOf(c.map), idOf(c.photo), cuts.map(([f, e]) => f + "=" + idOf(e)).join(","), scale].join("/");
    if (!images.has(key)) images.set(key, (async function () {
        const [base, map, photo, ...cutImgs] = await Promise.all([c.sheet, c.map, c.photo, ...cuts.map(x => x[1])].map(e => pageCanvas(e, 0, scale, true)));
        const canvas = document.createElement("canvas");
        canvas.width = base.width; canvas.height = base.height;
        const g = canvas.getContext("2d");
        g.drawImage(base, 0, 0);
        [["map", c.map, map], ["photo", c.photo, photo]].forEach(function ([k, e, img]) {
            if (idOf(e) === idOf(c.sheet)) return;
            g.save();
            g.beginPath();
            boxesFor(k, c.sheet, e).forEach(b => g.rect(b[0] * canvas.width, b[1] * canvas.height, (b[2] - b[0]) * canvas.width, (b[3] - b[1]) * canvas.height));
            g.clip();
            g.drawImage(img, 0, 0, canvas.width, canvas.height);
            g.restore();
        });
        // Single fields from the other copy, on top
        cuts.forEach(function ([f], i) {
            g.save();
            g.beginPath();
            cutBoxes(f, c.part).forEach(b => g.rect(b[0] * canvas.width, b[1] * canvas.height, (b[2] - b[0]) * canvas.width, (b[3] - b[1]) * canvas.height));
            g.clip();
            g.drawImage(cutImgs[i], 0, 0, canvas.width, canvas.height);
            g.restore();
        });
        return toUrl(canvas);
    })());
    return images.get(key);
}

// ---------- Choices ----------

function idOf(e) { return e.set + "|" + e.file + "|" + e.page; }

function survey(key) { return index.surveys.find(s => s.key === key); }

function state(key) {
    if (!saved.surveys[key]) saved.surveys[key] = { reviewed: false, done: {}, notes: "", rows: {}, rot: {} };
    const st = saved.surveys[key];
    st.rows = st.rows || {}; st.rot = st.rot || {}; st.done = st.done || {};
    return st;
}

function kind(row) {
    if (row.label === "Front page") return "front";
    if (row.label === "Second page") return "second";
    return "each";
}

function entriesOf(row) { return SETS.flatMap(set => row.cells[set] || []); }
function byId(row, id) { return entriesOf(row).find(e => idOf(e) === id); }

// The copy to keep when nothing's chosen yet: the one the index guessed,
// 2-18's first
function defaultSheet(row) {
    const all = entriesOf(row);
    return all.find(e => e.include) || all[0];
}

// A front or second page row's choice: { sheet, map, photo } (entries).
// Until a choice is made, the index's row.auto decides (tools/map_compare.py):
// auto.map, the copy whose MAP to use (2-7's, when 2-18's MAP box is empty);
// auto.also, keep the other copy whole too (both have a MAP and they differ).
// A copy kept whole gives the combined page nothing: its MAP and PHOTO are on
// its own page, so the kept sheet's are used.
function choice(key, row) {
    const c = ((saved.surveys[key] || {}).rows || {})[row.label] || {};
    const auto = row.auto || {};
    const sheet = byId(row, c.sheet) || defaultSheet(row);
    let also = c.also !== undefined ? byId(row, c.also)
        : auto.also ? entriesOf(row).find(e => idOf(e) !== idOf(sheet)) : null;
    also = also && idOf(also) !== idOf(sheet) ? also : null;
    let map = byId(row, c.map) || (c.map === undefined && auto.map ? byId(row, auto.map) : null) || sheet;
    let photo = byId(row, c.photo) || sheet;
    if (also && idOf(map) === idOf(also)) map = sheet;
    if (also && idOf(photo) === idOf(also)) photo = sheet;
    // Fields cut from the other copy and laid on the kept sheet: { field: entry }
    const cut = {};
    Object.entries(c.fields || {}).forEach(function ([f, id]) { const e = byId(row, id); if (e && idOf(e) !== idOf(sheet)) cut[f] = e; });
    return { sheet: sheet, map: map, photo: photo, also: also, alsoFirst: !!c.alsoFirst, fields: cut, part: kind(row) };
}
function mixed(c) { return idOf(c.map) !== idOf(c.sheet) || idOf(c.photo) !== idOf(c.sheet) || Object.keys(c.fields || {}).length > 0; }

// A front or second page field's boxes ("group:map" for a group), a little wider so
// the cutout takes the whole answer
function cutBoxes(f, part) {
    const all = fields[part === "second" ? "second" : "front"];
    const list = f.startsWith("group:") ? all.filter(x => x.group === f.slice(6)) : all.filter(x => x.key === f);
    return list.flatMap(x => x.boxes).map(b => [b[0] - 0.003, b[1] - 0.002, b[2] + 0.003, b[3] + 0.002]);
}
function cutLabel(f, part) {
    if (f.startsWith("group:")) return "Map data";
    const x = fields[part === "second" ? "second" : "front"].find(y => y.key === f);
    return x ? x.label : f;
}

function kept(key, row, e) {
    if (kind(row) !== "each") { const c = choice(key, row); return idOf(c.sheet) === idOf(e) || (!!c.also && idOf(c.also) === idOf(e)); }
    const c = (((saved.surveys[key] || {}).rows || {})[row.label] || {}).keep || {};
    return idOf(e) in c ? c[idOf(e)] : !!e.include;
}

function rotation(key, e) { return ((saved.surveys[key] || {}).rot || {})[idOf(e)] || 0; }

// The house's PDF, row by row
function pagesFor(key) {
    const s = survey(key);
    const out = [];
    s.rows.forEach(function (row) {
        if (!entriesOf(row).length) return;
        const pageOf = (e, extra) => Object.assign({ set: e.set, file: e.file, page: e.page, rot: (e.rot + rotation(key, e)) % 360, turn: rotation(key, e), label: row.label }, extra);
        const ref = e => ({ set: e.set, file: e.file, page: e.page });
        if (kind(row) === "each") {
            SETS.forEach(set => (row.cells[set] || []).forEach(function (e) { if (kept(key, row, e)) out.push(pageOf(e)); }));
            return;
        }
        const c = choice(key, row);
        const extra = {};
        if (kind(row) === "front" && idOf(c.map) !== idOf(c.sheet)) extra.map = ref(c.map);
        if (kind(row) === "front" && idOf(c.photo) !== idOf(c.sheet)) extra.photo = ref(c.photo);
        if (Object.keys(c.fields).length)
            extra.fields = Object.entries(c.fields).map(([f, e]) => Object.assign({ field: f, boxes: cutBoxes(f, kind(row)) }, ref(e)));
        const main = pageOf(c.sheet, extra);
        if (!c.also) { out.push(main); return; }
        // The other copy kept whole as well (handwritten notes, say), before or after
        const other = pageOf(c.also, { label: row.label + " (other copy)" });
        if (c.alsoFirst) out.push(other, main); else out.push(main, other);
    });
    return out;
}

function changed(key) {
    state(key).pages = pagesFor(key);
    save();
}

let cutField = null;   // The field "cut" in setKeep applies to
function setKeep(row, e, what, on) {
    const st = state(view.key);
    if (kind(row) === "each") {
        const r = st.rows[row.label] = Object.assign({ keep: {} }, st.rows[row.label]);
        r.keep = Object.assign({}, r.keep, { [idOf(e)]: on });
    } else {
        const cur = choice(view.key, row);
        const r = { sheet: idOf(cur.sheet), map: idOf(cur.map), photo: idOf(cur.photo) };
        // "" for no other copy kept, so the automatic choice doesn't come back
        r.also = cur.also ? idOf(cur.also) : "";
        const cuts = Object.fromEntries(Object.entries(cur.fields || {}).map(([f, x]) => [f, idOf(x)]));
        if (Object.keys(cuts).length) r.fields = cuts;
        if (cur.also) r.alsoFirst = cur.alsoFirst;
        if (what === "sheet") {
            r.sheet = r.map = r.photo = idOf(e); if (r.also === idOf(e)) { r.also = ""; delete r.alsoFirst; }
            if (r.fields) { Object.keys(r.fields).forEach(f => { if (r.fields[f] === r.sheet) delete r.fields[f]; }); if (!Object.keys(r.fields).length) delete r.fields; }
        }
        else if (what === "cut") {   // e: the copy to cut the field from; on: use it or not
            r.fields = Object.assign({}, r.fields);
            if (on) r.fields[cutField] = idOf(e); else delete r.fields[cutField];
            if (!Object.keys(r.fields).length) delete r.fields;
        }
        else if (what === "also") {
            if (on) { r.also = idOf(e); if (r.map === r.also) r.map = r.sheet; if (r.photo === r.also) r.photo = r.sheet; }
            else { r.also = ""; delete r.alsoFirst; }
        }
        else if (what === "first") r.alsoFirst = r.also === idOf(e);
        else r[what] = idOf(e);
        st.rows[row.label] = r;
    }
    changed(view.key);
}

// The Keep controls for one copy of a row
function keepHtml(s, row, e, r) {
    const id = esc(idOf(e));
    if (kind(row) === "each") {
        return `<label><input type="checkbox" data-keep="each" data-r="${r}" data-id="${id}"${kept(s.key, row, e) ? " checked" : ""}> Keep</label>`;
    }
    const c = choice(s.key, row);
    const isSheet = idOf(c.sheet) === idOf(e), isAlso = !!c.also && idOf(c.also) === idOf(e);
    // A copy kept whole can't give its MAP or PHOTO too
    const off = what => isAlso && (what === "map" || what === "photo");
    const radio = (what, text) => `<label${off(what) ? ' class="sr-off" title="This copy is kept as its own page"' : ""}><input type="radio" name="${what}-${r}" data-keep="${what}" data-r="${r}" data-id="${id}"${idOf(c[what]) === idOf(e) ? " checked" : ""}${off(what) ? " disabled" : ""}> ${text}</label>`;
    const also = isSheet ? "" : `<label title="Keep this whole copy too, as its own page (for handwritten notes, say)"><input type="checkbox" data-keep="also" data-r="${r}" data-id="${id}"${isAlso ? " checked" : ""}> Also keep whole sheet</label>`;
    const first = c.also && (isSheet || isAlso) ? `<label title="Which of the two kept pages comes first in the house's PDF"><input type="radio" name="first-${r}" data-keep="first" data-r="${r}" data-id="${id}"${(isAlso ? c.alsoFirst : !c.alsoFirst) ? " checked" : ""}> First in PDF</label>` : "";
    // MAP and PHOTO are chosen with ⇄ on the boxes themselves (Straightened on)
    const parts = kind(row) === "front" && !useStraight() ? radio("map", "Keep MAP") + radio("photo", "Keep PHOTO") : "";
    return radio("sheet", "Keep sheet") + parts + also + first;
}

function resultNote(c) {
    const parts = [];
    if (idOf(c.map) !== idOf(c.sheet)) parts.push("MAP from " + c.map.set);
    if (idOf(c.photo) !== idOf(c.sheet)) parts.push("PHOTO from " + c.photo.set);
    Object.entries(c.fields || {}).forEach(([f, e]) => parts.push(cutLabel(f, c.part) + " from " + e.set));
    return c.sheet.set + " sheet, " + parts.join(", ");
}

// ---------- The window ----------

// key: open at that survey (the editor's landmark form: "Review its survey")
export async function openSurveyReview(key) {
    try { await load(); }
    catch (err) { alert(err.message); return; }
    if (!el) build();
    const sw = el.querySelector('[data-sr="straight"]');
    sw.disabled = !hasStraight;
    sw.checked = useStraight();
    if (!hasStraight) sw.parentElement.title = "No straightened copies yet (sources/1980s-survey/straight)";
    el.hidden = false;
    if (!popup && wantsOwnWindow()) popOut(true);
    const asked = key != null && index.surveys.find(s => s.key === String(key));
    if (asked && view.key !== asked.key) { view.key = asked.key; view.r = rowsOf(asked)[0] ?? 0; }
    if (!view.key) {
        const s = index.surveys.find(s => !houseDone(s)) || index.surveys[0];
        view.key = s.key;
        view.r = rowsOf(s).find(r => !pageDone(s.key, r)) ?? rowsOf(s)[0] ?? 0;
    }
    renderList();
    renderSurvey();
}

function close() {
    if (popup) moveBack(false);   // Its own window closes with it (and opens again next time)
    el.hidden = true;
}

// ---------- Its own window (a second monitor) ----------

const OWN_WINDOW_KEY = "hampsteadHistory.edit.surveyReviewWindow";
let popup = null;          // The browser window it's in, if it's in one
let told = null;           // The survey last passed to the editor (no echo back)
function wantsOwnWindow() { try { return localStorage.getItem(OWN_WINDOW_KEY) === "1"; } catch (err) { return false; } }

function popOut(quiet) {
    const w = window.open("", "hh-survey-review", "popup,width=1400,height=900");
    if (!w) {
        const msg = "The browser blocked the new window: allow pop-ups for this site, then click Own window again.";
        if (quiet) status(msg); else alert(msg);
        return;
    }
    const d = w.document;
    d.title = "House survey review – Hampstead History";
    d.head.innerHTML = "";
    const base = d.createElement("base");
    base.href = location.href;
    d.head.appendChild(base);
    document.querySelectorAll('link[rel="stylesheet"], style').forEach(n => d.head.appendChild(d.importNode(n, true)));
    d.body.style.margin = "0";
    d.body.style.background = "#1b1b1b";
    d.body.appendChild(d.adoptNode(el));
    popup = w;
    listen(d, w);
    w.addEventListener("pagehide", function () { if (popup === w) { moveBack(false); el.hidden = true; } });   // Its window closed
    try { localStorage.setItem(OWN_WINDOW_KEY, "1"); } catch (err) { /* Not kept */ }
    told = null;
    ownWindowButton();
    if (view.key) { renderSurvey(); tellEditor(); }
    w.focus();
}

// Back into the editor's page; forget: open it here next time too
function moveBack(forget) {
    const w = popup;
    popup = null;
    document.body.appendChild(document.adoptNode(el));
    if (forget) { try { localStorage.removeItem(OWN_WINDOW_KEY); } catch (err) { /* Fine */ } }
    try { if (!w.closed) w.close(); } catch (err) { /* Gone already */ }
    ownWindowButton();
    if (!el.hidden && view.key) renderSurvey();
}

function ownWindowButton() {
    const b = el.querySelector('[data-sr="popout"]');
    b.textContent = popup ? "Back into the editor" : "⧉ Own window";
    b.title = popup ? "Bring this back into the editor's page" : "Open this in a browser window of its own (for a second monitor): it stays in step with the editor";
}

// The keys and clicks it listens for, in whichever window it's in
function listen(d, w) {
    d.addEventListener("keydown", onKeys, true);
    d.addEventListener("keydown", onEnter);
    d.addEventListener("mousedown", onDownOutside, true);
    w.addEventListener("resize", () => placeLayer());
}

// Going to a survey: its landmark is selected in the editor (in its own window only:
// otherwise this covers the editor)
function tellEditor() {
    if (!popup || !view.key || told === view.key) return;
    told = view.key;
    if (api.surveyChosen) api.surveyChosen(view.key);
}

// The editor selected a landmark with a survey: show it here (its own window only)
export function followSurvey(key) {
    if (!popup || !el || el.hidden || key == null) return;
    key = String(key);
    if (key === view.key || !index || !index.surveys.find(s => s.key === key)) return;
    told = key;
    goTo(key);
}

function build() {
    el = document.createElement("div");
    el.className = "cat-window sr-window";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "House survey review");
    el.innerHTML = `
        <div class="cat-bar">
            <b class="cat-heading">House survey review</b>
            <label>Show <select data-sr="show">
                <option value="all">All surveys</option>
                <option value="todo">With pages not reviewed</option>
                <option value="done">Reviewed</option>
                <option value="notes">With notes</option>
            </select></label>
            <label class="cat-search"><span class="cat-sr">Search</span><input type="search" data-sr="q" placeholder="Number, name or address…"></label>
            <label class="sr-straight" title="Show the pages squared up and centered (straight/), or as they were scanned"><input type="checkbox" data-sr="straight" checked> Straightened</label>
            <span class="cat-count"></span>
            <span class="sr-status" role="status" aria-live="polite"></span>
            <button type="button" data-sr="popout" class="sr-popout"></button>
            <button type="button" data-sr="close" class="cat-close" title="Close (Esc)" aria-label="Close">✕</button>
        </div>
        <div class="cat-body">
            <div class="sr-list"></div>
            <div class="sr-main"><div class="sr-head"></div><div class="sr-content"></div></div>
        </div>`;
    document.body.appendChild(el);
    el.addEventListener("click", onClick);
    el.addEventListener("input", onInput);
    el.addEventListener("change", onChange);
    el.querySelector('[data-sr="popout"]').addEventListener("click", function (e) {
        e.stopPropagation();
        if (popup) moveBack(true); else popOut(false);
    });
    ownWindowButton();
    document.addEventListener("keydown", onKeys, true);
}

function onKeys(e) {
        if (!el || el.hidden) return;
        if (e.key === "Escape") { if (closePopup()) { e.stopPropagation(); e.preventDefault(); return; } close(); e.stopPropagation(); e.preventDefault(); return; }
        if (e.target.closest && e.target.closest("input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select")) return;
        if ((e.key === "b" || e.key === "B") && view.mode === "overlay") { blink(); e.preventDefault(); return; }
        if ((e.key === "h" || e.key === "H") && view.mode !== "pages") { toggleHighlights(); e.preventDefault(); return; }
        if (e.key === "ArrowRight") { move(1); e.preventDefault(); }
        if (e.key === "ArrowLeft") { move(-1); e.preventDefault(); }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { moveRow(e.key === "ArrowDown" ? 1 : -1); e.preventDefault(); }
}

function listed() {
    const q = view.q.trim().toLowerCase();
    return index.surveys.filter(function (s) {
        const st = saved.surveys[s.key] || {};
        if (view.show === "todo" && houseDone(s)) return false;
        if (view.show === "done" && !houseDone(s)) return false;
        if (view.show === "notes" && !(st.notes || "").trim()) return false;
        if (q && !("#" + s.key + " " + s.key + " " + s.name + " " + s.address).toLowerCase().includes(q)) return false;
        return true;
    });
}

function renderList() {
    const list = listed();
    const done = index.surveys.filter(houseDone).length;
    el.querySelector(".cat-count").textContent = `${done} of ${index.surveys.length} reviewed` + (list.length < index.surveys.length ? ` · ${list.length} shown` : "");
    el.querySelector(".sr-list").innerHTML = list.map(function (s) {
        const st = saved.surveys[s.key] || {};
        return `<button type="button" class="sr-item${s.key === view.key ? " current" : ""}" data-key="${esc(s.key)}">` +
            `<span class="sr-mark">${houseDone(s) ? "✓" : doneCount(s) ? `<small>${doneCount(s)}/${rowsOf(s).length}</small>` : ""}</span><b>#${esc(s.key)}</b> ${esc(s.name || "(no name)")}` +
            `<span class="sr-addr">${esc(s.address)}</span>${(st.notes || "").trim() ? `<span class="sr-note-mark" title="Has notes">✎</span>` : ""}</button>`;
    }).join("") || `<p class="sr-none">Nothing matches.</p>`;
    const cur = el.querySelector(".sr-item.current");
    if (cur) cur.scrollIntoView({ block: "nearest" });
}

// The rows worth stepping through one at a time (not empty ones)
function rowsOf(s) { return s.rows.map((row, r) => r).filter(r => entriesOf(s.rows[r]).length); }

// Reviewing, page by page
function pageDone(key, r) { return !!(((saved.surveys[key] || {}).done || {})[survey(key).rows[r].label]); }
function doneCount(s) { return rowsOf(s).filter(r => pageDone(s.key, r)).length; }
function houseDone(s) { const n = rowsOf(s).length; return n > 0 && doneCount(s) === n; }
function setDone(r, on) {
    const st = state(view.key);
    st.done = Object.assign({}, st.done, { [survey(view.key).rows[r].label]: on });
    if (!on) delete st.done[survey(view.key).rows[r].label];
    st.reviewed = houseDone(survey(view.key));
    changed(view.key);
}
// The next page not reviewed yet: later in this house, then from the next house on
function nextTodo() {
    const list = index.surveys;
    const i = list.findIndex(s => s.key === view.key);
    const here = rowsOf(list[i]);
    const later = here.filter(r => r > view.r && !pageDone(view.key, r));
    if (later.length) return { key: view.key, r: later[0] };
    const earlier = here.filter(r => r < view.r && !pageDone(view.key, r));
    if (earlier.length) return { key: view.key, r: earlier[0] };
    for (let k = 1; k <= list.length; k++) {
        const s = list[(i + k) % list.length];
        const todo = rowsOf(s).find(r => !pageDone(s.key, r));
        if (todo != null) return { key: s.key, r: todo };
    }
    return null;
}

function renderHead() {
    const s = survey(view.key);
    const modes = [["pages", "▦", "Pages", "Every row, small"], ["one", "▭", "One page", "One row large, side by side"], ["overlay", "◩", "Overlay", "One copy over the other"]];
    const rows = rowsOf(s);
    if (!rows.includes(view.r)) view.r = rows[0] || 0;
    el.querySelector(".sr-head").innerHTML = `
        <button type="button" data-sr="prev" title="Previous survey (←)">◀</button>
        <button type="button" data-sr="next" title="Next survey (→)">▶</button>
        <div class="sr-title"><b>#${esc(s.key)} ${esc(s.name || "(no name)")}</b><span>Survey: ${esc(s.address)}</span></div>
        <div class="sr-modes" role="group" aria-label="View">${modes.map(([m, icon, name, title]) =>
            `<button type="button" data-mode="${m}" class="${view.mode === m ? "on" : ""}" title="${title}" aria-pressed="${view.mode === m}"><span aria-hidden="true">${icon}</span> ${name}</button>`).join("")}</div>
        <div class="sr-pagebtns" role="group" aria-label="Pages (↑ ↓)">Page ${rows.map((r, n) => `<button type="button" data-page="${r}" class="${r === view.r ? "on" : ""}${pageDone(s.key, r) ? " done" : ""}" title="${esc(s.rows[r].label)}${pageDone(s.key, r) ? " (reviewed)" : ""}" aria-pressed="${r === view.r}">${n + 1}${pageDone(s.key, r) ? " ✓" : ""}</button>`).join("")}</div>
        ${view.mode !== "pages" ? `<button type="button" data-sr="hl" class="${highlights ? "on" : ""}" title="Show or hide the text highlights (H)" aria-pressed="${highlights}">▨ Highlights</button>` : ""}
        ${view.mode === "one" ? `<button type="button" data-sr="zoom" title="Fit / full size">${view.zoom ? "Fit" : "Full size"}</button>` : view.mode === "overlay" ? `<button type="button" data-sr="zoom" title="Fit / full size / double">Zoom</button>` : ""}
        <label class="sr-reviewed" title="This page (${esc((s.rows[view.r] || {}).label || "")})"><input type="checkbox" data-sr="reviewed"${pageDone(s.key, view.r) ? " checked" : ""}> Page reviewed</label>
        <button type="button" data-sr="skipnext" title="Go to the next page without marking this one reviewed">Next ▶</button>
        <button type="button" data-sr="donenext" class="sr-primary" title="Mark this page reviewed and go to the next page not reviewed">Reviewed, next ▶</button>`;
}

function renderSurvey() {
    tellEditor();
    renderHead();
    const main = el.querySelector(".sr-main");
    main.className = "sr-main mode-" + view.mode + (view.zoom ? " zoomed" : "");
    if (view.mode === "pages") renderPages();
    else if (view.mode === "one") renderOne();
    else renderOverlay();
    prefetch(1);
}

function renderPages() {
    const s = survey(view.key);
    const st = saved.surveys[s.key] || {};
    const pages = pagesFor(s.key);
    const content = el.querySelector(".sr-content");
    content.innerHTML = `
        ${s.hints.length ? `<div class="sr-hints">${s.hints.map(h => `<span>${esc(h)}</span>`).join("")}</div>` : ""}
        <div class="sr-rows">
            <div class="sr-colhead"><span></span>${SETS.map(set => `<b>${set}</b>`).join("")}<b>Result</b></div>
            ${s.rows.map((row, r) => rowHtml(s, row, r)).join("")}
        </div>
        <div class="sr-out">
            <b>This house's PDF: ${pages.length} page${pages.length === 1 ? "" : "s"}</b>
            <div class="sr-strip">${pages.map((p, i) => `<figure>${p.map || p.photo || p.fields
                ? `<img data-result="${esc(s.rows.findIndex(row => row.label === p.label))}" alt="">`
                : `<img data-thumb="${esc([p.set, p.file, p.page, useStraight() ? p.turn : p.rot].join("|"))}" alt="">`}<figcaption>${i + 1}. ${esc(p.label)} (${p.map || p.photo || p.fields ? "combined" : p.set})</figcaption></figure>`).join("") || "<span>No pages kept.</span>"}</div>
        </div>
        <label class="sr-notes">Notes<textarea data-sr="notes" rows="3" placeholder="Anything to remember about this survey or its pages">${esc(st.notes || "")}</textarea></label>`;
    fillImages(content, THUMB_SCALE);
    markCurrent(true);
}

function rowHtml(s, row, r) {
    if (!entriesOf(row).length) return "";
    const c = kind(row) !== "each" ? choice(s.key, row) : null;
    const both = SETS.every(set => (row.cells[set] || []).length);
    return `<div class="sr-row" data-row="${r}">
        <div class="sr-rowhead"><b>${esc(row.label)}</b>
            <button type="button" data-sr="one" title="See this row large, side by side">▭ One page</button>
            ${both ? `<button type="button" data-sr="overlay" title="One copy over the other, lined up, to spot the differences">◩ Overlay</button>` : ""}
        </div>
        ${SETS.map(set => `<div class="sr-cell">${(row.cells[set] || []).map(e => cardHtml(s, row, e, r)).join("") || `<span class="sr-missing">No page</span>`}</div>`).join("")}
        <div class="sr-cell">${c && mixed(c) ? `<div class="sr-card sr-result on">
            <img data-result="${r}" alt="The combined front page">
            <div class="sr-file">${esc(resultNote(c))}</div></div>` : ""}</div>
    </div>`;
}

function cardHtml(s, row, e, r) {
    const on = kept(s.key, row, e) || (kind(row) === "front" && [choice(s.key, row).map, choice(s.key, row).photo].some(x => idOf(x) === idOf(e)));
    const rot = (baseRot(e) + rotation(s.key, e)) % 360;
    return `<div class="sr-card${on ? " on" : ""}" data-r="${r}" data-id="${esc(idOf(e))}">
        <div class="sr-hl-wrap sr-reg-wrap" data-id="${esc(idOf(e))}"><img data-thumb="${esc([e.set, e.file, e.page, rot].join("|"))}" alt="${esc(e.set + " page")}">${rot ? "" : regionButtons(s.key, row, idOf(e))}</div>
        <div class="sr-card-bar">
            <div class="sr-keep">${keepHtml(s, row, e, r)}</div>
            <button type="button" data-sr="rotl" title="Turn left">⟲</button>
            <button type="button" data-sr="rotr" title="Turn right">⟳</button>
        </div>
        <div class="sr-file">${esc(e.file)} p.${e.page}${e.rescan ? " (rescan)" : ""}</div>
    </div>`;
}

function fillImages(root, scale) {
    root.querySelectorAll("img[data-thumb]").forEach(function (img) {
        const [set, file, page, rot] = img.dataset.thumb.split("|");
        show(img, pageImage({ set: set, file: file, page: Number(page) }, Number(rot), scale));
    });
    root.querySelectorAll("img[data-result]").forEach(function (img) {
        const s = survey(view.key);
        const row = s.rows[Number(img.dataset.result)];
        if (!hasStraight) { img.alt = "The combined page needs the straightened copies"; img.classList.add("failed"); return; }
        show(img, resultImage(choice(s.key, row), scale));
    });
}

function show(img, promise) {
    img.classList.add("loading");
    promise.then(url => { img.src = url; img.classList.remove("loading"); })
        .catch(err => { img.alt = "Couldn't draw this page: " + err.message; img.classList.remove("loading"); img.classList.add("failed"); });
}

// Draw the next survey's pages ahead of time
function prefetch(step) {
    if (view.mode !== "pages") return;
    const list = listed();
    const i = list.findIndex(s => s.key === view.key);
    const next = list[i + step];
    if (!next) return;
    next.rows.forEach(row => entriesOf(row).forEach(function (e) {
        pageImage(e, (baseRot(e) + rotation(next.key, e)) % 360, THUMB_SCALE).catch(() => {});
    }));
}

function move(step) {
    const list = listed();
    const i = list.findIndex(s => s.key === view.key);
    const next = list[i + step];
    if (!next) return;
    goTo(next.key);
}

function goTo(key, r) {
    // In One page and Overlay: the same page number of the next house (its first
    // page if it has fewer). In Pages: its first page not reviewed yet.
    const before = view.key && survey(view.key) ? rowsOf(survey(view.key)).indexOf(view.r) : -1;
    view.key = key;
    const s = survey(key), rows = rowsOf(s);
    if (r == null && view.mode !== "pages" && before >= 0) r = rows[before] ?? rows[0];
    view.r = r != null ? r : rows.find(x => !pageDone(key, x)) ?? rows[0] ?? 0;
    renderList();
    renderSurvey();
    if (view.mode !== "pages") el.querySelector(".sr-content").scrollTop = 0;
}

function moveRow(step) {
    const rows = rowsOf(survey(view.key));
    const next = rows[rows.indexOf(view.r) + step];
    if (next != null) setRow(next);
}

// Another page of this house: in Pages, just outline its row
function setRow(r) {
    view.r = r;
    if (view.mode === "pages") { renderHead(); markCurrent(true); }
    else renderSurvey();
}

function markCurrent(scroll) {
    if (view.mode !== "pages") return;
    el.querySelectorAll(".sr-row").forEach(row => row.classList.toggle("current", Number(row.dataset.row) === view.r));
    const cur = el.querySelector(".sr-row.current");
    if (cur && scroll) cur.scrollIntoView({ block: "nearest" });
}

function rowAt(target) {
    const holder = target.closest("[data-r]") || target.closest("[data-row]");
    const r = holder ? Number(holder.dataset.r ?? holder.dataset.row) : view.r;
    return survey(view.key).rows[r];
}

function onClick(e) {
    const rowEl = view.mode === "pages" && e.target.closest(".sr-row");
    if (rowEl && Number(rowEl.dataset.row) !== view.r) setRow(Number(rowEl.dataset.row));
    const item = e.target.closest(".sr-item");
    if (item) { goTo(item.dataset.key); return; }
    const page = e.target.closest("button[data-page]")?.dataset.page;
    if (page != null) { setRow(Number(page)); return; }
    const mode = e.target.closest("button[data-mode]")?.dataset.mode;
    if (mode) { view.mode = mode; renderSurvey(); return; }
    const reg = e.target.closest(".sr-reg-cut");
    if (reg) {
        const s = survey(view.key), row = s.rows[view.r];
        const c = choice(s.key, row);
        setKeep(row, reg.classList.contains("on") ? c.sheet : byId(row, reg.dataset.from), reg.dataset.reg, true);
        if (view.mode === "overlay") { renderOverlaySides(); refreshHighlights(); } else renderSurvey();
        return;
    }
    const cut = e.target.closest(".sr-hl-cut");
    if (cut) {
        const s = survey(view.key), row = s.rows[view.r];
        cutField = cut.closest(".sr-hl").dataset.f;
        const turnOn = !cut.classList.contains("on");
        setKeep(row, byId(row, cut.dataset.from), "cut", turnOn);
        if (turnOn) fixSpelling(s.key, row, cut.closest(".sr-hl").dataset.part, cutField, cut.dataset.from);
        if (view.mode === "overlay") { renderOverlaySides(); refreshHighlights(); } else renderSurvey();
        return;
    }
    const quickOk = e.target.closest(".sr-hl-ok");
    if (quickOk) { looksRight(quickOk.closest(".sr-hl")); return; }
    const hl = e.target.closest(".sr-hl");
    if (hl) { openPopup(hl); return; }
    if (e.target.closest(".sr-pop")) { popupClick(e); return; }
    if (e.target.closest("[data-sr=hl]")) { toggleHighlights(); return; }
    const ovAct = e.target.closest("button[data-ov]")?.dataset.ov;
    if (ovAct === "blink") { blink(!!ov.blink); return; }
    if (ovAct === "reset" && ovNow) { ovNow.adj = { dx: 0, dy: 0, rot: 0, scale: 1 }; setAdjustInputs(); drawOverlay(); saveAdjust(); return; }
    const act = e.target.closest("[data-sr]")?.dataset.sr;
    if (!act) return;
    if (act === "close") close();
    if (act === "prev") move(-1);
    if (act === "next") move(1);
    if (act === "skipnext") {   // The next page in order: this house's next, else the next house's first
        const rows = rowsOf(survey(view.key));
        const later = rows[rows.indexOf(view.r) + 1];
        if (later != null) setRow(later);
        else {
            const list = listed(), i = list.findIndex(x => x.key === view.key), n = list[i + 1];
            if (n) goTo(n.key, rowsOf(n)[0]); else status("This is the last survey in the list");
        }
    }
    if (act === "donenext") {
        setDone(view.r, true);
        const next = nextTodo();
        if (next) goTo(next.key, next.r); else { renderList(); renderSurvey(); status("Every page is reviewed"); }
    }
    if (act === "rotl" || act === "rotr") {
        const card = e.target.closest(".sr-card, .sr-big-col");
        const id = card.dataset.id;
        const st = state(view.key);
        st.rot = Object.assign({}, st.rot, { [id]: ((st.rot[id] || 0) + (act === "rotr" ? 90 : 270)) % 360 });
        changed(view.key);
        renderSurvey();
    }
    if (act === "one" || act === "overlay") {
        const row = e.target.closest(".sr-row");
        if (row) view.r = Number(row.dataset.row);
        view.mode = act;
        renderSurvey();
    }
    if (act === "zoom") {
        if (view.mode === "overlay") { ov.zoom = { fit: "full", full: "double", double: "fit" }[ov.zoom]; drawOverlay(); }
        else { view.zoom = !view.zoom; renderSurvey(); }
    }
}

function onInput(e) {
    const t = e.target;
    if (t.dataset.pf) { popupInput(t); return; }
    if (t.dataset.ov && t.dataset.ov !== "pick") { overlayInput(t); return; }
    if (t.dataset.sr === "q") { view.q = t.value; renderList(); }
    if (t.dataset.sr === "gone") { setMeta(view.key, "gone", t.checked); t.parentElement.classList.toggle("on", t.checked); renderList(); return; }
    if (t.dataset.sr === "noyes") { setMeta(view.key, "noyes1899", t.value); return; }
    if (t.dataset.sr === "taxyear") { setMeta(view.key, "taxYear", t.value.trim()); return; }
    if (t.dataset.sr === "addr") { setMeta(view.key, "address", t.value); t.classList.toggle("changed", t.value !== survey(view.key).address); return; }
    if (t.dataset.sr === "notes") {
        state(view.key).notes = t.value;
        save();
        const item = el.querySelector(`.sr-item[data-key="${CSS.escape(view.key)}"]`);
        if (item) {
            const has = !!t.value.trim();
            const mark = item.querySelector(".sr-note-mark");
            if (has && !mark) item.insertAdjacentHTML("beforeend", `<span class="sr-note-mark" title="Has notes">✎</span>`);
            if (!has && mark) mark.remove();
        }
    }
}

function onChange(e) {
    const t = e.target;
    if (t.dataset.ov === "pick") { startOverlay(); return; }
    if (t.dataset.ov) return;
    if (t.dataset.keep) {
        const row = survey(view.key).rows[Number(t.dataset.r)];
        const entry = byId(row, t.dataset.id);
        setKeep(row, entry, t.dataset.keep, t.checked);
        if (view.mode === "overlay") { renderOverlaySides(); return; }
        renderSurvey();
        return;
    }
    if (t.dataset.sr === "show") { view.show = t.value; renderList(); }
    if (t.dataset.sr === "straight") { view.straight = t.checked; renderSurvey(); }
    if (t.dataset.sr === "reviewed") { setDone(view.r, t.checked); renderList(); renderHead(); markCurrent(); }
}

// ---------- One page: one row large, side by side ----------

function renderOne() {
    const s = survey(view.key);
    const row = s.rows[view.r];
    const c = kind(row) !== "each" ? choice(s.key, row) : null;
    const cols = SETS.map(set => `<div class="sr-big-set">${(row.cells[set] || []).map(function (e) {
        const rot = (baseRot(e) + rotation(s.key, e)) % 360;
        return `<div class="sr-big-col" data-r="${view.r}" data-id="${esc(idOf(e))}">
            <div class="sr-big-label"><b>${set}</b><span class="sr-keep">${keepHtml(s, row, e, view.r)}</span>
                <button type="button" data-sr="rotl" title="Turn left">⟲</button><button type="button" data-sr="rotr" title="Turn right">⟳</button></div>
            <div class="sr-hl-wrap" data-id="${esc(idOf(e))}"><img data-thumb="${esc([e.set, e.file, e.page, rot].join("|"))}" alt="${esc(set)}">${rot ? "" : highlightHtml(s.key, row, idOf(e))}</div>
            <div class="sr-file">${esc(e.file)} p.${e.page}</div></div>`;
    }).join("") || `<div class="sr-big-col"><div class="sr-big-label"><b>${set}</b></div><span class="sr-missing">No page</span></div>`}</div>`);
    if (c && mixed(c)) cols.push(`<div class="sr-big-set"><div class="sr-big-col"><div class="sr-big-label"><b>Result</b><span class="sr-file">${esc(resultNote(c))}</span></div><img data-result="${view.r}" alt="The combined page"></div></div>`);
    const content = el.querySelector(".sr-content");
    content.innerHTML = `<div class="sr-big-pages" style="grid-template-columns: repeat(${cols.length}, minmax(0, 1fr))">${cols.join("")}</div>`;
    fillImages(content, BIG_SCALE);
}

// ---------- Overlay: a row's two copies, one over the other ----------
//
// The 2-7 copy laid over the 2-18 copy. Straightened, both are already lined
// up on the same reference form; as scanned, by the alignment worked out ahead
// of time (review-index.json's row.align: m maps a point on the 2-18 page to
// the same point on the 2-7 page, both at the 2-18 page's size, the shift in
// page widths). On top of that, drag to move the 2-7 copy, and the Turn and
// Size sliders, for a page the match got wrong; those adjustments are saved
// too (align in review.json) but don't change the PDFs.
//   The slider: left shows 2-18 alone, the middle both, right 2-7 alone
//   Clear white: blend so the paper drops out and only the ink shows
//   Blue (2-18) / Red (2-7): tint a copy's ink, so ink in both prints dark and
//     each copy's own marks show in its color
//   Blink (B): flip between the two copies
// Each side's Keep controls sit beside the picture on its own side.

let ov = null;       // The overlay's settings, kept while the window is open
let ovNow = null;    // The overlay being shown

function pairKey(a, b) { return idOf(a) + "~" + idOf(b); }

function renderOverlay() {
    const s = survey(view.key);
    const row = s.rows[view.r];
    const content = el.querySelector(".sr-content");
    ovNow = null;
    if (!SETS.every(set => (row.cells[set] || []).length)) {
        content.innerHTML = `<p class="sr-missing">This row has a page in only one set: nothing to lay over it. Pick another row, or use One page.</p>`;
        return;
    }
    if (!ov) ov = { mix: 50, clear: true, red: true, blue: false, zoom: "fit", blink: null };
    ov.blink = null;
    const pick = set => (row.cells[set] || []).length > 1 ? `<label>${set} <select data-ov="pick" data-set="${set}">${row.cells[set].map((e, i) => `<option value="${i}">${esc(e.file)} p.${e.page}</option>`).join("")}</select></label>` : "";
    content.innerHTML = `
        <div class="sr-ov-bar">
            <label class="sr-ov-slider sr-ov-mix"><b>2-18</b> <input type="range" min="0" max="100" value="${ov.mix}" data-ov="mix" title="Left: 2-18 alone · middle: both · right: 2-7 alone"> <b>2-7</b></label>
            <label><input type="checkbox" data-ov="clear"${ov.clear ? " checked" : ""}> Clear white</label>
            <button type="button" data-ov="blink" title="Flip between the two copies (B)">Blink (B)</button>
            <span class="sr-ov-top"></span>
            ${pick("2-18")}${pick("2-7")}
        </div>
        <div class="sr-ov-bar sr-ov-adjust">
            <span title="Drag the picture to move the 2-7 copy">Line up the 2-7 copy: drag it, or</span>
            <label class="sr-ov-slider">Turn <input type="range" min="-300" max="300" value="0" data-ov="rot"> <output data-ov-out="rot">0°</output></label>
            <label class="sr-ov-slider">Size <input type="range" min="-500" max="500" value="0" data-ov="scale"> <output data-ov-out="scale">100%</output></label>
            <button type="button" data-ov="reset" title="Back to the automatic alignment">Reset</button>
            <span class="sr-ov-note"></span>
        </div>
        <div class="sr-ov-body">
            <div class="sr-ov-side" data-side="2-18"></div>
            <div class="sr-ov-stage"><canvas class="sr-ov-canvas"></canvas><div class="sr-hl-layer"></div><div class="sr-ov-loading">Drawing the pages…</div></div>
            <div class="sr-ov-side" data-side="2-7"></div>
        </div>`;
    startOverlay();
}

function overlayEntries() {
    const row = survey(view.key).rows[view.r];
    const content = el.querySelector(".sr-content");
    const pickOf = set => Number((content.querySelector(`[data-ov="pick"][data-set="${set}"]`) || {}).value || 0);
    return { row: row, ea: row.cells["2-18"][pickOf("2-18")], eb: row.cells["2-7"][pickOf("2-7")] };
}

// The Keep controls and tint beside the picture: 2-18 left, 2-7 right
function renderOverlaySides() {
    const s = survey(view.key);
    const { row, ea, eb } = overlayEntries();
    const content = el.querySelector(".sr-content");
    [["2-18", ea, "blue", "Blue"], ["2-7", eb, "red", "Red"]].forEach(function ([set, e, k, text]) {
        const side = content.querySelector(`.sr-ov-side[data-side="${set}"]`);
        if (!side) return;
        const on = kept(s.key, row, e) || (kind(row) === "front" && [choice(s.key, row).map, choice(s.key, row).photo].some(x => idOf(x) === idOf(e)));
        side.className = "sr-ov-side" + (on ? " on" : "");
        side.innerHTML = `<b class="sr-ov-set">${set}</b>
            <label class="sr-ov-tint ${k}"><input type="checkbox" data-ov="${k}"${ov[k] ? " checked" : ""}> ${text}</label>
            <div class="sr-keep" data-r="${view.r}">${keepHtml(s, row, e, view.r)}</div>
            <div class="sr-file">${esc(e.file)} p.${e.page}</div>`;
    });
}

async function startOverlay() {
    const s = survey(view.key);
    const { row, ea, eb } = overlayEntries();
    const content = el.querySelector(".sr-content");
    renderOverlaySides();
    const token = {};
    ovNow = { token };
    try {
        // Drawn without the turns chosen for the PDF: the alignment is for the pages as they come
        const [ia, ib] = await Promise.all([pageImage(ea, baseRot(ea), BIG_SCALE), pageImage(eb, baseRot(eb), BIG_SCALE)].map(p => p.then(loadImg)));
        if (!ovNow || ovNow.token !== token) return;
        // Straightened copies are both lined up to the same reference form already
        const key = (useStraight() ? "s:" : "") + pairKey(ea, eb);
        const auto = useStraight() ? { m: [1, 0, 0, 0, 1, 0], cc: null } : (row.align || {})[pairKey(ea, eb)];
        const adj = Object.assign({ dx: 0, dy: 0, rot: 0, scale: 1 }, ((state(s.key).align || {})[key]) || {});
        ovNow = { token, s, row, ea, eb, ia, ib, key, auto: auto && auto.m ? auto.m : null, adj };
        const loading = content.querySelector(".sr-ov-loading");
        if (loading) loading.remove();
        content.querySelector(".sr-ov-note").textContent = useStraight() ? "Both straightened to the reference form" : auto && auto.m ? `Automatic match: ${Math.round(auto.cc * 100)}%` : "No automatic match: line it up by hand";
        setAdjustInputs();
        drawOverlay();
        hookDrag(content.querySelector(".sr-ov-canvas"));
    } catch (err) {
        const l = content.querySelector(".sr-ov-loading");
        if (l) l.textContent = "Couldn't draw the pages: " + err.message;
    }
}

// Tinted copy of a page: ink (dark) turns into the color, paper stays white
const tints = new Map();
function tinted(img, color) {
    const key = img.src + "|" + color;
    if (tints.has(key)) return tints.get(key);
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    if (color) {
        const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
        for (let i = 0; i < p.length; i += 4) {
            const v = (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) | 0;
            if (color === "red") { p[i] = 255; p[i + 1] = v; p[i + 2] = v; }
            else { p[i] = v; p[i + 1] = v; p[i + 2] = 255; }
        }
        g.putImageData(d, 0, 0);
    }
    tints.set(key, c);
    return c;
}

function loadImg(url) {
    return new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
}

function setAdjustInputs() {
    const content = el.querySelector(".sr-content"), a = ovNow.adj;
    content.querySelector('[data-ov="rot"]').value = Math.round(a.rot * 100);
    content.querySelector('[data-ov="scale"]').value = Math.round((a.scale - 1) * 10000);
    content.querySelector('[data-ov-out="rot"]').textContent = a.rot.toFixed(2) + "°";
    content.querySelector('[data-ov-out="scale"]').textContent = (a.scale * 100).toFixed(2) + "%";
}

// Where the 2-7 copy goes on the 2-18 page (as a canvas transform)
function bTransform(o, W, H) {
    let [m0, m1, m2, m3, m4, m5] = o.auto || [1, 0, 0, 0, 1, 0];
    m2 *= W; m5 *= W;
    // Inverse of [m0 m1 m2; m3 m4 m5]
    const det = m0 * m4 - m1 * m3;
    const i0 = m4 / det, i1 = -m1 / det, i3 = -m3 / det, i4 = m0 / det;
    const i2 = -(i0 * m2 + i1 * m5), i5 = -(i3 * m2 + i4 * m5);
    let t = new DOMMatrix([i0, i3, i1, i4, i2, i5]);
    // The 2-7 picture at the 2-18 page's size first
    t = t.multiply(new DOMMatrix().scale(W / o.ib.naturalWidth, H / o.ib.naturalHeight));
    // Then the hand adjustments, around the page's middle
    const a = o.adj;
    const adj = new DOMMatrix().translate(a.dx * W, a.dy * W).translate(W / 2, H / 2).rotate(a.rot).scale(a.scale).translate(-W / 2, -H / 2);
    return adj.multiply(t);
}

function drawOverlay() {
    const o = ovNow;
    if (!o || !o.ia) return;
    const canvas = el.querySelector(".sr-ov-canvas");
    if (!canvas) return;
    const W = o.ia.naturalWidth, H = o.ia.naturalHeight;
    if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
    const g = canvas.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, W, H);
    const a = { img: tinted(o.ia, ov.blue ? "blue" : ""), tf: new DOMMatrix() };
    const b = { img: tinted(o.ib, ov.red ? "red" : ""), tf: bTransform(o, W, H) };
    const draw = function (l, alpha, op) {
        if (alpha <= 0) return;
        g.setTransform(l.tf);
        g.globalAlpha = Math.min(1, alpha);
        g.globalCompositeOperation = op;
        g.drawImage(l.img, 0, 0);
    };
    const t = ov.mix / 100;
    let text;
    if (ov.blink) {   // Just one copy
        draw(ov.blink === "2-18" ? a : b, 1, "source-over");
        text = `Showing ${ov.blink} only`;
    } else if (ov.clear) {
        // Ink on ink: each copy fades out toward the other end of the slider
        draw(a, 2 * (1 - t), "multiply");
        draw(b, 2 * t, "multiply");
        text = t <= 0 ? "2-18 only" : t >= 1 ? "2-7 only" : t === 0.5 ? "Both" : t < 0.5 ? "Mostly 2-18" : "Mostly 2-7";
    } else {
        draw(a, 1, "source-over");
        draw(b, t, "source-over");
        text = t <= 0 ? "2-18 only" : t >= 1 ? "2-7 only" : `2-7 over 2-18 (${Math.round(t * 100)}%)`;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    const label = el.querySelector(".sr-ov-top");
    if (label) label.textContent = text;
    canvas.className = "sr-ov-canvas zoom-" + ov.zoom;
    placeLayer();
}

function saveAdjust() {
    const o = ovNow;
    const st = state(o.s.key);
    st.align = st.align || {};
    const a = o.adj;
    if (!a.dx && !a.dy && !a.rot && a.scale === 1) delete st.align[o.key];
    else st.align[o.key] = { dx: +a.dx.toFixed(5), dy: +a.dy.toFixed(5), rot: +a.rot.toFixed(3), scale: +a.scale.toFixed(5) };
    save();
}

function hookDrag(canvas) {
    let start = null;
    canvas.addEventListener("pointerdown", function (e) {
        if (!ovNow || !ovNow.adj) return;
        start = { x: e.clientX, y: e.clientY, dx: ovNow.adj.dx, dy: ovNow.adj.dy };
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* Fine */ }
        e.preventDefault();
    });
    canvas.addEventListener("pointermove", function (e) {
        if (!start || !ovNow || !ovNow.adj) return;
        const k = canvas.width / canvas.getBoundingClientRect().width;   // Screen pixels to page pixels
        ovNow.adj.dx = start.dx + (e.clientX - start.x) * k / canvas.width;
        ovNow.adj.dy = start.dy + (e.clientY - start.y) * k / canvas.width;
        requestAnimationFrame(drawOverlay);
    });
    const end = function () { if (start) { start = null; saveAdjust(); } };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
}

function overlayInput(t) {
    const o = ovNow;
    const k = t.dataset.ov;
    if (k === "mix") { ov.mix = Number(t.value); blink(true); }
    if (k === "clear" || k === "red" || k === "blue") { ov[k] = t.checked; blink(true); }
    if (!o || !o.adj) return;
    if (k === "rot") { o.adj.rot = Number(t.value) / 100; setAdjustInputs(); drawOverlay(); saveAdjust(); }
    if (k === "scale") { o.adj.scale = 1 + Number(t.value) / 10000; setAdjustInputs(); drawOverlay(); saveAdjust(); }
}

// B flips between the two copies (starting with 2-18); the Blink button
// starts and stops it; changing anything else goes back to the overlay
function blink(stop) {
    if (view.mode !== "overlay" || !ov) return;
    ov.blink = stop ? null : ov.blink === "2-18" ? "2-7" : "2-18";
    const button = el.querySelector('button[data-ov="blink"]');
    if (button) button.textContent = ov.blink ? "Stop blinking" : "Blink (B)";
    drawOverlay();
}

// ---------- The text: highlights on the pages ----------

// The fields of a row's page: the form's for front and second pages; the
// typed text for continuation sheets
const CONT_FIELD = { key: "text", label: "Continuation sheet text (the house's)", boxes: [[0.06, 0.13, 0.95, 0.95]] };
function pageFields(row) {
    if (!fields) return null;
    if (kind(row) === "front") return { part: "front", list: fields.front };
    if (kind(row) === "second") return { part: "second", list: fields.second };
    if (/^Continuation/.test(row.label)) return { part: "continuation", list: [CONT_FIELD] };
    return null;
}

function cellOf(key, part, k) {
    const h = data.houses[key] = data.houses[key] || { front: {}, second: {} };
    if (part === "continuation") return h.continuation || (h.continuation = { v: "", t: "", flag: "", note: "", ok: false });
    h[part] = h[part] || {};
    return h[part][k] || (h[part][k] = { v: "", t: "", flag: "", note: "", ok: false });
}

// Facts about the place today, kept per house in survey-data.json as
// houses[key].meta[field] = { v }: gone (true/false), address (today's street
// address; until set, the survey's own), taxYear (the tax card's year built), noyes1899 (the name on the 1899 Noyes map). Merged on save like the cells.
function metaOf(key, k) { const h = data.houses[key] = data.houses[key] || { front: {}, second: {} }; return ((h.meta || {})[k] || {}).v; }
function setMeta(key, k, v) {
    const h = data.houses[key] = data.houses[key] || { front: {}, second: {} };
    h.meta = h.meta || {};
    h.meta[k] = { v: v };
    markDirty(key, "meta", k);
}
function todayAddress(s) { const v = data ? metaOf(s.key, "address") : undefined; return v !== undefined ? v : s.address; }

const PRINTED = new Set(["condition", "site", "level"]);   // Answer areas with the form's own choices printed in them
function looked(c) { return c.ok || c.v !== c.t || !!c.c; }

// What a field's highlight shows: red, orange, yellow or none (nothing written)
function fieldState(key, row, part, f) {
    const cells = f.group ? fields[part].filter(x => x.group === f.group).map(x => cellOf(key, part, x.key)) : [cellOf(key, part, f.key)];
    const m = ((compare[key] || {})[row.label] || {})[f.group || f.key];
    const text = cells.map(c => c.v).join("").trim();
    // Ink in an empty field means something unread, unless the page has had its
    // reading pass: then empty is blank (printed letters and lines inside the
    // short boxes count as ink), and only the copies differing shows
    const read = !!(((data.houses[key] || {}).read || {})[part]);
    const inked = !read && (m ? m[3] >= 40 && Math.max(m[0], m[1]) >= 0.012 && !PRINTED.has(f.key) : !!text);
    const tc = ((textCompare[key] || {})[row.label] || {})[f.group || f.key];
    const differ = (m && m[2] >= (f.key.startsWith("circa") ? 60 : 25) && m[2] >= 0.12 * m[3]) || !!tc;
    let color = "";
    // Checked ("Looks right") or edited by hand: settled, so yellow, unless marked Not sure
    const settled = cells.some(looked);
    if (cells.some(c => c.flag === "unsure")) color = "red";
    else if (settled) color = "green";
    else if (/\?|illegible/i.test(text) || (!text && inked)) color = "red";
    else if (differ) color = "orange";
    else if (text || (inked && part !== "continuation")) color = "yellow";
    else if (part === "continuation") color = "yellow";
    return { color: color, looked: cells.some(looked), text: text, differ: !!differ };
}

// id: the copy the highlights are drawn on (none in Overlay: the other copy).
// On a front page field where the copies differ, ⇄ on the copy not kept as the
// sheet lays that copy's cutout of the field on the result.
// A correction: c, the right value; cnote, its source. A source with no
// value means the field should be blank. Returns null for no correction.
function corrected(c) { return c.c ? c.c : c.cnote ? "(should be blank)" : null; }

function highlightHtml(key, row, id) {
    return fieldHighlights(key, row, id) + regionButtons(key, row, id);
}

// The MAP and PHOTO boxes of the copy not kept as the sheet, each with ⇄ to
// use that copy's MAP or PHOTO on the result page (shown whether or not the
// field highlights are on)
function regionButtons(key, row, id) {
    if (kind(row) !== "front" || !useStraight()) return "";
    const c = choice(key, row);
    const from = id ? byId(row, id) : entriesOf(row).find(e => idOf(e) !== idOf(c.sheet));
    if (!from || idOf(from) === idOf(c.sheet) || (c.also && idOf(c.also) === idOf(from))) return "";
    return [["map", "MAP"], ["photo", "PHOTO"]].map(function ([k, name]) {
        const b = boxesFor(k, from, from)[0];
        const on = idOf(c[k]) === idOf(from);
        return `<div class="sr-reg${on ? " on" : ""}" style="left:${b[0] * 100}%;top:${b[1] * 100}%;width:${(b[2] - b[0]) * 100}%;height:${(b[3] - b[1]) * 100}%">
            <button type="button" class="sr-reg-cut${on ? " on" : ""}" data-reg="${k}" data-from="${esc(idOf(from))}" title="${on ? `Using ${esc(from.set)}'s ${name} on the result page (click to use ${esc(c.sheet.set)}'s)` : `Use ${esc(from.set)}'s ${name} on the result page`}">⇄ ${name}</button></div>`;
    }).join("");
}

function fieldHighlights(key, row, id) {
    if (!highlights || !useStraight() || !data) return "";
    const pf = pageFields(row);
    if (!pf) return "";
    const done = new Set();
    return pf.list.map(function (f) {
        if (f.group) { if (done.has(f.group)) return ""; done.add(f.group); }
        const st = fieldState(key, row, pf.part, f);
        const label = f.group ? "Map data" : f.label;
        const sp = f.group ? null : spellOf(key, row, pf.part, f);
        const mine = sp && id ? sp.on[id] || [] : [];
        // Map data: each map's reading on its own line
        const tip = f.group
            ? "Map data" + fields[pf.part].filter(x => x.group === f.group).map(x => "\n" + x.label + ": " + (cellOf(key, pf.part, x.key).v.trim() || "—") + (corrected(cellOf(key, pf.part, x.key)) ? " → corrected: " + corrected(cellOf(key, pf.part, x.key)) : "")).join("")
            : label + ": " + (st.text || "(nothing read)") + (corrected(cellOf(key, pf.part, f.key)) ? "\nCorrected: " + corrected(cellOf(key, pf.part, f.key)) : "");
        const okButton = st.color && st.color !== "green"
            ? `<span class="sr-hl-ok" title="Looks right" aria-label="Looks right">✓</span>` : "";
        let cutButton = "";
        const spellCut = sp && id && sp.clean.includes(id) && entriesOf(row).some(e => idOf(e) !== id && (sp.on[idOf(e)] || []).some(m => m.kind === "possible") && sp.uses(idOf(e)));
        if (pf.part !== "continuation" && (st.differ || st.color === "orange" || spellCut)) {
            const c = choice(key, row);
            const from = id ? byId(row, id) : entriesOf(row).find(e => idOf(e) !== idOf(c.sheet));
            const fk = f.group ? "group:" + f.group : f.key;
            if (from && idOf(from) !== idOf(c.sheet)) {
                const on = !!c.fields[fk] && idOf(c.fields[fk]) === idOf(from);
                cutButton = `<span class="sr-hl-cut${on ? " on" : ""}" data-from="${esc(idOf(from))}" title="${on ? "Using" : "Use"} ${esc(from.set)}'s ${esc(label)} on the result page${on ? " (click to stop)" : ""}" aria-label="Use this copy's field">⇄</span>`;
            }
        }
        const scanOnly = mine.length && !sp.wrongText;
        const spellCls = mine.length ? (!scanOnly || sp.uses(id) ? " spell" : " spell-off") : "";
        const spellTip = mine.length ? "\nSpelling: " + mine.map(m => m.w + (m.right ? " (" + (m.kind === "possible" ? "possible typo; " : "") + "the other copy: " + m.right + ")" : m.kind === "possible" ? " (possible typo)" : "")).join(", ")
            + (sp.wrongText ? "\nThe text has it: add a correction (or fix the text if it was read wrong)" : sp.uses(id) ? "\nA typo on this copy's scan only: the text is right. Use the other copy's field (⇄) if you like" : "\nA typo on this copy's scan only, and the result doesn't use it: nothing to do") : "";
        const marks = mine.filter(m => m.box).map(m => `<span class="sr-spellword${m.kind === "possible" ? " maybe" : ""}" style="left:${m.box[0] * 100}%;top:${m.box[1] * 100}%;width:${(m.box[2] - m.box[0]) * 100}%;height:${(m.box[3] - m.box[1]) * 100}%" title="${esc(m.w)}"></span>`).join("");
        return f.boxes.map((b, bi) => `<button type="button" class="sr-hl ${st.color || "empty"}${spellCls}" data-part="${pf.part}" data-f="${esc(f.group ? "group:" + f.group : f.key)}"
            style="left:${b[0] * 100}%;top:${b[1] * 100}%;width:${(b[2] - b[0]) * 100}%;height:${(b[3] - b[1]) * 100}%"
            title="${esc(tip + (st.color === "orange" ? " · the copies differ" : st.color === "red" ? " · unsure" : st.color === "green" ? " · reviewed" : "") + spellTip)}">${bi === 0 ? cutButton + okButton : ""}</button>`).join("") + marks;
    }).join("");
}

function refreshHighlights() {
    const s = survey(view.key);
    const row = s.rows[view.r];
    el.querySelectorAll(".sr-hl-wrap:not(.sr-reg-wrap)").forEach(function (w) {
        w.querySelectorAll(".sr-hl, .sr-reg").forEach(x => x.remove());
        w.insertAdjacentHTML("beforeend", highlightHtml(s.key, row, w.dataset.id));
    });
    const layer = el.querySelector(".sr-hl-layer");
    if (layer) { layer.innerHTML = highlightHtml(s.key, row); placeLayer(); }
}

function toggleHighlights() {
    highlights = !highlights;
    closePopup();
    renderHead();
    refreshHighlights();
}

// The overlay's highlight layer sits exactly over the 2-18 page on the canvas
function placeLayer() {
    const layer = el && el.querySelector(".sr-hl-layer");
    const canvas = el && el.querySelector(".sr-ov-canvas");
    if (!layer || !canvas) return;
    if (!layer.innerHTML) layer.innerHTML = highlightHtml(view.key, survey(view.key).rows[view.r]);
    const stage = canvas.parentElement;
    const r = canvas.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    Object.assign(layer.style, { left: (r.left - sr.left + stage.scrollLeft) + "px", top: (r.top - sr.top + stage.scrollTop) + "px", width: r.width + "px", height: r.height + "px" });
}
window.addEventListener("resize", () => placeLayer());

// ---------- Spelling ----------

// A field's spelling (surveyspell.js), with what the window needs:
//   bad: the copies with a mistake; clean: the ones without;
//   on[id]: each copy's mistakes; wrongText: the transcription has a misspelling
//   no copy is known to have right; uses(id): the result shows this copy's field.
// "Not a mistake" or a blank-it correction (a source with no value) settles it; with a
// correction, the correction's own spelling is checked (corr: true).
function spellOf(key, row, part, f) {
    if (!spellingReady() || !data) return null;
    const cell = cellOf(key, part, f.key);
    if ((cell.cnote && !cell.c) || cell.spellok) return null;
    const ids = entriesOf(row).map(idOf);
    if (cell.c) {
        const res = fieldSpelling(cell.c, f.boxes, []);
        if (!res.wrong.length) return null;
        const on = Object.fromEntries(ids.map(id => [id, res.wrong.map(m => ({ w: m.w, box: null, right: null, kind: "transcribed" }))]));
        return { res, on, bad: ids, clean: [], wrongText: true, corr: true, uses: () => true };
    }
    const res = fieldSpelling(cell.v || "", f.boxes, ids);
    const on = res.copies;
    // Text misspellings are on every copy; a copy is clean when OCR finds no typo of its own there
    const bad = ids.filter(id => on[id].length), clean = ids.filter(id => res.read[id] && !on[id].some(m => m.kind === "possible"));
    if (!bad.length && !res.wrong.length) return null;
    const c = part === "continuation" ? null : choice(key, row);
    const usedId = c ? idOf(c.fields[f.key] || c.sheet) : null;
    // A misspelling in the text needs a correction (or the text fixed), whichever copy is used
    const wrongText = res.wrong.length > 0;
    return { res, on, bad, clean, wrongText, uses: id => id === usedId };
}

// Put the spellings a copy has into the field's text (⇄ from that copy, or Fix in the popup)
function fixSpelling(key, row, part, f, fromId) {
    if (!spellingReady() || f.startsWith("group:")) return 0;
    const fl = (fields[part] || []).find(x => x.key === f);
    if (!fl) return 0;
    const cell = cellOf(key, part, f);
    const res = fieldSpelling(cell.v || "", fl.boxes, entriesOf(row).map(idOf));
    let n = 0;
    res.wrong.forEach(function (m) {
        const right = fromId ? (res.rightBy[fromId] || {})[m.w] : res.right[m.w];
        if (!right) return;
        const v = cell.v.replace(new RegExp("\\b" + m.w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b"), right);
        if (v !== cell.v) { cell.v = v; n++; }
    });
    if (n) { markDirty(key, part, f); status(n === 1 ? "The text now has that copy's spelling" : `The text now has that copy's spelling (${n} words)`); }
    return n;
}

function addWord(w) {
    saved.words = Array.from(new Set((saved.words || []).concat([w])));
    setAdded(saved.words);
    save();
}

// The popup's spelling part: the text with its misspellings marked, and what can be done
const SPELL_SOURCE = "Spelling mistake (spell checker)";
function spellHtml(key, row, part, fl) {
    const sp = fl.group ? null : spellOf(key, row, part, fl);
    if (!sp) return "";
    const cell = cellOf(key, part, fl.key);
    const v = (sp.corr ? cell.c : cell.v) || "";
    let marked = "", at = 0;
    sp.res.wrong.forEach(function (m) { marked += esc(v.slice(at, m.i)) + `<mark>${esc(m.w)}</mark>`; at = m.i + m.w.length; });
    marked += esc(v.slice(at));
    const items = [];
    sp.res.wrong.forEach(function (m) {
        const right = sp.res.right[m.w];
        const hintBy = sp.corr ? [] : entriesOf(row).filter(e => ((sp.res.rightBy || {})[idOf(e)] || {})[m.w]).map(e => e.set);
        const words = Array.from(new Set([right].concat(suggest(m.w, 4)).filter(Boolean))).slice(0, 4);
        const where = sp.corr ? " in the correction" : " in the text";
        const note = right && hintBy.length ? ` · OCR may read <b>${esc(right)}</b> on ${esc(hintBy.join(" and "))}: check the scan` : "";
        const choices = words.map(x => `<span class="sr-sp-choice"><b>${esc(x)}</b>
            <button type="button" data-sp="corr" data-w="${esc(m.w)}" data-to="${esc(x)}" title="Keep what the form says, and add a correction with this spelling (source: ${esc(SPELL_SOURCE)})">Correction</button>${sp.corr ? "" : `<button type="button" data-sp="fix" data-w="${esc(m.w)}" data-to="${esc(x)}" title="Change the text itself: for when it was read wrong, or the copy you're keeping has this spelling">Fix text</button>`}</span>`).join("");
        items.push(`<li><b class="sr-sp-bad">${esc(m.w)}</b>${where}${note}<div class="sr-sp-choices">${choices || `<span class="sr-sp-none">No suggestions: type the correction below</span>`}
            <button type="button" data-sp="add" data-w="${esc(m.w)}" title="It's spelled right: don't flag it again anywhere">Add to dictionary</button></div></li>`);
    });
    if (!sp.corr) entriesOf(row).forEach(function (e) {
        (sp.on[idOf(e)] || []).filter(m => m.kind === "possible").forEach(m => items.push(`<li>Possible typo on ${esc(e.set)}'s scan: <b class="sr-sp-bad">${esc(m.w)}</b> for <b>${esc(m.right)}</b>. The text is right, so nothing needs correcting${sp.uses(idOf(e)) && sp.clean.length ? `; the result uses this copy's field, so you could use the other copy's with ⇄` : ": the result doesn't use this copy's field"}</li>`));
    });
    return `<div class="sr-pop-spell"><div class="sr-pop-spelltext">${sp.corr ? "<i>Correction:</i> " : ""}${marked || "&nbsp;"}</div><ul>${items.join("")}</ul>
        <button type="button" data-sp="ok" title="Stop flagging this field">Not a mistake</button></div>`;
}

// ---------- The popup: a field's text ----------

let pop = null;   // { part, keys, anchor }

function openPopup(hl) {
    closePopup();
    const part = hl.dataset.part, f = hl.dataset.f;
    const list = part === "continuation" ? [CONT_FIELD] : f.startsWith("group:") ? fields[part].filter(x => x.group === f.slice(6)) : fields[part].filter(x => x.key === f);
    const key = view.key;
    const row = survey(key).rows[view.r];
    const st = fieldState(key, row, part, list[0].group ? Object.assign({}, list[0], { key: list[0].group }) : list[0]);
    const box = document.createElement("div");
    box.className = "sr-pop";
    box.setAttribute("role", "dialog");
    box.innerHTML = `
        <div class="sr-pop-head"><b>${esc(list[0].group ? "Map data" : list[0].label)}</b>
            ${st.color === "orange" ? `<span class="sr-pop-tag orange">The copies differ here</span>` : ""}
            <button type="button" data-pa="close" title="Close (Esc)" aria-label="Close">✕</button></div>
        ${(function () {
            const tc = ((textCompare[key] || {})[row.label] || {})[list[0].group || list[0].key];
            return tc ? `<div class="sr-pop-was">OCR reads 2-18: “${esc(tc[0])}”<br>OCR reads 2-7: “${esc(tc[1])}”</div>` : "";
        })()}
        ${list.map(function (fl, i) {
            const c = cellOf(key, part, fl.key);
            const long = part === "continuation" || (c.v || "").length > 50 || fl.boxes.length > 1;
            const input = (k, value, ph) => long && k === "v"
                ? `<textarea data-pf="${i}" data-k="${k}" rows="${part === "continuation" ? 16 : 3}" placeholder="${ph}">${esc(value)}</textarea>`
                : `<input type="text" data-pf="${i}" data-k="${k}" value="${esc(value)}" placeholder="${ph}">`;
            return `<div class="sr-pop-field">
                ${list.length > 1 ? `<label class="sr-pop-label">${esc(fl.label)}</label>` : ""}
                ${fl.correctable || c.c || c.cnote ? `<label class="sr-pop-sub">As recorded on the form</label>` : ""}
                ${input("v", c.v, "Nothing written")}
                ${spellHtml(key, row, part, fl)}
                ${c.t !== undefined && c.v !== c.t ? `<div class="sr-pop-was">First read as: ${esc(c.t || "(nothing)")}</div>` : ""}
                ${fl.correctable || c.c || c.cnote ? `<label class="sr-pop-sub">Correction (${fl.correctable ? "what the map really shows" : "what's really right"})</label>${input("c", c.c || "", "Only if the form got it wrong (empty + a source = should be blank)")}
                    <input type="text" data-pf="${i}" data-k="cnote" value="${esc(c.cnote || "")}" placeholder="Source of the correction (a deed, say)">`
                  : `<button type="button" class="sr-pop-addc" data-addc="${i}" title="Keep what the form says, and add what's really right beside it">+ Add a correction</button>`}
                <div class="sr-pop-row">
                    <label><input type="checkbox" data-pf="${i}" data-k="flag"${c.flag === "unsure" ? " checked" : ""}> Not sure</label>
                    <input type="text" data-pf="${i}" data-k="note" value="${esc(c.note || "")}" placeholder="Note">
                </div>
            </div>`;
        }).join("")}
        <div class="sr-pop-acts"><button type="button" data-pa="ok" class="sr-primary" title="Mark it checked as it is (Enter)">✓ Looks right</button><button type="button" data-pa="close">Close</button></div>`;
    el.appendChild(box);
    pop = { part, list, key, box, anchor: hl };
    // Beside the highlight, kept on screen
    const vw = el.ownerDocument.defaultView || window;
    const r = hl.getBoundingClientRect(), W = vw.innerWidth, H = vw.innerHeight;
    const bw = Math.min(part === "continuation" ? 640 : 420, W - 20);
    box.style.width = bw + "px";
    let left = Math.min(Math.max(10, r.left), W - bw - 10);
    let top = r.bottom + 6;
    box.style.left = left + "px"; box.style.top = top + "px";
    const bh = box.getBoundingClientRect().height;
    if (top + bh > H - 10) box.style.top = Math.max(10, r.top - bh - 6) + "px";
    hl.classList.add("open");
    const first = box.querySelector("[data-k=v]");
    if (first) { first.focus(); if (first.select && first.tagName === "INPUT") first.select(); }
}

function closePopup() {
    if (!pop) return false;
    pop.box.remove();
    pop.anchor.classList.remove("open");
    pop = null;
    refreshHighlights();
    return true;
}

function popupInput(t) {
    if (!pop) return;
    const c = cellOf(pop.key, pop.part, pop.list[Number(t.dataset.pf)].key);
    const k = t.dataset.k;
    if (k === "flag") c.flag = t.checked ? "unsure" : "";
    else c[k] = t.value;
    markDirty(pop.key, pop.part, pop.list[Number(t.dataset.pf)].key);
}

function popupClick(e) {
    const sp = e.target.closest("[data-sp]");
    if (sp) {
        const fl = sp.closest(".sr-pop-field");
        const i = Number(fl.querySelector("[data-pf]").dataset.pf);
        const k = pop.list[i].key, cell = cellOf(pop.key, pop.part, k);
        const swap = (text, w, to) => text.replace(new RegExp("\\b" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b"), to);
        if (sp.dataset.sp === "fix") {
            cell.v = swap(cell.v, sp.dataset.w, sp.dataset.to);
            markDirty(pop.key, pop.part, k);
        }
        else if (sp.dataset.sp === "corr") {
            // The correction: the text so far (an existing correction, else the form's), with this word respelled
            cell.c = swap(cell.c || cell.v, sp.dataset.w, sp.dataset.to);
            if (!cell.cnote) cell.cnote = SPELL_SOURCE;
            markDirty(pop.key, pop.part, k);
        }
        else if (sp.dataset.sp === "add") addWord(sp.dataset.w);
        else if (sp.dataset.sp === "ok") { cell.spellok = true; markDirty(pop.key, pop.part, k); closePopup(); return; }
        const anchor = pop.anchor;
        closePopup();
        const again = el.querySelector(`.sr-hl[data-part="${anchor.dataset.part}"][data-f="${CSS.escape(anchor.dataset.f)}"]`);
        if (again) openPopup(again);
        return;
    }
    const addc = e.target.closest("[data-addc]");
    if (addc) {
        const i = addc.dataset.addc;
        const field = addc.closest(".sr-pop-field");
        const v = field.querySelector('[data-k="v"]');
        v.insertAdjacentHTML("beforebegin", `<label class="sr-pop-sub">As recorded on the form</label>`);
        addc.outerHTML = `<label class="sr-pop-sub">Correction (what's really right)</label><input type="text" data-pf="${i}" data-k="c" value="" placeholder="Only if the form got it wrong (empty + a source = should be blank)">
            <input type="text" data-pf="${i}" data-k="cnote" value="" placeholder="Source of the correction (a deed, say)">`;
        field.querySelector('[data-k="c"]').focus();
        return;
    }
    const act = e.target.closest("[data-pa]")?.dataset.pa;
    if (act === "close") closePopup();
    if (act === "ok") {
        pop.list.forEach(fl => { const c = cellOf(pop.key, pop.part, fl.key); c.ok = true; if (c.flag === "unsure") c.flag = ""; dirty.add(pop.key + "|" + pop.part + "|" + fl.key); });
        saveData();
        closePopup();
    }
}

function onEnter(e) {
    if (!pop || e.key !== "Enter" || e.shiftKey) return;
    const t = e.target;
    if (t.tagName === "INPUT" && t.type === "text" && t.closest(".sr-pop")) { e.preventDefault(); closePopup(); }
}
function onDownOutside(e) {
    if (pop && e.target.closest && !e.target.closest(".sr-pop") && !e.target.closest(".sr-hl")) closePopup();
}
document.addEventListener("keydown", onEnter);
document.addEventListener("mousedown", onDownOutside, true);

// The ✓ on a highlight: "Looks right" without opening it
function looksRight(hl) {
    const part = hl.dataset.part, f = hl.dataset.f;
    const list = part === "continuation" ? [CONT_FIELD] : f.startsWith("group:") ? fields[part].filter(x => x.group === f.slice(6)) : fields[part].filter(x => x.key === f);
    list.forEach(function (fl) {
        const c = cellOf(view.key, part, fl.key);
        c.ok = true;
        if (c.flag === "unsure") c.flag = "";
        dirty.add(view.key + "|" + part + "|" + fl.key);
    });
    saveData();
    closePopup();
    refreshHighlights();
}
