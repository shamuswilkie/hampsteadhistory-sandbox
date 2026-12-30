// The 1899 Noyes map's building squares and names, drawn over its cleaned
// image (basemaps.js "Noyes Hampstead (1899)", whose own squares, numbers and
// letters were taken off), so they stay upright and sharp however the image is
// bent to fit the ground.
//
// app/data/NoyesLabels.geojson, placed in the editor's 1899 Noyes layer
// (edit.js): each one's point (a square's middle, or a corner's spot), Kind
// (house: a filled square; school, store, church, townhall, depot: an open
// one; corner, place: just the name, corners in capitals), Text, Angle (the
// square's turn, degrees clockwise from east), TextAngle (the name's: it runs
// out from the square that way, turned the other way up when it points left so
// it reads left to right), Label (where a name pulled away from its square
// starts, [lat, lng]: a dashed leader joins them, curved through Via when set),
// Landmark (the landmark it is: its 1899 Noyes map name, landmarks.js),
// Placed (moved in the editor: "Place from the map" leaves it), Px, Py (where
// it is on the map's image).
// Shown with the Noyes map, and in the editor while its layer is being edited.
// app/data/NoyesStyle.json: fontMetres and squareMetres, sizes on the ground
// (so they grow and shrink with the map), and the editor's nearMetres and
// nearDegrees (which names turn with the one being turned).

import { map } from "./map.js";
import { fetchJSON } from "./utils.js";
import { presetName } from "./presets.js";
import { oldMapLayer } from "./basemaps.js";

export const NOYES_MAP = "Noyes Hampstead (1899)";
export const NOYES_KINDS = {
    house: { label: "House", square: "filled" },
    school: { label: "School", square: "open" },
    store: { label: "Store", square: "open" },
    church: { label: "Church", square: "open" },
    townhall: { label: "Town hall", square: "open" },
    depot: { label: "Depot", square: "open" },
    corner: { label: "Corner (just its name, in capitals)", square: null },
    place: { label: "Place name (just its name)", square: null }
};
const INK = "#221a12";
const FONT = "'IM Fell English', Georgia, serif";
const editing = presetName === "edit";

let labels = null;     // NoyesLabels.geojson's features (the editor's, while editing)
let style = { fontMetres: 26, squareMetres: 40, nearMetres: 150, nearDegrees: 10 };
let live = null;       // The editor's: { id, latlng } of the one being dragged

export function noyesStyle() { return style; }
export function noyesLabels() { return labels || []; }

// The landmark's name on the Noyes map, from a label linked to it
export function noyesNameFor(landmarkId) {
    if (!labels || landmarkId == null) return null;
    const f = labels.find(x => x.properties.Landmark != null && Number(x.properties.Landmark) === Number(landmarkId));
    return f ? f.properties.Text || null : null;
}

// ---------- Geometry (screen pixels in the map's layer) ----------

function pointOf(f) {
    const g = f.geometry;
    if (!g) return null;
    const c = g.type === "MultiPoint" ? g.coordinates[0] : g.coordinates;
    return c ? L.latLng(c[1], c[0]) : null;
}
function pxPerMetre() {
    const c = map.getCenter();
    return 256 * Math.pow(2, map.getZoom()) / (40075016.686 * Math.cos(c.lat * Math.PI / 180));
}
const rad = d => d * Math.PI / 180;

// Where its parts are, at this zoom: the square's middle p and size s, where
// the name starts (start) and which way it runs (angle), the leader (from the
// square's edge to the name, through via)
export function noyesLayout(props, latlng, ppm) {
    ppm = ppm || pxPerMetre();
    const kind = NOYES_KINDS[props.Kind] || NOYES_KINDS.house;
    const p = map.latLngToLayerPoint(latlng);
    const s = kind.square ? style.squareMetres * ppm : 0;
    const fontPx = style.fontMetres * ppm;
    const angle = props.TextAngle == null ? 0 : Number(props.TextAngle);
    const u = L.point(Math.cos(rad(angle)), Math.sin(rad(angle)));
    let anchor = p, gap, leader = null;
    if (Array.isArray(props.Label)) {
        anchor = map.latLngToLayerPoint(L.latLng(props.Label[0], props.Label[1]));
        gap = fontPx * 0.15;
        leader = curve(p, anchor, Array.isArray(props.Via) ? map.latLngToLayerPoint(L.latLng(props.Via[0], props.Via[1])) : null,
            s ? s * 0.75 : fontPx * 0.3, fontPx * 0.25);
    } else {
        gap = s ? s * 0.75 + fontPx * 0.15 : fontPx * 0.25;
    }
    const start = anchor.add(u.multiplyBy(gap));
    return { p: p, s: s, fontPx: fontPx, angle: angle, u: u, anchor: anchor, start: start, leader: leader, kind: kind };
}

// From a to b, straight or bent through v, cut back r1 from a and r2 from b
function curve(a, b, v, r1, r2) {
    const mid = v || a.add(b).divideBy(2);
    const c = mid.multiplyBy(2).subtract(a.add(b).divideBy(2));
    const at = t => L.point((1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y);
    const n = v ? Math.max(24, Math.ceil((a.distanceTo(mid) + mid.distanceTo(b)) / 3)) : 1;
    let pts = [];
    for (let i = 0; i <= n; i++) pts.push(at(i / n));
    if (!v) {
        const len = a.distanceTo(b);
        if (len <= r1 + r2) return null;
        pts = [a.add(b.subtract(a).multiplyBy(r1 / len)), b.add(a.subtract(b).multiplyBy(r2 / len))];
    } else {
        pts = pts.filter(q => q.distanceTo(a) >= r1 && q.distanceTo(b) >= r2);
        if (pts.length < 2) return null;
    }
    return pts;
}

// ---------- The layer ----------

const SVG = "http://www.w3.org/2000/svg";
const NoyesLayer = L.Layer.extend({
    onAdd: function () {
        if (!map.getPane("noyesPane")) {
            const pane = map.createPane("noyesPane");
            pane.style.zIndex = 450;   // Over the tiles and walls, under the pins
            pane.style.pointerEvents = "none";
        }
        this._svg = document.createElementNS(SVG, "svg");
        this._svg.setAttribute("class", "noyes-svg leaflet-zoom-hide");
        map.getPane("noyesPane").appendChild(this._svg);
        map.on("zoomend viewreset moveend resize", this._draw, this);
        this._draw();
    },
    onRemove: function () {
        map.off("zoomend viewreset moveend resize", this._draw, this);
        this._svg.remove();
    },
    _draw: function () {
        const svg = this._svg;
        if (!svg) return;
        const size = map.getSize(), pad = 0.5;
        const min = map.containerPointToLayerPoint([-size.x * pad, -size.y * pad]);
        const w = size.x * (1 + 2 * pad), h = size.y * (1 + 2 * pad);
        L.DomUtil.setPosition(svg, min);
        svg.setAttribute("width", w);
        svg.setAttribute("height", h);
        svg.setAttribute("viewBox", `${min.x} ${min.y} ${w} ${h}`);
        const ppm = pxPerMetre();
        const bounds = map.getBounds().pad(pad);
        let out = "";
        (labels || []).forEach(function (f) {
            const pr = f.properties;
            const ll = live && live.id === pr.id ? live.latlng : pointOf(f);
            if (!ll || !bounds.contains(ll)) return;
            const props = live && live.id === pr.id && live.props ? live.props : pr;
            out += labelSvg(props, ll, ppm);
        });
        svg.innerHTML = out;
    }
});

function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function labelSvg(props, latlng, ppm) {
    const k = noyesLayout(props, latlng, ppm);
    let svg = "";
    if (k.s) {
        const a = props.Angle == null ? 0 : Number(props.Angle);
        const half = k.s / 2;
        const sw = Math.max(0.8, k.s * 0.13);
        svg += `<rect x="${(k.p.x - half).toFixed(1)}" y="${(k.p.y - half).toFixed(1)}" width="${k.s.toFixed(1)}" height="${k.s.toFixed(1)}" ` +
            `transform="rotate(${a.toFixed(1)} ${k.p.x.toFixed(1)} ${k.p.y.toFixed(1)})" ` +
            (k.kind.square === "filled" ? `fill="${INK}"` : `fill="none" stroke="${INK}" stroke-width="${sw.toFixed(2)}"`) + `/>`;
    }
    if (k.leader) {
        svg += `<path d="M${k.leader.map(q => q.x.toFixed(1) + " " + q.y.toFixed(1)).join(" L")}" fill="none" stroke="${INK}" ` +
            `stroke-width="${Math.max(0.6, k.fontPx * 0.06).toFixed(2)}" stroke-dasharray="${(k.fontPx * 0.25).toFixed(1)} ${(k.fontPx * 0.2).toFixed(1)}"/>`;
    }
    const text = props.Kind === "corner" ? String(props.Text || "").toUpperCase() : String(props.Text || "");
    if (text && k.fontPx >= 2.5) {
        const left = Math.cos(rad(k.angle)) < -1e-6;   // Pointing left: the other way up, reading left to right
        const turn = left ? k.angle + 180 : k.angle;
        svg += `<text x="${k.start.x.toFixed(1)}" y="${k.start.y.toFixed(1)}" font-size="${k.fontPx.toFixed(1)}" ` +
            `text-anchor="${left ? "end" : "start"}" dominant-baseline="central" fill="${INK}" font-family="${FONT}" ` +
            `transform="rotate(${turn.toFixed(1)} ${k.start.x.toFixed(1)} ${k.start.y.toFixed(1)})">${esc(text)}</text>`;
    }
    return svg;
}

const layer = new NoyesLayer();

// ---------- Showing it: with its map, or in the editor ----------

let forced = false;   // The editor's 1899 Noyes layer is being edited: shown with or without the map
function sync() {
    const tiles = oldMapLayer(NOYES_MAP);
    const on = Boolean(labels && ((tiles && map.hasLayer(tiles)) || forced));
    if (on && !map.hasLayer(layer)) layer.addTo(map);
    if (!on && map.hasLayer(layer)) map.removeLayer(layer);
    if (on) layer._draw();
}
const tiles = oldMapLayer(NOYES_MAP);
if (tiles) tiles.on("add remove", () => setTimeout(sync, 0));

// The editor (edit.js) hands its labels over, and the one being dragged
export function setNoyesData(features) {
    labels = features;
    sync();
}
export function setNoyesShown(on) {
    forced = on;
    sync();
}
export function setNoyesLive(state) {
    live = state;
    if (map.hasLayer(layer)) layer._draw();
}
export function setNoyesStyle(s) {
    style = Object.assign({}, style, s);
    if (map.hasLayer(layer)) layer._draw();
}

// The font's file (assets/fonts): the names wait for it, so they're measured right
const font = new FontFace("IM Fell English", `url(${new URL("../../assets/fonts/IMFellEnglish-Regular.ttf", import.meta.url).href})`);
font.load().then(f => { document.fonts.add(f); if (map.hasLayer(layer)) layer._draw(); }).catch(() => {});

if (!editing) {
    fetchJSON(new URL("../data/NoyesLabels.geojson", import.meta.url), function (fc) { labels = (fc && fc.features) || []; sync(); map.fire("noyesloaded"); });
}
// The sizes (NoyesStyle.json): ready once read (the editor waits for it before its own)
export const noyesStyleReady = new Promise(function (done) {
    fetch(new URL("../data/NoyesStyle.json", import.meta.url), { cache: "no-cache" }).then(r => r.json())
        .then(s => { if (s) setNoyesStyle(s); }).catch(() => {}).finally(done);
});
