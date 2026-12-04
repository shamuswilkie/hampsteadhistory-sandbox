var hampsteadPlansData;
var hampsteadParcelsData;

function FetchJSON(url, callback) {
    fetch(url)
        .then(response => response.json())
        .then(data => {
            callback(data); 
        })
        .catch(error => {
            console.error("Error fetching JSON: ", error);
        });
}

// Plans and parcels aren't drawn on this map yet. They load in the
// background so the map can appear right away without waiting for them.
FetchJSON('data/HampsteadPlans.geojson', function (data) { hampsteadPlansData = data; });
FetchJSON('data/HampsteadParcels.geojson', function (data) { hampsteadParcelsData = data; });

// code.js is loaded with "defer", so the page (including #map) exists by now.
DataLoaded();

function DataLoaded() {

     // ESRI Basemaps

    const apiKey = "AAPK2c931d6d2e7446b0b0e94be61e215b65pUaSLONFZnSdiBijCSI6pJck6ve_7CGCdQcO0-tE58DZlFz1tuy5E9bd1ccm0lIB";

    function getV2Basemap(style) {
        return L.esri.Vector.vectorBasemapLayer(style, {
            apikey: apiKey,
            version: 2
        })
    }

 // 1. Declare state variables FIRST (before slider or map events run)
// These names must match the labels in basemapLayers below exactly.
// Mono walls draw white on these and black on everything else.
const darkBasemaps = new Set([
    "ArcGIS Imagery (2022-2024)",
    "USGS Imagery (2017-2021)",
    "NH Aerial (2021/2022:6in)",
    "NH Aerial (2018:60cm)",
    "NH Aerial (2012:1m)",
    "NH Aerial (2010–2011:1ft)",
    "NH Aerial (1974)",
    "NH Aerial (1962)",
    "ArcGIS Dark Gray",
    "ArcGIS Hillshade (dark)",
    "NH LiDAR Bare Earth (NW)",
    "NH LiDAR Bare Earth (NE)"
]);

let currentBasemapName; // Set once the basemaps are created (saved choice or the default)
let stonewallUseMono = false;
let isDarkBasemap = false;
let activeLidar = null;

// Saved settings: remembered in this browser between visits (localStorage).
// Storage can be unavailable (private browsing, blocked by settings), so every
// read and write is wrapped in try/catch and the map falls back to the defaults.
const SETTINGS_KEY = "hampsteadHistory.lidarMap.settings";

function loadSettings() {
    try {
        return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
    } catch (err) {
        return {};
    }
}

function saveSettings(changes) {
    try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(Object.assign(loadSettings(), changes)));
    } catch (err) {
        // Not saved; the map still works for this visit
    }
}

const saved = loadSettings();

// Defaults for a first visit: LiDAR off, walls off, ArcGIS Imagery, centred on Hampstead
const DEFAULT_CENTER = [42.8756, -71.1812];
const DEFAULT_ZOOM = 14;
const DEFAULT_BASEMAP = "ArcGIS Imagery (2022-2024)";

var opac = (typeof saved.opacity === "number" && saved.opacity >= 0 && saved.opacity <= 100) ? saved.opacity : 80;
const startLidar = ["NW", "NE", "OFF"].includes(saved.lidar) ? saved.lidar : "OFF";
const startWalls = ["MONO", "COLOR", "OFF"].includes(saved.walls) ? saved.walls : "OFF";
const startCenter = (Array.isArray(saved.center) && saved.center.length === 2 &&
                     saved.center.every(Number.isFinite)) ? saved.center : DEFAULT_CENTER;
const startZoom = Number.isFinite(saved.zoom) ? saved.zoom : DEFAULT_ZOOM;

// 2. Initialize map and slider AFTER state variables exist
const map = L.map("map", {
    maxZoom: 20,
    zoomControl: false // Added below in the bottom-right corner instead
}).setView(startCenter, startZoom); // Last saved view, or centred on Hampstead, NH

// Remember the map position and zoom whenever the user pans or zooms
map.on("moveend", function () {
    const c = map.getCenter();
    saveSettings({ center: [c.lat, c.lng], zoom: map.getZoom() });
});

// Bottom-right corner, stacked above the attribution: + / - on top, locate below.
// (Leaflet stacks bottom-corner controls upward, so locate is added first.)
L.control.locate({ position: "bottomright" }).addTo(map);
L.control.zoom({ position: "bottomright" }).addTo(map);

var slider = document.getElementById("slider");
noUiSlider.create(slider, {
    range: { min:[0], max: [100] },
    orientation: "horizontal",
    start: [opac],
    step: 1,
    connect: [true, false],
    tooltips: true
});

const nhBase = ["https:/", "nhgeodata.unh.edu", "image", "rest", "services", "ImageServices"].join("/");


    // Basemaps, grouped under the headings in basemapGroupStarts below.
    // Keep each group's entries together and in this order.
    const basemapLayers = {
        // --- Basic ---
		"ArcGIS Navigation": getV2Basemap("arcgis/navigation"),
		"OpenStreetMaps": getV2Basemap("osm/streets"),
        "ArcGIS Light Gray": getV2Basemap("arcgis/light-gray"),
        "ArcGIS Dark Gray": getV2Basemap("arcgis/dark-gray"),
        // --- Satellite/Aerial ---
        "ArcGIS Imagery (2022-2024)": getV2Basemap("arcgis/imagery"),
		"USGS Imagery (2017-2021)": L.tileLayer.wms(
			"https://basemap.nationalmap.gov/arcgis/services/USGSImageryOnly/MapServer/WMSServer",
			{
				layers: "0",
				format: "image/png",
				minZoom: 0,
				maxZoom: 20,
				transparent: false,
				attribution: "USGS The National Map"
			}
		),
		"NH Aerial (2021/2022:6in)": L.esri.imageMapLayer({
			url: [nhBase, "NH_2021_2022_6in_RGB", "ImageServer"].join("/"),
			format: "jpgpng",
			attribution: "NH GRANIT / USGS"

		}),
		"NH Aerial (2018:60cm)": L.esri.imageMapLayer({
			url: [nhBase, "NH_NAIP_2018_RGB", "ImageServer"].join("/"),
			format: "jpgpng",
			attribution: "NH GRANIT / USDA"
		}),
		"NH Aerial (2012:1m)": L.esri.imageMapLayer({
			url: [nhBase, "NH_NAIP_2012", "ImageServer"].join("/"),
			format: "jpgpng",
			attribution: "NH GRANIT / USDA"
		}),
		"NH Aerial (2010–2011:1ft)":L.esri.imageMapLayer({
			url: [nhBase, "NH_2010_2011_1ft_RGB", "ImageServer"].join("/"),
			format: "jpgpng",
			attribution: "NH GRANIT / UNH"
		}),
		"NH Aerial (1974)": L.esri.imageMapLayer({
			url: [nhBase, "Regional1974Pan", "ImageServer"].join("/"),
			format: "jpgpng",
			attribution: "NH GRANIT / UNH"
		}), 
		"NH Aerial (1962)": L.esri.imageMapLayer({
			url: [nhBase, "Regional1962Pan", "ImageServer"].join("/"),
			format: "jpgpng",
			attribution: "NH GRANIT / UNH"
		}),
        // --- Topo/Terrain ---
		"USA Scanned Topo": L.esri.tiledMapLayer({
			url: "https://server.arcgisonline.com/ArcGIS/rest/services/USA_Topo_Maps/MapServer",
			maxNativeZoom: 15,
			maxZoom: 18,
			attribution: "Esri, National Geographic, USGS"
		}),
		"ArcGIS Topo": getV2Basemap("arcgis/topographic"),
        "ArcGIS Terrain": getV2Basemap("arcgis/terrain"),
        "ArcGIS Hillshade (light)": getV2Basemap("arcgis/hillshade/light"),
        "ArcGIS Hillshade (dark)": getV2Basemap("arcgis/hillshade/dark"),
		"NH LiDAR Bare Earth (NW)": L.esri.imageMapLayer({
			url: [nhBase, "LiDAR_Bare_Earth_NW_HS_NH_2022_img", "ImageServer"].join("/"),
			format: "jpgpng",
			attribution: "NH GRANIT / UNH"
		}),
		"NH LiDAR Bare Earth (NE)": L.esri.imageMapLayer({
			url: [nhBase, "LiDAR_Bare_Earth_NE_HS_NH_2022_img", "ImageServer"].join("/"),
			format: "jpgpng",
			attribution: "NH GRANIT / UNH"
		})
    };

    // Show the saved basemap (if it still exists), otherwise the default
    currentBasemapName = DEFAULT_BASEMAP;
    if (Object.prototype.hasOwnProperty.call(basemapLayers, saved.basemap)) currentBasemapName = saved.basemap;
    isDarkBasemap = (currentBasemapName === "ArcGIS Dark Gray");
    basemapLayers[currentBasemapName].addTo(map);

    // Heading shown in the basemap list just above each named basemap
    const basemapGroupStarts = {
        "ArcGIS Navigation": "Basic",
        "ArcGIS Imagery (2022-2024)": "Satellite/Aerial",
        "USA Scanned Topo": "Topo/Terrain"
    };

    // Leaflet's layer control with category headings added to the basemap list.
    // Leaflet rebuilds the list in _update(), so the headings are re-added there.
    const GroupedLayersControl = L.Control.Layers.extend({
        _update: function () {
            L.Control.Layers.prototype._update.call(this);
            const starts = this.options.groupStarts || {};
            const list = this._baseLayersList;
            list.querySelectorAll("label").forEach(function (label) {
                const heading = starts[label.textContent.trim()];
                if (heading) {
                    const h = L.DomUtil.create("div", "basemap-group-header");
                    h.textContent = heading;
                    list.insertBefore(h, label);
                }
            });
            return this;
        }
    });


// Helper to apply the right blend mode class to the active LiDAR image
function syncLidarBlend(layer) {
    if (!layer || !layer._image) return;
    layer._image.classList.add("lidar-overlay");
    layer._image.classList.toggle("lidar-overlay-dark", isDarkBasemap);
}

function createLidarLayer(direction) {
    const layer = L.esri.imageMapLayer({
        url: [nhBase, `LiDAR_Bare_Earth_${direction}_HS_NH_2022_img`, "ImageServer"].join("/"),
        format: "jpgpng",
        opacity: opac / 100,
        attribution: "NH GRANIT / UNH"
    });

    layer.on("load", function () {
        syncLidarBlend(layer);
    });

    return layer;
}

	const lidarLayers = {
		NW: createLidarLayer("NW"),
		NE: createLidarLayer("NE")
	};

	// The saved LiDAR choice (default: Off) is applied by setLidar() when the tools panel is set up

	// 4. Update active LiDAR opacity live as the slider moves
	slider.noUiSlider.on("update", function (values) {
		opac = parseFloat(values[0]);
		if (activeLidar) {
			activeLidar.setOpacity(opac / 100);
		}
		refreshMonoWalls();
	});

	// Remember the opacity once the user lets go of the slider
	slider.noUiSlider.on("change", function () {
		saveSettings({ opacity: opac });
	});


// 1. Hampstead Stone Walls Setup



function getMonoWallColor() {
    const baseIsDark = darkBasemaps.has(currentBasemapName);
    const lidarMakesItDark = Boolean(activeLidar) && opac > 70;

    return (baseIsDark || lidarMakesItDark) ? "#FFFFFF" : "#000000";
}

// Customize "Not There" fill color, outline color, and overall transparency
const notThereFillColor    = "#848484";
const notThereOutlineColor = "#333333"; // Change to any hex color (e.g., "#555555", "#8B0000", etc.)
const notThereOpacity          = 0.45; // Used in Color mode
const notThereMonoWhiteOpacity = 0.25; // Used in Mono mode when walls are white
const notThereMonoBlackOpacity = 0.35; // Used in Mono mode when walls are black
const blackOutlineColor	   = "#555555";

function StonewallColor(s) {
    if (stonewallUseMono) return getMonoWallColor();

    return s === "Walked"            ? "black" :
           s === "Walked-Plan"       ? "black" :
           s === "Walked-Sparse"     ? "black" :
           s === "Walked-Incomplete" ? "black" :
           s === "Large"             ? "black" :
           s === "Visual"            ? "yellow" :
           s === "Deed"              ? "white" :
           s === "Plan"              ? "white" :
           s === "Plan-Sparse"       ? "white" :
           s === "Lidar"             ? "white" :
           s === "Not There"         ? "#848484" :
           s === "Foundation"        ? "magenta" :
           "cyan";
}

// Calculate pixel diameter so circles represent ~1.0 meter on the ground
function getStoneDiameter() {
    const zoom = map.getZoom();
    // At zoom 18 (~0.6m/px in NH), 2.5px–3px ≈ 1.5m wide; scales 2x per zoom level
    const diameter = 50 * Math.pow(2, zoom - 18);
    // Clamp between 1.5px (town overview) and 14px (max zoom 20)
    return Math.max(1.5, Math.min(8, diameter));
}

const HaloCanvas = L.Canvas.extend({
    options: {
        updateWhenZooming: false
    },
    _updatePoly: function (layer) {
        if (!this._drawing || !layer._parts || !layer._parts.length) return;

        const ctx = this._ctx;
        const parts = layer._parts;
        const origColor = layer.options.color;
        const diameter = layer.options.weight || 4;
        const radius = diameter / 2;
        const status = layer.feature?.properties?.STATUS || "";
        const isNotThere = (status.trim().toLowerCase() === "not there");
        const normalizedColor = (origColor || "").trim().toLowerCase();
        const isBlackFill = (normalizedColor === "#000000" || normalizedColor === "#000" || normalizedColor === "black");
        const rimWidth = Math.max(1, diameter * 0.2);

        let wallAlpha = 1;
        if (isNotThere) {
            if (stonewallUseMono) {
                wallAlpha = isBlackFill ? notThereMonoBlackOpacity : notThereMonoWhiteOpacity;
            } else {
                wallAlpha = notThereOpacity;
            }
        }

        ctx.save();
        ctx.globalAlpha = wallAlpha;

        for (let i = 0; i < parts.length; i++) {
            const pts = parts[i];
            if (!pts.length) continue;

            let distCarry = 0;

            for (let j = 0; j < pts.length; j++) {
                if (j === 0) {
                    drawStone(pts[0].x, pts[0].y);
                    continue;
                }

                const p1 = pts[j - 1];
                const p2 = pts[j];
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const segLen = Math.hypot(dx, dy);
                if (segLen === 0) continue;

                let d = diameter - distCarry;
                while (d <= segLen) {
                    const t = d / segLen;
                    drawStone(p1.x + dx * t, p1.y + dy * t);
                    d += diameter;
                }
                distCarry = segLen - (d - diameter);
            }
        }

        function drawStone(x, y) {
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);

            ctx.fillStyle = origColor;
            ctx.fill();

            ctx.lineWidth = rimWidth;
            ctx.strokeStyle = (!stonewallUseMono && isNotThere) ? notThereOutlineColor :
                              isBlackFill ? blackOutlineColor :
                              "#111111";
            ctx.stroke();
        }

        ctx.restore();
    }
});

const wallCanvas = new HaloCanvas();

function StonewallStyle(feature) {
    const d = getStoneDiameter();
    return {
        renderer: wallCanvas,
        color: StonewallColor(feature.properties.STATUS),
        weight: d,
        opacity: 1,
        lineCap: "round",
        lineJoin: "round",
        dashArray: `0, ${d}`,
        interactive: false // Disables mouse-hover hit-testing so moving your mouse never triggers flashes
    };
}

//  Stone Wall Layer Definition (GeoJSON fetched once; starts hidden since "Off" is active by default)
var stonewallLayer = L.geoJson.ajax("data/StoneWalls.geojson", {
    renderer: wallCanvas,
    style: StonewallStyle
});

//  Helper to re-apply Mono color whenever basemap, LiDAR, or opacity changes
function refreshMonoWalls() {
    if (stonewallUseMono && map.hasLayer(stonewallLayer)) {
        stonewallLayer.setStyle(StonewallStyle);
        stonewallLayer.bringToFront();
    }
}

// Recalculate circle diameter and touching spacing whenever zoom changes
map.on("zoomend", function () {
    if (map.hasLayer(stonewallLayer)) {
        stonewallLayer.setStyle(StonewallStyle);
    }
});

// Keep LiDAR on top, switch its blend mode, and recolor Mono walls when the basemap changes
map.on("baselayerchange", function (e) {
    currentBasemapName = e.name;
    isDarkBasemap = (e.name === "ArcGIS Dark Gray");
    saveSettings({ basemap: e.name });

    if (activeLidar) {
        activeLidar.bringToFront();
        syncLidarBlend(activeLidar);
    }

    refreshMonoWalls();
});

// Basemap-only Layer Control (no overlay checkboxes)
var layerControl = new GroupedLayersControl(basemapLayers, null, {
    position: "topleft",
    groupStarts: basemapGroupStarts
}).addTo(map);

// 2. Unified Control Panel: LiDAR + Walls + Dynamic Color Legend
// The panel lives in #map-tools in index.html (outside the map), so it's
// set up directly rather than as a Leaflet control.
function setupToolsPanel() {
    const legendEntries = [
        { label: "Walked / Large",      color: "black" },
        { label: "Visual",              color: "yellow" },
        { label: "Deed / Plan / LiDAR", color: "white" },
        { label: "Not There",           color: notThereFillColor, outline: notThereOutlineColor, opacity: notThereOpacity },
        { label: "Foundation",          color: "magenta" },
        { label: "Other",               color: "cyan" }
    ];

	const legendHtml = legendEntries.map(item => {
        const c = (item.color || "").trim().toLowerCase();
        const defaultBorder = (c === "#000000" || c === "black") ? "#FFFFFF" : "#111111";
        const borderColor = item.outline ?? defaultBorder;

        return `
            <div class="legend-item">
                <span class="legend-swatch" style="opacity: ${item.opacity ?? 1};">
                    <span class="legend-dot" style="background-color: ${item.color}; border-color: ${borderColor};"></span>
                    <span class="legend-dot" style="background-color: ${item.color}; border-color: ${borderColor};"></span>
                    <span class="legend-dot" style="background-color: ${item.color}; border-color: ${borderColor};"></span>
                </span>
                <span>${item.label}</span>
            </div>
        `;
    }).join("");


const toolsPanel = document.getElementById("map-tools");

toolsPanel.innerHTML = `
    <div class="control-row" data-group="lidar">
        <span class="control-label">LiDAR:</span>
        <button type="button" data-val="NW">NW</button>
        <button type="button" data-val="NE">NE</button>
        <button type="button" data-val="OFF">Off</button>
    </div>
    <div class="control-row" data-group="walls">
        <span class="control-label">Walls:</span>
        <button type="button" data-val="MONO">Mono</button>
        <button type="button" data-val="COLOR">Color</button>
        <button type="button" data-val="OFF">Off</button>
    </div>
    <div class="wall-legend" id="wall-legend">
        <div class="wall-legend-title">Wall Status</div>
        ${legendHtml}
    </div>
`;

const legendEl = toolsPanel.querySelector("#wall-legend");

// Highlight the chosen button in a row
function markActive(group, val) {
    toolsPanel.querySelectorAll(`.control-row[data-group="${group}"] button`).forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-val") === val);
    });
}

// LiDAR: "NW", "NE" or "OFF"
function setLidar(val) {
    const sliderEl = document.getElementById("slider");
    if (activeLidar) {
        map.removeLayer(activeLidar);
        activeLidar = null;
    }
    if (val !== "OFF") {
        activeLidar = lidarLayers[val];
        activeLidar.setOpacity(opac / 100);
        activeLidar.addTo(map);
        activeLidar.bringToFront();
        if (sliderEl) sliderEl.style.display = "";
    } else {
        if (sliderEl) sliderEl.style.display = "none";
    }
    refreshMonoWalls();
    markActive("lidar", val);
    saveSettings({ lidar: val });
}

// Stone walls: "MONO", "COLOR" or "OFF"
function setWalls(val) {
    if (val === "OFF") {
        if (map.hasLayer(stonewallLayer)) map.removeLayer(stonewallLayer);
        legendEl.classList.remove("visible");
    } else {
        stonewallUseMono = (val === "MONO");
        stonewallLayer.setStyle(StonewallStyle);
        if (!map.hasLayer(stonewallLayer)) stonewallLayer.addTo(map);
        stonewallLayer.bringToFront();
        legendEl.classList.toggle("visible", val === "COLOR");
    }
    markActive("walls", val);
    saveSettings({ walls: val });
}

toolsPanel.addEventListener("click", function (e) {
    e.stopPropagation();
    const btn = e.target.closest("button");
    if (!btn) return;

    const group = btn.closest(".control-row").getAttribute("data-group");
    const val = btn.getAttribute("data-val");

    if (group === "lidar") setLidar(val);
    if (group === "walls") setWalls(val);
});

// Start with the saved choices (or the defaults: LiDAR off, walls off)
setLidar(startLidar);
setWalls(startWalls);

}

setupToolsPanel();

// 3. Gear button (phones/small screens only; the CSS hides it on desktop).
// Opens the slider + tools panel; closes on a tap elsewhere or after a pause.
const SETTINGS_AUTO_CLOSE_MS = 8000; // Time with no interaction before the panel closes

function setupSettingsToggle() {
    const toggleBtn = document.getElementById("settings-toggle");
    const stack = document.getElementById("controls-stack");
    let closeTimer = null;

    function isOpen() {
        return document.body.classList.contains("settings-open");
    }

    function setOpen(open) {
        document.body.classList.toggle("settings-open", open);
        toggleBtn.setAttribute("aria-expanded", String(open));
        clearTimeout(closeTimer);
        if (open) {
            closeTimer = setTimeout(function () { setOpen(false); }, SETTINGS_AUTO_CLOSE_MS);
        }
    }

    // Any use of the controls restarts the countdown
    function keepOpen() {
        if (isOpen()) setOpen(true);
    }

    toggleBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        setOpen(!isOpen());
    });

    ["pointerdown", "click", "keydown"].forEach(function (evt) {
        stack.addEventListener(evt, keepOpen);
    });
    slider.noUiSlider.on("slide", keepOpen);

    // Tap/click anywhere outside the gear and the controls closes them
    document.addEventListener("pointerdown", function (e) {
        if (isOpen() && !stack.contains(e.target) && !toggleBtn.contains(e.target)) {
            setOpen(false);
        }
    }, true);
}

setupSettingsToggle();

}
