// Tax parcels: today's property lines, read live from the state's Parcel
// Mosaic (compiled by the NH Department of Revenue Administration, served by
// NH GRANIT). Not the plans' historic parcels, which are our own (plans.js).
//
//   "HAMPSTEAD": Hampstead's parcels (about 3,500), loaded once
//   "ALL":       those, plus every other town's parcels in view, from zoom 14
//                in (hidden while a zoom is under way)
//   "OFF"
//
// There can be tens of thousands of parcels, so they aren't Leaflet shapes
// (each of those keeps several copies of its points, and all of them are
// re-projected at every zoom step). Each parcel keeps its outline once, as
// flat lists of world coordinates, and one canvas draws the ones in view.
// Other towns' parcels load in blocks ("cells"), several at a time, nearest
// the middle of the screen first.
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
import { registerPick, pickClick, pickingOn } from "./pick.js";
import { highlight } from "./highlight.js";
import { unpinPlan } from "./plans.js";

const SERVICE = "https://nhgeodata.unh.edu/hosting/rest/services/Hosted/CAD_ParcelMosaic/FeatureServer/1/query";
const FIELDS = "objectid,displayid,streetaddress,town,SHAPE__Area";
const PAGE = 2000;               // The most the service sends at once
const ALL_MIN_ZOOM = 14;         // Other towns' parcels load and show from this zoom in
const CELL_LAT = 0.015, CELL_LNG = 0.02;   // Blocks other towns' parcels load in (about 1.6 km)
const AT_ONCE = 4;               // Blocks loading at the same time
const MAX_OTHERS = 25000;        // Other towns' parcels kept; past this, those far away go

function choice(val) {
    return ["ALL", "HAMPSTEAD", "OFF"].includes(val) ? val : null;
}
export const startParcels = choice(saved.parcels) || choice(preset.defaults.parcels) || "OFF";
let mode = "OFF";

// ---------- World coordinates ----------
// Web Mercator at zoom 0 (the world is 256 across), as Leaflet's map.project(latlng, 0)

const R = 256 / 360;
function worldX(lng) { return (lng + 180) * R; }
function worldY(lat) {
    const s = Math.sin(lat * Math.PI / 180);
    return 128 - 128 / Math.PI * 0.5 * Math.log((1 + s) / (1 - s));
}
function lngOf(x) { return x / R - 180; }
function latOf(y) { return (2 * Math.atan(Math.exp((128 - y) / 128 * Math.PI)) - Math.PI / 2) * 180 / Math.PI; }

// ---------- The parcels ----------

// objectid -> { id, props, hampstead, polys: [[Float64Array x,y,x,y...]], box: [minX, minY, maxX, maxY], size }
const parcels = new Map();
let othersCount = 0;

function addFeatures(features, hampstead) {
    features.forEach(function (f) {
        const g = f.geometry;
        if (!g || parcels.has(f.id)) return;
        const polygons = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
        const box = [Infinity, Infinity, -Infinity, -Infinity];
        let size = 0;
        const polys = polygons.map(p => p.map(function (ring, r) {
            const flat = new Float64Array(ring.length * 2);
            let a = 0;
            ring.forEach(function (c, i) {
                const x = worldX(c[0]), y = worldY(c[1]);
                flat[2 * i] = x; flat[2 * i + 1] = y;
                if (box[0] > x) box[0] = x; if (box[2] < x) box[2] = x;
                if (box[1] > y) box[1] = y; if (box[3] < y) box[3] = y;
                if (i) a += flat[2 * i - 2] * y - x * flat[2 * i - 1];
            });
            size += (r ? -1 : 1) * Math.abs(a) / 2;
            return flat;
        }));
        if (!polys.length) return;
        const p = f.properties || {};
        parcels.set(f.id, {
            id: f.id, hampstead: hampstead, polys: polys, box: box, size: size,
            props: { displayid: p.displayid, streetaddress: p.streetaddress, town: p.town, area: p.SHAPE__Area }
        });
        if (!hampstead) othersCount++;
    });
    scheduleDraw();
    map.fire("parcelschange");   // The editor's snap points (edit.js)
}

function othersVisible() {
    return mode === "ALL" && map.getZoom() >= ALL_MIN_ZOOM;
}

function isShown(entry) {
    return mode !== "OFF" && (entry.hampstead || othersVisible());
}

// ---------- Drawing ----------

const pane = map.createPane("parcels");
pane.style.zIndex = 425;           // Above the LiDAR (420), below the plans (430)
pane.style.pointerEvents = "none"; // pick.js finds them from the pointer's position
const outlinePane = map.createPane("parcelOutlines");
outlinePane.style.zIndex = 426;
outlinePane.style.pointerEvents = "none";

const HAMPSTEAD_LINE = { color: "#B8860B", width: 1.3 };   // Dark gold
const OTHERS_LINE    = { color: "#F5CF5B", width: 1.2 };   // Light gold

const canvas = L.DomUtil.create("canvas", "leaflet-zoom-animated parcels-canvas", pane);
const ctx = canvas.getContext("2d");
const PAD = 0.25;   // Drawn this far past each side of the screen (a share of its size), like Leaflet's renderers
let drawnCenter = null, drawnZoom = null;
let zooming = false;   // Between zoomstart and zoomend: other towns' parcels are hidden meanwhile
let drawFrame = null;

function scheduleDraw() {
    if (drawFrame) return;
    drawFrame = requestAnimationFrame(function () { drawFrame = null; draw(); });
}

// Draws the parcels for the screen and a margin around it. In between draws,
// zooming only stretches the last drawing (updateTransform), as Leaflet does
// with walls and plans, so the parcels keep pace with them.
function draw() {
    if (map._animatingZoom) return;   // updateTransform moves the last drawing meanwhile
    const size = map.getSize();
    const min = map.containerPointToLayerPoint(size.multiplyBy(-PAD)).round();
    const full = size.multiplyBy(1 + 2 * PAD).round();
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(full.x * ratio) || canvas.height !== Math.round(full.y * ratio)) {
        canvas.width = Math.round(full.x * ratio);
        canvas.height = Math.round(full.y * ratio);
        canvas.style.width = full.x + "px";
        canvas.style.height = full.y + "px";
    }
    L.DomUtil.setPosition(canvas, min);
    drawnCenter = map.getCenter();
    drawnZoom = map.getZoom();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (mode === "OFF") return;

    // World -> canvas: x * scale - origin
    const scale = Math.pow(2, drawnZoom);
    const origin = map.getPixelOrigin().add(min);
    const minX = origin.x / scale, minY = origin.y / scale;
    const maxX = (origin.x + full.x) / scale, maxY = (origin.y + full.y) / scale;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineJoin = "round";
    ctx.globalAlpha = 0.95;

    const others = othersVisible() && !zooming;
    [[true, HAMPSTEAD_LINE], [false, OTHERS_LINE]].forEach(function ([hampstead, line]) {
        if (!hampstead && !others) return;
        ctx.beginPath();
        parcels.forEach(function (entry) {
            if (entry.hampstead !== hampstead) return;
            const b = entry.box;
            if (b[2] < minX || b[0] > maxX || b[3] < minY || b[1] > maxY) return;
            entry.polys.forEach(function (rings) {
                rings.forEach(function (flat) {
                    ctx.moveTo(flat[0] * scale - origin.x, flat[1] * scale - origin.y);
                    for (let i = 2; i < flat.length; i += 2) ctx.lineTo(flat[i] * scale - origin.x, flat[i + 1] * scale - origin.y);
                });
            });
        });
        ctx.strokeStyle = line.color;
        ctx.lineWidth = line.width;
        ctx.stroke();
    });
}

// Stretch and shift the last drawing to the view at (center, zoom), as Leaflet's L.Renderer does
function updateTransform(center, zoom) {
    if (drawnZoom === null) return;
    const scale = map.getZoomScale(zoom, drawnZoom);
    const viewHalf = map.getSize().multiplyBy(0.5 + PAD);
    const topLeft = viewHalf.multiplyBy(-scale)
        .add(map.project(drawnCenter, zoom))
        .subtract(map._getNewPixelOrigin(center, zoom));
    L.DomUtil.setTransform(canvas, topLeft, scale);
}

map.on("zoom", () => updateTransform(map.getCenter(), map.getZoom()));   // Each step of a glide or pinch
map.on("zoomanim", e => updateTransform(e.center, e.zoom));               // Button and double-click zooms
map.on("zoomstart", function () {
    zooming = true;
    if (othersVisible()) draw();   // Hampstead's only, while zooming
});
map.on("zoomend", function () { zooming = false; scheduleDraw(); });
map.on("moveend viewreset resize", scheduleDraw);
map.on("overlaysredraw", draw);   // While gliding out, so the edges fill in (map.js)
map.on("zoom", function () {
    if (hovered && !isShown(hovered)) setHovered(null);
});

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
async function fetchPages(params, onPage) {
    for (let offset = 0; ; offset += PAGE) {
        const response = await fetch(queryUrl(Object.assign({ resultOffset: String(offset) }, params)));
        if (!response.ok) throw new Error("Parcels: " + response.status);
        const data = await response.json();
        if (data.error) throw new Error("Parcels: " + (data.error.message || "error"));
        const features = data.features || [];
        onPage(features);
        if (features.length < PAGE && !(data.properties && data.properties.exceededTransferLimit)) return;
    }
}

let hampsteadLoad = null;   // Started once

function loadHampstead() {
    if (hampsteadLoad) return;
    hampsteadLoad = fetchPages({ where: "town='HAMPSTEAD'" }, f => addFeatures(f, true))
        .catch(function (err) {
            console.error(err);
            hampsteadLoad = null;   // Try again next time they're turned on
        });
}

// Other towns' parcels, by cell
const loadedCells = new Set();    // "ix,iy"
const loadingCells = new Set();
let queue = [];                   // Cells waiting, nearest the middle of the screen first

function cellsAround(bounds) {
    const out = [];
    for (let iy = Math.floor(bounds.getSouth() / CELL_LAT); iy * CELL_LAT < bounds.getNorth(); iy++) {
        for (let ix = Math.floor(bounds.getWest() / CELL_LNG); ix * CELL_LNG < bounds.getEast(); ix++) out.push([ix, iy]);
    }
    return out;
}

function loadOthersInView() {
    if (!othersVisible()) { queue = []; return; }
    const centre = map.getCenter();
    queue = cellsAround(map.getBounds().pad(0.25))
        .filter(([ix, iy]) => !loadedCells.has(ix + "," + iy) && !loadingCells.has(ix + "," + iy))
        .sort((a, b) => cellDistance(a, centre) - cellDistance(b, centre));
    while (loadingCells.size < AT_ONCE && queue.length) loadCell(queue.shift());
}

function cellDistance([ix, iy], centre) {
    return Math.hypot((ix + 0.5) * CELL_LNG - centre.lng, (iy + 0.5) * CELL_LAT - centre.lat);
}

function loadCell([ix, iy]) {
    const key = ix + "," + iy;
    loadingCells.add(key);
    fetchPages({
        where: "town<>'HAMPSTEAD'",
        geometry: [ix * CELL_LNG, iy * CELL_LAT, (ix + 1) * CELL_LNG, (iy + 1) * CELL_LAT].join(","),
        geometryType: "esriGeometryEnvelope",
        inSR: "4326",
        spatialRel: "esriSpatialRelIntersects"
    }, f => addFeatures(f, false))
        .then(() => loadedCells.add(key))
        .catch(err => console.error(err))   // Not marked loaded: tried again next time it's in view
        .finally(function () {
            loadingCells.delete(key);
            if (othersCount > MAX_OTHERS) trimOthers();
            while (loadingCells.size < AT_ONCE && queue.length) loadCell(queue.shift());
        });
}

// Too many other towns' parcels: drop those (and their cells) well away from the view
function trimOthers() {
    const keep = map.getBounds().pad(1);
    const k = [worldX(keep.getWest()), worldY(keep.getNorth()), worldX(keep.getEast()), worldY(keep.getSouth())];
    parcels.forEach(function (e, id) {
        if (e.hampstead || e === chosen) return;
        const b = e.box;
        if (b[2] < k[0] || b[0] > k[2] || b[3] < k[1] || b[1] > k[3]) { parcels.delete(id); othersCount--; }
    });
    loadedCells.forEach(function (key) {
        const [ix, iy] = key.split(",").map(Number);
        if (!keep.intersects([[iy * CELL_LAT, ix * CELL_LNG], [(iy + 1) * CELL_LAT, (ix + 1) * CELL_LNG]])) loadedCells.delete(key);
    });
    scheduleDraw();
}

let moveTimer = null;
map.on("moveend", function () {
    clearTimeout(moveTimer);
    moveTimer = setTimeout(loadOthersInView, 200);
});

// ---------- Geometry helpers ----------

function insideRing(x, y, flat) {
    let inside = false;
    for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
        const xi = flat[i], yi = flat[i + 1], xj = flat[j], yj = flat[j + 1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

function contains(entry, x, y) {
    const b = entry.box;
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false;
    return entry.polys.some(rings => insideRing(x, y, rings[0]) && !rings.slice(1).some(hole => insideRing(x, y, hole)));
}

// The parcel's outline as GeoJSON (for its highlight)
function toGeoJSON(entry) {
    return {
        type: "Feature", properties: {},
        geometry: {
            type: "MultiPolygon",
            coordinates: entry.polys.map(rings => rings.map(function (flat) {
                const ring = [];
                for (let i = 0; i < flat.length; i += 2) ring.push([lngOf(flat[i]), latOf(flat[i + 1])]);
                return ring;
            }))
        }
    };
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
    const p = entry.props;
    const address = titleCase(p.streetaddress);
    const town = mode === "ALL" ? titleCase(p.town) : "";
    const where = [address, town].filter(Boolean).join(", ");
    const size = acres(p.area);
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

const hoverStyle  = Object.assign({ weight: 3, opacity: 1, interactive: false }, highlight("hover", false));
const chosenStyle = Object.assign({ weight: 3, opacity: 1, interactive: false }, highlight("chosen", false));
const outlineLayer = L.layerGroup().addTo(map);   // The one under the mouse, and the chosen one

let hovered = null, chosen = null;

function restyleOutlines() {
    outlineLayer.clearLayers();
    [[chosen, chosenStyle], [hovered !== chosen ? hovered : null, hoverStyle]].forEach(function ([entry, style]) {
        if (!entry || (entry !== chosen && !isShown(entry))) return;   // The chosen one stays, zoomed out too
        L.geoJSON(toGeoJSON(entry), { style: style, pane: "parcelOutlines", interactive: false, pmIgnore: true, snapIgnore: true }).addTo(outlineLayer);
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
    if (mode === "OFF") return [];
    const x = worldX(latlng.lng), y = worldY(latlng.lat);
    const others = othersVisible();
    const found = [];
    parcels.forEach(function (entry) {
        if (!entry.hampstead && !others) return;
        // After every plan and marker (whatever their size), then smallest first
        if (contains(entry, x, y)) found.push({ item: entry, size: 1000 + entry.size });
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
        map.fitBounds([[latOf(b[3]), lngOf(b[0])], [latOf(b[1]), lngOf(b[2])]], { padding: [60, 60], maxZoom: 19 });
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
    if (mode === "OFF") return [];
    const w = worldX(bounds.getWest()), e = worldX(bounds.getEast());
    const n = worldY(bounds.getNorth()), s = worldY(bounds.getSouth());
    const others = othersVisible();
    const seen = new Set(), out = [];
    for (const entry of parcels.values()) {
        if (!entry.hampstead && !others) continue;
        const b = entry.box;
        if (b[2] < w || b[0] > e || b[3] < n || b[1] > s) continue;
        for (const rings of entry.polys) {
            for (const flat of rings) {
                for (let i = 0; i < flat.length - 2; i += 2) {   // The last repeats the first
                    const x = flat[i], y = flat[i + 1];
                    if (x < w || x > e || y < n || y > s) continue;
                    const key = x.toFixed(9) + "," + y.toFixed(9);
                    if (seen.has(key)) continue;
                    seen.add(key);
                    out.push([latOf(y), lngOf(x)]);
                    if (out.length >= limit) return out;
                }
            }
        }
    }
    return out;
}

// ---------- The buttons (panel.js) ----------

let wasOthers = false;
map.on("zoomend", function () {
    if (othersVisible() !== wasOthers) { wasOthers = othersVisible(); map.fire("parcelschange"); }
});

export function setParcels(val) {
    mode = choice(val) || "OFF";
    if (mode === "OFF") {
        setHovered(null);
        unchoose();
    } else {
        loadHampstead();
    }
    wasOthers = othersVisible();
    loadOthersInView();
    if (chosen) dockedCard.innerHTML = cardHtml(chosen, true);   // Town shown or not
    restyleOutlines();
    scheduleDraw();
    map.fire("parcelschange");
    saveSettings({ parcels: mode });
}
