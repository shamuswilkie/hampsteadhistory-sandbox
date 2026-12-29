// What's New: the photos added lately, for visitors coming back (newness.js
// says what counts as new).
//
//   - A chip at the bottom of the map: "12 new photos since your last visit"
//     (or, with nothing new since then, "47 photos added in the last month").
//     Its × shrinks it to a small ✦ for the rest of the day.
//   - Clicking it opens a card: what was added (photos, Then & Now pairs, new
//     photo locations), day by day, with thumbnails; "Show them all" plays
//     every one in the gallery, newest first, and a thumbnail starts its day's.
//     In the gallery, "On map" goes to where each was taken.
//   - The photo locations with new photos carry a gold dot (photospots.js);
//     on /photos/ the browser's "Added" grouping lists photos by the day they
//     came and tags the new ones (browse.js).
//
// Pages with photo locations, not the editor (main.js loads it).

import { map } from "./map.js";
import { openGallery, isGalleryOpen } from "../../assets/gallery/gallery.js";
import { landmarkGalleryItem, landmarkPhotoUrls } from "./landmarks.js";
import { loadCatalog, photoTitle, photoDetails } from "./photocatalog.js";
import { photoSpotsWithPhotos, setBrowsedPhoto } from "./photospots.js";
import { lastVisit, sinceAsked, today, daysAgo, RECENT_DAYS, isSinceVisit, isRecent, noteAddedDates,
         hasSinceVisit, dayLabel, isPairHalf, isNew } from "./newness.js";

// Then & Now: the photo browser's half-filled circle
const PAIR_MARK = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>';

const SEEN_KEY = "hampsteadHistory.whatsNewSeen";   // The day its chip was put away
let photos = [];      // { file, added, pair } newest first: what's shown
let mode = null;      // "since" or "recent"
let newPlaces = 0;
let chip = null, card = null;

function esc(s) {
    return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

Promise.all([
    fetch(new URL("../data/Photos.json", import.meta.url), { cache: "no-cache" }).then(r => r.json()),
    fetch(new URL("../data/PhotoLocations.geojson", import.meta.url), { cache: "no-cache" }).then(r => r.json()).catch(() => ({})),
    loadCatalog()
]).then(function ([index, locations]) {
    const files = (index.folders && index.folders.photos) || {};
    const dated = Object.keys(files).filter(f => !isPairHalf(f) && files[f].added);
    noteAddedDates(dated.map(f => files[f].added));
    mode = hasSinceVisit() ? "since" : "recent";
    const wanted = mode === "since" ? isSinceVisit : isRecent;
    const hasPairFile = f => Object.prototype.hasOwnProperty.call(files, f.replace(/(\.[^.]+)$/, "-Then$1"));
    photos = dated.filter(f => wanted(files[f].added))
        .map(f => ({ file: f, added: files[f].added, pair: hasPairFile(f) }))
        .sort((a, b) => b.added.localeCompare(a.added) || a.file.localeCompare(b.file));
    newPlaces = ((locations && locations.features) || []).filter(f => wanted(f.properties && f.properties.Added)).length;
    if (photos.length) buildChip();
}).catch(err => console.error("What's new:", err));

// ---------- The chip ----------

function headline() {
    const n = photos.length;
    return mode === "since"
        ? `${n} new photo${n === 1 ? "" : "s"} since your last visit`
        : `${n} photo${n === 1 ? "" : "s"} added in the last month`;
}

function buildChip() {
    chip = document.createElement("div");
    chip.className = "whatsnew-chip";
    chip.innerHTML = `<button type="button" class="whatsnew-open" title="See what's new">
            <span class="whatsnew-star" aria-hidden="true">✦</span><span class="whatsnew-text">${esc(headline())}</span></button>
        <button type="button" class="whatsnew-hide" title="Put this away (the ✦ stays, to open it again)" aria-label="Put away">×</button>`;
    map.getContainer().appendChild(chip);
    L.DomEvent.disableClickPropagation(chip);
    L.DomEvent.disableScrollPropagation(chip);
    let seen = null;
    try { seen = localStorage.getItem(SEEN_KEY); } catch (e) { /* None */ }
    // Put away today already, or nothing new since the last visit: just the ✦ (unless a ?since= link asked)
    if (!sinceAsked && (seen === today || mode === "recent")) chip.classList.add("small");
    chip.querySelector(".whatsnew-open").addEventListener("click", function () {
        if (chip.classList.contains("small")) chip.classList.remove("small");
        openCard();
    });
    chip.querySelector(".whatsnew-hide").addEventListener("click", function () {
        chip.classList.add("small");
        try { localStorage.setItem(SEEN_KEY, today); } catch (e) { /* None */ }
    });
}

// ---------- The card ----------

function galleryItems(list) {
    return list.map(function (p) {
        const item = landmarkGalleryItem(p.file);
        item.isNew = isNew(p.added);
        // When it came, after its details
        if (item.info) {
            const added = "Added " + dayLabel(p.added);
            if (item.info.parts) item.info.parts = item.info.parts.concat([(item.info.parts.length ? " · " : "") + added]);
            else item.info.line = [item.info.line, added].filter(Boolean).join(" · ");
        }
        const spot = photoSpotsWithPhotos().find(s => s.photos.includes(p.file));
        if (spot) {
            item.onMap = () => { closeCard(); setBrowsedPhoto(p.file, true); };
            item.onMapTitle = "Show where it was taken, on the map";
        }
        return item;
    });
}

// On /photos/ the browser opens it (grouped by the day added), so its list,
// the gallery and the map all follow; elsewhere the gallery opens here and
// the map follows each photo to where it was taken
let playing = null;
function play(list, start, title) {
    start = start || 0;
    const ask = { group: "added", file: list[start].file, handled: false };
    window.dispatchEvent(new CustomEvent("browseopen", { detail: ask }));
    if (ask.handled) { closeCard(); return; }
    playing = list;
    openGallery({ title: title, key: "whatsnew", items: galleryItems(list), start: start, layout: "single" });
    follow(start);
}
function follow(i) {
    const p = playing && playing[i];
    if (p && photoSpotsWithPhotos().some(s => s.photos.includes(p.file))) setBrowsedPhoto(p.file, true);
    else setBrowsedPhoto(null);
}
window.addEventListener("galleryitem", function (e) {
    if (e.detail && e.detail.key === "whatsnew") follow(e.detail.index);
});

// Each day's photos in the photo browser's order (browse.js), else by year and title
let ordered = false;
function inBrowserOrder() {
    if (ordered) return;
    const files = photos.map(p => p.file);
    const ask = { files: files, sorted: false };
    window.dispatchEvent(new CustomEvent("browseorder", { detail: ask }));
    if (!ask.sorted) files.sort((a, b) => yearOf(a) - yearOf(b) || photoTitle(a).localeCompare(photoTitle(b)));
    const rank = new Map(files.map((f, i) => [f, i]));
    photos.sort((a, b) => b.added.localeCompare(a.added) || rank.get(a.file) - rank.get(b.file));
    ordered = ask.sorted;
}
function yearOf(file) {
    const m = /\d{4}/.exec(String(photoDetails(file).year || ""));
    return m ? Number(m[0]) : 9999;
}

function byDay() {
    inBrowserOrder();
    const days = [];
    photos.forEach(function (p) {
        let d = days[days.length - 1];
        if (!d || d.date !== p.added) { d = { date: p.added, photos: [] }; days.push(d); }
        d.photos.push(p);
    });
    return days;
}

const PER_DAY = 12;   // Thumbnails shown for a day before "+ N more"

function openCard() {
    if (!card) {
        card = document.createElement("div");
        card.className = "whatsnew-card";
        card.setAttribute("role", "dialog");
        card.setAttribute("aria-label", "What's new");
        document.body.appendChild(card);
        L.DomEvent.disableClickPropagation(card);
        L.DomEvent.disableScrollPropagation(card);
        card.addEventListener("click", onCardClick);
        document.addEventListener("keydown", e => { if (e.key === "Escape" && card && !card.hidden) closeCard(); });
    }
    const pairs = photos.filter(p => p.pair).length;
    const parts = [`${photos.length} photo${photos.length === 1 ? "" : "s"}`];
    if (pairs) parts.push(`${pairs} with Then &amp; Now`);
    if (newPlaces) parts.push(`${newPlaces} new photo location${newPlaces === 1 ? "" : "s"}`);
    const when = mode === "since"
        ? `Since your last visit, ${esc(dayLabel(lastVisit, true))}`
        : `Added since ${esc(dayLabel(daysAgo(RECENT_DAYS), true))}`;
    card.innerHTML = `
        <div class="whatsnew-head">
            <div><b>What's new</b><span class="whatsnew-when">${when}</span></div>
            <button type="button" class="whatsnew-close" aria-label="Close" title="Close">×</button>
        </div>
        <p class="whatsnew-summary">${parts.join(" · ")}</p>
        <button type="button" class="whatsnew-play" data-play="all">▶ Show them all</button>
        <div class="whatsnew-days">${byDay().map((d, di) => `
            <section class="whatsnew-day">
                <h3>${esc(dayLabel(d.date, true))}<span>${d.photos.length} photo${d.photos.length === 1 ? "" : "s"}${placesLine(d.photos)}</span></h3>
                <div class="whatsnew-thumbs">${d.photos.slice(0, PER_DAY).map((p, i) => `
                    <button type="button" class="whatsnew-thumb${p.pair ? " pair" : ""}" data-day="${di}" data-i="${i}" title="${esc(photoTitle(p.file))}">
                        <img src="${esc(landmarkPhotoUrls(p.file).thumb)}" alt="" loading="lazy">${p.pair ? `<span class="whatsnew-pair">${PAIR_MARK}</span>` : ""}</button>`).join("")}
                    ${d.photos.length > PER_DAY ? `<button type="button" class="whatsnew-more" data-day="${di}" data-i="${PER_DAY}">+ ${d.photos.length - PER_DAY} more</button>` : ""}
                </div>
            </section>`).join("")}
        </div>
        <p class="whatsnew-foot">Photo locations with new photos have a <span class="whatsnew-dot"></span> on the map.${document.body.classList.contains("browse-photos")
            ? ` <a href="#" data-browse="added">See every photo by the day it was added</a>` : ""}</p>`;
    card.hidden = false;
    document.body.classList.add("whatsnew-open");
}

// "at 5 places": how many photo locations the day's photos belong to
function placesLine(list) {
    const spots = photoSpotsWithPhotos();
    const places = new Set();
    list.forEach(p => { const s = spots.find(x => x.photos.includes(p.file)); if (s) places.add(s.props.id); });
    return places.size ? ` at ${places.size} place${places.size === 1 ? "" : "s"}` : "";
}

function onCardClick(e) {
    if (e.target.closest(".whatsnew-close")) { closeCard(); return; }
    if (e.target.closest("[data-play]")) { play(photos, 0, "What's new"); return; }
    if (e.target.closest("[data-browse]")) {   // The photo browser, grouped by the day added (browse.js)
        e.preventDefault();
        closeCard();
        window.dispatchEvent(new CustomEvent("browsegroup", { detail: { group: "added" } }));
        return;
    }
    const t = e.target.closest("[data-day]");
    if (t) {
        const d = byDay()[Number(t.dataset.day)];
        play(d.photos, Number(t.dataset.i), "Added " + dayLabel(d.date, true));
    }
}

function closeCard() {
    if (card) card.hidden = true;
    document.body.classList.remove("whatsnew-open");
}
// The gallery opens over the map: the card makes way
window.addEventListener("gallerychange", function () {
    if (playing && !isGalleryOpen()) { playing = null; setBrowsedPhoto(null); }
    if (card && !card.hidden && isGalleryOpen()) closeCard();
});
