// Tours: short walk-throughs that play on the real map. A pointer moves to
// each button or choice and "clicks" it, while a see-through bubble beside it
// explains what is happening. A bar at the bottom has Pause, Next (skip the
// wait) and Stop; Esc stops.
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
        // Starts from the Navigation map alone (no Overlay)
        start: { overlay: false, stack: [NAVIGATION], current: NAVIGATION, opacity: {} },
        steps: [
            { text: "This tour shows how to change the map underneath everything (the basemap), and how to lay Hampstead's old maps over today's map.",
              run: async () => { showWholeTown(); await wait(1200); } },
            { text: "The basemap button, at the top left, opens the list of basemaps.",
              run: async () => { await pointAt(basemapButton()); await tap(); holdBasemapList(true); await wait(300); await pointAt(basemapInput(NAVIGATION)); } },
            { text: "You're on ArcGIS Navigation: today's roads and place names. Pick another map to change to it.",
              run: () => pointAt(basemapInput(NAVIGATION).closest("label")) },
            { text: "ArcGIS 30cm Satellite (2025) is the clearest recent aerial photo.",
              run: () => chooseBasemap(SATELLITE) },
            { text: "Hurd Hampstead (1892): Hampstead from Hurd's 1892 atlas of New Hampshire. Old maps are bent slightly so their roads line up with today's.",
              run: () => chooseBasemap(HURD) },
            { text: "Chace Hampstead (1857): Hampstead from Chace's 1857 map of Rockingham County, from the Historical Society's copy.",
              run: () => chooseBasemap(CHACE) },
            { text: "Back to the Navigation map.",
              run: () => chooseBasemap(NAVIGATION) },
            { text: "Tick Overlay basemaps to show more than one map at once, stacked on top of each other.",
              run: () => clickInput(listInput("[data-overlay]")) },
            { text: "Tick an old map to lay it over the map that's showing. Here, Hurd Hampstead (1892).",
              run: () => chooseBasemap(HURD) },
            { text: "Its slider sets how solid it is. Slide left to see through it to the map underneath, right to make it solid.",
              run: async () => {
                  await slide(HURD, 15);
                  await wait(1500);
                  await slide(HURD, 90);
                  await wait(900);
                  await slide(HURD, 55);
              } },
            { text: "Untick it to take it off again.",
              run: () => clickInput(stackRow(HURD, "input[name=basemap]")) },
            { text: "Tick the next old map, Chace Hampstead (1857), to lay it over instead…",
              run: () => chooseBasemap(CHACE) },
            { text: "…and untick it to take it off.",
              run: () => clickInput(stackRow(CHACE, "input[name=basemap]")) },
            { text: "The same for the HSS Pin Map, an old road survey map kept at the Historical Society…",
              run: () => chooseBasemap(HSS) },
            { text: "…and off again. Tick several at once to stack them: the highest in the list is drawn on top, and its ⠿ handle drags it up or down.",
              run: () => clickInput(stackRow(HSS, "input[name=basemap]")) },
            { text: "That's the tour. Keep the maps as they are now, or put yours back?", last: true,
              run: async () => { holdBasemapList(false); await pointAway(); } }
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
    const stacking = input.type === "checkbox";
    await clickInput(input);
    if (stacking) {
        // Ticked: it moves up into the stack at the top of the list; show it there
        const list = basemapControlElement().querySelector(".leaflet-control-layers-list");
        list.scrollTo({ top: 0, behavior: "smooth" });
        await wait(350);
        await pointAt(stackRow(name, ".basemap-row"));
    }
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
    placeBubble(input.closest(".basemap-stack-row") || input);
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
    if (el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    placeBubble(el);
    const r = (box || el).getBoundingClientRect();
    const x = box ? r.left + r.width / 2 : r.left + Math.min(r.width / 2, 40);
    await moveTo({ x: x, y: r.top + r.height / 2 });
}

async function pointAway() {
    placeBubble(null);
    await moveTo({ x: window.innerWidth / 2, y: window.innerHeight * 0.62 });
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

let running = null;   // { tour, step, paused, stopped, skip, before, view, ui, target }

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
    if (tour.start) setBasemapState(tour.start);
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
            if (step.last) return;   // The last step waits for a choice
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

// ---------- The bar and the guidance bubble ----------
// The bar (bottom middle) has the tour's name, the step and the buttons; the
// step's words show in a see-through bubble beside what's being pointed at

function buildUI() {
    const ui = document.createElement("div");
    ui.className = "tour";
    ui.innerHTML = `
        <div class="tour-shield"></div>
        <div class="tour-bubble" aria-live="polite"><div class="tour-text"></div></div>
        <div class="tour-bar" role="dialog" aria-label="Tour">
            <span class="tour-title"></span><span class="tour-count"></span>
            <span class="tour-buttons"></span>
        </div>`;
    document.body.appendChild(ui);
    running.ui = ui;
    pointer = document.createElement("div");
    pointer.className = "tour-pointer";
    pointer.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2l16 11-7 1.3 4 7.2-2.8 1.5-4-7.3L5 20z"/></svg>';
    document.body.appendChild(pointer);
    place({ x: window.innerWidth / 2, y: window.innerHeight * 0.62 }, false);
    ui.querySelector(".tour-title").textContent = running.tour.title + " tour";
    ui.querySelector(".tour-buttons").addEventListener("click", onButton);
    document.addEventListener("keydown", onKey, true);
}

function showCaption(step) {
    const ui = running.ui;
    ui.querySelector(".tour-count").textContent = (running.step + 1) + " / " + running.tour.steps.length;
    ui.querySelector(".tour-text").textContent = step.text;
    placeBubble(running.target === undefined ? null : running.target);
    ui.querySelector(".tour-buttons").innerHTML = step.last
        ? `<button type="button" data-tour="keep">Keep these maps</button><button type="button" data-tour="back" class="tour-main">Put my maps back</button>`
        : `<button type="button" data-tour="pause">${running.paused ? "Play" : "Pause"}</button><button type="button" data-tour="next" class="tour-main">Next</button><button type="button" data-tour="stop">Stop</button>`;
}

// Beside el: to its right (past the basemap list, when it's in the list), or
// under it when there's no room; with no el, in the middle above the bar
function placeBubble(el) {
    if (!running) return;
    running.target = el;
    const bubble = running.ui.querySelector(".tour-bubble");
    const vw = window.innerWidth, vh = window.innerHeight, gap = 16;
    bubble.classList.remove("tour-bubble-left", "tour-bubble-up", "tour-bubble-none");
    bubble.style.maxWidth = Math.min(340, vw - 24) + "px";
    const b = bubble.getBoundingClientRect();
    let x, y, arrowAt = null;
    if (!el || !el.isConnected) {
        bubble.classList.add("tour-bubble-none");
        x = (vw - b.width) / 2;
        y = vh * 0.42 - b.height / 2;
    } else {
        const r = el.getBoundingClientRect();
        const list = el.closest(".basemap-control");
        const right = list ? list.getBoundingClientRect().right : r.right;
        if (right + gap + b.width <= vw - 8) {
            x = right + gap;
            y = r.top + r.height / 2 - b.height / 2;
            arrowAt = r.top + r.height / 2;
        } else {
            bubble.classList.add("tour-bubble-up");
            x = r.left + r.width / 2 - b.width / 2;
            y = r.bottom + gap;
            if (y + b.height > vh - 70) { y = r.top - gap - b.height; }
        }
    }
    x = Math.max(8, Math.min(vw - b.width - 8, x));
    y = Math.max(8, Math.min(vh - b.height - 70, y));
    if (arrowAt !== null) bubble.style.setProperty("--arrow-y", Math.round(Math.max(12, Math.min(b.height - 12, arrowAt - y))) + "px");
    else bubble.classList.add("tour-bubble-left");   // No side arrow
    bubble.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

function onButton(e) {
    const button = e.target.closest("[data-tour]");
    if (!button || !running) return;
    const what = button.dataset.tour;
    if (what === "pause") {
        running.paused = !running.paused;
        button.textContent = running.paused ? "Play" : "Pause";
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
