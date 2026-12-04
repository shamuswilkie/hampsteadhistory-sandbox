// The Leaflet map: saved view, and the zoom/locate buttons.
//
// Map layers ("panes") stack in this order, lowest first. Each feature file
// creates its own pane:
//   basemaps (all tiles, including the NH aerials) 200 -> lidar 420
//   -> walls 450 -> wallsNotThere 451

import { saved, saveSettings } from "./settings.js";

// Default view for a first visit: centred on Hampstead, NH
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

// Bottom-right corner, stacked above the attribution: + / - on top, locate below.
// (Leaflet stacks bottom-corner controls upward, so locate is added first.)
L.control.locate({ position: "bottomright" }).addTo(map);
L.control.zoom({ position: "bottomright" }).addTo(map);
