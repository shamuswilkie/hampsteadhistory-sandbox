// The map's control panel: LiDAR opacity slider, LiDAR / Blend / Walls buttons,
// the walls legend, and the gear button that shows them on phones.
// The panel lives in index.html (#controls-stack), outside the map, so it's set
// up directly rather than as a Leaflet control. The features it controls are in
// lidar.js and walls.js.

import { startLidar, startBlend, startOpacity, setLidar, setBlend, setLidarOpacity, saveLidarOpacity } from "./lidar.js";
import { startWalls, setWalls, legendEntries } from "./walls.js";

const slider = document.getElementById("slider");
const toolsPanel = document.getElementById("map-tools");
let legendEl, blendRow;

// LiDAR opacity slider (0-100)
function setupSlider() {
    noUiSlider.create(slider, {
        range: { min: [0], max: [100] },
        orientation: "horizontal",
        start: [startOpacity],
        step: 1,
        connect: [true, false],
        tooltips: true
    });

    // Update the LiDAR opacity live as the slider moves
    slider.noUiSlider.on("update", function (values) {
        setLidarOpacity(parseFloat(values[0]));
    });

    // Remember the opacity once the user lets go of the slider
    slider.noUiSlider.on("change", saveLidarOpacity);
}

// Legend rows: three sample stones and a label for each wall status
function legendHtml() {
    return legendEntries.map(item => {
        const c = (item.color || "").trim().toLowerCase();
        const defaultBorder = (c === "#000000" || c === "black") ? "#FFFFFF" : "#111111";
        const borderColor = item.outline ?? defaultBorder;
        const dot = `<span class="legend-dot" style="background-color: ${item.color}; border-color: ${borderColor};"></span>`;

        return `
            <div class="legend-item">
                <span class="legend-swatch" style="opacity: ${item.opacity ?? 1};">${dot}${dot}${dot}</span>
                <span>${item.label}</span>
            </div>
        `;
    }).join("");
}

// Highlight the chosen button in a row
function markActive(group, val) {
    toolsPanel.querySelectorAll(`.control-row[data-group="${group}"] button`).forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-val") === val);
    });
}

// Button handlers: change the feature, then update the panel to match

function chooseLidar(val) {
    setLidar(val);
    // The slider and Blend row only show while LiDAR is on
    const on = (val !== "OFF");
    slider.style.display = on ? "" : "none";
    blendRow.style.display = on ? "" : "none";
    markActive("lidar", val);
}

function chooseBlend(val) {
    setBlend(val);
    markActive("blend", val);
}

function chooseWalls(val) {
    setWalls(val);
    legendEl.classList.toggle("visible", val === "COLOR");
    markActive("walls", val);
}

// LiDAR / Blend / Walls buttons and the legend
function setupToolsPanel() {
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
            ${legendHtml()}
        </div>
    `;

    legendEl = toolsPanel.querySelector("#wall-legend");
    blendRow = toolsPanel.querySelector('.control-row[data-group="blend"]');

    toolsPanel.addEventListener("click", function (e) {
        e.stopPropagation();
        const btn = e.target.closest("button");
        if (!btn) return;

        const group = btn.closest(".control-row").getAttribute("data-group");
        const val = btn.getAttribute("data-val");

        if (group === "lidar") chooseLidar(val);
        if (group === "blend") chooseBlend(val);
        if (group === "walls") chooseWalls(val);
    });
}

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

// Build the panel and apply the saved choices (or the defaults)
export function setupPanel() {
    setupSlider();
    setupToolsPanel();
    setupSettingsToggle();

    chooseBlend(startBlend);
    chooseLidar(startLidar);
    chooseWalls(startWalls);
}
