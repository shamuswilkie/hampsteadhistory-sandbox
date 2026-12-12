// Landmarks: historic houses, schools, churches and meetinghouses, town
// buildings, mills, stores, taverns, cemeteries, monuments...
//
// They're points in app/data/Landmarks.geojson, each with a Type (which picks
// its icon and colour, TYPES below) and these details:
//   Name, Built, Gone ("c. 1745", "1850"...: the year is read from the text),
//   GoneHow (burned, razed, moved...), LaterUse (what it became), Address,
//   Summary (a sentence or two for the card), Sources, Photos and Photo (as
//   for the boundary markers: its photos, in assets/images/Landmarks/, in
//   gallery order, and the one on its card). Seed: true marks one entered
//   from published sources, still to be checked; Test: true a made-up one.
// A landmark is kept as its original use (an old school that's now a house
// is a School), with LaterUse saying what it became. One that was moved is
// "gone" from where it stood (GoneHow: moved).
//
// The year slider (plans.js; it reaches back to 1720 while Landmarks are on)
// decides how each looks, as of its later year:
//   - not built yet: hidden
//   - gone by then: gray
//   - otherwise: in its type's colour
// The Landmarks buttons (panel.js): All, Standing (the gray ones hidden), Off.
// Shown on the main map only (presets.js gives the others no landmarks).
//
// Zoomed out, nearby icons gather into a circle with their number
// (Leaflet.markercluster, loaded by boot.js); click it to zoom in. Zoomed in
// (LABEL_ZOOM), their names show beside them. Hovering one shows its name and
// years; clicking it opens its card in the bottom-left corner, like the
// plans' and markers'. Search (search.js) finds them by name, type and address.

import { map } from "./map.js";
import { saved, saveSettings, sharedPick } from "./settings.js";
import { fetchJSON } from "./utils.js";
import { preset } from "./presets.js";
import { openGallery } from "../../assets/gallery/gallery.js";
import { yearRange, setYearFloor, unpinPlan } from "./plans.js";
import { registerSearch, searchState, searchMode } from "./search.js";

// ---------- Types ----------

// Icons: simple symbols drawn for the site (24 x 24)
const ICONS = {
    house:    "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
    school:   "M5 13.2v4L12 21l7-3.8v-4L12 17l-7-3.8zM12 3L1 9l11 6 9-4.9V17h2V9L12 3z",
    church:   "M11 1h2v2h2v2h-2v2.6l5 3.4V22h-5v-5h-2v5H6V11l5-3.4V5H9V3h2z",
    town:     "M4 10v7h3v-7H4zm6 0v7h3v-7h-3zM2 22h19v-3H2v3zm14-12v7h3v-7h-3zm-4.5-9L2 6v2h19V6l-9.5-5z",
    mill:     "M2 22V10l6 3V10l6 3V4h4l1 7h3v11z",
    store:    "M20 4H4v2h16V4zm1 10v-2l-1-5H4l-1 5v2h1v6h10v-6h4v6h2v-6h1zm-9 4H6v-4h6v4z",
    tavern:   "M5 4h11v3h1.5A2.5 2.5 0 0 1 20 9.5v4a2.5 2.5 0 0 1-2.5 2.5H16v4H5zm11 5v5h1.5c.3 0 .5-.2.5-.5v-4c0-.3-.2-.5-.5-.5z",
    cemetery: "M12 2C8.1 2 5 5.1 5 9v13h14V9c0-3.9-3.1-7-7-7zm1 5v3h3v2h-3v6h-2v-6H8v-2h3V7z",
    monument: "M12 1l-2 2-1 14H7v2H5v3h14v-3h-2v-2h-2L14 3z",
    other:    "M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"
};

export const TYPES = {
    House:    { label: "House",                icon: "house",    color: "#a0522d" },
    School:   { label: "School",               icon: "school",   color: "#d32f2f" },
    Church:   { label: "Church / meetinghouse", icon: "church",  color: "#3949ab" },
    Town:     { label: "Town building",        icon: "town",     color: "#00897b" },
    Mill:     { label: "Mill / industry",      icon: "mill",     color: "#6d4c41" },
    Store:    { label: "Store",                icon: "store",    color: "#ef6c00" },
    Tavern:   { label: "Tavern",               icon: "tavern",   color: "#ad1457" },
    Cemetery: { label: "Cemetery",             icon: "cemetery", color: "#2e7d32" },
    Monument: { label: "Monument / memorial",  icon: "monument", color: "#1e88e5" },
    Other:    { label: "Other",                icon: "other",    color: "#8e24aa" }
};
const GONE_COLOR = "#9e9e9e";
const LABEL_ZOOM = 16.5;          // Names beside the icons from this zoom in
const CLUSTER_RADIUS = 45;        // Pixels: icons closer than this gather (zoomed out)

function typeOf(props) {
    return TYPES[props.Type] || TYPES.Other;
}

export function landmarkIconSvg(type, size) {
    const t = TYPES[type] || TYPES.Other;
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="${ICONS[t.icon]}"/></svg>`;
}

// ---------- Settings ----------

const available = preset.defaults.landmarks !== undefined;   // The main map only, for now

function landmarksChoice(val) {
    return ["ALL", "STANDING", "OFF"].includes(val) ? val : null;
}
export const startLandmarks = available ? (landmarksChoice(saved.landmarks) || landmarksChoice(preset.defaults.landmarks) || "ALL") : "OFF";
export const landmarksAvailable = available;
let choice = "OFF";

// ---------- Photos (as for the boundary markers) ----------

const PHOTO_FOLDER = "Landmarks";
const PHOTOS_DIR = new URL(`../../assets/images/${PHOTO_FOLDER}/`, import.meta.url);
let photoSizes = {};
fetchJSON(new URL("../data/Photos.json", import.meta.url), function (data) {
    photoSizes = (data.folders && data.folders[PHOTO_FOLDER]) || {};
});

function photoUrl(sub, file) {
    return new URL(sub + encodeURIComponent(file), PHOTOS_DIR).href;
}

export function landmarkPhotoUrls(file) {
    const info = photoSizes[file];
    const stem = file.replace(/\.[^.]+$/, "");
    return info ? {
        screen: photoUrl("screen/", stem + ".webp"), thumb: photoUrl("thumbs/", stem + ".webp"),
        original: photoUrl("", file), width: info.width, height: info.height
    } : { screen: photoUrl("", file), thumb: photoUrl("", file), original: photoUrl("", file) };
}

function splitList(value) {
    return String(value == null ? "" : value).split(/[;,]/).map(s => s.trim()).filter(Boolean);
}

export function landmarkPhotos(props) {
    return splitList(props.Photos);
}

function thumbnailOf(props) {
    const photos = landmarkPhotos(props);
    return props.Photo && photos.includes(props.Photo) ? props.Photo : photos[0] || null;
}

function showPhotos(props, start) {
    const photos = landmarkPhotos(props);
    if (!photos.length) return;
    openGallery({
        title: props.Name || "Landmark",
        items: photos.map(function (file) {
            const u = landmarkPhotoUrls(file);
            return { src: u.screen, thumb: u.thumb, original: u.original, width: u.width, height: u.height, caption: file };
        }),
        start: start || 0,
        layout: start === undefined && photos.length > 1 ? "tiles" : "single"
    });
}

// ---------- Years ----------

export function yearOf(text) {
    const m = /\b(1[6-9]\d\d|20\d\d)\b/.exec(String(text == null ? "" : text));
    return m ? Number(m[1]) : null;
}

// As of the slider's later year: "hidden" (not built yet), "gone" or "standing"
function stateOf(props) {
    const to = yearRange()[1];
    const built = yearOf(props.Built), gone = yearOf(props.Gone);
    if (built && built > to) return "hidden";
    if (gone && gone <= to) return "gone";
    return "standing";
}

function yearsText(props) {
    const built = props.Built ? String(props.Built) : "", gone = props.Gone ? String(props.Gone) : "";
    const how = props.GoneHow ? ` (${props.GoneHow})` : "";
    if (built && gone) return `${built}–${gone}${how}`;
    if (built) return `Built ${built}`;
    if (gone) return `Gone ${gone}${how}`;
    return "";
}

// ---------- Look ----------

function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function iconFor(props, look) {
    const t = typeOf(props);
    const cls = ["lm-icon", "lm-" + look.state];
    if (look.chosen) cls.push("lm-chosen");
    if (look.search) cls.push("lm-" + look.search);
    return L.divIcon({
        className: cls.join(" "),
        html: `<div class="lm-pin" style="--lm-color:${look.state === "gone" ? GONE_COLOR : t.color}">` +
              `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${ICONS[t.icon]}"/></svg></div>` +
              `<span class="lm-label">${esc(props.Name)}</span>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
    });
}

// ---------- The layer ----------

const canHover = window.matchMedia("(hover: hover)");
const cluster = L.markerClusterGroup ? L.markerClusterGroup({
    maxClusterRadius: CLUSTER_RADIUS,
    disableClusteringAtZoom: 16,       // No gathering from here in
    showCoverageOnHover: false,
    spiderfyOnMaxZoom: true,
    iconCreateFunction: function (c) {
        const n = c.getChildCount();
        return L.divIcon({ className: "lm-cluster", html: `<div>${n}</div>`, iconSize: [34, 34] });
    }
}) : L.featureGroup();   // The add-on didn't load: no gathering

const all = [];                  // { marker, props, look }
let chosen = null;               // The entry whose card is open

function lookKey(look) {
    return [look.state, look.chosen, look.search].join("|");
}

function searchLook(props) {
    const s = searchState(props, "landmarks");
    if (s === "match") return "match";
    if (s === "other") return searchMode() === "hide" ? "hidden" : searchMode() === "ghost" ? "ghost" : null;
    return null;
}

// Which landmarks are on the map now, and how each looks
function refresh() {
    const keep = [];
    all.forEach(function (entry) {
        const state = stateOf(entry.props);
        const search = searchLook(entry.props);
        const show = choice !== "OFF" && state !== "hidden" && !(choice === "STANDING" && state === "gone") && search !== "hidden";
        const look = { state: state, chosen: entry === chosen, search: search };
        if (lookKey(look) !== lookKey(entry.look)) {
            entry.look = look;
            entry.marker.setIcon(iconFor(entry.props, look));
        }
        if (show) keep.push(entry.marker);
        else if (entry === chosen) unchoose();
    });
    // Only the ones showing go into the gathering, so its numbers count only those
    const now = new Set(keep);
    const out = [];
    cluster.eachLayer(m => { if (!now.has(m)) out.push(m); });
    if (out.length) cluster.removeLayers ? cluster.removeLayers(out) : out.forEach(m => cluster.removeLayer(m));
    const add = keep.filter(m => !cluster.hasLayer(m));
    if (add.length) cluster.addLayers ? cluster.addLayers(add) : add.forEach(m => cluster.addLayer(m));
    map.fire("landmarkschange");   // Search's count (search.js)
}

function draw(data) {
    all.forEach(e => cluster.removeLayer(e.marker));
    all.length = 0;
    (data.features || []).forEach(function (f) {
        if (!f.geometry || f.geometry.type !== "Point") return;
        const [lng, lat] = f.geometry.coordinates;
        const props = f.properties || {};
        props.TypeLabel = typeOf(props).label;          // For search (below)
        props.Review = props.Seed ? "to check" : null;
        const entry = { props: props, look: {} };
        const marker = L.marker([lat, lng], { icon: iconFor(props, { state: "standing" }), keyboard: true, title: "" , riseOnHover: true });
        marker.feature = f;
        entry.marker = marker;
        if (canHover.matches) {
            marker.bindTooltip(function () {
                const years = yearsText(props);
                return `<b>${esc(props.Name)}</b><br>${esc(typeOf(props).label)}${years ? " · " + esc(years) : ""}`;
            }, { direction: "top", offset: [0, -12], className: "lm-tip" });
        }
        marker.on("click", function () { choose(entry); });
        all.push(entry);
    });
    refresh();
    if (sharedPick && sharedPick.kind === "landmark" && !chosen) {
        const found = all.find(e => e.props.id === sharedPick.id);
        if (found) choose(found);
    }
}

fetchJSON(new URL("../data/Landmarks.geojson", import.meta.url), draw);

// Names beside the icons, zoomed in
function updateLabels() {
    map.getContainer().classList.toggle("lm-labels", map.getZoom() >= LABEL_ZOOM);
}
map.on("zoomend", updateLabels);
updateLabels();

map.on("yearschange searchchange", refresh);

// ---------- The card (bottom-left corner, like the plans' and markers') ----------

const card = document.createElement("div");
card.className = "plan-info pinned marker-card landmark-card";
card.setAttribute("role", "status");
document.body.appendChild(card);

function cardHtml(props) {
    const t = typeOf(props);
    const years = yearsText(props);
    const photos = landmarkPhotos(props);
    const thumb = thumbnailOf(props);
    const gone = stateOf(props) === "gone";
    return `
        <div class="lm-card-head">
            <span class="lm-card-icon" style="--lm-color:${gone ? GONE_COLOR : t.color}">${landmarkIconSvg(props.Type, 16)}</span>
            <div>
                <div class="plan-info-title">${esc(props.Name || "Landmark")}</div>
                <div class="plan-info-owner">${esc(t.label)}${years ? " · " + esc(years) : ""}</div>
            </div>
        </div>
        ${props.Address ? `<div class="lm-card-address">${esc(props.Address)}</div>` : ""}
        ${props.LaterUse ? `<div class="lm-card-later"><b>Later:</b> ${esc(props.LaterUse)}</div>` : ""}
        ${props.Summary ? `<div class="lm-card-summary">${esc(props.Summary)}</div>` : ""}
        ${thumb ? `<a href="#" data-lm-photos="0" title="View the photo${photos.length > 1 ? "s" : ""}"><img class="marker-tip-photo" src="${esc(landmarkPhotoUrls(thumb).thumb)}" alt="Photo of ${esc(props.Name)}"></a>` : ""}
        ${photos.length ? `<a href="#" class="plan-info-view-all" data-lm-photos>${photos.length} photo${photos.length > 1 ? "s" : ""}</a>` : ""}
        ${props.Sources ? `<div class="lm-card-sources"><b>Sources:</b> ${esc(props.Sources)}</div>` : ""}
        ${props.Test ? `<div class="lm-card-seed">Test entry: delete before going live.</div>` :
          props.Seed ? `<div class="lm-card-seed">Entered from published sources: its place and dates are still to be checked.</div>` : ""}
        <button type="button" class="plan-info-close" aria-label="Close">&times;</button>
    `;
}

card.addEventListener("click", function (e) {
    if (e.target.closest(".plan-info-close")) { e.preventDefault(); unchoose(); return; }
    const photos = e.target.closest("[data-lm-photos]");
    if (photos && chosen) {
        e.preventDefault();
        const at = photos.dataset.lmPhotos;
        showPhotos(chosen.props, at === "" ? undefined : Number(at));
    }
});

function choose(entry) {
    const was = chosen;
    chosen = entry;
    unpinPlan();
    map.fire("landmarkchosen");   // A marker's or parcel's card closes (markers.js, parcels.js)
    card.innerHTML = cardHtml(entry.props);
    card.classList.add("visible");
    card.scrollTop = 0;
    if (was && was !== entry) refreshOne(was);
    refreshOne(entry);
}

function refreshOne(entry) {
    const look = Object.assign({}, entry.look, { chosen: entry === chosen });
    if (lookKey(look) !== lookKey(entry.look)) { entry.look = look; entry.marker.setIcon(iconFor(entry.props, look)); }
}

function unchoose() {
    const was = chosen;
    chosen = null;
    card.classList.remove("visible");
    if (was) refreshOne(was);
}
map.on("click planchosen markerchosen parcelchosen", unchoose);   // Empty map, or another card opened

export function chosenLandmarkId() {
    return chosen ? chosen.props.id : null;
}

// ---------- Search (search.js) ----------

registerSearch({
    key: "landmarks", one: "landmark", many: "landmarks", mapOnly: true, order: 2,
    hint: "Landmarks: names, types or addresses (\"to check\" finds the ones still to be checked)",
    fields: [
        { field: "Name", label: "Name" },
        { field: "TypeLabel", label: "Type" },
        { field: "Address", label: "Address" },
        { field: "Review", label: "Review" }      // "to check": the ones entered from sources (Seed)
    ],
    features: () => all.map(e => e.props),
    on: () => choice !== "OFF",
    shown: props => { const s = stateOf(props); return s !== "hidden" && !(choice === "STANDING" && s === "gone"); }
});

// ---------- On / off ----------

// "ALL", "STANDING" or "OFF"
export function setLandmarks(val) {
    choice = available ? (landmarksChoice(val) || "OFF") : "OFF";
    const on = choice !== "OFF";
    if (on && !map.hasLayer(cluster)) cluster.addTo(map);
    if (!on && map.hasLayer(cluster)) { map.removeLayer(cluster); unchoose(); }
    document.body.classList.toggle("landmarks-on", on);   // Shows the year slider (plans.css)
    setYearFloor(on);
    refresh();
    if (available) saveSettings({ landmarks: choice });
}
