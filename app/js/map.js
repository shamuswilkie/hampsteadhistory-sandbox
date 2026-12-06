// The Leaflet map: saved view, zooming, and the zoom / locate / home buttons.
//
// Map layers ("panes") stack in this order, lowest first. Each feature file
// creates its own pane:
//   basemaps (all tiles, including the NH aerials) 200 -> lidar 420 -> plans 430
//   -> walls 450 -> wallsNotThere 451

import { saved, saveSettings } from "./settings.js";

// The whole town of Hampstead, NH: the box around its boundary (NH DOT town
// boundaries, from NH GRANIT). A first visit and the home button show all of
// it, at whatever zoom fits the screen (about 13 on a desktop, 12 on a phone).
const TOWN_BOUNDS = L.latLngBounds([42.8535, -71.2194], [42.9123, -71.1065]);
const TOWN_PADDING = [10, 10];   // Pixels kept clear around the town

function showWholeTown() {
    map.fitBounds(TOWN_BOUNDS, { padding: TOWN_PADDING });
}

const hasSavedView = Array.isArray(saved.center) && saved.center.length === 2 &&
                     saved.center.every(Number.isFinite) && Number.isFinite(saved.zoom);

// ---------- Zoom steps ----------
// The map can stop between whole zoom levels (one whole level doubles or
// halves the scale). A mouse wheel notch, the + / - buttons and the keyboard's
// + / - move ZOOM_STEP; with Ctrl held, a wheel notch or a button press moves
// FINE_STEP. Trackpads and pinches zoom smoothly, as far as you move.
export const ZOOM_STEP = 0.5;
export const FINE_STEP = 0.1;

// Tiled layers (aerials, LiDAR, topo...) come in whole zoom levels. Between
// levels Leaflet would switch to the nearest level, dropping the tiles on
// screen (and any still loading) and asking for a new set every other half
// step, which flashes. Instead a layer keeps its tile level, enlarging its
// tiles, while the map is up to TILE_STRETCH levels closer in than that
// level; otherwise it takes the level just below the map's zoom (rounding up
// from .6). Tiles are never shrunk, which would need more of them.
const TILE_STRETCH = 0.6;   // Tiles shown up to about 1.5 times their size

function tileLevelFor(zoom, current) {
    if (current !== undefined && zoom >= current && zoom - current <= TILE_STRETCH) return current;
    return Math.floor(zoom + 0.4);
}
const originalSetView = L.GridLayer.prototype._setView;
const originalClampZoom = L.GridLayer.prototype._clampZoom;
L.GridLayer.include({
    _setView: function (center, zoom, noPrune, noUpdate) {
        this._viewZoom = zoom;
        try { return originalSetView.call(this, center, zoom, noPrune, noUpdate); }
        finally { this._viewZoom = undefined; }
    },
    _clampZoom: function (tileZoom) {
        const z = this._viewZoom;
        if (z !== undefined) tileZoom = tileLevelFor(z, this._tileZoom);
        return originalClampZoom.call(this, tileZoom);
    }
});

export const map = L.map("map", {
    maxZoom: 20,
    zoomSnap: 0,             // Any zoom, not only whole levels
    zoomDelta: ZOOM_STEP,    // + / - buttons and keys; also double click
    scrollWheelZoom: false,  // The wheel is handled below
    zoomControl: false,   // Added below in the bottom-right corner instead
    fadeAnimation: false  // Show tiles as soon as they load (no fade-in), so switching
                          // to a basemap that's already stored in the browser is instant
});

// Last saved view, or the whole town
if (hasSavedView) map.setView(saved.center, saved.zoom);
else showWholeTown();

// Remember the map position and zoom whenever the user pans or zooms
map.on("moveend", function () {
    const c = map.getCenter();
    saveSettings({ center: [c.lat, c.lng], zoom: map.getZoom() });
});

// Home button: back to the whole town
const HomeControl = L.Control.extend({
    options: { position: "bottomright" },

    onAdd: function () {
        const bar = L.DomUtil.create("div", "leaflet-bar leaflet-control home-control");
        const button = L.DomUtil.create("a", "home-button", bar);
        button.href = "#";
        button.title = "Back to Hampstead";
        button.setAttribute("role", "button");
        button.setAttribute("aria-label", "Back to Hampstead");
        button.innerHTML =
            '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
            '<path fill="currentColor" d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/></svg>';

        L.DomEvent.disableClickPropagation(bar);
        L.DomEvent.on(button, "click", function (e) {
            L.DomEvent.preventDefault(e);
            showWholeTown();
        });
        return bar;
    }
});

// The lowest row of the bottom-right buttons, on screen (the home button on a
// desktop, the whole row on a phone): the loading notice lines up with it
// (loading.js) and the basemap list stops above it (basemaps.js)
export function bottomButtonsRow() {
    const controls = [...document.querySelectorAll(".leaflet-bottom.leaflet-right .leaflet-control")]
        .filter(el => !el.classList.contains("leaflet-control-attribution") && el.offsetParent !== null)
        .map(el => el.getBoundingClientRect())
        .filter(r => r.height > 0);
    if (!controls.length) return null;
    const lowest = Math.max(...controls.map(r => r.bottom));
    const row = controls.filter(r => r.bottom > lowest - 4);
    return {
        top: Math.min(...row.map(r => r.top)),
        bottom: lowest,
        left: Math.min(...row.map(r => r.left))
    };
}

// Bottom-right corner, stacked above the attribution, from the top:
// + / -, then "show me where I am", then home.
// (Leaflet stacks bottom-corner controls upward, so they're added bottom first.)
// On phones and small screens base.css lays them out in one row instead:
// - +, home, then "show me where I am" in the corner.
new HomeControl().addTo(map);
L.control.locate({ position: "bottomright" }).addTo(map);

// + / -: ZOOM_STEP a press, FINE_STEP with Ctrl (or ⌘ on a Mac)
const zoomButtons = L.control.zoom({
    position: "bottomright",
    zoomInTitle: "Zoom in (Ctrl: a little)",
    zoomOutTitle: "Zoom out (Ctrl: a little)"
});
zoomButtons._zoomIn = function (e) {
    if (!this._disabled && this._map._zoom < this._map.getMaxZoom()) this._map.zoomIn(e && (e.ctrlKey || e.metaKey) ? FINE_STEP : ZOOM_STEP);
};
zoomButtons._zoomOut = function (e) {
    if (!this._disabled && this._map._zoom > this._map.getMinZoom()) this._map.zoomOut(e && (e.ctrlKey || e.metaKey) ? FINE_STEP : ZOOM_STEP);
};
zoomButtons.addTo(map);

// ---------- Mouse wheel, trackpad and pinch ----------
// A wheel notch zooms ZOOM_STEP about the pointer (FINE_STEP with Ctrl, which
// otherwise would zoom the whole page). Trackpad scrolling zooms in proportion
// to how far you scroll, and a trackpad pinch (which browsers send as a
// Ctrl-wheel with small steps) zooms as far as you pinch. Steps that arrive
// while a zoom is still moving are added up and done when it ends.
const NOTCH_PX = 100;      // A wheel notch, in the browser's units (lines are about 33)
const WHEEL_WAIT_MS = 40;  // Steps closer than this are done together
let wheelPending = 0, wheelPoint = null, wheelTimer = null;

map.getContainer().addEventListener("wheel", function (e) {
    e.preventDefault();   // No page scrolling, and no page zoom with Ctrl
    let dy = e.deltaY || (e.shiftKey ? e.deltaX : 0);
    if (e.deltaMode === 1) dy *= 33;          // Lines
    else if (e.deltaMode === 2) dy *= 300;    // Pages
    const notch = e.deltaMode !== 0 || Math.abs(dy) >= NOTCH_PX / 2;
    let change;
    if (e.ctrlKey && !notch) change = -dy / 100 / Math.LN2;            // Pinch: as far as pinched
    else change = -dy / NOTCH_PX * (e.ctrlKey || e.metaKey ? FINE_STEP : ZOOM_STEP);
    wheelPending += change;
    wheelPoint = map.mouseEventToContainerPoint(e);
    if (!wheelTimer) wheelTimer = setTimeout(applyWheel, WHEEL_WAIT_MS);
}, { passive: false });

function applyWheel() {
    wheelTimer = null;
    if (!wheelPending) return;
    if (map._animatingZoom) { map.once("zoomend", applyWheel); return; }   // After the zoom under way
    const from = map.getZoom();
    const to = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), from + wheelPending));
    wheelPending = 0;
    if (to === from) return;
    // Notches glide; the small steady steps of a trackpad follow your fingers
    map.setZoomAround(wheelPoint, to, { animate: Math.abs(to - from) >= 0.2 });
}
