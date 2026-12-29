// The editor's "Survey pins…" (edit.js): move the 1980s Survey's pins onto their
// buildings, and place a moved building's old site.
//
// Every survey's pin shows on the map, numbered: orange = to check (its place
// was a guess: see why in the panel), green = placed by hand, blue = on its
// building already. Drag one to move it; with "Snap to buildings" on it lands on
// the centre of the building under it (FEMA's USA Structures footprints, the
// same ones the pins were first put on). A survey with no place yet: choose it
// in the list, then "Place" and click the map. "Looks right" clears a pin's
// check without moving it. "Moved…" gives a building an old site: a faded pin
// to drag where it stood when surveyed (and a name for that place); "Not moved"
// takes it away.
//
// Save writes:
//   app/data/Survey.json (the site's copy, so the map shows it at once; the old
//     file kept in app/data/backups/), and in TEMP-HouseInventory:
//   places/building-pins.json "fixed" (a pin placed by hand: it wins when the
//     site data is made again, tools/make_survey_site.py), and
//   survey-moves.json (old sites).
// Until then the changes are kept in this browser.
// Editor only.

const KEY = "hampsteadHistory.edit.surveyPins";
const FOLDER = "TEMP-HouseInventory";
const FEMA = "https://services2.arcgis.com/FiaPA4ga0iQKduv3/ArcGIS/rest/services/USA_Structures_View/FeatureServer/0/query";
const HOUSE = "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z";

let api = null, map = null;
let survey = null;          // Survey.json
let layer = null;           // The pins
let panel = null;
let open = false;
let edits = {};             // key → { lat, lng, checked, moved: { lat, lng, label } | null (not moved) }
let chosenKey = null;
let placing = false;
let snap = true;
let filter = "check";
const pins = new Map();     // key → { marker, was, line }

const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function loadEdits() {
    try { edits = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (err) { edits = {}; }
}
function storeEdits() {
    try { localStorage.setItem(KEY, JSON.stringify(edits)); } catch (err) { /* Kept for this visit only */ }
}

export function setupSurveyPins(theApi, theMap) {
    api = theApi;
    map = theMap;
    loadEdits();
}

export function surveyPinsUnsaved() {
    return Object.keys(edits).length;
}

// ---------- A survey as it now stands (saved + this browser's changes) ----------

function now(s) {
    const e = edits[s.key] || {};
    const lat = e.lat != null ? e.lat : s.lat, lng = e.lng != null ? e.lng : s.lng;
    let moved = s.moved ? { lat: s.moved.from.lat, lng: s.moved.from.lng, label: s.moved.from.label } : null;
    if (e.moved !== undefined) moved = e.moved;
    const check = e.lat != null || e.checked ? [] : (s.check || []);
    return { lat, lng, moved, check, fixed: e.lat != null || e.checked || s.placed === "fixed", changed: Boolean(edits[s.key]) };
}

function edit(key, change) {
    edits[key] = Object.assign({}, edits[key] || {}, change);
    storeEdits();
    draw(key);
    renderPanel();
}

// ---------- The map ----------

function icon(s, n) {
    const cls = n.check.length ? "sp-check" : n.fixed ? "sp-fixed" : "sp-ok";
    return L.divIcon({
        className: "sp-icon " + cls + (s.key === chosenKey ? " sp-chosen" : "") + (n.changed ? " sp-changed" : ""),
        html: `<div class="sp-pin"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${HOUSE}"/></svg></div><span class="sp-num">${esc(s.key)}</span>`,
        iconSize: [24, 24], iconAnchor: [12, 12]
    });
}
function wasIcon(s) {
    return L.divIcon({
        className: "sp-icon sp-was" + (s.key === chosenKey ? " sp-chosen" : ""),
        html: `<div class="sp-pin"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${HOUSE}"/></svg></div><span class="sp-num">${esc(s.key)} old site</span>`,
        iconSize: [24, 24], iconAnchor: [12, 12]
    });
}

function draw(key) {
    const s = survey.surveys.find(x => x.key === key);
    if (!s) return;
    const n = now(s);
    let p = pins.get(key);
    if (!p) { p = {}; pins.set(key, p); }
    if (n.lat == null) {
        ["marker", "was", "line"].forEach(k => { if (p[k]) { layer.removeLayer(p[k]); p[k] = null; } });
        return;
    }
    if (!p.marker) {
        p.marker = L.marker([n.lat, n.lng], { draggable: true, autoPan: true, icon: icon(s, n), title: `#${s.key} ${s.address}` }).addTo(layer);
        p.marker.on("click", () => choose(key));
        p.marker.on("dragstart", () => choose(key, true));
        p.marker.on("dragend", e => dropped(key, e.target.getLatLng(), false));
    } else {
        p.marker.setLatLng([n.lat, n.lng]);
        p.marker.setIcon(icon(s, n));
    }
    if (n.moved) {
        if (!p.was) {
            p.was = L.marker([n.moved.lat, n.moved.lng], { draggable: true, autoPan: true, icon: wasIcon(s), title: `#${s.key}: where it stood` }).addTo(layer);
            p.was.on("click", () => choose(key));
            p.was.on("dragend", e => dropped(key, e.target.getLatLng(), true));
            p.line = L.polyline([[n.moved.lat, n.moved.lng], [n.lat, n.lng]], { color: "#7a3b12", weight: 3, dashArray: "2 7", interactive: false }).addTo(layer);
        } else {
            p.was.setLatLng([n.moved.lat, n.moved.lng]);
            p.was.setIcon(wasIcon(s));
            p.line.setLatLngs([[n.moved.lat, n.moved.lng], [n.lat, n.lng]]);
        }
    } else {
        ["was", "line"].forEach(k => { if (p[k]) { layer.removeLayer(p[k]); p[k] = null; } });
    }
}

// The centre of the building under a spot (or the nearest within 20 m), else the spot itself
async function snapToBuilding(ll) {
    const d = 0.0003;
    const q = new URLSearchParams({ geometry: [ll.lng - d, ll.lat - d, ll.lng + d, ll.lat + d].join(","), geometryType: "esriGeometryEnvelope",
        inSR: 4326, spatialRel: "esriSpatialRelIntersects", outFields: "SQFEET", returnGeometry: true, outSR: 4326, f: "json" });
    const r = await (await fetch(FEMA + "?" + q)).json();
    const kx = 81500, ky = 111000;
    const centre = ring => {
        const [ox, oy] = ring[0];
        let a = 0, x = 0, y = 0;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const xj = (ring[j][0] - ox) * kx, yj = (ring[j][1] - oy) * ky, xi = (ring[i][0] - ox) * kx, yi = (ring[i][1] - oy) * ky;
            const f = xj * yi - xi * yj;
            a += f; x += (xj + xi) * f; y += (yj + yi) * f;
        }
        a /= 2;
        return a ? [ox + x / (6 * a) / kx, oy + y / (6 * a) / ky] : ring[0];
    };
    const inside = (pt, ring) => {
        let c = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [xi, yi] = ring[i], [xj, yj] = ring[j];
            if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) c = !c;
        }
        return c;
    };
    let best = null, bestD = 20;
    (r.features || []).forEach(function (f) {
        const ring = f.geometry.rings[0], c = centre(ring);
        const dist = inside([ll.lng, ll.lat], ring) ? 0 : Math.hypot((c[0] - ll.lng) * kx, (c[1] - ll.lat) * ky);
        if (dist < bestD) { bestD = dist; best = c; }
    });
    return best ? { lat: +best[1].toFixed(6), lng: +best[0].toFixed(6), snapped: true } : { lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), snapped: false };
}

async function dropped(key, ll, oldSite) {
    let at = { lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), snapped: false };
    if (snap && !oldSite) {
        try { at = await snapToBuilding(ll); } catch (err) { console.warn("Couldn't snap to a building:", err); }
    }
    if (oldSite) {
        const s = survey.surveys.find(x => x.key === key), n = now(s);
        edit(key, { moved: { lat: at.lat, lng: at.lng, label: (n.moved && n.moved.label) || "" } });
    } else {
        edit(key, { lat: at.lat, lng: at.lng });
    }
    status(oldSite ? "Old site moved." : at.snapped ? "Moved onto the building." : snap ? "Moved (no building there to snap to)." : "Moved.");
}

function choose(key, quiet) {
    const was = chosenKey;
    chosenKey = key;
    if (was && was !== key) draw(was);
    draw(key);
    renderPanel();
    if (!quiet) {
        const s = survey.surveys.find(x => x.key === key), n = s && now(s);
        if (n && n.lat != null) map.setView([n.lat, n.lng], Math.max(map.getZoom(), 18));
    }
}

function onMapClick(e) {
    if (!placing || !chosenKey) return;
    placing = false;
    map.getContainer().classList.remove("sp-placing");
    dropped(chosenKey, e.latlng, false);
}

// ---------- The panel ----------

function listed() {
    const all = survey.surveys;
    if (filter === "check") return all.filter(s => now(s).check.length);
    if (filter === "unplaced") return all.filter(s => now(s).lat == null);
    if (filter === "changed") return all.filter(s => edits[s.key]);
    return all;
}

function status(text) {
    if (panel) panel.querySelector(".sp-status").textContent = text || "";
}

function renderPanel() {
    if (!panel) return;
    const list = listed();
    const s = chosenKey ? survey.surveys.find(x => x.key === chosenKey) : null;
    const n = s ? now(s) : null;
    const counts = { check: survey.surveys.filter(x => now(x).check.length).length, unplaced: survey.surveys.filter(x => now(x).lat == null).length,
                     changed: Object.keys(edits).length, all: survey.surveys.length };
    panel.querySelector(".sp-filters").innerHTML = [["check", "To check"], ["unplaced", "Unplaced"], ["changed", "Changed"], ["all", "All"]].map(([k, l]) =>
        `<button type="button" data-sp-filter="${k}" class="${filter === k ? "on" : ""}">${l} (${counts[k]})</button>`).join("");
    panel.querySelector(".sp-list").innerHTML = list.map(x => {
        const m = now(x);
        return `<button type="button" data-sp-key="${esc(x.key)}" class="${x.key === chosenKey ? "on" : ""}${m.check.length ? " check" : ""}${edits[x.key] ? " changed" : ""}">` +
            `<b>#${esc(x.key)}</b> ${esc(x.address)}${m.lat == null ? " <i>(no place)</i>" : ""}</button>`;
    }).join("") || `<p class="sp-empty">None.</p>`;
    const here = panel.querySelector(".sp-chosen-box");
    if (!s) { here.innerHTML = `<p class="sp-hint">Choose a survey in the list or on the map.</p>`; }
    else {
        here.innerHTML = `
            <div class="sp-title"><b>#${esc(s.key)} ${esc(s.title)}</b><br>${esc(s.address)}${s.surveyed ? ` <small>(surveyed as ${esc(s.surveyed)})</small>` : ""}</div>
            ${n.check.length ? `<ul class="sp-why">${n.check.map(c => `<li>${esc(c)}</li>`).join("")}</ul>` : `<p class="sp-ok-note">${n.fixed ? "Placed by hand." : "On its building."}</p>`}
            <div class="sp-buttons">
                <button type="button" data-sp="prev" title="The one before in the list">‹ Previous</button>
                <button type="button" data-sp="next" title="The next one in the list">Next ›</button>
                ${n.lat == null || placing ? `<button type="button" data-sp="place" class="${placing ? "on" : ""}" title="Then click the map where it is">${placing ? "Click the map…" : "Place"}</button>` : ""}
                ${n.check.length ? `<button type="button" data-sp="ok" title="Its place is right as it is: clear the check">Looks right</button>` : ""}
                ${n.moved ? `<button type="button" data-sp="unmove" title="Take its old site away">Not moved</button>` : (n.lat != null ? `<button type="button" data-sp="move" title="It has moved: add a pin for where it stood when surveyed">Moved…</button>` : "")}
                ${edits[s.key] ? `<button type="button" data-sp="undo" title="Back to its saved place">Undo</button>` : ""}
            </div>
            ${n.moved ? `<label class="sp-label">Old site's name <input type="text" data-sp-input="label" value="${esc(n.moved.label || "")}" placeholder="e.g. Central Street"></label>` : ""}`;
    }
    panel.querySelector(".sp-save").disabled = !Object.keys(edits).length;
    panel.querySelector(".sp-save").textContent = Object.keys(edits).length ? `Save (${Object.keys(edits).length})` : "Save";
}

function step(dir) {
    const list = listed();
    if (!list.length) return;
    let i = list.findIndex(x => x.key === chosenKey);
    i = i < 0 ? 0 : (i + dir + list.length) % list.length;
    choose(list[i].key);
}

function onPanelClick(e) {
    const f = e.target.closest("[data-sp-filter]");
    if (f) { filter = f.dataset.spFilter; renderPanel(); return; }
    const k = e.target.closest("[data-sp-key]");
    if (k) { choose(k.dataset.spKey); return; }
    const b = e.target.closest("[data-sp]");
    if (b) {
        const s = survey.surveys.find(x => x.key === chosenKey);
        const act = b.dataset.sp;
        if (act === "prev") step(-1);
        if (act === "next") step(1);
        if (act === "place") { placing = !placing; map.getContainer().classList.toggle("sp-placing", placing); status(placing ? "Click the map where it is." : ""); renderPanel(); }
        if (act === "ok" && s) { edit(s.key, { checked: true }); status("Marked as right."); }
        if (act === "move" && s) {
            const n = now(s);
            edit(s.key, { moved: { lat: +(n.lat + 0.00025).toFixed(6), lng: +(n.lng - 0.00025).toFixed(6), label: "" } });
            status("Drag the faded pin to where it stood, and name the place.");
        }
        if (act === "unmove" && s) edit(s.key, { moved: null });
        if (act === "undo" && s) { delete edits[s.key]; storeEdits(); draw(s.key); renderPanel(); status("Back to its saved place."); }
        if (act === "save") save();
        if (act === "close") closeSurveyPins();
        return;
    }
    if (e.target.matches(".sp-snap")) { snap = e.target.checked; }
}

function onPanelInput(e) {
    if (e.target.dataset.spInput === "label" && chosenKey) {
        const s = survey.surveys.find(x => x.key === chosenKey), n = now(s);
        if (!n.moved) return;
        edits[chosenKey] = Object.assign({}, edits[chosenKey] || {}, { moved: Object.assign({}, n.moved, { label: e.target.value }) });
        storeEdits();
        panel.querySelector(".sp-save").disabled = false;
    }
}

// ---------- Files ----------

async function temp() {
    const top = api.websiteFolder();
    if (!top) throw new Error("Choose your website folder first (Folder… in the editor panel)");
    return top.getDirectoryHandle(FOLDER);
}
async function readTemp(path) {
    let dir = await temp();
    const parts = path.split("/");
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    return JSON.parse(await (await (await dir.getFileHandle(parts[parts.length - 1])).getFile()).text());
}
async function writeTemp(path, data) {
    let dir = await temp();
    const parts = path.split("/");
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    const w = await (await dir.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
    await w.write(JSON.stringify(data, null, 1) + "\n");
    await w.close();
}

async function save() {
    const keys = Object.keys(edits);
    if (!keys.length) return;
    status("Saving…");
    try {
        const pinsDoc = await readTemp("places/building-pins.json");
        const movesDoc = await readTemp("survey-moves.json");
        pinsDoc.fixed = pinsDoc.fixed || {};
        movesDoc.moves = movesDoc.moves || {};
        keys.forEach(function (key) {
            const s = survey.surveys.find(x => x.key === key);
            const n = now(s);
            const e = edits[key];
            if (n.lat != null && (e.lat != null || e.checked)) {
                pinsDoc.fixed[key] = { lat: n.lat, lng: n.lng };
                s.lat = n.lat; s.lng = n.lng; s.placed = s.moved ? "moved" : "fixed"; s.check = [];
            }
            if (e.moved !== undefined) {
                if (e.moved) {
                    const m = movesDoc.moves[key] || { when: "", note: "" };
                    m.from = Object.assign({}, m.from || {}, { lat: e.moved.lat, lng: e.moved.lng, label: e.moved.label || "", sure: true, why: "Placed in the editor" });
                    m.to = Object.assign({}, m.to || {}, { lat: n.lat, lng: n.lng, label: (m.to && m.to.label) || s.address, sure: true });
                    movesDoc.moves[key] = m;
                    s.moved = { from: { lat: e.moved.lat, lng: e.moved.lng, label: e.moved.label || "", sure: true },
                                to: { label: m.to.label, sure: true }, when: m.when || "", note: m.note || "" };
                    s.placed = "moved";
                } else {
                    delete movesDoc.moves[key];
                    s.moved = null;
                    if (s.placed === "moved") s.placed = "fixed";
                }
            } else if (movesDoc.moves[key] && n.lat != null) {
                movesDoc.moves[key].to = Object.assign({}, movesDoc.moves[key].to, { lat: n.lat, lng: n.lng });
            }
        });
        await writeTemp("places/building-pins.json", pinsDoc);
        await writeTemp("survey-moves.json", movesDoc);
        const said = await api.saveDataFile("Survey.json", JSON.stringify(survey));
        edits = {};
        storeEdits();
        survey.surveys.forEach(s => draw(s.key));
        renderPanel();
        status(`Saved ${keys.length} survey${keys.length === 1 ? "" : "s"}: ${said}, and ${FOLDER}'s building-pins.json and survey-moves.json.`);
    } catch (err) {
        console.error(err);
        status("Couldn't save: " + err.message);
    }
}

// ---------- Open / close ----------

export async function openSurveyPins() {
    if (open) { closeSurveyPins(); return; }
    try {
        const text = await api.readData("Survey.json");
        survey = JSON.parse(text);
    } catch (err) {
        alert("Couldn't read app/data/Survey.json: " + err.message);
        return;
    }
    open = true;
    layer = L.layerGroup().addTo(map);
    survey.surveys.forEach(s => draw(s.key));
    map.on("click", onMapClick);
    panel = document.createElement("div");
    panel.className = "sp-panel";
    panel.innerHTML = `
        <div class="sp-head"><b>Survey pins</b><button type="button" data-sp="close" title="Close (unsaved changes are kept in this browser)">×</button></div>
        <div class="sp-filters"></div>
        <div class="sp-list"></div>
        <div class="sp-chosen-box"></div>
        <label class="sp-snap-row"><input type="checkbox" class="sp-snap"${snap ? " checked" : ""}> Snap to buildings (FEMA footprints)</label>
        <div class="sp-foot"><button type="button" data-sp="save" class="sp-save">Save</button><span class="sp-status"></span></div>`;
    document.body.appendChild(panel);
    L.DomEvent.disableClickPropagation(panel);
    L.DomEvent.disableScrollPropagation(panel);
    panel.addEventListener("click", onPanelClick);
    panel.addEventListener("change", onPanelClick);
    panel.addEventListener("input", onPanelInput);
    renderPanel();
    const first = listed()[0];
    if (first) choose(first.key);
}

export function closeSurveyPins() {
    if (!open) return;
    open = false;
    placing = false;
    map.getContainer().classList.remove("sp-placing");
    map.off("click", onMapClick);
    if (layer) map.removeLayer(layer);
    layer = null;
    pins.clear();
    if (panel) panel.remove();
    panel = null;
}
