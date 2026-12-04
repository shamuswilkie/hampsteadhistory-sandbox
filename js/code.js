// Hampstead History map
// Basemaps, view controls, LiDAR hillshade overlay and stone walls.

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

// code.js is loaded with "defer", so the page (including #map) exists by now.
setupMap();

function setupMap() {

    // ESRI Basemaps

    const apiKey = "AAPK2c931d6d2e7446b0b0e94be61e215b65pUaSLONFZnSdiBijCSI6pJck6ve_7CGCdQcO0-tE58DZlFz1tuy5E9bd1ccm0lIB";

    function getV2Basemap(style) {
        return L.esri.Vector.vectorBasemapLayer(style, {
            apikey: apiKey,
            version: 2
        });
    }

    // NH GRANIT image services (aerials and LiDAR hillshades)
    const nhBase = "https://nhgeodata.unh.edu/image/rest/services/ImageServices";

    function nhImageLayer(service, attribution, options) {
        return L.esri.imageMapLayer(Object.assign({
            url: nhBase + "/" + service + "/ImageServer",
            format: "jpgpng",
            attribution: attribution
        }, options));
    }

    // Declare state variables FIRST (before slider or map events run)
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
    let activeLidar = null;

    // Saved settings: remembered in this browser between visits (localStorage).
    // Storage can be unavailable (private browsing, blocked by settings), so every
    // read and write is wrapped in try/catch and the map falls back to the defaults.
    const SETTINGS_KEY = "hampsteadHistory.settings";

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

    // How the LiDAR hillshade combines with the basemap under it (CSS blend modes)
    const BLEND_MODES = ["normal", "multiply", "soft-light"];

    let opac = (typeof saved.opacity === "number" && saved.opacity >= 0 && saved.opacity <= 100) ? saved.opacity : 80;
    const startLidar = ["NW", "NE", "OFF"].includes(saved.lidar) ? saved.lidar : "OFF";
    const startBlend = BLEND_MODES.includes(saved.blend) ? saved.blend : "normal";
    const startWalls = ["MONO", "COLOR", "OFF"].includes(saved.walls) ? saved.walls : "OFF";
    const startCenter = (Array.isArray(saved.center) && saved.center.length === 2 &&
                         saved.center.every(Number.isFinite)) ? saved.center : DEFAULT_CENTER;
    const startZoom = Number.isFinite(saved.zoom) ? saved.zoom : DEFAULT_ZOOM;

    // Initialize map and slider AFTER state variables exist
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

    const slider = document.getElementById("slider");
    noUiSlider.create(slider, {
        range: { min: [0], max: [100] },
        orientation: "horizontal",
        start: [opac],
        step: 1,
        connect: [true, false],
        tooltips: true
    });

    // Map layers ("panes") stacked above the basemaps, lowest first:
    //   lidar 420 -> walls 450 -> wallsNotThere 451
    // The NH aerial/LiDAR basemaps are images in Leaflet's overlay pane (400),
    // so the LiDAR overlay and walls always draw on top of them.
    map.createPane("lidar").style.zIndex = 420;
    map.createPane("walls").style.zIndex = 450;
    map.createPane("wallsNotThere").style.zIndex = 451;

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
        "NH Aerial (2021/2022:6in)": nhImageLayer("NH_2021_2022_6in_RGB", "NH GRANIT / USGS"),
        "NH Aerial (2018:60cm)":     nhImageLayer("NH_NAIP_2018_RGB", "NH GRANIT / USDA"),
        "NH Aerial (2012:1m)":       nhImageLayer("NH_NAIP_2012", "NH GRANIT / USDA"),
        "NH Aerial (2010–2011:1ft)": nhImageLayer("NH_2010_2011_1ft_RGB", "NH GRANIT / UNH"),
        "NH Aerial (1974)":          nhImageLayer("Regional1974Pan", "NH GRANIT / UNH"),
        "NH Aerial (1962)":          nhImageLayer("Regional1962Pan", "NH GRANIT / UNH"),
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
        "NH LiDAR Bare Earth (NW)": nhImageLayer("LiDAR_Bare_Earth_NW_HS_NH_2022_img", "NH GRANIT / UNH"),
        "NH LiDAR Bare Earth (NE)": nhImageLayer("LiDAR_Bare_Earth_NE_HS_NH_2022_img", "NH GRANIT / UNH")
    };

    // Show the saved basemap (if it still exists), otherwise the default
    currentBasemapName = DEFAULT_BASEMAP;
    if (Object.prototype.hasOwnProperty.call(basemapLayers, saved.basemap)) currentBasemapName = saved.basemap;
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

    // LiDAR hillshade overlays, drawn in the "lidar" pane above the basemap
    const lidarLayers = {
        NW: nhImageLayer("LiDAR_Bare_Earth_NW_HS_NH_2022_img", "NH GRANIT / UNH", { pane: "lidar", opacity: opac / 100 }),
        NE: nhImageLayer("LiDAR_Bare_Earth_NE_HS_NH_2022_img", "NH GRANIT / UNH", { pane: "lidar", opacity: opac / 100 })
    };

    // The saved LiDAR choice (default: Off) is applied by setLidar() when the tools panel is set up

    // Update active LiDAR opacity live as the slider moves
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

    // Blend mode for the LiDAR: "normal" (just transparency), "multiply" (darkens
    // the basemap where the hillshade is dark) or "soft-light" (adds relief while
    // keeping the basemap's colors). Applied to the whole LiDAR pane.
    function applyBlend(mode) {
        map.getPane("lidar").style.mixBlendMode = mode;
    }


    // Hampstead Stone Walls
    // Each wall is drawn as a row of touching round "stones": a dotted line whose
    // dots are as wide as their spacing. A second, slightly larger dark dot drawn
    // underneath each stone gives it an outline. "Not There" walls are drawn solid
    // on their own layer, and that whole layer is faded (see restyleWalls).

    function getMonoWallColor() {
        const baseIsDark = darkBasemaps.has(currentBasemapName);
        const lidarMakesItDark = Boolean(activeLidar) && opac > 70;

        return (baseIsDark || lidarMakesItDark) ? "#FFFFFF" : "#000000";
    }

    // Customize "Not There" fill color, outline color, and overall transparency
    const notThereFillColor        = "#848484";
    const notThereOutlineColor     = "#333333"; // Change to any hex color (e.g., "#555555", "#8B0000", etc.)
    const notThereOpacity          = 0.45;      // Used in Color mode
    const notThereMonoWhiteOpacity = 0.25;      // Used in Mono mode when walls are white
    const notThereMonoBlackOpacity = 0.35;      // Used in Mono mode when walls are black
    const blackOutlineColor        = "#555555"; // Outline for black stones
    const stoneOutlineColor        = "#111111"; // Outline for all other stones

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
               s === "Not There"         ? notThereFillColor :
               s === "Foundation"        ? "magenta" :
               "cyan";
    }

    // Stone diameter in pixels for the current zoom: doubles with each zoom level
    // (50px at zoom 18), clamped between 1.5px when zoomed out and 8px close in.
    // The 8px maximum is reached a little above zoom 15.
    function getStoneDiameter() {
        const diameter = 50 * Math.pow(2, map.getZoom() - 18);
        return Math.max(1.5, Math.min(8, diameter));
    }

    function isNotThere(feature) {
        return feature.properties.STATUS === "Not There";
    }

    // Style shared by the stones and their outlines: round dots spaced one stone apart
    function stoneStyle(feature, isOutline) {
        const d = getStoneDiameter();
        const rim = Math.max(1, d * 0.2);             // Outline thickness
        const color = StonewallColor(feature.properties.STATUS);
        const isBlack = (color === "black" || color === "#000000");

        const outlineColor = (isNotThere(feature) && !stonewallUseMono) ? notThereOutlineColor :
                             isBlack ? blackOutlineColor : stoneOutlineColor;

        return {
            color: isOutline ? outlineColor : color,
            weight: isOutline ? d + rim : Math.max(0.5, d - rim), // Dot sizes
            dashArray: `0, ${d}`,                    // Zero-length dashes = dots, d apart
            lineCap: "round",
            opacity: 1,
            interactive: false                       // No mouse hit-testing
        };
    }

    function StoneOutlineStyle(feature) { return stoneStyle(feature, true); }
    function StoneStyle(feature)        { return stoneStyle(feature, false); }

    // Outlines + stones for the walls that pass the filter, drawn on one canvas in
    // the given pane. Outlines are listed first so the stones draw on top of them.
    function makeWallLayers(pane, filter) {
        const renderer = L.canvas({ pane: pane });
        return [
            L.geoJSON(null, { style: StoneOutlineStyle, renderer: renderer, filter: filter }),
            L.geoJSON(null, { style: StoneStyle,        renderer: renderer, filter: filter })
        ];
    }

    const wallLayers = [
        ...makeWallLayers("walls", function (f) { return !isNotThere(f); }),
        ...makeWallLayers("wallsNotThere", isNotThere)
    ];
    const stonewallLayer = L.featureGroup(wallLayers);

    // The GeoJSON is fetched once; the walls start hidden until Mono or Color is chosen
    FetchJSON("data/StoneWalls.geojson", function (data) {
        wallLayers.forEach(function (layer) { layer.addData(data); });
    });

    // Mono color the walls were last drawn with, so Mono walls are only redrawn
    // when they actually need to switch between black and white
    let drawnMonoColor = null;

    // Re-apply colors and sizes (after a mode, basemap, LiDAR, opacity or zoom change)
    function restyleWalls() {
        wallLayers.forEach(function (layer) { layer.setStyle(layer.options.style); });
        drawnMonoColor = getMonoWallColor();

        // Fade the "Not There" layer as a whole, so each stone keeps its outline
        map.getPane("wallsNotThere").style.opacity =
            !stonewallUseMono ? notThereOpacity :
            drawnMonoColor === "#000000" ? notThereMonoBlackOpacity : notThereMonoWhiteOpacity;
    }

    // Helper to re-apply Mono color whenever basemap, LiDAR, or opacity changes
    function refreshMonoWalls() {
        if (stonewallUseMono && map.hasLayer(stonewallLayer) && getMonoWallColor() !== drawnMonoColor) {
            restyleWalls();
        }
    }

    // Recalculate stone size and spacing whenever zoom changes
    map.on("zoomend", function () {
        if (map.hasLayer(stonewallLayer)) restyleWalls();
    });

    // Remember the basemap and recolor Mono walls when it changes
    map.on("baselayerchange", function (e) {
        currentBasemapName = e.name;
        saveSettings({ basemap: e.name });
        refreshMonoWalls();
    });

    // Basemap-only Layer Control (no overlay checkboxes)
    new GroupedLayersControl(basemapLayers, null, {
        position: "topleft",
        groupStarts: basemapGroupStarts
    }).addTo(map);

    // Unified Control Panel: LiDAR + Blend + Walls + Dynamic Color Legend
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
            <div class="control-row" data-group="blend">
                <span class="control-label">Blend:</span>
                <button type="button" data-val="normal" title="Plain transparency">Normal</button>
                <button type="button" data-val="multiply" title="Darkens the basemap where the hillshade is dark">Multiply</button>
                <button type="button" data-val="soft-light" title="Adds relief while keeping the basemap's colors">Soft</button>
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
        const blendRow = toolsPanel.querySelector('.control-row[data-group="blend"]');

        // Highlight the chosen button in a row
        function markActive(group, val) {
            toolsPanel.querySelectorAll(`.control-row[data-group="${group}"] button`).forEach(function (b) {
                b.classList.toggle("active", b.getAttribute("data-val") === val);
            });
        }

        // LiDAR: "NW", "NE" or "OFF". The slider and Blend row only show while LiDAR is on.
        function setLidar(val) {
            if (activeLidar) {
                map.removeLayer(activeLidar);
                activeLidar = null;
            }
            const on = (val !== "OFF");
            if (on) {
                activeLidar = lidarLayers[val];
                activeLidar.setOpacity(opac / 100);
                activeLidar.addTo(map);
            }
            slider.style.display = on ? "" : "none";
            blendRow.style.display = on ? "" : "none";
            refreshMonoWalls();
            markActive("lidar", val);
            saveSettings({ lidar: val });
        }

        // Blend: one of BLEND_MODES
        function setBlend(val) {
            applyBlend(val);
            markActive("blend", val);
            saveSettings({ blend: val });
        }

        // Stone walls: "MONO", "COLOR" or "OFF"
        function setWalls(val) {
            if (val === "OFF") {
                if (map.hasLayer(stonewallLayer)) map.removeLayer(stonewallLayer);
                legendEl.classList.remove("visible");
            } else {
                stonewallUseMono = (val === "MONO");
                restyleWalls();
                if (!map.hasLayer(stonewallLayer)) stonewallLayer.addTo(map);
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
            if (group === "blend") setBlend(val);
            if (group === "walls") setWalls(val);
        });

        // Start with the saved choices (or the defaults: LiDAR off, normal blend, walls off)
        setBlend(startBlend);
        setLidar(startLidar);
        setWalls(startWalls);
    }

    setupToolsPanel();

    // Gear button (phones/small screens only; the CSS hides it on desktop).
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
