// The Leaflet map: saved view, and the zoom / locate / home buttons.
//
// Map layers ("panes") stack in this order, lowest first. Each feature file
// creates its own pane:
//   basemaps (all tiles, including the NH aerials) 200 -> lidar 420 -> plans 430
//   -> walls 450 -> wallsNotThere 451

import { saved, saveSettings } from "./settings.js";

// Default view for a first visit (and the home button): centred on Hampstead, NH
const DEFAULT_CENTER = [42.8756, -71.1812];
const DEFAULT_ZOOM = 14;

const startCenter = (Array.isArray(saved.center) && saved.center.length === 2 &&
                     saved.center.every(Number.isFinite)) ? saved.center : DEFAULT_CENTER;
const startZoom = Number.isFinite(saved.zoom) ? saved.zoom : DEFAULT_ZOOM;

export const map = L.map("map", {
    maxZoom: 20,
    zoomControl: false,   // Added below in the bottom-right corner instead
    fadeAnimation: false  // Show tiles as soon as they load (no fade-in), so switching
                          // to a basemap that's already stored in the browser is instant
}).setView(startCenter, startZoom); // Last saved view, or the default

// Remember the map position and zoom whenever the user pans or zooms
map.on("moveend", function () {
    const c = map.getCenter();
    saveSettings({ center: [c.lat, c.lng], zoom: map.getZoom() });
});

// Home button: back to the default view of Hampstead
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
            map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
        });
        return bar;
    }
});

// Bottom-right corner, stacked above the attribution, from the top:
// + / -, then "show me where I am", then home.
// (Leaflet stacks bottom-corner controls upward, so they're added bottom first.)
// On phones and small screens base.css lays them out in one row instead:
// - +, home, then "show me where I am" in the corner.
new HomeControl().addTo(map);
L.control.locate({ position: "bottomright" }).addTo(map);
L.control.zoom({ position: "bottomright" }).addTo(map);
