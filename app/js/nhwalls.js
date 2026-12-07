// NH Walls (editor only): the stone walls volunteers have mapped for the NH
// Stone Wall Mapper (NH GRANIT's public layer on ArcGIS Online), read live,
// for comparing with our own walls (walls.js). Drawn as thin violet lines.
// Pointing at one in the editor shows its details (edit.js uses nhWallAt and
// nhWallCardHtml); all the layer's fields are shown for now.
// The On/Off buttons are in panel.js.

import { map } from "./map.js";
import { saved, saveSettings } from "./settings.js";
import { presetName } from "./presets.js";

const SERVICE = "https://services9.arcgis.com/wnvDDrXX8EouLkZP/arcgis/rest/services/NH_Stone_Wall_Layer_Public_View/FeatureServer/0/query";
const PAGE = 1000;   // The most the service sends at once

// Hampstead, with a margin into the towns around it
const AREA = [-71.26, 42.83, -71.10, 42.92];   // West, south, east, north

export const nhWallsAvailable = presetName === "edit";
export const startNhWalls = saved.nhWalls === "ON" ? "ON" : "OFF";

// Their coded fields, as the layer names them
const CODES = {
    FEATURE_TYPE: { 1: "Stone Wall", 2: "Road", 3: "Other", 9: "None" },
    FEATURE_TYPOLOGY: { 1: "Stone Band", 2: "Single Wall", 3: "Double Wall", 4: "Broad Wall", 6: "Retaining Wall",
                        10: "Dam", 11: "Dike", 12: "Ring Walls", 13: "Stone Midden", 14: "Causeway", 15: "Other", 16: "Unknown" },
    FEATURE_MAPPING_SOURCE: { 1: "LiDAR Hillshade", 2: "Orthophotography", 3: "Other" },
    FEATURE_STATUS: { 1: "Unverified", 2: "Screened", 3: "Verified" },
    SYM_CODE: { 11: "Stone Wall, unverified", 21: "Road, unverified", 31: "Other, unverified",
                12: "Stone Wall, screened", 22: "Road, screened", 32: "Other, screened",
                13: "Stone Wall, verified", 23: "Road, verified", 33: "Other, verified", 93: "None" }
};

// The card's rows: field, label
const ROWS = [
    ["FEATURE_TYPE", "Type"],
    ["FEATURE_TYPOLOGY", "Typology"],
    ["FEATURE_STATUS", "Status"],
    ["FEATURE_MAPPING_SOURCE", "Mapped from"],
    ["FEATURE_MAPPING_NOTES", "Mapping notes"],
    ["GENERAL_NOTES", "Notes"],
    ["TOWN", "Town"],
    ["SYM_CODE", "Symbol"],
    ["USER_", "Mapped by"],
    ["USER_EMAIL", "Email"],
    ["GlobalID", "Global ID"]
];

// Above our plans (430) and town line (445), just below our walls (450).
// Not mouse-sensitive: the editor finds them from the pointer's position.
const pane = map.createPane("nhWalls");
pane.style.zIndex = 448;
pane.style.pointerEvents = "none";
// Hidden while a zoom is under way, as the Stone Wall Mapper does: thousands
// of lines needn't be stretched and redrawn at every step
map.on("zoomstart", () => { pane.style.display = "none"; });
map.on("zoomend", () => { pane.style.display = ""; });

const layer = L.geoJSON(null, {
    style: { color: "#7C4DFF", weight: 2, opacity: 0.95 },
    renderer: L.canvas({ pane: "nhWalls" }),
    interactive: false, pmIgnore: true, snapIgnore: true
});
const walls = [];   // { feature, box, length (feet) }

let loading = null;

function load() {
    if (loading) return;
    loading = (async function () {
        for (let offset = 0; ; offset += PAGE) {
            const params = new URLSearchParams({
                where: "1=1",
                geometry: AREA.join(","), geometryType: "esriGeometryEnvelope", inSR: "4326",
                spatialRel: "esriSpatialRelIntersects",
                outFields: "*", outSR: "4326", geometryPrecision: "7",
                orderByFields: "OBJECTID", resultOffset: String(offset), resultRecordCount: String(PAGE),
                f: "geojson"
            });
            const data = await fetch(SERVICE + "?" + params).then(r => r.json());
            if (data.error) throw new Error("NH Walls: " + (data.error.message || "error"));
            const features = (data.features || []).filter(f => f.geometry);
            layer.addData(features);
            features.forEach(function (f) {
                const lines = f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates];
                const box = [Infinity, Infinity, -Infinity, -Infinity];
                let metres = 0;
                lines.forEach(function (line) {
                    line.forEach(function (c, i) {
                        box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]);
                        box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]);
                        if (i) metres += map.distance([line[i - 1][1], line[i - 1][0]], [c[1], c[0]]);
                    });
                });
                walls.push({ feature: f, lines: lines, box: box, length: metres * 3.28084 });
            });
            if (features.length < PAGE && !(data.properties && data.properties.exceededTransferLimit)) break;
        }
    })().catch(function (err) {
        console.error(err);
        loading = null;   // Try again next time they're turned on
    });
}

export function nhWallsShown() {
    return map.hasLayer(layer);
}

function segmentDistance(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// The NH wall nearest the point, within `near` pixels (or null)
export function nhWallAt(latlng, near) {
    if (!nhWallsShown()) return null;
    near = near || 8;
    const p = map.latLngToContainerPoint(latlng);
    const corner = map.containerPointToLatLng(p.add([near, near]));
    const tolLng = Math.abs(corner.lng - latlng.lng), tolLat = Math.abs(corner.lat - latlng.lat);
    let best = null, bestDistance = near;
    walls.forEach(function (w) {
        const b = w.box;
        if (latlng.lng < b[0] - tolLng || latlng.lng > b[2] + tolLng || latlng.lat < b[1] - tolLat || latlng.lat > b[3] + tolLat) return;
        w.lines.forEach(function (line) {
            let prev = null;
            line.forEach(function (c) {
                const pt = map.latLngToContainerPoint([c[1], c[0]]);
                if (prev) {
                    const d = segmentDistance(p, prev, pt);
                    if (d < bestDistance) { bestDistance = d; best = w; }
                }
                prev = pt;
            });
        });
    });
    return best;
}

function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// The card for one (from nhWallAt)
export function nhWallCardHtml(wall) {
    const p = wall.feature.properties;
    let html = `<div class="marker-tip-title">NH Stone Wall Mapper</div><div class="edit-tip-id">OBJECTID ${esc(p.OBJECTID)}</div>`;
    ROWS.forEach(function ([field, label]) {
        let value = p[field];
        if (value == null || value === "") return;
        if (CODES[field] && CODES[field][value] !== undefined) value = CODES[field][value];
        html += `<div class="edit-tip-row"><b>${esc(label)}:</b> ${esc(value)}</div>`;
    });
    html += `<div class="edit-tip-row"><b>Length:</b> ${Math.round(wall.length).toLocaleString()} ft</div>`;
    return html;
}

// "ON" or "OFF"
export function setNhWalls(val) {
    if (!nhWallsAvailable) return;
    if (val === "ON") {
        load();
        if (!nhWallsShown()) layer.addTo(map);
    } else if (nhWallsShown()) {
        map.removeLayer(layer);
    }
    saveSettings({ nhWalls: val === "ON" ? "ON" : "OFF" });
}
