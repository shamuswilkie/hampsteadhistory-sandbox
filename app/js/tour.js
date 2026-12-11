// Tours: short walk-throughs that play on the real map. A pointer moves to
// each button or choice and "clicks" it, while a caption card explains what
// is happening. The card has Pause, Next (skip the wait) and Stop; Esc stops.
// When a tour stops, the basemaps and the view go back to how they were, unless
// at the end you choose to keep them.
//
// Start one from the ? button (bottom right; a list of the tours) or with a
// link: …/map/?tour=oldmaps. Not on the editor page.
//
// Each tour is a list of steps: { text, run }. run() does the step's actions
// (moving the pointer, clicking) with the helpers below; the caption shows
// while it runs, then stays up long enough to read.

import { map, showWholeTown } from "./map.js";
import { basemapState, setBasemapState, holdBasemapList, basemapControlElement } from "./basemaps.js";
import { presetName } from "./presets.js";

// ---------- The tours ----------

const NAVIGATION = "ArcGIS Navigation";
const SATELLITE = "ArcGIS 30cm Satellite (2025)";
const HURD = "Hurd Hampstead (1892)";
const CHACE = "Chace Hampstead (1857)";
const HSS = "HSS Pin Map (18??)";

const TOURS = {
    oldmaps: {
        title: "Old maps",
        steps: [
            { text: "This tour shows Hampstead's old maps, and how to lay them over today's map. It plays by itself: use Pause or Stop at any time.",
              run: async () => { showWholeTown(); await wait(1200); } },
            { text: "The basemap button, at the top left, chooses the map underneath everything else.",
              run: async () => { await pointAt(basemapButton()); await tap(); holdBasemapList(true); } },
            { text: "ArcGIS Navigation shows today's roads and place names.",
              run: () => chooseBasemap(NAVIGATION) },
            { text: "ArcGIS 30cm Satellite (2025) is the clearest recent aerial photo.",
              run: () => chooseBasemap(SATELLITE) },
            { text: "Now the old maps. Hurd Hampstead (1892) is Hampstead from Hurd's 1892 atlas of New Hampshire. Each old map is bent slightly so its roads line up with today's.",
              run: () => chooseBasemap(HURD) },
            { text: "Chace Hampstead (1857) is Hampstead from Chace's 1857 map of Rockingham County, from the Historical Society's copy.",
              run: () => chooseBasemap(CHACE) },
            { text: "HSS Pin Map is an old road survey map kept at the Historical Society.",
              run: () => chooseBasemap(HSS) },
            { text: "Back to the Navigation map.",
              run: () => chooseBasemap(NAVIGATION) },
            { text: "Tick Overlay basemaps to show several maps at once, stacked on top of each other.",
              run: () => clickInput(listInput("[data-overlay]")) },
            { text: "Ticking a map puts it on top of the stack. First the HSS Pin Map…",
              run: () => chooseBasemap(HSS) },
            { text: "…then Chace Hampstead (1857)…",
              run: () => chooseBasemap(CHACE) },
            { text: "…then Hurd Hampstead (1892). The map at the top of the list is drawn on top of the others.",
              run: () => chooseBasemap(HURD) },
            { text: "Each map's slider sets how solid it is. Slide it left to see through it to the maps underneath.",
              run: async () => {
                  await slide(HURD, 15);
                  await wait(1500);
                  await slide(HURD, 85);
                  await wait(800);
                  await slide(HURD, 55);
              } },
            { text: "Drag a map's ⠿ handle up or down to change the order. Untick a map to take it out of the stack.",
              run: async () => { await pointAt(stackRow(HURD, "[data-grip]")); await wait(600); await pointAt(stackRow(HURD, "input[name=basemap]")); } },
            { text: "That's the tour. Keep these maps, or put your own back?", last: true,
              run: async () => { await pointAway(); } }
        ]
    }
};

// ---------- Finding things on the page ----------

function basemapButton() {
    return basemapControlElement().querySelector(".leaflet-control-layers-toggle");
}

function listInput(selector) {
    return basemapControlElement().querySelector(".leaflet-control-layers-list " + selector);
}

function basemapInput(name) {
    return listInput(`input[name=basemap][value="${CSS.escape(name)}"]`);
}

function stackRow(name, selector) {
    const row = basemapControlElement().querySelector(`.basemap-stack-row[data-name="${CSS.escape(name)}"]`);
    return row && row.querySelector(selector);
}

// ---------- Acting on the page ----------

async function chooseBasemap(name) {
    holdBasemapList(true);
    const input = basemapInput(name);
    if (!input) return;
    if (input.checked && input.type === "radio") { await pointAt(input.closest("label") || input); return; }
    await clickInput(input);
}

async function clickInput(input) {
    if (!input) return;
    input.scrollIntoView({ block: "nearest" });
    await pointAt(input.closest("label") || input, input);
    await tap();
    input.click();   // The list's own change handler does the rest
    await wait(400);
}

// Move a basemap's see-through slider to pct, as if dragged
async function slide(name, pct) {
    const input = stackRow(name, "input[data-opacity]");
    if (!input) return;
    const at = value => {
        const r = input.getBoundingClientRect();
        return { x: r.left + 8 + (r.width - 16) * value / 100, y: r.top + r.height / 2 };
    };
    const from = Number(input.value);
    await moveTo(at(from));
    input.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));   // The list hides below the slider while it's held
    pointer.classList.add("tour-pressed");
    const steps = Math.max(8, Math.round(Math.abs(pct - from) / 2));
    for (let i = 1; i <= steps; i++) {
        const value = Math.round(from + (pct - from) * i / steps);
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        place(at(value), false);
        await wait(28);
    }
    pointer.classList.remove("tour-pressed");
    window.dispatchEvent(new PointerEvent("pointerup"));
}

// ---------- The pointer ----------

let pointer = null;
let pointerAt = null;

function place(p, animate, ms) {
    pointer.style.transition = animate ? "" : "none";
    if (ms) pointer.style.transitionDuration = ms + "ms";
    pointer.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
    pointerAt = p;
}

async function moveTo(p) {
    const d = pointerAt ? Math.hypot(p.x - pointerAt.x, p.y - pointerAt.y) : 0;
    const ms = Math.round(Math.min(900, 250 + d));
    place(p, true, ms);
    await wait(ms + 80);
}

// Point at an element (its middle; a checkbox or radio: the box itself)
async function pointAt(el, box) {
    if (!el) return;
    const r = (box || el).getBoundingClientRect();
    const x = box ? r.left + r.width / 2 : r.left + Math.min(r.width / 2, 40);
    await moveTo({ x: x, y: r.top + r.height / 2 });
}

async function pointAway() {
    await moveTo({ x: window.innerWidth / 2, y: window.innerHeight / 2 - 40 });
}

async function tap() {
    const ring = document.createElement("div");
    ring.className = "tour-tap";
    ring.style.transform = pointer.style.transform;
    document.body.appendChild(ring);
    setTimeout(() => ring.remove(), 700);
    pointer.classList.add("tour-pressed");
    await wait(160);
    pointer.classList.remove("tour-pressed");
}

// ---------- Running a tour ----------

let running = null;   // { tour, step, paused, stopped, skip, before, view, ui }

class Stopped extends Error {}

// Waits ms, longer while paused; Next cuts the wait short; Stop ends the tour
function wait(ms) {
    return new Promise(function (resolve, reject) {
        let left = ms, last = performance.now();
        const run = running;
        (function tick() {
            if (!run || run.stopped) return reject(new Stopped());
            const now = performance.now();
            if (!run.paused) left -= now - last;
            last = now;
            if (left <= 0 || run.skip) return resolve();
            setTimeout(tick, 40);
        })();
    });
}

function readingTime(text) {
    return 1800 + text.length * 45;
}

export function startTour(id) {
    const tour = TOURS[id];
    if (!tour || running) return;
    running = {
        tour: tour, step: 0, paused: false, stopped: false, skip: false,
        before: basemapState(),
        view: { center: map.getCenter(), zoom: map.getZoom() }
    };
    buildUI();
    play(running);
}

async function play(run) {
    try {
        for (run.step = 0; run.step < run.tour.steps.length; run.step++) {
            const step = run.tour.steps[run.step];
            run.skip = false;
            showCaption(step);
            await step.run();
            if (step.last) return;   // The end card waits for a choice
            await wait(readingTime(step.text));
        }
    } catch (err) {
        if (!(err instanceof Stopped)) { console.error("Tour stopped", err); endTour(false); }
    }
}

function endTour(keep) {
    const run = running;
    if (!run) return;
    run.stopped = true;
    running = null;
    holdBasemapList(false);
    if (!keep) {
        setBasemapState(run.before);
        map.setView(run.view.center, run.view.zoom);
    }
    run.ui.remove();
    pointer.remove();
    pointer = null;
    document.removeEventListener("keydown", onKey, true);
}

function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); endTour(false); }
}

// ---------- The caption card ----------

function buildUI() {
    const ui = document.createElement("div");
    ui.className = "tour";
    ui.innerHTML = `
        <div class="tour-shield"></div>
        <div class="tour-card" role="dialog" aria-live="polite" aria-label="Tour">
            <div class="tour-head"><span class="tour-title"></span><span class="tour-count"></span></div>
            <div class="tour-text"></div>
            <div class="tour-buttons"></div>
        </div>`;
    document.body.appendChild(ui);
    running.ui = ui;
    pointer = document.createElement("div");
    pointer.className = "tour-pointer";
    pointer.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2l16 11-7 1.3 4 7.2-2.8 1.5-4-7.3L5 20z"/></svg>';
    document.body.appendChild(pointer);
    place({ x: window.innerWidth / 2, y: window.innerHeight / 2 - 40 }, false);
    ui.querySelector(".tour-title").textContent = running.tour.title + " tour";
    ui.querySelector(".tour-buttons").addEventListener("click", onButton);
    document.addEventListener("keydown", onKey, true);
}

function showCaption(step) {
    const ui = running.ui;
    ui.querySelector(".tour-count").textContent = (running.step + 1) + " of " + running.tour.steps.length;
    ui.querySelector(".tour-text").textContent = step.text;
    ui.querySelector(".tour-buttons").innerHTML = step.last
        ? `<button type="button" data-tour="keep">Keep these maps</button><button type="button" data-tour="back" class="tour-main">Put my maps back</button>`
        : `<button type="button" data-tour="pause">${running.paused ? "Play" : "Pause"}</button><button type="button" data-tour="next">Next</button><button type="button" data-tour="stop">Stop</button>`;
}

function onButton(e) {
    const what = e.target.closest("[data-tour]") && e.target.closest("[data-tour]").dataset.tour;
    if (!what || !running) return;
    if (what === "pause") {
        running.paused = !running.paused;
        e.target.textContent = running.paused ? "Play" : "Pause";
    } else if (what === "next") {
        running.skip = true;
        running.paused = false;
        const pause = running.ui.querySelector("[data-tour=pause]");
        if (pause) pause.textContent = "Pause";
    } else if (what === "stop" || what === "back") {
        endTour(false);
    } else if (what === "keep") {
        endTour(true);
    }
}

// ---------- The ? button and the link ----------

const TourControl = L.Control.extend({
    options: { position: "bottomright" },

    onAdd: function () {
        const bar = L.DomUtil.create("div", "leaflet-bar leaflet-control tour-control");
        const button = L.DomUtil.create("a", "tour-button", bar);
        button.href = "#";
        button.title = "Tours: see how the map works";
        button.setAttribute("role", "button");
        button.setAttribute("aria-label", "Tours");
        button.textContent = "?";
        const menu = L.DomUtil.create("div", "tour-menu", bar);
        menu.hidden = true;
        menu.innerHTML = `<div class="tour-menu-title">Tours</div>` +
            Object.keys(TOURS).map(id => `<button type="button" data-start="${id}">${TOURS[id].title}</button>`).join("");
        L.DomEvent.disableClickPropagation(bar);
        L.DomEvent.disableScrollPropagation(bar);
        L.DomEvent.on(button, "click", function (e) {
            L.DomEvent.preventDefault(e);
            menu.hidden = !menu.hidden;
        });
        menu.addEventListener("click", function (e) {
            const b = e.target.closest("[data-start]");
            if (!b) return;
            menu.hidden = true;
            startTour(b.dataset.start);
        });
        document.addEventListener("pointerdown", function (e) {
            if (!menu.hidden && !bar.contains(e.target)) menu.hidden = true;
        });
        return bar;
    }
});

if (presetName !== "edit") {
    new TourControl().addTo(map);
    let asked = null;
    try { asked = new URLSearchParams(location.search).get("tour"); } catch (err) { /* No tour */ }
    if (asked && TOURS[asked]) {
        // Out of the address, so reloading the page doesn't play it again
        try {
            const url = new URL(location.href);
            url.searchParams.delete("tour");
            history.replaceState(history.state, "", url.href);
        } catch (err) { /* Left as it is */ }
        // Once the map has drawn its first view
        const go = () => setTimeout(() => startTour(asked), 800);
        if (document.readyState === "complete") go(); else window.addEventListener("load", go);
    }
}
