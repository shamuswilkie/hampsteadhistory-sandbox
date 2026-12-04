// Image gallery for the whole site (map pages and, later, history pages).
//
//   import { openGallery } from ".../assets/gallery/gallery.js";
//   openGallery({
//       title: "Randall Woods Estate",
//       items: [{ src: "big.webp", thumb: "small.webp", original: "scan.png", caption: "D-11220" }, ...],
//       start: 0,             // which image to show first
//       layout: "single"      // "single": one big image with arrows and a thumbnail ribbon
//                             // "tiles":  all the images as a grid of thumbnails
//   });
//
// How it shows:
//   - Wide screens: docked as a panel down the right-hand side of the page (drag
//     its left edge to resize), or floating over the whole page; the button in
//     its top bar switches, and the choice is remembered.
//   - Phones and small screens: always over the whole page; the phone's Back
//     button closes it.
//   - Full screen (the browser's own), from its top bar.
// While docked, it sets --gallery-dock on the page (its width) and adds the
// class "gallery-docked" to <body>, so a page can make room for it; it also
// sends a window "resize" event whenever it changes size, so maps redraw.
//
// The big image (zoom, pan, rotate, the thumbnail ribbon) is Viewer.js
// (MIT licence, https://github.com/fengyuanchen/viewerjs), loaded the first
// time a gallery opens.

const VIEWER_VERSION = "1.15.2";
const VIEWER_BASE = `https://cdn.jsdelivr.net/npm/viewerjs@${VIEWER_VERSION}/dist/`;
const STORE_KEY = "hampsteadHistory.gallery";
const SMALL_SCREEN = window.matchMedia("(max-width: 768px), (hover: none) and (pointer: coarse)");

const ICONS = {
    tiles: "M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z",
    single: "M3 5h18v14H3zm2 2v10h14V7z",
    dock: "M3 4h18v16H3zm2 2v12h8V6zm10 0v12h4V6z",
    float: "M19 7h-8v6h8zm2-4H3a2 2 0 0 0-2 2v14c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98V5a2 2 0 0 0-2-2zm0 16.01H3V4.98h18z",
    fullscreen: "M7 14H5v5h5v-2H7zm-2-4h2V7h3V5H5zm12 7h-3v2h5v-5h-2zM14 5v2h3v3h2V5z",
    exitFullscreen: "M5 16h3v3h2v-5H5zm3-8H5v2h5V5H8zm6 11h2v-3h3v-2h-5zm2-11V5h-2v5h5V8z",
    original: "M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3z",
    close: "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
    prev: "M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z",
    next: "M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"
};

function icon(name) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="${ICONS[name]}"/></svg>`;
}

// ---------- Remembered choices (docked or floating, panel width) ----------

function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
}

function savePrefs(changes) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(Object.assign(loadPrefs(), changes))); } catch (e) { /* not saved */ }
}

// ---------- Viewer.js, loaded once ----------

let viewerLoading = null;

function loadViewer() {
    if (!viewerLoading) {
        viewerLoading = new Promise(function (resolve, reject) {
            const css = document.createElement("link");
            css.rel = "stylesheet";
            css.href = VIEWER_BASE + "viewer.min.css";
            document.head.appendChild(css);
            const script = document.createElement("script");
            script.src = VIEWER_BASE + "viewer.min.js";
            script.onload = function () { resolve(window.Viewer); };
            script.onerror = function () { viewerLoading = null; reject(new Error("Viewer.js didn't load")); };
            document.head.appendChild(script);
        });
    }
    return viewerLoading;
}

// ---------- The panel ----------

let el = null;          // The gallery's root element, made on first use
let viewer = null;      // The Viewer.js instance for the current set
let state = null;       // { title, items, index, layout }
let historyPushed = false;

function esc(s) {
    return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function build() {
    el = document.createElement("section");
    el.className = "gallery";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Image gallery");
    el.hidden = true;
    el.innerHTML = `
        <div class="gallery-resize" title="Drag to resize"></div>
        <header class="gallery-bar">
            <div class="gallery-heading">
                <div class="gallery-title"></div>
                <div class="gallery-caption"></div>
            </div>
            <div class="gallery-buttons">
                <button type="button" data-act="layout"></button>
                <button type="button" data-act="dock" class="gallery-dock-button"></button>
                <button type="button" data-act="fullscreen"></button>
                <a data-act="original" target="_blank" rel="noopener" title="Open the original scan in a new tab"
                   aria-label="Open the original scan in a new tab">${icon("original")}</a>
                <button type="button" data-act="close" title="Close (Esc)" aria-label="Close">${icon("close")}</button>
            </div>
        </header>
        <div class="gallery-body">
            <div class="gallery-tiles"></div>
            <div class="gallery-single">
                <div class="gallery-stage"></div>
                <button type="button" class="gallery-arrow gallery-prev" data-act="prev" title="Previous (←)" aria-label="Previous">${icon("prev")}</button>
                <button type="button" class="gallery-arrow gallery-next" data-act="next" title="Next (→)" aria-label="Next">${icon("next")}</button>
            </div>
        </div>`;
    document.body.appendChild(el);

    el.addEventListener("click", function (e) {
        const act = e.target.closest("[data-act]")?.dataset.act;
        if (act === "close") closeGallery();
        if (act === "prev") step(-1);
        if (act === "next") step(1);
        if (act === "layout") setLayout(state.layout === "tiles" ? "single" : "tiles");
        if (act === "dock") setDocked(!isDocked());
        if (act === "fullscreen") toggleFullscreen();
        const tile = e.target.closest(".gallery-tile");
        if (tile) {
            state.index = Number(tile.dataset.index);
            setLayout("single");
        }
    });

    document.addEventListener("keydown", function (e) {
        if (!isOpen() || e.target.closest("input, textarea, select")) return;
        if (e.key === "Escape" && !document.fullscreenElement) closeGallery();
        if (state.layout === "single" && e.key === "ArrowLeft") step(-1);
        if (state.layout === "single" && e.key === "ArrowRight") step(1);
    });

    document.addEventListener("fullscreenchange", function () {
        updateButtons();
        resized();
    });

    // Phones: the Back button closes the gallery
    window.addEventListener("popstate", function () {
        if (historyPushed) {
            historyPushed = false;
            closeGallery();
        }
    });

    SMALL_SCREEN.addEventListener("change", function () {
        if (isOpen()) applyPlacement();
    });

    setupResizeHandle();
}

// Drag the docked panel's left edge to make it wider or narrower
function setupResizeHandle() {
    const handle = el.querySelector(".gallery-resize");
    handle.addEventListener("pointerdown", function (e) {
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        el.classList.add("resizing");
        function move(ev) {
            setDockWidth(window.innerWidth - ev.clientX);
        }
        function up() {
            handle.removeEventListener("pointermove", move);
            handle.removeEventListener("pointerup", up);
            el.classList.remove("resizing");
            savePrefs({ width: el.offsetWidth });
            resized();
        }
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", up);
    });
}

function setDockWidth(px) {
    const width = Math.round(Math.max(320, Math.min(px, window.innerWidth - 320)));
    document.documentElement.style.setProperty("--gallery-width", width + "px");
    if (isDocked()) document.documentElement.style.setProperty("--gallery-dock", width + "px");
}

function isOpen() {
    return Boolean(el && !el.hidden);
}

function isDocked() {
    return Boolean(el && el.classList.contains("docked"));
}

// Docked beside the page (wide screens, if chosen) or over the whole page
function applyPlacement() {
    const dock = !SMALL_SCREEN.matches && loadPrefs().docked !== false;
    el.classList.toggle("docked", dock);
    el.classList.toggle("floating", !dock);
    document.body.classList.toggle("gallery-docked", dock && isOpen());
    const prefs = loadPrefs();
    setDockWidth(prefs.width || Math.min(720, window.innerWidth * 0.45));
    if (!dock || !isOpen()) document.documentElement.style.setProperty("--gallery-dock", "0px");
    updateButtons();
    resized();
}

function setDocked(dock) {
    savePrefs({ docked: dock });
    applyPlacement();
}

function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.requestFullscreen) el.requestFullscreen().catch(function () { /* not allowed */ });
}

function updateButtons() {
    const layoutBtn = el.querySelector('[data-act="layout"]');
    const tiles = state && state.layout === "tiles";
    layoutBtn.innerHTML = icon(tiles ? "single" : "tiles");
    layoutBtn.title = tiles ? "Show one at a time" : "Show all as tiles";
    layoutBtn.setAttribute("aria-label", layoutBtn.title);
    layoutBtn.hidden = !state || state.items.length < 2;

    const dockBtn = el.querySelector('[data-act="dock"]');
    dockBtn.innerHTML = icon(isDocked() ? "float" : "dock");
    dockBtn.title = isDocked() ? "Float over the page" : "Dock beside the page";
    dockBtn.setAttribute("aria-label", dockBtn.title);

    const fsBtn = el.querySelector('[data-act="fullscreen"]');
    fsBtn.innerHTML = icon(document.fullscreenElement ? "exitFullscreen" : "fullscreen");
    fsBtn.title = document.fullscreenElement ? "Leave full screen" : "Full screen";
    fsBtn.setAttribute("aria-label", fsBtn.title);
    fsBtn.hidden = !document.fullscreenEnabled;
}

// Maps and the big image redraw for the new size
function resized() {
    window.dispatchEvent(new Event("resize"));
}

// ---------- Contents ----------

function showCaption() {
    const item = state.items[state.index];
    const position = `${state.index + 1} of ${state.items.length}`;
    // "3 of 11", unless the caption already says it ("D-12707, page 3 of 11")
    const count = state.items.length > 1 && !(item.caption || "").endsWith(position) ? ` · ${position}` : "";
    el.querySelector(".gallery-caption").textContent = state.layout === "tiles"
        ? `${state.items.length} images`
        : (item.caption || "") + count;
    const original = el.querySelector('[data-act="original"]');
    original.href = item.original || item.src;
    original.classList.toggle("unavailable", state.layout === "tiles");   // Kept in place so the buttons don't move
    el.querySelector(".gallery-prev").hidden = state.items.length < 2;
    el.querySelector(".gallery-next").hidden = state.items.length < 2;
}

function renderTiles() {
    el.querySelector(".gallery-tiles").innerHTML = state.items.map((item, i) => `
        <button type="button" class="gallery-tile${i === state.index ? " current" : ""}" data-index="${i}">
            <img src="${esc(item.thumb || item.src)}" alt="${esc(item.alt || item.caption || "")}" loading="lazy">
            <span>${esc(item.caption || "")}</span>
        </button>`).join("");
}

async function renderSingle() {
    const stage = el.querySelector(".gallery-stage");
    if (viewer) { viewer.destroy(); viewer = null; }
    stage.innerHTML = `<ul class="gallery-list">${state.items.map(item =>
        `<li><img src="${esc(item.thumb || item.src)}" data-src="${esc(item.src)}" alt="${esc(item.alt || item.caption || "")}"></li>`).join("")}</ul>`;
    const list = stage.querySelector(".gallery-list");

    let Viewer;
    try {
        Viewer = await loadViewer();
    } catch (err) {
        stage.innerHTML = `<p class="gallery-error">The image viewer couldn't load. Check your connection and try again.</p>`;
        return;
    }
    if (!isOpen() || !stage.contains(list)) return;   // Closed or changed while loading

    viewer = new Viewer(list, {
        inline: true,
        initialViewIndex: state.index,
        url: "data-src",               // Big image; the thumbnails show in the ribbon
        navbar: state.items.length > 1, // The thumbnail ribbon; the current one is highlighted
        title: false,                  // The gallery's own top bar has the title
        button: false,
        backdrop: false,
        keyboard: false,               // The gallery handles the arrow keys and Esc
        transition: false,
        loop: true,
        toolbar: { zoomIn: 1, zoomOut: 1, oneToOne: 1, reset: 1, rotateLeft: 1, rotateRight: 1 },
        viewed: function (e) {
            state.index = e.detail.index;
            showCaption();
        }
    });
}

function step(delta) {
    if (!state || state.items.length < 2) return;
    state.index = (state.index + delta + state.items.length) % state.items.length;
    if (viewer) viewer.view(state.index);
    showCaption();
}

function setLayout(layout) {
    state.layout = layout;
    el.dataset.layout = layout;
    if (layout === "tiles") {
        if (viewer) { viewer.destroy(); viewer = null; }
        renderTiles();
    } else {
        renderSingle();
    }
    showCaption();
    updateButtons();
}

// ---------- Opening and closing ----------

export function openGallery(options) {
    if (!el) build();
    const items = (options.items || []).filter(item => item && item.src);
    if (!items.length) return;
    const wasOpen = isOpen();
    state = {
        title: options.title || "",
        items: items,
        index: Math.max(0, Math.min(options.start || 0, items.length - 1)),
        layout: options.layout === "tiles" && items.length > 1 ? "tiles" : "single"
    };
    el.querySelector(".gallery-title").textContent = state.title;
    el.hidden = false;
    if (!wasOpen) {
        applyPlacement();
        if (el.classList.contains("floating") && SMALL_SCREEN.matches) {
            history.pushState({ gallery: true }, "");
            historyPushed = true;
        }
    }
    setLayout(state.layout);
}

export function closeGallery() {
    if (!isOpen()) return;
    if (document.fullscreenElement) document.exitFullscreen();
    if (viewer) { viewer.destroy(); viewer = null; }
    el.hidden = true;
    el.querySelector(".gallery-stage").innerHTML = "";
    el.querySelector(".gallery-tiles").innerHTML = "";
    document.body.classList.remove("gallery-docked");
    document.documentElement.style.setProperty("--gallery-dock", "0px");
    resized();
    if (historyPushed) {
        historyPushed = false;
        history.back();
    }
}

export function isGalleryOpen() {
    return isOpen();
}
