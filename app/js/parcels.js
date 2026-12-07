// Tax parcels: today's property lines, read live from the state's Parcel
// Mosaic (compiled by the NH Department of Revenue Administration, served by
// NH GRANIT). Not the plans' historic parcels, which are our own (plans.js).
//
//   "HAMPSTEAD": Hampstead's parcels (about 3,500), loaded once
//   "ALL":       those, plus every other town's parcels in view, once zoomed
//                in to about street level (the state has about 600,000)
//   "OFF"
//
// Pointing at a parcel shows a card: its tax ID (map-block-lot, as the town
// writes it), street address (and town, with All on) and area in acres. A
// click or tap keeps the card docked. Parcels come last when picking (pick.js):
// a plan or marker in the same place wins, and clicking again reaches the parcel.
// In the editor, points being drawn or dragged snap to parcel corners
// (parcelCornersIn). The Parcels buttons are in panel.js.

import { map } from "./map.js";
import { saved, saveSettings } from "./settings.js";
import { preset } from "./presets.js";
import { registerPick, pickClick, pickingOn, insideGeometry, measureGeometry } from "./pick.js";
import { highlight } from "./highlight.js";
import { unpinPlan } from "./plans.js";

const SERVICE = "https://nhgeodata.unh.edu/hosting/rest/services/Hosted/CAD_ParcelMosaic/FeatureServer/1/query";
const FIELDS = "objectid,displayid,streetaddress,town,SHAPE__Area";
const PAGE = 2000;            // The most the service sends at once
const ALL_MIN_ZOOM = 14;      // Other towns' parcels show from this zoom in
const MAX_OTHERS = 40000;     // Other towns' parcels kept; past this, the old ones go

function choice(val) {
    return ["ALL", "HAMPSTEAD", "OFF"].includes(val) ? val : null;
}
export const startParcels = choice(saved.parcels) || choice(preset.defaults.parcels) || "OFF";
let mode = "OFF";

// ---------- Look ----------

// Parcels sit above the LiDAR (420) and below the plans (430). They don't take
// the mouse themselves (the plans' layer would block them anyway); pick.js
// finds them from the pointer's position instead.
const pane = map.createPane("parcels");
pane.style.zIndex = 425;
pane.style.pointerEvents = "none";
const outlinePane = map.createPane("parcelOutlines");
outlinePane.style.zIndex = 426;
outlinePane.style.pointerEvents = "none";

const renderer = L.canvas({ pane: "parcels" });
// Dark gold for Hampstead's, lighter gold for other towns'
const hampsteadStyle = { color: "#B8860B", weight: 1.3, opacity: 0.95, fill: false, interactive: false };
const othersStyle    = { color: "#F5CF5B", weight: 1.2, opacity: 0.95, fill: false, interactive: false };
const hoverStyle  = Object.assign({ weight: 3, opacity: 1, interactive: false }, highlight("hover", false));
const chosenStyle = Object.assign({ weight: 3, opacity: 1, interactive: false }, highlight("chosen", false));

function makeLayer(style) {
    return L.geoJSON(null, { style: style, renderer: renderer, interactive: false, pmIgnore: true, snapIgnore: true });
}
const hampsteadLayer = makeLayer(hampsteadStyle);
const othersLayer = makeLayer(othersStyle);
const outlineLayer = L.layerGroup().addTo(map);   // The one under the mouse, and the chosen one

// Every parcel drawn: { feature, layer, box, area, hampstead }
const parcels = new Map();   // objectid -> entry

function addFeatures(features, hampstead) {
    const target = hampstead ? hampsteadLayer : othersLayer;
    features.forEach(function (f) {
        if (!f.geometry || parcels.has(f.id)) return;
        target.addData(f);
        const layers = target.getLayers();
        const entry = Object.assign({ feature: f, layer: layers[layers.length - 1], hampstead: hampstead }, measureGeometry(f.geometry));
        parcels.set(f.id, entry);
    });
    map.fire("parcelschange");   // The editor's snap points (edit.js)
}

// ---------- Loading ----------

function queryUrl(params) {
    return SERVICE + "?" + new URLSearchParams(Object.assign({
        outFields: FIELDS,
        outSR: "4326",
        geometryPrecision: "6",   // About 10 cm
        orderByFields: "objectid",
        resultRecordCount: String(PAGE),
        f: "geojson"
    }, params)).toString();
}

// Every page of a query, as each one arrives
async function fetchPages(params, onPage, isStale) {
    for (let offset = 0; ; offset += PAGE) {
        const response = await fetch(queryUrl(Object.assign({ resultOffset: String(offset) }, params)));
        if (!response.ok) throw new Error("Parcels: " + response.status);
        const data = await response.json();
        if (data.error) throw new Error("Parcels: " + (data.error.message || "error"));
        if (isStale && isStale()) return;
        const features = data.features || [];
        onPage(features);
        if (features.length < PAGE && !(data.properties && data.properties.exceededTransferLimit)) return;
    }
}

let hampsteadLoad = null;   // Started once

function loadHampstead() {
    if (hampsteadLoad) return;
    hampsteadLoad = fetchPages({ where: "town='HAMPSTEAD'" }, f => { addFeatures(f, true); restyleOutlines(); })
        .catch(function (err) {
            console.error(err);
            hampsteadLoad = null;   // Try again next time they're turned on
        });
}

// Other towns' parcels: those in view (with a margin), not already loaded
const loadedBoxes = [];     // L.LatLngBounds already fetched
let othersRequest = 0;

function loadOthersInView() {
    if (mode !== "ALL" || map.getZoom() < ALL_MIN_ZOOM) return;
    const view = map.getBounds();
    if (loadedBoxes.some(b => b.contains(view))) return;
    const box = view.pad(0.5);
    const request = ++othersRequest;
    fetchPages({
        where: "town<>'HAMPSTEAD'",
        geometry: [box.getWest(), box.getSouth(), box.getEast(), box.getNorth()].join(","),
        geometryType: "esriGeometryEnvelope",
        inSR: "4326",
        spatialRel: "esriSpatialRelIntersects"
    }, f => addFeatures(f, false), () => request !== othersRequest)
        .then(function () {
            if (request !== othersRequest) return;
            loadedBoxes.push(box);
            trimOthers();
        })
        .catch(err => console.error(err));
}

// Keep the number of other towns' parcels in hand: start again from those in view
function trimOthers() {
    let count = 0;
    parcels.forEach(e => { if (!e.hampstead) count++; });
    if (count <= MAX_OTHERS) return;
    const keep = map.getBounds().pad(0.5);
    parcels.forEach(function (e, id) {
        if (e.hampstead || e === chosen) return;
        const b = e.box;
        if (keep.intersects([[b[1], b[0]], [b[3], b[2]]])) return;
        othersLayer.removeLayer(e.layer);
        parcels.delete(id);
    });
    loadedBoxes.length = 0;
    loadedBoxes.push(keep);
}

let moveTimer = null;
map.on("moveend", function () {
    clearTimeout(moveTimer);
    moveTimer = setTimeout(loadOthersInView, 300);
    updateOthersShown();
});

// Other towns' parcels show only when zoomed in
function updateOthersShown() {
    const show = mode === "ALL" && map.getZoom() >= ALL_MIN_ZOOM;
    if (show !== map.hasLayer(othersLayer)) {
        if (show) othersLayer.addTo(map); else map.removeLayer(othersLayer);
        map.fire("parcelschange");
    }
    if (hovered && !isShown(hovered)) setHovered(null);
}

function isShown(entry) {
    return entry.hampstead ? map.hasLayer(hampsteadLayer) : map.hasLayer(othersLayer);
}

// ---------- Cards ----------

// "012-019-0000" -> "12-19", "009-024-0095" -> "9-24-95", "08A-086-0000" -> "8A-86":
// leading zeros off each part, and all-zero parts off the end
export function taxId(displayId) {
    if (!displayId) return "";
    const parts = String(displayId).trim().split("-").map(p => p.replace(/^0+(?=.)/, ""));
    while (parts.length > 1 && /^0*$/.test(parts[parts.length - 1])) parts.pop();
    return parts.join("-");
}

// "233 EMERSON AVE" -> "233 Emerson Ave"; "1ST" -> "1st"; other words with
// numbers in them ("12B") stay as they are
function titleCase(text) {
    return String(text || "").trim().toLowerCase().split(/\s+/).map(function (w) {
        if (/^\d+(st|nd|rd|th)$/.test(w)) return w;
        if (/\d/.test(w)) return w.toUpperCase();
        return w.replace(/(^|[-'(])([a-z])/g, (m, a, b) => a + b.toUpperCase());
    }).join(" ");
}

function acres(squareFeet) {
    const a = Number(squareFeet) / 43560;   // The layer is in NH State Plane feet
    if (!Number.isFinite(a) || a <= 0) return "";
    return (a < 10 ? a.toFixed(2) : a < 100 ? a.toFixed(1) : Math.round(a).toLocaleString()) + " acres";
}

function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function cardHtml(entry, full) {
    const p = entry.feature.properties;
    const address = titleCase(p.streetaddress);
    const town = mode === "ALL" ? titleCase(p.town) : "";
    const where = [address, town].filter(Boolean).join(", ");
    const size = acres(p.SHAPE__Area);
    return `<div class="plan-info-title">${esc(taxId(p.displayid) || "No tax ID")}</div>` +
        (where ? `<div>${esc(where)}</div>` : "") +
        (size ? `<div class="plan-info-owner">${esc(size)}</div>` : "") +
        (full ? `<button type="button" class="plan-info-close" aria-label="Close">&times;</button>` : "");
}

function makeCard(kind) {
    const el = document.createElement("div");
    el.className = "plan-info parcel-info " + kind;
    document.body.appendChild(el);
    return el;
}
const previewCard = makeCard("preview");
const dockedCard = makeCard("pinned");
dockedCard.setAttribute("role", "status");

let hovered = null, chosen = null;

function restyleOutlines() {
    outlineLayer.clearLayers();
    [[chosen, chosenStyle], [hovered !== chosen ? hovered : null, hoverStyle]].forEach(function ([entry, style]) {
        if (!entry || (entry !== chosen && !isShown(entry))) return;   // The chosen one stays, zoomed out too
        L.geoJSON(entry.feature, { style: style, pane: "parcelOutlines", interactive: false, pmIgnore: true, snapIgnore: true }).addTo(outlineLayer);
    });
}

function placePreview(e) {
    const OFFSET = 16;
    const x = e.originalEvent.clientX, y = e.originalEvent.clientY;
    const w = previewCard.offsetWidth, h = previewCard.offsetHeight;
    previewCard.style.left = (x + OFFSET + w > innerWidth ? Math.max(0, x - OFFSET - w) : x + OFFSET) + "px";
    previewCard.style.top = (y + OFFSET + h > innerHeight ? Math.max(0, y - OFFSET - h) : y + OFFSET) + "px";
}

function setHovered(entry, e) {
    if (entry === hovered) {
        if (entry && e && previewCard.classList.contains("visible")) placePreview(e);
        return;
    }
    hovered = entry;
    restyleOutlines();
    if (entry && entry !== chosen && e) {
        previewCard.innerHTML = cardHtml(entry, false);
        previewCard.classList.add("visible");
        placePreview(e);
    } else {
        previewCard.classList.remove("visible");
    }
}

function choose(entry) {
    unpinPlan();
    map.fire("parcelchosen");   // A marker's card closes (markers.js)
    chosen = entry;
    if (hovered === entry) previewCard.classList.remove("visible");
    restyleOutlines();
    dockedCard.innerHTML = cardHtml(entry, true);
    dockedCard.classList.add("visible");
}

function unchoose() {
    if (!chosen) return;
    chosen = null;
    dockedCard.classList.remove("visible");
    restyleOutlines();
}

dockedCard.addEventListener("click", function (e) {
    if (e.target.closest(".plan-info-close")) unchoose();
});
map.on("planchosen markerchosen", unchoose);

// ---------- Picking (pick.js) ----------

// The parcels shown at a point
function parcelHits(latlng) {
    const found = [];
    parcels.forEach(function (entry) {
        const b = entry.box;
        if (latlng.lng < b[0] || latlng.lng > b[2] || latlng.lat < b[1] || latlng.lat > b[3]) return;
        if (!isShown(entry)) return;
        // After every plan and marker (whatever their size), then smallest first
        if (insideGeometry(latlng.lng, latlng.lat, entry.feature.geometry)) found.push({ item: entry, size: 1000 + entry.area });
    });
    return found;
}

registerPick({
    key: "parcels",
    on: () => pickingOn && mode !== "OFF",
    hits: parcelHits,
    hover: (entry, e) => setHovered(entry, e),
    choose: choose,
    open: function (entry) {
        const b = entry.box;
        map.fitBounds([[b[1], b[0]], [b[3], b[2]]], { padding: [60, 60], maxZoom: 19 });
    },
    chosen: () => chosen
});

// A click on the map away from plans and markers (which send their own) may be on a parcel
map.on("click", function (e) {
    if (!pickingOn || mode === "OFF") return;
    if (parcelHits(e.latlng).length) pickClick(e);
    else unchoose();   // Empty map: the card closes
});

map.getContainer().addEventListener("mouseleave", () => setHovered(null));

// ---------- Corners, for snapping in the editor (edit.js) ----------

// Each corner of the parcels on show within the bounds, once (neighbours share
// corners): [lat, lng]. At most `limit`.
export function parcelCornersIn(bounds, limit) {
    const w = bounds.getWest(), s = bounds.getSouth(), e = bounds.getEast(), n = bounds.getNorth();
    const seen = new Set(), out = [];
    for (const entry of parcels.values()) {
        const b = entry.box;
        if (b[2] < w || b[0] > e || b[3] < s || b[1] > n || !isShown(entry)) continue;
        if (eachCorner(entry.feature.geometry, function (c) {
            if (c[0] < w || c[0] > e || c[1] < s || c[1] > n) return false;
            const key = c[0].toFixed(7) + "," + c[1].toFixed(7);
            if (seen.has(key)) return false;
            seen.add(key);
            out.push([c[1], c[0]]);
            return out.length >= limit;
        })) break;
    }
    return out;
}

// Calls fn for each corner; stops (and returns true) when fn returns true
function eachCorner(geometry, fn) {
    const polygons = geometry.type === "MultiPolygon" ? geometry.coordinates : [geometry.coordinates];
    for (const polygon of polygons) {
        for (const ring of polygon) {
            for (let i = 0; i < ring.length - 1; i++) if (fn(ring[i])) return true;   // The last repeats the first
        }
    }
    return false;
}

// ---------- The buttons (panel.js) ----------

export function setParcels(val) {
    mode = choice(val) || "OFF";
    if (mode === "OFF") {
        if (map.hasLayer(hampsteadLayer)) map.removeLayer(hampsteadLayer);
        setHovered(null);
        unchoose();
    } else {
        loadHampstead();
        if (!map.hasLayer(hampsteadLayer)) hampsteadLayer.addTo(map);
    }
    updateOthersShown();
    loadOthersInView();
    if (chosen) dockedCard.innerHTML = cardHtml(chosen, true);   // Town shown or not
    restyleOutlines();
    map.fire("parcelschange");
    saveSettings({ parcels: mode });
}
