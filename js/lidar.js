// LiDAR hillshade overlay (NH GRANIT 2022 bare earth, NW and NE), its opacity
// and its blend mode. The buttons and slider for these are in panel.js.
//
// Whenever LiDAR is turned on/off or its opacity changes, this fires a
// "lidarchange" event on the map so other features (walls.js) can react.

import { map } from "./map.js";
import { saved, saveSettings } from "./settings.js";
import { nhImageLayer } from "./basemaps.js";

// How the LiDAR combines with the basemap under it (CSS blend modes):
// "normal" (just transparency), "multiply" (darkens the basemap where the
// hillshade is dark) or "soft-light" (adds relief while keeping the basemap's colors)
const BLEND_MODES = ["normal", "multiply", "soft-light"];

// Saved choices, or the defaults: LiDAR off, 80% opacity, normal blend
export const startLidar = ["NW", "NE", "OFF"].includes(saved.lidar) ? saved.lidar : "OFF";
export const startBlend = BLEND_MODES.includes(saved.blend) ? saved.blend : "normal";
export const startOpacity = (typeof saved.opacity === "number" && saved.opacity >= 0 && saved.opacity <= 100)
    ? saved.opacity : 80;

let opacity = startOpacity; // 0-100
let activeLidar = null;     // The LiDAR layer showing, or null when off

// LiDAR overlays are drawn in their own pane, above the basemap
map.createPane("lidar").style.zIndex = 420;

const lidarLayers = {
    // "jpgpng" keeps the overlay see-through outside New Hampshire (e.g. at the Massachusetts border)
    NW: nhImageLayer("LiDAR_Bare_Earth_NW_HS_NH_2022_img", "NH GRANIT / UNH", { pane: "lidar", opacity: opacity / 100, format: "jpgpng" }),
    NE: nhImageLayer("LiDAR_Bare_Earth_NE_HS_NH_2022_img", "NH GRANIT / UNH", { pane: "lidar", opacity: opacity / 100, format: "jpgpng" })
};

export function isLidarOn() {
    return Boolean(activeLidar);
}

export function getLidarOpacity() {
    return opacity;
}

// LiDAR: "NW", "NE" or "OFF"
export function setLidar(val) {
    if (activeLidar) {
        map.removeLayer(activeLidar);
        activeLidar = null;
    }
    if (val !== "OFF") {
        activeLidar = lidarLayers[val];
        activeLidar.setOpacity(opacity / 100);
        activeLidar.addTo(map);
    }
    saveSettings({ lidar: val });
    map.fire("lidarchange");
}

// Opacity 0-100, applied live (e.g. while the slider moves)
export function setLidarOpacity(value) {
    opacity = value;
    if (activeLidar) activeLidar.setOpacity(opacity / 100);
    map.fire("lidarchange");
}

// Remember the opacity (e.g. once the user lets go of the slider)
export function saveLidarOpacity() {
    saveSettings({ opacity: opacity });
}

// Blend: one of BLEND_MODES, applied to the whole LiDAR pane
export function setBlend(mode) {
    map.getPane("lidar").style.mixBlendMode = mode;
    saveSettings({ blend: mode });
}
