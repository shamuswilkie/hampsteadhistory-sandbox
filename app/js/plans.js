// Hampstead survey plans: the plan outlines, the year range slider down the
// right-hand side, and the card with a plan's details.
// The Plans On/Off buttons are in panel.js.
//
// The details card:
//   - With a mouse, pointing at a plan shows a short card beside the pointer.
//   - Clicking or tapping a plan keeps its card open, docked in the
//     bottom-left corner, with every plan listed; the plan stays highlighted.
//     The x on the card, a tap on empty map, or turning Plans off closes it.

import { map } from "./map.js";
import { saved, saveSettings } from "./settings.js";
import { fetchJSON } from "./utils.js";
import { isMapDark } from "./lidar.js";
import { preset } from "./presets.js";

// ---------- Settings ----------

// Year range on the slider. The plans run from 1911 to 2023.
const FIRST_YEAR = 1910;
const LAST_YEAR = 2030;

function isYearRange(y) {
    return Array.isArray(y) && y.length === 2 &&
           y.every(n => Number.isInteger(n) && n >= FIRST_YEAR && n <= LAST_YEAR) && y[0] <= y[1];
}

// Saved choices, or this page's defaults (presets.js)
export const startPlans = ["ON", "OFF"].includes(saved.plans) ? saved.plans : (preset.defaults.plans || "OFF");
let [yearFrom, yearTo] = isYearRange(saved.planYears) ? saved.planYears : [FIRST_YEAR, LAST_YEAR];

// ---------- Plan outlines ----------

const planStyle      = { color: "yellow",  weight: 2, opacity: 0.7, fillColor: "yellow",  fillOpacity: 0.3 };
const highlightStyle = { color: "#FF8F00", weight: 4, opacity: 1,   fillColor: "#FF8F00", fillOpacity: 0.5 };

// Plans get their own pane: above the LiDAR (420), below the walls (450)
map.createPane("plans").style.zIndex = 430;

const plansLayer = L.featureGroup();  // The plans within the year range
const allPlans = [];                  // { layer, years } for every plan

// Year from one date as written in the data: "3/1980", "1911", "8/20/90", "12/73"
function yearOf(text) {
    const four = text.match(/\b(1[89]\d\d|20\d\d)\b/);
    if (four) return Number(four[1]);
    const two = text.match(/\/(\d\d)\s*$/);
    if (two) {
        const yy = Number(two[1]);
        return yy <= 30 ? 2000 + yy : 1900 + yy;
    }
    return null;
}

// Every year a plan was drawn or revised (from its Date field; DECADE if none)
function planYears(props) {
    const years = splitList(props.Date).map(yearOf).filter(Boolean);
    if (!years.length && props.DECADE) years.push(Number(props.DECADE));
    return years;
}

// A plan shows when any of its years is within the range
function applyYears() {
    allPlans.forEach(function (plan) {
        const show = plan.years.some(y => y >= yearFrom && y <= yearTo);
        if (show && !plansLayer.hasLayer(plan.layer)) plansLayer.addLayer(plan.layer);
        if (!show && plansLayer.hasLayer(plan.layer)) plansLayer.removeLayer(plan.layer);
    });
    if (pinned && !plansLayer.hasLayer(pinned)) unpin();
}

fetchJSON(new URL("../data/HampsteadPlans.geojson", import.meta.url), function (data) {
    L.geoJSON(data, {
        pane: "plans",
        style: planStyle,
        onEachFeature: function (feature, layer) {
            allPlans.push({ layer: layer, years: planYears(feature.properties) });
            layer.on({ mouseover: onPointAt, mousemove: onPointerMove, mouseout: onPointAway, click: onChoose });
        }
    });
    applyYears();
});

// ---------- Details card ----------

const card = document.createElement("div");
card.className = "plan-info";
card.setAttribute("role", "status");
document.body.appendChild(card);

const PREVIEW_ROWS = 5;     // Plans listed in the short (pointer) card
let hovered = null;         // Plan under the mouse
let pinned = null;          // Plan whose card is docked

function splitList(value) {
    return String(value ?? "").split(",").map(s => s.trim()).filter(Boolean);
}

function clean(value) {
    const s = String(value ?? "").trim();
    return s && s.toLowerCase() !== "null" ? s : "";
}

function esc(s) {
    return s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// Card contents: only the details this plan has. Plan numbers and dates are
// paired up row by row when the data has one date per plan; otherwise
// they're listed separately.
function cardHtml(props, full) {
    const name = clean(props.PlanName);
    const owner = clean(props.Owner);
    const numbers = splitList(props.PLAN);
    const dates = splitList(props.Date);

    let html = `<div class="plan-info-title">${esc(name || "Survey plan")}</div>`;
    if (owner) html += `<div class="plan-info-owner">${esc(owner)}</div>`;

    let rows;
    if (numbers.length && numbers.length === dates.length) {
        rows = numbers.map((n, i) => `<tr><td>${esc(n)}</td><td>${esc(dates[i])}</td></tr>`);
    } else {
        rows = [];
        if (numbers.length) rows.push(`<tr><th>${numbers.length > 1 ? "Plans" : "Plan"}</th><td>${esc(numbers.join(", "))}</td></tr>`);
        if (dates.length) rows.push(`<tr><th>${dates.length > 1 ? "Dates" : "Date"}</th><td>${esc(dates.join(", "))}</td></tr>`);
    }

    const shown = full ? rows : rows.slice(0, PREVIEW_ROWS);
    if (shown.length) html += `<table class="plan-info-plans">${shown.join("")}</table>`;
    if (shown.length < rows.length) {
        html += `<div class="plan-info-more">+ ${rows.length - shown.length} more (click to see all)</div>`;
    }
    if (full) html += `<button type="button" class="plan-info-close" aria-label="Close">&times;</button>`;
    return html;
}

function highlight(layer) {
    layer.setStyle(highlightStyle);
    layer.bringToFront();
}

function unhighlight(layer) {
    if (layer && layer !== pinned && layer !== hovered) layer.setStyle(planStyle);
}

// Short card beside the mouse pointer
function showPreview(layer, e) {
    card.className = "plan-info preview";
    card.innerHTML = cardHtml(layer.feature.properties, false);
    placePreview(e);
}

function placePreview(e) {
    const OFFSET = 16;
    const x = e.originalEvent.clientX, y = e.originalEvent.clientY;
    const w = card.offsetWidth, h = card.offsetHeight;
    // Below-right of the pointer, flipped to the other side near the screen's edges
    card.style.left = (x + OFFSET + w > innerWidth ? Math.max(0, x - OFFSET - w) : x + OFFSET) + "px";
    card.style.top = (y + OFFSET + h > innerHeight ? Math.max(0, y - OFFSET - h) : y + OFFSET) + "px";
}

// Full card, docked in the bottom-left corner
function showPinned() {
    card.className = "plan-info pinned";
    card.style.left = card.style.top = "";
    card.innerHTML = cardHtml(pinned.feature.properties, true);
    card.scrollTop = 0;
}

function hideCard() {
    card.className = "plan-info";
}

function pin(layer) {
    const old = pinned;
    pinned = layer;
    unhighlight(old);
    highlight(layer);
    showPinned();
}

function unpin() {
    const old = pinned;
    pinned = null;
    unhighlight(old);
    if (!hovered) hideCard();
}

// Mouse pointing at a plan (touch screens skip straight to onChoose)
function onPointAt(e) {
    if (!canHover.matches) return;
    hovered = e.target;
    highlight(hovered);
    if (hovered === pinned) showPinned(); else showPreview(hovered, e);
}

function onPointerMove(e) {
    if (hovered && hovered !== pinned && card.classList.contains("preview")) placePreview(e);
}

function onPointAway(e) {
    if (!canHover.matches) return;
    const old = hovered;
    hovered = null;
    unhighlight(old);
    if (pinned) showPinned(); else hideCard();
}

// Click or tap on a plan: dock its card
function onChoose(e) {
    L.DomEvent.stopPropagation(e);   // Not a click on empty map
    pin(e.target);
}

const canHover = window.matchMedia("(hover: hover)");

card.addEventListener("click", function (e) {
    if (e.target.closest(".plan-info-close")) unpin();
});

// A tap or click on empty map closes the docked card
map.on("click", function () {
    if (pinned) unpin();
});

// ---------- Year range slider ----------

const yearSlider = document.createElement("div");
yearSlider.className = "plan-years map-slider";
document.body.appendChild(yearSlider);

let builtLabelStep = 0;   // Years between labelled marks on the slider as built

// Label every decade when there's room, otherwise every 20 years
function labelStep() {
    return yearSlider.clientHeight >= 300 ? 10 : 20;
}

function buildYearSlider() {
    const step = labelStep();
    if (yearSlider.noUiSlider) yearSlider.noUiSlider.destroy();
    builtLabelStep = step;

    const decades = [];
    for (let y = FIRST_YEAR; y <= LAST_YEAR; y += 10) decades.push(y);

    noUiSlider.create(yearSlider, {
        range: { min: FIRST_YEAR, max: LAST_YEAR },
        orientation: "vertical",          // Oldest at the top
        start: [yearFrom, yearTo],
        step: 1,
        connect: true,
        tooltips: true,                   // Styled as big year labels beside the handles (plans.css)
        format: { to: v => String(Math.round(v)), from: Number },
        pips: {
            mode: "values",
            values: decades,
            density: 100,
            filter: v => (v % step === 0 ? 1 : 2)   // 1: labelled mark, 2: small mark
        }
    });

    yearSlider.noUiSlider.on("update", function (values) {
        yearFrom = Number(values[0]);
        yearTo = Number(values[1]);
        applyYears();
        hideLabelsNearHandles();
    });

    // Remember the range once the user lets go
    yearSlider.noUiSlider.on("change", function () {
        saveSettings({ planYears: [yearFrom, yearTo] });
    });
}

// The handles' big year labels sit where the decade labels are; hide decade
// labels they'd overlap
function hideLabelsNearHandles() {
    const CLEARANCE = 17;   // Pixels between a handle's label and a decade label
    const yearsNear = CLEARANCE * (LAST_YEAR - FIRST_YEAR) / Math.max(1, yearSlider.clientHeight);
    yearSlider.querySelectorAll(".noUi-value").forEach(function (el) {
        const v = Number(el.textContent);
        el.classList.toggle("near-handle", Math.abs(v - yearFrom) < yearsNear || Math.abs(v - yearTo) < yearsNear);
    });
}

// Build when first shown, and again if its height changes which marks get labels
// (it's hidden while Plans is off, and on phones while the settings are open)
new ResizeObserver(function () {
    requestAnimationFrame(function () {   // After this layout pass
        if (!yearSlider.clientHeight) return;
        if (labelStep() !== builtLabelStep) buildYearSlider();
        else hideLabelsNearHandles();         // Spacing changed
    });
}).observe(yearSlider);

// Year labels: dark text over light maps, light text over dark maps (same test as the mono walls)
function updateContrast() {
    yearSlider.classList.toggle("on-dark", isMapDark());
}
map.on("baselayerchange", updateContrast);
map.on("lidarchange", updateContrast);
updateContrast();

// ---------- On / off ----------

// Plans: "ON" or "OFF"
export function setPlans(val) {
    const on = (val === "ON");
    if (on && !map.hasLayer(plansLayer)) plansLayer.addTo(map);
    if (!on && map.hasLayer(plansLayer)) {
        map.removeLayer(plansLayer);
        hovered = null;
        unpin();
        hideCard();
    }
    document.body.classList.toggle("plans-on", on);   // Shows the year slider (plans.css)
    saveSettings({ plans: val });
}
