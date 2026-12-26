// The editor's "House survey review" window: the 1981–83 house survey scans,
// the 2-18 set beside the 2-7 set, one survey at a time, to choose which
// pages make up each house's own PDF.
//
// Opened from the editor panel's "House survey…" button. Needs the website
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
// Keys: ← → the previous or next survey, Esc closes (or the big view).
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
let view = { show: "all", q: "", key: null };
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

function docFor(set, file) {
    const key = set + "/" + file;
    if (!docs.has(key)) docs.set(key, (async function () {
        const lib = await loadPdfjs();
        const dir = await (await folder()).getDirectoryHandle(set);
        const data = await (await (await dir.getFileHandle(file)).getFile()).arrayBuffer();
        return lib.getDocument({ data: data }).promise;
    })());
    return docs.get(key);
}

function pageImage(entry, rot, scale) {
    const key = [entry.set, entry.file, entry.page, rot, scale].join("/");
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
                if (included(key, e)) out.push({ set: e.set, file: e.file, page: e.page, rot: (e.rot + rotation(key, e)) % 360, label: row.label });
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
        if (e.target.closest("input, textarea, select")) return;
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
            <div class="sr-strip">${pages.map((p, i) => `<figure><img data-thumb="${esc([p.set, p.file, p.page, p.rot].join("|"))}" alt=""><figcaption>${i + 1}. ${esc(p.label)} (${p.set})</figcaption></figure>`).join("") || "<span>No pages kept.</span>"}</div>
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
        </div>
        ${SETS.map(set => `<div class="sr-cell">${(row.cells[set] || []).map((e, i) => cardHtml(s, e, r, set, i)).join("") || `<span class="sr-missing">No page</span>`}</div>`).join("")}
    </div>`;
}

function cardHtml(s, e, r, set, i) {
    const inc = included(s.key, e);
    const rot = (e.rot + rotation(s.key, e)) % 360;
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
        pageImage(e, (e.rot + rotation(next.key, e)) % 360, THUMB_SCALE).catch(() => {});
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
    if (act === "big") {
        const row = e.target.closest(".sr-row");
        openBig(Number(row.dataset.row));
    }
    if (act === "bigclose") closeBig();
    if (act === "zoom") {
        const b = el.querySelector(".sr-big");
        b.classList.toggle("zoomed");
    }
}

function onInput(e) {
    const t = e.target;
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
    if (t.dataset.sr === "show") { view.show = t.value; renderList(); }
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

// ---------- Big view: a row's pages side by side ----------

function openBig(r) {
    const s = survey(view.key);
    const row = s.rows[r];
    big = { r: r };
    const b = el.querySelector(".sr-big");
    b.hidden = false;
    b.classList.remove("zoomed");
    b.innerHTML = `
        <div class="sr-big-bar">
            <b>#${esc(s.key)} ${esc(s.name)}: ${esc(row.label)}</b>
            <button type="button" data-sr="zoom" title="Fit / full size">Fit ⇄ Full size</button>
            <button type="button" data-sr="bigclose" title="Close (Esc)">✕</button>
        </div>
        <div class="sr-big-pages">${SETS.map(set => `<div class="sr-big-col"><b>${set}</b>${(row.cells[set] || []).map(e => {
            const rot = (e.rot + rotation(s.key, e)) % 360;
            return `<img data-big="${esc([e.set, e.file, e.page, rot].join("|"))}" alt="${esc(set)}">`;
        }).join("") || `<span class="sr-missing">No page</span>`}</div>`).join("")}</div>`;
    b.querySelectorAll("img[data-big]").forEach(function (img) {
        const [set, file, page, rot] = img.dataset.big.split("|");
        img.classList.add("loading");
        pageImage({ set: set, file: file, page: Number(page) }, Number(rot), BIG_SCALE)
            .then(url => { img.src = url; img.classList.remove("loading"); })
            .catch(err => { img.alt = "Couldn't draw this page: " + err.message; });
    });
}

function closeBig() {
    big = null;
    const b = el.querySelector(".sr-big");
    b.hidden = true;
    b.innerHTML = "";
}
