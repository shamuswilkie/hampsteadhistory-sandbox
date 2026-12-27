// The editor's "House survey review" window: the 1981–83 house survey scans,
// the 2-18 set beside the 2-7 set, one survey at a time, to choose which
// pages make up each house's own PDF.
//
// Opened from the editor panel's "House survey…" button. "Straightened" (on
// by default, if TEMP-HouseInventory/straight is there) shows the squared-up
// copies Claude made of every page (lined up to one reference copy of each
// form page); off shows the scans as they are. Needs the website
// folder (chosen in the editor): it reads the scans straight from
// TEMP-HouseInventory/2-18 and /2-7 there (drawn with pdf.js), and what's on
// each survey's pages from TEMP-HouseInventory/review-index.json (made by
// Claude from the scan index: each survey's pages, sorted into front page,
// second page, continuation sheets and other pages, with a first guess at
// which to keep).
//
// For each page: Include (in that house's PDF) or not, and turned a quarter
// at a time if it's sideways. Where both sets' copies of a page are kept,
// which comes first. Then "Reviewed", and notes. Every change is saved at
// once to TEMP-HouseInventory/review.json (and kept in this browser too, in
// case the folder can't be written): its "pages" list, in order, is what each
// house's PDF is made from.
//
// "Compare big" shows a row's two copies large, side by side; "Overlay" lays
// one over the other, lined up (see the big view's notes below).
//
// Keys: ← → the previous or next survey, B blinks the overlay, Esc closes
// (or the big view).
// Editor only, not published.

const FOLDER = "TEMP-HouseInventory";
const INDEX_FILE = "review-index.json";
const SAVE_FILE = "review.json";
const BACKUP_KEY = "hampsteadHistory.edit.surveyReview";
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/";
const SETS = ["2-18", "2-7"];
const THUMB_SCALE = 0.6, BIG_SCALE = 2.4;

let api = null;          // From edit.js: websiteFolder()
let index = null;        // review-index.json
let saved = null;        // review.json: { version, updated, surveys: { key: { reviewed, notes, choices, first, pages } } }
let el = null;
let view = { show: "all", q: "", key: null, straight: true };
let hasStraight = false;     // TEMP-HouseInventory/straight is there
let pdfjs = null;
const docs = new Map();      // "set/file" → pdf.js document (promise)
const images = new Map();    // "set/file/page/rot/scale" → object URL (promise)
let saveTimer = null;
let big = null;              // The big view's row, while open

function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function setupSurveyReview(theApi) {
    api = theApi;
}

// ---------- Files ----------

async function folder() {
    const top = api.websiteFolder();
    if (!top) throw new Error("Choose your website folder first (Folder… in the editor panel): the survey scans are read from its TEMP-HouseInventory folder.");
    try { return await top.getDirectoryHandle(FOLDER); }
    catch (err) { throw new Error(`There's no ${FOLDER} folder in your website folder.`); }
}

async function readJson(name) {
    const dir = await folder();
    try { return JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text()); }
    catch (err) { return null; }
}

async function load() {
    if (index) return;
    index = await readJson(INDEX_FILE);
    if (!index) throw new Error(`${FOLDER}/${INDEX_FILE} is missing: ask Claude to put it there.`);
    saved = await readJson(SAVE_FILE);
    try { await (await folder()).getDirectoryHandle("straight"); hasStraight = true; } catch (err) { hasStraight = false; }
    let backup = null;
    try { backup = JSON.parse(localStorage.getItem(BACKUP_KEY)); } catch (err) { /* None */ }
    // The browser's copy is newer (the folder couldn't be written last time): use it
    if (backup && (!saved || (backup.updated || "") > (saved.updated || ""))) saved = backup;
    if (!saved) saved = { version: 1, updated: "", surveys: {} };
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

function docFor(set, file) {
    const straight = useStraight();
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

function pageImage(entry, rot, scale) {
    const key = [useStraight() ? "s" : "o", entry.set, entry.file, entry.page, rot, scale].join("/");
    if (!images.has(key)) images.set(key, (async function () {
        const doc = await docFor(entry.set, entry.file);
        const page = await doc.getPage(entry.page);
        const viewport = page.getViewport({ scale: scale, rotation: (page.rotate + rot) % 360 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvasContext: canvas.getContext("2d"), viewport: viewport }).promise;
        const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.85));
        return URL.createObjectURL(blob);
    })());
    return images.get(key);
}

// ---------- Choices ----------

function idOf(e) { return e.set + "|" + e.file + "|" + e.page; }

function survey(key) { return index.surveys.find(s => s.key === key); }

function state(key) {
    if (!saved.surveys[key]) saved.surveys[key] = { reviewed: false, notes: "", choices: {}, first: {} };
    return saved.surveys[key];
}

function included(key, e) {
    const c = (saved.surveys[key] || {}).choices || {};
    return idOf(e) in c && "include" in c[idOf(e)] ? c[idOf(e)].include : e.include;
}
function rotation(key, e) {
    const c = ((saved.surveys[key] || {}).choices || {})[idOf(e)];
    return c && c.rot != null ? c.rot : 0;
}
function firstOf(key, row) {
    return ((saved.surveys[key] || {}).first || {})[row.label] || row.first || "2-18";
}

// The house's PDF: the kept pages, row by row, the "first" set's first
function pagesFor(key) {
    const s = survey(key);
    const out = [];
    s.rows.forEach(function (row) {
        const first = firstOf(key, row);
        const order = first === "2-7" ? ["2-7", "2-18"] : ["2-18", "2-7"];
        order.forEach(function (set) {
            (row.cells[set] || []).forEach(function (e) {
                if (included(key, e)) out.push({ set: e.set, file: e.file, page: e.page, rot: (e.rot + rotation(key, e)) % 360, turn: rotation(key, e), label: row.label });
            });
        });
    });
    return out;
}

function changed(key) {
    state(key).pages = pagesFor(key);
    save();
}

// ---------- The window ----------

export async function openSurveyReview() {
    try { await load(); }
    catch (err) { alert(err.message); return; }
    if (!el) build();
    const sw = el.querySelector('[data-sr="straight"]');
    sw.disabled = !hasStraight;
    sw.checked = useStraight();
    sw.parentElement.title = hasStraight ? sw.parentElement.title : "No straightened copies yet (TEMP-HouseInventory/straight)";
    el.hidden = false;
    if (!view.key) view.key = (index.surveys.find(s => !(saved.surveys[s.key] || {}).reviewed) || index.surveys[0]).key;
    renderList();
    renderSurvey();
}

function close() {
    if (big) { closeBig(); return; }
    el.hidden = true;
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
                <option value="todo">Not reviewed yet</option>
                <option value="done">Reviewed</option>
                <option value="notes">With notes</option>
            </select></label>
            <label class="cat-search"><span class="cat-sr">Search</span><input type="search" data-sr="q" placeholder="Number, name or address…"></label>
            <label class="sr-straight" title="Show the pages squared up and centered (straight/), or as they were scanned"><input type="checkbox" data-sr="straight" checked> Straightened</label>
            <span class="cat-count"></span>
            <span class="sr-status" role="status" aria-live="polite"></span>
            <button type="button" data-sr="close" class="cat-close" title="Close (Esc)" aria-label="Close">✕</button>
        </div>
        <div class="cat-body">
            <div class="sr-list"></div>
            <div class="sr-main"></div>
        </div>
        <div class="sr-big" hidden></div>`;
    document.body.appendChild(el);
    el.addEventListener("click", onClick);
    el.addEventListener("input", onInput);
    el.addEventListener("change", onChange);
    document.addEventListener("keydown", function (e) {
        if (!el || el.hidden) return;
        if (e.key === "Escape") { close(); e.stopPropagation(); e.preventDefault(); return; }
        if (e.target.closest && e.target.closest("input:not([type=range]):not([type=checkbox]), textarea, select")) return;
        if ((e.key === "b" || e.key === "B") && big && big.mode === "overlay") { blink(); e.preventDefault(); return; }
        if (e.key === "ArrowRight") { move(1); e.preventDefault(); }
        if (e.key === "ArrowLeft") { move(-1); e.preventDefault(); }
    }, true);
}

function listed() {
    const q = view.q.trim().toLowerCase();
    return index.surveys.filter(function (s) {
        const st = saved.surveys[s.key] || {};
        if (view.show === "todo" && st.reviewed) return false;
        if (view.show === "done" && !st.reviewed) return false;
        if (view.show === "notes" && !(st.notes || "").trim()) return false;
        if (q && !("#" + s.key + " " + s.key + " " + s.name + " " + s.address).toLowerCase().includes(q)) return false;
        return true;
    });
}

function renderList() {
    const list = listed();
    const done = index.surveys.filter(s => (saved.surveys[s.key] || {}).reviewed).length;
    el.querySelector(".cat-count").textContent = `${done} of ${index.surveys.length} reviewed` + (list.length < index.surveys.length ? ` · ${list.length} shown` : "");
    el.querySelector(".sr-list").innerHTML = list.map(function (s) {
        const st = saved.surveys[s.key] || {};
        return `<button type="button" class="sr-item${s.key === view.key ? " current" : ""}" data-key="${esc(s.key)}">` +
            `<span class="sr-mark">${st.reviewed ? "✓" : ""}</span><b>#${esc(s.key)}</b> ${esc(s.name || "(no name)")}` +
            `<span class="sr-addr">${esc(s.address)}</span>${(st.notes || "").trim() ? `<span class="sr-note-mark" title="Has notes">✎</span>` : ""}</button>`;
    }).join("") || `<p class="sr-none">Nothing matches.</p>`;
    const cur = el.querySelector(".sr-item.current");
    if (cur) cur.scrollIntoView({ block: "nearest" });
}

function renderSurvey() {
    const s = survey(view.key);
    const st = saved.surveys[s.key] || {};
    const pages = pagesFor(s.key);
    const main = el.querySelector(".sr-main");
    main.innerHTML = `
        <div class="sr-head">
            <button type="button" data-sr="prev" title="Previous survey (←)">◀</button>
            <div class="sr-title"><b>#${esc(s.key)} ${esc(s.name || "(no name)")}</b><span>${esc(s.address)}</span></div>
            <button type="button" data-sr="next" title="Next survey (→)">▶</button>
            <label class="sr-reviewed"><input type="checkbox" data-sr="reviewed"${st.reviewed ? " checked" : ""}> Reviewed</label>
            <button type="button" data-sr="donenext" class="sr-primary" title="Mark reviewed and go to the next one not reviewed">Reviewed, next ▶</button>
        </div>
        ${s.hints.length ? `<div class="sr-hints">${s.hints.map(h => `<span>${esc(h)}</span>`).join("")}</div>` : ""}
        <div class="sr-rows">
            <div class="sr-colhead"><span></span>${SETS.map(set => `<b>${set}</b>`).join("")}</div>
            ${s.rows.map((row, r) => rowHtml(s, row, r)).join("")}
        </div>
        <div class="sr-out">
            <b>This house's PDF: ${pages.length} page${pages.length === 1 ? "" : "s"}</b>
            <div class="sr-strip">${pages.map((p, i) => `<figure><img data-thumb="${esc([p.set, p.file, p.page, useStraight() ? p.turn : p.rot].join("|"))}" alt=""><figcaption>${i + 1}. ${esc(p.label)} (${p.set})</figcaption></figure>`).join("") || "<span>No pages kept.</span>"}</div>
        </div>
        <label class="sr-notes">Notes<textarea data-sr="notes" rows="3" placeholder="Anything to remember about this survey or its pages">${esc(st.notes || "")}</textarea></label>`;
    fillImages(main);
    prefetch(1);
}

function rowHtml(s, row, r) {
    const both = SETS.every(set => (row.cells[set] || []).some(e => included(s.key, e)));
    const first = firstOf(s.key, row);
    return `<div class="sr-row" data-row="${r}">
        <div class="sr-rowhead"><b>${esc(row.label)}</b>
            ${both ? `<div class="sr-first">First in the PDF:
                <label><input type="radio" name="first${r}" data-first="2-18"${first !== "2-7" ? " checked" : ""}> 2-18</label>
                <label><input type="radio" name="first${r}" data-first="2-7"${first === "2-7" ? " checked" : ""}> 2-7</label></div>` : ""}
            <button type="button" data-sr="big" title="See this row's pages big, side by side">Compare big</button>
            ${SETS.every(set => (row.cells[set] || []).length) ? `<button type="button" data-sr="overlay" title="One copy over the other, lined up, to spot the differences">Overlay</button>` : ""}
        </div>
        ${SETS.map(set => `<div class="sr-cell">${(row.cells[set] || []).map((e, i) => cardHtml(s, e, r, set, i)).join("") || `<span class="sr-missing">No page</span>`}</div>`).join("")}
    </div>`;
}

function cardHtml(s, e, r, set, i) {
    const inc = included(s.key, e);
    const rot = (baseRot(e) + rotation(s.key, e)) % 360;
    return `<div class="sr-card${inc ? " on" : ""}" data-r="${r}" data-set="${set}" data-i="${i}">
        <img data-thumb="${esc([e.set, e.file, e.page, rot].join("|"))}" alt="${esc(set + " page")}" data-sr="big" title="See it big">
        <div class="sr-card-bar">
            <label><input type="checkbox" data-sr="include"${inc ? " checked" : ""}> Include</label>
            <button type="button" data-sr="rotl" title="Turn left">⟲</button>
            <button type="button" data-sr="rotr" title="Turn right">⟳</button>
        </div>
        <div class="sr-file">${esc(e.file)} p.${e.page}${e.rescan ? " (rescan)" : ""}</div>
    </div>`;
}

function fillImages(root) {
    root.querySelectorAll("img[data-thumb]").forEach(function (img) {
        const [set, file, page, rot] = img.dataset.thumb.split("|");
        img.classList.add("loading");
        pageImage({ set: set, file: file, page: Number(page) }, Number(rot), THUMB_SCALE)
            .then(url => { img.src = url; img.classList.remove("loading"); })
            .catch(err => { img.alt = "Couldn't draw this page: " + err.message; img.classList.remove("loading"); img.classList.add("failed"); });
    });
}

// Draw the next survey's pages ahead of time
function prefetch(step) {
    const list = listed();
    const i = list.findIndex(s => s.key === view.key);
    const next = list[i + step];
    if (!next) return;
    next.rows.forEach(row => SETS.forEach(set => (row.cells[set] || []).forEach(function (e) {
        pageImage(e, (baseRot(e) + rotation(next.key, e)) % 360, THUMB_SCALE).catch(() => {});
    })));
}

function move(step) {
    if (big) return;
    const list = listed();
    const i = list.findIndex(s => s.key === view.key);
    const next = list[i + step];
    if (!next) return;
    view.key = next.key;
    renderList();
    renderSurvey();
    el.querySelector(".sr-main").scrollTop = 0;
}

function entryAt(card) {
    const s = survey(view.key);
    return s.rows[Number(card.dataset.r)].cells[card.dataset.set][Number(card.dataset.i)];
}

function onClick(e) {
    const item = e.target.closest(".sr-item");
    if (item) { view.key = item.dataset.key; renderList(); renderSurvey(); el.querySelector(".sr-main").scrollTop = 0; return; }
    const ovAct = e.target.closest("button[data-ov]")?.dataset.ov;
    if (ovAct === "swap") { ov.top = ov.top === "2-7" ? "2-18" : "2-7"; blink(true); return; }
    if (ovAct === "blink") { blink(!!ov.blink); return; }
    if (ovAct === "reset" && big && big.ov) { big.ov.adj = { dx: 0, dy: 0, rot: 0, scale: 1 }; setAdjustInputs(); drawOverlay(); saveAdjust(); return; }
    const act = e.target.closest("[data-sr]")?.dataset.sr;
    if (!act) return;
    if (act === "close") close();
    if (act === "prev") move(-1);
    if (act === "next") move(1);
    if (act === "donenext") {
        state(view.key).reviewed = true;
        changed(view.key);
        const list = index.surveys;
        const i = list.findIndex(s => s.key === view.key);
        const next = list.slice(i + 1).find(s => !(saved.surveys[s.key] || {}).reviewed) || list.find(s => !(saved.surveys[s.key] || {}).reviewed);
        if (next) view.key = next.key;
        renderList();
        renderSurvey();
        el.querySelector(".sr-main").scrollTop = 0;
    }
    if (act === "rotl" || act === "rotr") {
        const card = e.target.closest(".sr-card");
        const entry = entryAt(card);
        const c = state(view.key).choices[idOf(entry)] = Object.assign({}, state(view.key).choices[idOf(entry)]);
        c.rot = ((c.rot || 0) + (act === "rotr" ? 90 : 270)) % 360;
        changed(view.key);
        renderSurvey();
    }
    if (act === "big" || act === "overlay") {
        const row = e.target.closest(".sr-row");
        openBig(Number(row.dataset.row), act === "overlay" ? "overlay" : "side");
    }
    if (act === "bigclose") closeBig();
    if (act === "mode") openBig(big.r, e.target.closest("[data-mode]").dataset.mode);
    if (act === "zoom") {
        if (big && big.mode === "overlay") { ov.zoom = { fit: "full", full: "double", double: "fit" }[ov.zoom]; drawOverlay(); }
        else el.querySelector(".sr-big").classList.toggle("zoomed");
    }
}

function onInput(e) {
    const t = e.target;
    if (t.dataset.ov && t.dataset.ov !== "pick") { overlayInput(t); return; }
    if (t.dataset.sr === "q") { view.q = t.value; renderList(); }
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
    if (t.dataset.ov === "pick" && big) { startOverlay(survey(view.key), survey(view.key).rows[big.r]); return; }
    if (t.dataset.ov) return;
    if (t.dataset.sr === "show") { view.show = t.value; renderList(); }
    if (t.dataset.sr === "straight") {
        view.straight = t.checked;
        renderSurvey();
        if (big) openBig(big.r, big.mode);
    }
    if (t.dataset.sr === "reviewed") { state(view.key).reviewed = t.checked; changed(view.key); renderList(); }
    if (t.dataset.sr === "include") {
        const entry = entryAt(t.closest(".sr-card"));
        const c = state(view.key).choices[idOf(entry)] = Object.assign({}, state(view.key).choices[idOf(entry)]);
        c.include = t.checked;
        changed(view.key);
        renderSurvey();
    }
    if (t.dataset.first) {
        const row = survey(view.key).rows[Number(t.closest(".sr-row").dataset.row)];
        state(view.key).first[row.label] = t.dataset.first;
        changed(view.key);
        renderSurvey();
    }
}

// ---------- Big view: a row's pages side by side, or one over the other ----------
//
// Overlay: the 2-7 copy laid over the 2-18 copy (or the other way, Swap),
// lined up by the alignment worked out ahead of time (review-index.json's
// row.align: m maps a point on the 2-18 page to the same point on the 2-7
// page, both at the 2-18 page's size, the shift in page widths). On top of
// that, drag to move the 2-7 copy, and the Turn and Size sliders, for a page
// the automatic match got wrong; those adjustments are saved too (align in
// review.json) but don't change the PDFs.
//   Opacity: how solid the top copy is
//   Clear white: blend so the paper drops out and only the ink shows
//   Red top / Blue bottom: tint a copy's ink, so ink in both prints dark and
//     each copy's own marks show in its color
//   Blink (B): flip between the two copies

let ov = null;   // The overlay's settings, kept while the window is open

function pairKey(a, b) { return idOf(a) + "~" + idOf(b); }

function openBig(r, mode) {
    const s = survey(view.key);
    const row = s.rows[r];
    const canOverlay = SETS.every(set => (row.cells[set] || []).length);
    if (mode === "overlay" && !canOverlay) mode = "side";
    big = { r: r, mode: mode || "side" };
    const b = el.querySelector(".sr-big");
    b.hidden = false;
    b.classList.remove("zoomed");
    const modes = canOverlay ? `<div class="sr-modes" role="group" aria-label="View">
            <button type="button" data-sr="mode" data-mode="side" class="${big.mode === "side" ? "on" : ""}">Side by side</button>
            <button type="button" data-sr="mode" data-mode="overlay" class="${big.mode === "overlay" ? "on" : ""}">Overlay</button></div>` : "";
    b.innerHTML = `
        <div class="sr-big-bar">
            <b>#${esc(s.key)} ${esc(s.name)}: ${esc(row.label)}</b>
            ${modes}
            <button type="button" data-sr="zoom" title="Fit / full size">Fit ⇄ Full size</button>
            <button type="button" data-sr="bigclose" title="Close (Esc)">✕</button>
        </div>
        ${big.mode === "overlay" ? overlayHtml(s, row) : `<div class="sr-big-pages">${SETS.map(set => `<div class="sr-big-col"><b>${set}</b>${(row.cells[set] || []).map(e => {
            const rot = (baseRot(e) + rotation(s.key, e)) % 360;
            return `<img data-big="${esc([e.set, e.file, e.page, rot].join("|"))}" alt="${esc(set)}">`;
        }).join("") || `<span class="sr-missing">No page</span>`}</div>`).join("")}</div>`}`;
    if (big.mode === "overlay") { startOverlay(s, row); return; }
    b.querySelectorAll("img[data-big]").forEach(function (img) {
        const [set, file, page, rot] = img.dataset.big.split("|");
        img.classList.add("loading");
        pageImage({ set: set, file: file, page: Number(page) }, Number(rot), BIG_SCALE)
            .then(url => { img.src = url; img.classList.remove("loading"); })
            .catch(err => { img.alt = "Couldn't draw this page: " + err.message; });
    });
}

function overlayHtml(s, row) {
    if (!ov) ov = { top: "2-7", opacity: 70, clear: true, redTop: true, blueBottom: false, zoom: "fit", blink: null };
    ov.blink = null;
    const pick = set => (row.cells[set] || []).length > 1 ? `<label>${set} <select data-ov="pick" data-set="${set}">${row.cells[set].map((e, i) => `<option value="${i}">${esc(e.file)} p.${e.page}</option>`).join("")}</select></label>` : "";
    return `<div class="sr-ov-bar">
            <button type="button" data-ov="swap" title="Put the other copy on top">Swap</button>
            <span class="sr-ov-top"></span>
            <label class="sr-ov-slider">Opacity <input type="range" min="0" max="100" value="${ov.opacity}" data-ov="opacity"></label>
            <label><input type="checkbox" data-ov="clear"${ov.clear ? " checked" : ""}> Clear white</label>
            <label><input type="checkbox" data-ov="redTop"${ov.redTop ? " checked" : ""}> Red top</label>
            <label><input type="checkbox" data-ov="blueBottom"${ov.blueBottom ? " checked" : ""}> Blue bottom</label>
            <button type="button" data-ov="blink" title="Flip between the two copies (B)">Blink (B)</button>
            ${pick("2-18")}${pick("2-7")}
        </div>
        <div class="sr-ov-bar sr-ov-adjust">
            <span title="Drag the picture to move the 2-7 copy">Line up the 2-7 copy: drag it, or</span>
            <label class="sr-ov-slider">Turn <input type="range" min="-300" max="300" value="0" data-ov="rot"> <output data-ov-out="rot">0°</output></label>
            <label class="sr-ov-slider">Size <input type="range" min="-500" max="500" value="0" data-ov="scale"> <output data-ov-out="scale">100%</output></label>
            <button type="button" data-ov="reset" title="Back to the automatic alignment">Reset to automatic</button>
            <span class="sr-ov-note"></span>
        </div>
        <div class="sr-ov-stage"><canvas class="sr-ov-canvas"></canvas><div class="sr-ov-loading">Drawing the pages…</div></div>`;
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

async function startOverlay(s, row) {
    const b = el.querySelector(".sr-big");
    const pickOf = set => Number((b.querySelector(`[data-ov="pick"][data-set="${set}"]`) || {}).value || 0);
    const ea = row.cells["2-18"][pickOf("2-18")], eb = row.cells["2-7"][pickOf("2-7")];
    const token = big.token = {};
    try {
        // Drawn without the turns chosen for the PDF: the alignment is for the pages as they come
        const [ia, ib] = await Promise.all([pageImage(ea, baseRot(ea), BIG_SCALE), pageImage(eb, baseRot(eb), BIG_SCALE)].map(p => p.then(loadImg)));
        if (big?.token !== token) return;
        // Straightened copies are both lined up to the same reference form already
        const key = (useStraight() ? "s:" : "") + pairKey(ea, eb);
        const auto = useStraight() ? { m: [1, 0, 0, 0, 1, 0], cc: null } : (row.align || {})[pairKey(ea, eb)];
        const adj = Object.assign({ dx: 0, dy: 0, rot: 0, scale: 1 }, ((state(s.key).align || {})[key]) || {});
        big.ov = { s, row, ea, eb, ia, ib, key, auto: auto && auto.m ? auto.m : null, adj };
        b.querySelector(".sr-ov-loading").remove();
        b.querySelector(".sr-ov-note").textContent = useStraight() ? "Both straightened to the reference form" : auto && auto.m ? `Automatic match: ${Math.round(auto.cc * 100)}%` : "No automatic match: line it up by hand";
        setAdjustInputs();
        drawOverlay();
        hookDrag(b.querySelector(".sr-ov-canvas"));
    } catch (err) {
        const l = b.querySelector(".sr-ov-loading");
        if (l) l.textContent = "Couldn't draw the pages: " + err.message;
    }
}

function setAdjustInputs() {
    const b = el.querySelector(".sr-big"), a = big.ov.adj;
    b.querySelector('[data-ov="rot"]').value = Math.round(a.rot * 100);
    b.querySelector('[data-ov="scale"]').value = Math.round((a.scale - 1) * 10000);
    b.querySelector('[data-ov-out="rot"]').textContent = a.rot.toFixed(2) + "°";
    b.querySelector('[data-ov-out="scale"]').textContent = (a.scale * 100).toFixed(2) + "%";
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
    const o = big && big.ov;
    if (!o) return;
    const canvas = el.querySelector(".sr-ov-canvas");
    const W = o.ia.naturalWidth, H = o.ia.naturalHeight;
    if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
    const g = canvas.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, W, H);
    const tb = bTransform(o, W, H);
    const layer = (set, color) => ({ img: tinted(set === "2-18" ? o.ia : o.ib, color), tf: set === "2-18" ? new DOMMatrix() : tb, set });
    const topSet = ov.top, bottomSet = topSet === "2-7" ? "2-18" : "2-7";
    const bottom = layer(bottomSet, ov.blueBottom ? "blue" : "");
    const top = layer(topSet, ov.redTop ? "red" : "");
    const draw = function (l, alpha, op) {
        g.setTransform(l.tf);
        g.globalAlpha = alpha;
        g.globalCompositeOperation = op;
        g.drawImage(l.img, 0, 0);
    };
    if (ov.blink) {   // Just one copy
        draw(ov.blink === "top" ? top : bottom, 1, "source-over");
    } else {
        draw(bottom, 1, "source-over");
        draw(top, ov.opacity / 100, ov.clear ? "multiply" : "source-over");
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    const label = el.querySelector(".sr-ov-top");
    if (label) label.textContent = ov.blink ? `Showing ${ov.blink === "top" ? topSet : bottomSet} only` : `${topSet} on top of ${bottomSet}`;
    canvas.className = "sr-ov-canvas zoom-" + ov.zoom;
}

function saveAdjust() {
    const o = big.ov;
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
        if (!big || !big.ov) return;
        start = { x: e.clientX, y: e.clientY, dx: big.ov.adj.dx, dy: big.ov.adj.dy };
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* Fine */ }
        e.preventDefault();
    });
    canvas.addEventListener("pointermove", function (e) {
        if (!start || !big || !big.ov) return;
        const k = canvas.width / canvas.getBoundingClientRect().width;   // Screen pixels to page pixels
        big.ov.adj.dx = start.dx + (e.clientX - start.x) * k / canvas.width;
        big.ov.adj.dy = start.dy + (e.clientY - start.y) * k / canvas.width;
        requestAnimationFrame(drawOverlay);
    });
    const end = function () { if (start) { start = null; saveAdjust(); } };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
}

function overlayInput(t) {
    const o = big && big.ov;
    const k = t.dataset.ov;
    if (k === "opacity") { ov.opacity = Number(t.value); blink(true); }
    if (k === "clear" || k === "redTop" || k === "blueBottom") { ov[k] = t.checked; blink(true); }
    if (!o) return;
    if (k === "rot") { o.adj.rot = Number(t.value) / 100; setAdjustInputs(); drawOverlay(); saveAdjust(); }
    if (k === "scale") { o.adj.scale = 1 + Number(t.value) / 10000; setAdjustInputs(); drawOverlay(); saveAdjust(); }
}

// B flips between the two copies (starting with the top one); the Blink
// button starts and stops it; changing anything else goes back to the overlay
function blink(stop) {
    if (!big || big.mode !== "overlay") return;
    ov.blink = stop ? null : ov.blink === "top" ? "bottom" : "top";
    const button = el.querySelector('button[data-ov="blink"]');
    if (button) button.textContent = ov.blink ? "Stop blinking" : "Blink (B)";
    drawOverlay();
}

function closeBig() {
    big = null;
    const b = el.querySelector(".sr-big");
    b.hidden = true;
    b.innerHTML = "";
}
