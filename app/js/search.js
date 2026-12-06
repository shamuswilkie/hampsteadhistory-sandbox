// Search: finds map features by the text in their details, and shows the
// matches one of three ways: highlighted, the rest faded ("ghosted"), or the
// rest hidden. Works together with the other filters (the plans' year slider,
// "w/PNGs"): those decide what's on the map, search only marks or thins it.
//
// The button sits left of the settings panel (left of the gear on phones). It
// opens a box with a search field that suggests whole values as you type
// (plan names, owners, plan numbers...), the number of matches, the three ways
// of showing them, and Clear. While a search is on, the button stays blue and
// a small tag beside it shows the search, with × to clear it.
//
// Each kind of feature signs up with registerSearch(), naming the fields that
// are searched, so new layers (parcels, markers, trails...) only need to do
// the same:
//   registerSearch({
//       key: "plans", one: "plan", many: "plans",
//       fields: [{ field: "PlanName", label: "Plan name" }, { field: "PLAN", label: "Plan number", list: true }],
//       features: () => [...],           // Every feature's properties
//       shown: props => true,            // Optional: on the map now (e.g. within the year range)
//       editorOnly: true,                // Optional: searched on the editor page only
//       order: 1                         // Optional: where it's listed among the kinds (default 0)
//   });
// The layer listens for "searchchange" on the map and restyles its features
// with searchState(props, key): null (no search), "match" or "other".
//
// Searching a word matches it anywhere in any of the fields; several words
// must all match (in any of the fields). Dashes, spaces and brackets don't
// count when comparing, so D14309 finds D-14309.

import { map } from "./map.js";
import { presetName } from "./presets.js";
import { sharedSearch } from "./settings.js";
import { autoClose } from "./utils.js";

export const SEARCH_MODES = ["highlight", "ghost", "hide"];
const MODE_LABELS = { highlight: "Highlight", ghost: "Ghost others", hide: "Hide others" };
const MAX_SUGGESTIONS = 8;
const TYPE_DELAY_MS = 250;

const kinds = [];                 // Signed up with registerSearch()
let query = "";
let mode = "highlight";
let words = [];                   // query, split up and lowered
let version = 0;                  // Goes up with each change, for the layers' caches

export function registerSearch(def) {
    kinds.push(def);
}

function activeKinds() {
    return kinds.filter(k => !k.editorOnly || presetName === "edit").sort((a, b) => (a.order || 0) - (b.order || 0));
}

// ---------- Matching ----------

function compact(text) {
    return text.toLowerCase().replace(/[\s\-()\[\]_.,/]/g, "");
}

function fieldValues(props, f) {
    const raw = props[f.field];
    if (raw === null || raw === undefined || raw === "") return [];
    const text = String(raw).trim();
    if (!text || text.toLowerCase() === "null") return [];
    return f.list ? text.split(",").map(s => s.trim()).filter(Boolean) : [text];
}

const textCache = new WeakMap();   // props -> { plain, tight }

function searchText(props, def) {
    let t = textCache.get(props);
    if (!t || t.version !== dataVersion) {
        const values = def.fields.flatMap(f => fieldValues(props, f));
        t = { plain: values.join(" | ").toLowerCase(), tight: compact(values.join("|")), version: dataVersion };
        textCache.set(props, t);
    }
    return t;
}

function wordMatches(word, text) {
    if (text.plain.includes(word.plain)) return true;
    return word.tight.length > 0 && text.tight.includes(word.tight);
}

function matches(props, def) {
    const text = searchText(props, def);
    return words.every(w => wordMatches(w, text));
}

let dataVersion = 0;
// A layer's data changed (e.g. the editor drew new data): forget the cached text
export function searchDataChanged() {
    dataVersion++;
    valueIndex = null;
    if (query) announce();
}

// For a layer: null when there's no search, otherwise "match" or "other"
export function searchState(props, key) {
    if (!words.length) return null;
    const def = activeKinds().find(k => k.key === key);
    if (!def) return null;
    return matches(props, def) ? "match" : "other";
}

export function searchMode() {
    return words.length ? mode : null;
}

export function searchVersion() {
    return version;
}

// The search, for a shared link (share.js): { q, mode } or null
export function searchForLink() {
    return query ? { q: query, mode: mode } : null;
}

// ---------- Changing the search ----------

function setSearch(q, m) {
    query = (q || "").trim();
    if (SEARCH_MODES.includes(m)) mode = m;
    words = query.toLowerCase().split(/\s+/).filter(Boolean).map(w => ({ plain: w, tight: compact(w) }));
    announce();
}

function announce() {
    version++;
    map.fire("searchchange");
    updateButton();
    updateBox();
}

// ---------- Suggestions ----------

let valueIndex = null;   // [{ value, lower, tight, label, count }]

function buildIndex() {
    const byKey = new Map();
    activeKinds().forEach(function (def) {
        def.features().forEach(function (props) {
            def.fields.forEach(function (f) {
                fieldValues(props, f).forEach(function (value) {
                    const k = f.label + "|" + value.toLowerCase();
                    const entry = byKey.get(k);
                    if (entry) entry.count++;
                    else byKey.set(k, { value: value, lower: value.toLowerCase(), tight: compact(value), label: f.label, count: 1 });
                });
            });
        });
    });
    valueIndex = [...byKey.values()];
}

function suggestionsFor(text) {
    const lower = text.trim().toLowerCase();
    if (!lower) return [];
    if (!valueIndex) buildIndex();
    const tight = compact(lower);
    const scored = [];
    valueIndex.forEach(function (v) {
        let score = -1;
        if (v.lower.startsWith(lower)) score = 0;
        else if (v.lower.includes(" " + lower)) score = 1;
        else if (v.lower.includes(lower)) score = 2;
        else if (tight && v.tight.includes(tight)) score = 3;
        if (score >= 0 && v.lower !== lower) scored.push({ v: v, score: score });
    });
    scored.sort((a, b) => a.score - b.score || b.v.count - a.v.count || a.v.lower.localeCompare(b.v.lower));
    return scored.slice(0, MAX_SUGGESTIONS).map(s => s.v);
}

// ---------- The button and its box ----------

function esc(s) {
    return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" ' +
    'd="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>';

let root, button, tag, box, input, list, countEl, modeButtons;
let suggestions = [], picked = -1, typeTimer = null;
let restartTimer = function () {};

function whatIsSearched() {
    const names = activeKinds().map(k => k.many);
    return names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0] || "";
}

function build() {
    root = document.createElement("div");
    root.className = "search-control";
    root.innerHTML = `
        <span class="search-tag" hidden>
            <span class="search-tag-text"></span>
            <button type="button" class="search-tag-clear" aria-label="Clear the search" title="Clear the search">&times;</button>
        </span>
        <button type="button" class="search-toggle" aria-label="Search ${esc(whatIsSearched())}" title="Search ${esc(whatIsSearched())}" aria-expanded="false">${SEARCH_ICON}</button>
        <div class="search-box" hidden>
            <div class="search-field">
                <input type="search" class="search-input" placeholder="Search ${esc(whatIsSearched())}" autocomplete="off" spellcheck="false"
                    role="combobox" aria-autocomplete="list" aria-expanded="false" aria-label="Search ${esc(whatIsSearched())}">
                <ul class="search-suggestions" role="listbox" hidden></ul>
            </div>
            <div class="search-hint">Names, owners and plan numbers (part of one is enough)</div>
            <div class="search-count" role="status" aria-live="polite"></div>
            <div class="search-modes" role="group" aria-label="Show the matches">
                ${SEARCH_MODES.map(m => `<button type="button" data-mode="${m}">${MODE_LABELS[m]}</button>`).join("")}
            </div>
            <div class="search-actions">
                <button type="button" class="search-clear">Clear search</button>
                <button type="button" class="search-done">Done</button>
            </div>
        </div>`;
    button = root.querySelector(".search-toggle");
    tag = root.querySelector(".search-tag");
    box = root.querySelector(".search-box");
    input = root.querySelector(".search-input");
    list = root.querySelector(".search-suggestions");
    countEl = root.querySelector(".search-count");
    modeButtons = [...root.querySelectorAll("[data-mode]")];

    if (presetName === "edit") root.querySelector(".search-hint").textContent = "Plans: names, owners, numbers. Walls: plan numbers, status";
    L.DomEvent.disableClickPropagation(root);
    L.DomEvent.disableScrollPropagation(root);

    button.addEventListener("click", () => (box.hidden ? openBox() : closeBox()));
    tag.querySelector(".search-tag-text").addEventListener("click", openBox);
    tag.querySelector(".search-tag-clear").addEventListener("click", () => { input.value = ""; setSearch("", mode); });
    root.querySelector(".search-clear").addEventListener("click", () => { input.value = ""; hideSuggestions(); setSearch("", mode); input.focus(); });
    root.querySelector(".search-done").addEventListener("click", closeBox);
    modeButtons.forEach(b => b.addEventListener("click", () => setSearch(input.value, b.dataset.mode)));

    input.addEventListener("input", function () {
        showSuggestions();
        clearTimeout(typeTimer);
        typeTimer = setTimeout(() => setSearch(input.value, mode), TYPE_DELAY_MS);
    });
    input.addEventListener("keydown", onKey);
    input.addEventListener("focus", showSuggestions);
    list.addEventListener("pointerdown", function (e) {
        const li = e.target.closest("[data-i]");
        if (!li) return;
        e.preventDefault();   // Keep the field focused
        pick(Number(li.dataset.i));
    });

    place();
    restartTimer = autoClose([root], closeBox, () => !box.hidden);
    updateButton();
    updateBox();
}

function onKey(e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!suggestions.length) return;
        e.preventDefault();
        // Down from the field to the first, ... past the last back to the field
        picked += e.key === "ArrowDown" ? 1 : -1;
        if (picked >= suggestions.length) picked = -1;
        if (picked < -1) picked = suggestions.length - 1;
        drawSuggestions();
    } else if (e.key === "Enter") {
        e.preventDefault();
        if (picked >= 0) pick(picked);
        else { clearTimeout(typeTimer); hideSuggestions(); setSearch(input.value, mode); }
    } else if (e.key === "Escape") {
        if (!list.hidden) hideSuggestions(); else closeBox();
    }
}

function pick(i) {
    const s = suggestions[i];
    if (!s) return;
    input.value = s.value;
    clearTimeout(typeTimer);
    hideSuggestions();
    setSearch(s.value, mode);
}

function showSuggestions() {
    suggestions = suggestionsFor(input.value);
    picked = -1;
    drawSuggestions();
}

function drawSuggestions() {
    if (!suggestions.length) return hideSuggestions();
    const lower = input.value.trim().toLowerCase();
    list.innerHTML = suggestions.map(function (s, i) {
        const at = s.lower.indexOf(lower);
        const text = at >= 0
            ? esc(s.value.slice(0, at)) + "<b>" + esc(s.value.slice(at, at + lower.length)) + "</b>" + esc(s.value.slice(at + lower.length))
            : esc(s.value);
        return `<li role="option" data-i="${i}"${i === picked ? ' class="picked" aria-selected="true"' : ""}>
            <span class="search-suggestion-text">${text}</span>
            <span class="search-suggestion-kind">${esc(s.label)}${s.count > 1 ? " · " + s.count : ""}</span></li>`;
    }).join("");
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
}

function hideSuggestions() {
    suggestions = [];
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
}

function openBox() {
    box.hidden = false;
    button.setAttribute("aria-expanded", "true");
    root.classList.add("open");
    input.value = query;
    updateBox();
    // Not on touch screens until tapped (it'd bring up the keyboard over the map)
    if (window.matchMedia("(hover: hover)").matches) { input.focus(); input.select(); }
    restartTimer();
}

function closeBox() {
    if (!box || box.hidden) return;
    clearTimeout(typeTimer);
    if (input.value.trim() !== query) setSearch(input.value, mode);
    hideSuggestions();
    box.hidden = true;
    root.classList.remove("open");
    button.setAttribute("aria-expanded", "false");
}

function countText() {
    if (!words.length) return "";
    const parts = [], outside = [];
    activeKinds().forEach(function (def) {
        let n = 0, hidden = 0;
        def.features().forEach(function (props) {
            if (!matches(props, def)) return;
            if (def.shown && !def.shown(props)) hidden++; else n++;
        });
        parts.push(`${n} ${n === 1 ? def.one : def.many}`);
        if (hidden) outside.push(`${hidden} more ${def.many} not showing (year range or other settings)`);
    });
    return parts.join(", ") + (outside.length ? "; " + outside.join("; ") : "");
}

function updateBox() {
    if (!box) return;
    modeButtons.forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
    countEl.textContent = words.length ? "Matches: " + countText() : "";
}

function updateButton() {
    if (!button) return;
    const on = words.length > 0;
    button.classList.toggle("active", on);
    tag.hidden = !on;
    tag.querySelector(".search-tag-text").textContent = `“${query}”`;
    tag.querySelector(".search-tag-text").title = `Searching for “${query}” (${MODE_LABELS[mode].toLowerCase()}): click to change`;
}

// Desktop: in the controls row, just left of the panel. Phones and small
// screens (the gear's test): on its own beside the gear, since the row is
// hidden until the gear is tapped.
const smallScreen = window.matchMedia("(max-width: 768px), (hover: none) and (pointer: coarse)");

function place() {
    const panel = document.getElementById("map-tools");
    if (smallScreen.matches) {
        if (root.parentNode !== document.body) document.body.appendChild(root);
        root.classList.add("beside-gear");
    } else {
        root.classList.remove("beside-gear");
        if (panel && root.nextSibling !== panel) panel.parentNode.insertBefore(root, panel);
    }
}

export function setupSearch() {
    if (!activeKinds().length) return;
    build();
    smallScreen.addEventListener("change", place);
    map.on("planschange wallschange", function () { if (words.length) updateBox(); });
    // A shared link's search (settings.js)
    if (sharedSearch) {
        setSearch(sharedSearch.q, sharedSearch.mode);
        input.value = query;
    }
}
