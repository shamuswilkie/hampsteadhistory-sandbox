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
// starts, [lat, lng]: a leader joins them, curved through Via when set),
// Landmark (the landmark it is: its 1899 Noyes map name, landmarks.js),
// Placed (moved in the editor: "Place from the map" leaves it), Px, Py (where
// it is on the map's image).
// Shown with the Noyes map, and in the editor while its layer is being edited.
// app/data/NoyesStyle.json: fontMetres and squareMetres, sizes on the ground
// (so they grow and shrink with the map), and the editor's nearMetres and
// nearDegrees (which names turn with the one being turned).
// A label with Paper set has a break in the map's ink under its name, PaperMetres
// past it (PAPER_REACH when blank): baked into the map's image, with paper
// round every label, by tools/oldmaps/bake_noyes.py. Until the map is baked
// again, the editor can preview new breaks as patches of the map's own paper
// (assets/oldmaps/noyes-paper.webp), as see-through as the map. The editor can take
// the patches off to see under them.

import { map } from "./map.js";
import { fetchJSON } from "./utils.js";
import { presetName } from "./presets.js";
import { oldMapLayer, oldMapLabels } from "./basemaps.js";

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
const LEADER_WIDTH = 0.12;   // A leader line's width, as a share of the names' size (tools/oldmaps/bake_noyes.py clears ink round it)
const FONT = "'IM Fell English', Georgia, serif";
const editing = presetName === "edit";

let labels = null;     // NoyesLabels.geojson's features (the editor's, while editing)
let style = { fontMetres: 26, squareMetres: 40, nearMetres: 150, nearDegrees: 10 };
export const PAPER_REACH = 12;   // Metres the paper reaches past a name, when its PaperMetres is blank
let live = null;       // The editor's: { id, latlng } of the one being dragged
let paperOn = false;   // The editor's preview of the paper under names (the map's image has it baked in: tools/oldmaps/bake_noyes.py)
let hoverId = null;    // The one under the pointer (the editor)    // The paper behind each name (the editor can take it off)
let pick = null;       // The editor's: called with a label's id when its name or square is clicked
const PAPER = new URL("../../assets/oldmaps/noyes-paper.webp", import.meta.url).href;
const PAPER_SIZE = 1024, PAPER_METRES = 1.007;   // Its pixels, and ground metres per pixel (the scan's)

// A name's width in pixels, in the map's font
const measure = document.createElement("canvas").getContext("2d");
export function noyesTextWidth(text, px) {
    measure.font = `${px}px ${FONT}`;
    return measure.measureText(text).width;
}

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
        const via = Array.isArray(props.Via) ? map.latLngToLayerPoint(L.latLng(props.Via[0], props.Via[1])) : null;
        // It leaves the square a clear gap from its edge, whichever way it goes (a corner is further out)
        let r1 = fontPx * 0.3;
        if (s) {
            const toward = via ? via.multiplyBy(2).subtract(p.add(anchor).divideBy(2)) : anchor;   // Its first direction
            const t = Math.atan2(toward.y - p.y, toward.x - p.x) - rad(props.Angle == null ? 0 : Number(props.Angle));
            const lw = fontPx * LEADER_WIDTH;
            r1 = (s / 2) / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))) + lw * 1.5;
        }
        leader = curve(p, anchor, via, r1, fontPx * 0.25);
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
        this._svg.setAttribute("class", "noyes-svg");   // Not hidden while zooming: stretched with the map (_follow)
        this._svg.style.transformOrigin = "0 0";
        map.getPane("noyesPane").appendChild(this._svg);
        // The editor: the pointer over a name or square marks its point, a click picks it
        const svg = this._svg;
        let down = null;
        const idOf = e => { const g = e.target.closest && e.target.closest("g[data-id]"); return g ? Number(g.getAttribute("data-id")) : null; };
        svg.addEventListener("mouseover", function (e) {
            const id = idOf(e);
            if (id === hoverId) return;
            hoverId = id;
            svg.querySelectorAll("g.noyes-hover").forEach(g => g.classList.remove("noyes-hover"));
            const g = id != null ? svg.querySelector(`g[data-id="${id}"]`) : null;
            if (g) g.classList.add("noyes-hover");
        });
        svg.addEventListener("mouseout", function (e) {
            if (e.relatedTarget && svg.contains(e.relatedTarget) && idOf({ target: e.relatedTarget }) === hoverId) return;
            hoverId = null;
            svg.querySelectorAll("g.noyes-hover").forEach(g => g.classList.remove("noyes-hover"));
        });
        svg.addEventListener("mousedown", e => { down = [e.clientX, e.clientY]; });
        svg.addEventListener("click", function (e) {
            const id = idOf(e);
            if (id == null || !pick || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
            e.stopPropagation();   // Not a click on the map too
            pick(id);
        });
        map.on("zoomend viewreset moveend resize", this._draw, this);
        map.on("zoom", this._followZoom, this);         // Each step of a glide or pinch
        map.on("zoomanim", this._followAnim, this);     // Button and double-click zooms
        this._draw();
    },
    onRemove: function () {
        map.off("zoomend viewreset moveend resize", this._draw, this);
        map.off("zoom", this._followZoom, this);
        map.off("zoomanim", this._followAnim, this);
        this._svg.remove();
    },
    // While zooming: the last drawing stretched and shifted to the view at
    // (center, zoom), as canvaslayer.js (and Leaflet's own renderers) do, so the
    // labels move with the map instead of staying behind; drawn anew at zoomend
    _followZoom: function () { this._follow(map.getCenter(), map.getZoom()); },
    _followAnim: function (e) { this._follow(e.center, e.zoom); },
    _follow: function (center, zoom) {
        if (!this._svg || this._drawnZoom == null) return;
        const scale = map.getZoomScale(zoom, this._drawnZoom);
        const topLeft = map.getSize().multiplyBy(0.5 + 0.5).multiplyBy(-scale)
            .add(map.project(this._drawnCenter, zoom))
            .subtract(map._getNewPixelOrigin(center, zoom));
        L.DomUtil.setTransform(this._svg, topLeft, scale);
    },
    _draw: function () {
        const svg = this._svg;
        if (!svg) return;
        const size = map.getSize(), pad = 0.5;
        const min = map.containerPointToLayerPoint([-size.x * pad, -size.y * pad]);
        const w = size.x * (1 + 2 * pad), h = size.y * (1 + 2 * pad);
        L.DomUtil.setPosition(svg, min);
        this._drawnCenter = map.getCenter(); this._drawnZoom = map.getZoom();
        svg.setAttribute("width", w);
        svg.setAttribute("height", h);
        svg.setAttribute("viewBox", `${min.x} ${min.y} ${w} ${h}`);
        const ppm = pxPerMetre();
        const bounds = map.getBounds().pad(pad);
        const papers = { svg: "", filters: "", sizes: {} };
        let out = "";
        const fontPx = style.fontMetres * ppm;
        (labels || []).forEach(function (f) {
            const pr = f.properties;
            const ll = live && live.id === pr.id ? live.latlng : pointOf(f);
            if (!ll || !bounds.contains(ll)) return;
            const props = live && live.id === pr.id && live.props ? live.props : pr;
            const parts = labelSvg(props, ll, ppm);
            if (parts.paper) {
                // One soft edge for each reach: as wide as the paper reaches past the name
                const reach = parts.reach;
                if (!papers.sizes[reach]) {
                    papers.sizes[reach] = "noyes-feather-" + Object.keys(papers.sizes).length;
                    papers.filters += `<filter id="${papers.sizes[reach]}" x="-20%" y="-50%" width="140%" height="200%">` +
                        `<feGaussianBlur in="SourceAlpha" stdDeviation="${Math.max(0.5, reach * ppm * 0.45, style.fontMetres * ppm * 0.0375).toFixed(2)}" result="soft"/>` +
                        `<feComposite in="SourceGraphic" in2="soft" operator="in"/></filter>`;
                }
                papers.svg += parts.paper.replace("<rect ", `<rect filter="url(#${papers.sizes[reach]})" `);
            }
            const cls = [pr.id === hoverId ? "noyes-hover" : "", pr.ToCheck ? "noyes-review" : ""].filter(Boolean).join(" ");   // Needs review: outlined (edit.css)
            out += `<g data-id="${pr.id}"${cls ? ` class="${cls}"` : ""}>${parts.svg}</g>`;
        });
        const tile = PAPER_SIZE * PAPER_METRES * ppm;
        const defs = `<defs><pattern id="noyes-paper" patternUnits="userSpaceOnUse" width="${tile.toFixed(1)}" height="${tile.toFixed(1)}">` +
            `<image href="${PAPER}" width="${tile.toFixed(1)}" height="${tile.toFixed(1)}" preserveAspectRatio="none"/></pattern>` +
            papers.filters + `</defs>` +
            `<style>.noyes-svg .noyes-hit{pointer-events:${pick ? "all" : "none"};cursor:pointer}` +
            `.noyes-svg .noyes-ring{display:none}.noyes-svg .noyes-hover .noyes-ring{display:inline}` +
            `.noyes-svg .noyes-hover text{fill:#c0392b}.noyes-svg .noyes-hover rect.noyes-sq{fill:#c0392b;stroke:#c0392b}</style>`;
        const tiles = oldMapLayer(NOYES_MAP);
        const seeThrough = tiles && tiles.options.opacity != null ? tiles.options.opacity : 1;
        svg.innerHTML = defs + (paperOn ? `<g class="noyes-papers" opacity="${seeThrough}">${papers.svg}</g>` : "") + out;
    }
});

function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// Its parts: svg (square, leader, name, and in the editor a spot to click
// and a ring at its point) and paper (the patch under its name)
function labelSvg(props, latlng, ppm) {
    const k = noyesLayout(props, latlng, ppm);
    let svg = "", paper = "", reach = 0;
    const f1 = v => v.toFixed(1);
    if (k.s) {
        const a = props.Angle == null ? 0 : Number(props.Angle);
        const rot = `transform="rotate(${f1(a)} ${f1(k.p.x)} ${f1(k.p.y)})"`;
        if (k.kind.square === "filled") {
            svg += `<rect class="noyes-sq" x="${f1(k.p.x - k.s / 2)}" y="${f1(k.p.y - k.s / 2)}" width="${f1(k.s)}" height="${f1(k.s)}" rx="${f1(ppm)}" ${rot} fill="${INK}"/>`;
        } else {
            // Its line inside the square's edge, so it is as big as a filled one
            const sw = Math.max(0.8, k.s * 0.13), s = Math.max(0.5, k.s - sw);
            svg += `<rect class="noyes-sq" x="${f1(k.p.x - s / 2)}" y="${f1(k.p.y - s / 2)}" width="${f1(s)}" height="${f1(s)}" ${rot} ` +
                `fill="none" stroke="${INK}" stroke-width="${sw.toFixed(2)}"/>`;
        }
        if (pick) svg += `<rect class="noyes-hit" x="${f1(k.p.x - k.s / 2)}" y="${f1(k.p.y - k.s / 2)}" width="${f1(k.s)}" height="${f1(k.s)}" ${rot} fill="none"/>`;
    }
    if (k.leader) {
        svg += `<path d="M${k.leader.map(q => q.x.toFixed(1) + " " + q.y.toFixed(1)).join(" L")}" fill="none" stroke="${INK}" ` +
            `stroke-width="${Math.max(1.2, k.fontPx * LEADER_WIDTH).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    const text = props.Kind === "corner" ? String(props.Text || "").toUpperCase() : String(props.Text || "");
    if (text && k.fontPx >= 2.5) {
        const left = Math.cos(rad(k.angle)) < -1e-6;   // Pointing left: the other way up, reading left to right
        const turn = left ? k.angle + 180 : k.angle;
        // The name's box, turned with it: the paper under it, and the spot to click
        const tw = noyesTextWidth(text, k.fontPx);
        const rot = `transform="rotate(${f1(turn)} ${f1(k.start.x)} ${f1(k.start.y)})"`;
        const boxOf = function (pad) {
            const x0 = (left ? k.start.x - tw : k.start.x) - pad, y0 = k.start.y - k.fontPx * 0.5 - pad;
            return `x="${f1(x0)}" y="${f1(y0)}" width="${f1(tw + 2 * pad)}" height="${f1(k.fontPx + 2 * pad)}" rx="${f1(pad)}" ${rot}`;
        };
        if (props.Paper === true) {
            reach = props.PaperMetres == null || !isFinite(props.PaperMetres) ? PAPER_REACH : Math.max(0, Number(props.PaperMetres));
            paper += `<rect ${boxOf(Math.max(1, reach * ppm + k.fontPx * 0.1))} fill="url(#noyes-paper)"/>`;
        }
        if (pick) svg += `<rect class="noyes-hit" ${boxOf(k.fontPx * 0.15)} fill="none"/>`;
        svg += `<text x="${k.start.x.toFixed(1)}" y="${k.start.y.toFixed(1)}" font-size="${k.fontPx.toFixed(1)}" ` +
            `text-anchor="${left ? "end" : "start"}" dominant-baseline="central" fill="${INK}" font-family="${FONT}" ` +
            `transform="rotate(${turn.toFixed(1)} ${k.start.x.toFixed(1)} ${k.start.y.toFixed(1)})">${esc(text)}</text>`;
    }
    // Where it is: a ring at its point, shown while the pointer is over it (the editor)
    if (pick) svg += `<circle class="noyes-ring" cx="${f1(k.p.x)}" cy="${f1(k.p.y)}" r="${f1(Math.max(9, (k.s || 0) * 0.75 + 5))}" fill="none" stroke="#c0392b" stroke-width="2.5"/>`;
    return { svg: svg, paper: paper, reach: reach };
}

const layer = new NoyesLayer();

// ---------- Showing it: with its map, or in the editor ----------

let forced = false;   // The editor's 1899 Noyes layer is being edited: shown with or without the map
// The website shows the labels inked into the map's image (tools/oldmaps/bake_noyes.py),
// so this layer draws them only in the editor, while its 1899 Noyes layer is
// edited, over the map made without them (noyes-1899-nobreaks: no labels, no
// breaks), unless the editor asks to see the map as published
let published = false;
function sync() {
    const on = Boolean(labels && forced && !published);
    useTiles(forced && !published ? "/noyes-1899-nobreaks/" : "/noyes-1899/");
    // The inked labels (their own image, on the ground) over the map, whenever it shows as published
    const tiles = oldMapLayer(NOYES_MAP), inked = oldMapLabels(NOYES_MAP);
    if (inked) {
        const want = Boolean(tiles && map.hasLayer(tiles) && !(forced && !published));
        if (want && !map.hasLayer(inked)) layInked();
        if (!want && map.hasLayer(inked)) map.removeLayer(inked);
    }
    if (on && !map.hasLayer(layer)) layer.addTo(map);
    if (!on && map.hasLayer(layer)) map.removeLayer(layer);
    if (on) layer._draw();
}
// The inked labels go just over the map, as see-through as it and stacked with it
function layInked() {
    const tiles = oldMapLayer(NOYES_MAP), inked = oldMapLabels(NOYES_MAP);
    if (!tiles || !inked) return;
    if (map.hasLayer(inked)) map.removeLayer(inked);
    inked.setOpacity(tiles.options.opacity == null ? 1 : tiles.options.opacity);
    if (tiles.options.zIndex != null) inked.setZIndex(tiles.options.zIndex);
    inked.addTo(map);   // Added after the map, so over it at the same level
}
const tiles = oldMapLayer(NOYES_MAP);
if (tiles) {
    tiles.on("add", () => setTimeout(function () { const inked = oldMapLabels(NOYES_MAP); if (inked && map.hasLayer(inked)) layInked(); sync(); }, 0));
    tiles.on("remove", () => setTimeout(sync, 0));
    // The paper behind names, and the inked labels, go as see-through as the map
    const setOpacity = tiles.setOpacity;
    tiles.setOpacity = function (o) {
        const back = setOpacity.apply(this, arguments);
        const g = layer._svg && layer._svg.querySelector(".noyes-papers");
        if (g) g.setAttribute("opacity", o);
        const inked = oldMapLabels(NOYES_MAP);
        if (inked) inked.setOpacity(o);
        return back;
    };
    const setZIndex = tiles.setZIndex;
    tiles.setZIndex = function (z) {
        const back = setZIndex.apply(this, arguments);
        const inked = oldMapLabels(NOYES_MAP);
        if (inked) inked.setZIndex(z);
        return back;
    };
}

// The editor (edit.js) hands its labels over, and the one being dragged
export function setNoyesData(features) {
    labels = features;
    sync();
}
export function setNoyesShown(on) {
    forced = on;
    sync();
}
export function setNoyesPublished(on) {
    published = on;
    sync();
}
// Which of the map's images it shows: as published, or without labels and breaks
function useTiles(folder) {
    const tiles = oldMapLayer(NOYES_MAP);
    if (!tiles || !tiles._fileUrl) return;
    const base = tiles._baseUrl || (tiles._baseUrl = tiles._fileUrl);
    const url = base.replace("/noyes-1899/", folder);
    if (url === tiles._fileUrl) return;
    tiles._fileUrl = url;
    tiles._cache = new Map();
    if (map.hasLayer(tiles)) tiles.redraw();
}
export function setNoyesPaper(on) {
    paperOn = on;
    if (map.hasLayer(layer)) layer._draw();
}
export function setNoyesPick(fn) {
    if (pick === fn) return;
    pick = fn;
    if (!fn) hoverId = null;
    if (map.hasLayer(layer)) layer._draw();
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
