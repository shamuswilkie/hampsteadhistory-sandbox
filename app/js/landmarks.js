// Landmarks: historic houses, schools, churches and meetinghouses, town
// buildings, mills, stores, taverns, cemeteries, monuments...
//
// They're points in app/data/Landmarks.geojson, each with a Type (which picks
// its icon and colour, TYPES below) and these details:
//   Name, Built, Gone ("c. 1745", "1850"...: the year is read from the text),
//   GoneHow (burned, razed, moved...), LaterUse (what it became), Address,
//   Summary (a sentence or two for the card), Sources, Photos and Photo (as
//   for the boundary markers: its photos, in assets/images/landmarks/, in
//   gallery order, and the one on its card), Access (Public, Road: private
//   but can be seen from the road, Private; empty: not known) and AccessNote
//   (e.g. "open Saturdays 1-4"). Seed: true marks one entered from published
//   sources, still to be checked ("Still to be checked" in the editor; search
//   finds them with "to check"); Test: true a made-up one.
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
// (LABEL_ZOOM), their names show under them. Hovering one shows its name,
// years, access, address, summary, later use and its photo; clicking it opens
// its card in the bottom-left corner, like the plans' and markers' (the same
// details, then a row of buttons: Read History, Open N photos, and Open Both
// beside the page on wide screens; each shows only while there's one to open
// that isn't open already). Double-clicking one opens its history (or its
// details, where none is written) and its photos together, and the map moves
// if the panels would hide it. Search (search.js) finds them by name, type, address
// and access. A private one has a small badge on its pin (an eye: view from
// the road; a lock: no public access), and says so on its card and hover.
//
// In the editor (edit.js) they're edited like the boundary markers: it hands
// them over with setLandmarksData, and they aren't gathered.
//
// The 1980s Survey (survey.js): a landmark with Survey (its number in
// Survey.json) is that survey's building. What it leaves blank comes from the
// survey: its Name, Type (from the survey's functional type), Built (its best
// estimate: the survey's date) and Address (today's: the survey's, until set).
// Its reading panel ends with the survey's report, and its gallery has the
// survey's photo and sketch after its own photos. Featured ones show with the
// Landmarks buttons; ones with a survey (and not Featured) only with the 1980s
// Survey's (setSurveyLandmarks); one with neither shows with the Landmarks.
// Timeline: its life, oldest first (the editor's table): the built row (year,
// type, name: Built and Type, the survey's when blank), use changes (year,
// type, name: a store changing hands keeps its type, with a new name), moves
// (year, where it stood: site, lat/lng, what remains there) and gone (year,
// how, what remains: REMAINS). Its pin is where it stands now (or last stood).
// As of the year slider's later year its icon is the type then, its label the
// name then (else Name), and it stands where it stood then; a move's old site
// shows (from then) as a gray pin of what it was when it left, with a dotted
// line to where it went (from zoom MOVED_ZOOM). A row with no year takes the
// row before's ("after the survey": 1984). Gone with something left (a cellar
// hole, ruins): a dashed ring. MapNames: its name on the old maps (MAPS; with a
// survey, blank: the survey's). Built (tax card): BuiltTaxCard. Every landmark's gallery
// ends with Google Street View today, from the nearest panorama, facing it
// (NoStreetView: not this one). ToCheck/CheckWhy: the editor's to-do.

import { map } from "./map.js";
import { saved, saveSettings, sharedPick } from "./settings.js";
import { fetchJSON } from "./utils.js";
import { preset, presetName } from "./presets.js";
import { openGallery, galleryKey, galleryCoversPage, isGalleryOpen, showGalleryMessage } from "../../assets/gallery/gallery.js";
import { compareFor, pairFadeHtml } from "./photopairs.js";
import { yearRange, setYearFloor, unpinPlan } from "./plans.js";
import { registerSearch, searchState, searchMode } from "./search.js";
import { openHistory, closeHistory, historyOpenId, isHistoryOpen } from "./history.js";
import { loadCatalog, photoDetails, photoTitle, detailsLine, detailsParts, pairLabel } from "./photocatalog.js";
import { surveyFacts, surveyTitle, surveyLandmarkType, surveySectionHtml, surveyPictures, SURVEY_NAME, SURVEY_SOURCE, taxCardRow } from "./survey.js";
import { noyesNameFor } from "./noyes.js";
import { streetViewOn, streetViewAt, streetViewGalleryItem, headingTo } from "./streetview.js";
import { hampsteadParcelAt, assessorPhotoFor, taxCardFor, AXIS_GIS_URL } from "./parcels.js";

// ---------- Types ----------

// Icons: simple symbols drawn for the site (24 x 24)
const ICONS = {
    house:    "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
    school:   "M5 13.2v4L12 21l7-3.8v-4L12 17l-7-3.8zM12 3L1 9l11 6 9-4.9V17h2V9L12 3z",
    church:   "M11 1h2v2h2v2h-2v2.6l5 3.4V22h-5v-5h-2v5H6V11l5-3.4V5H9V3h2z",
    town:     "M4 10v7h3v-7H4zm6 0v7h3v-7h-3zM2 22h19v-3H2v3zm14-12v7h3v-7h-3zm-4.5-9L2 6v2h19V6l-9.5-5z",
    mill:     "M2 22V10l6 3V10l6 3V4h4l1 7h3v11z",
    railroad: "M12 2C8 2 4 2.5 4 6v9.5C4 17.4 5.6 19 7.5 19L6 20.5v.5h2.2l2-2h3.6l2 2H18v-.5L16.5 19c1.9 0 3.5-1.6 3.5-3.5V6c0-3.5-3.6-4-8-4zM7.5 17a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM11 10H6V6h5zm2 0V6h5v4zm3.5 7a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z",
    store:    "M20 4H4v2h16V4zm1 10v-2l-1-5H4l-1 5v2h1v6h10v-6h4v6h2v-6h1zm-9 4H6v-4h6v4z",
    tavern:   "M5 4h11v3h1.5A2.5 2.5 0 0 1 20 9.5v4a2.5 2.5 0 0 1-2.5 2.5H16v4H5zm11 5v5h1.5c.3 0 .5-.2.5-.5v-4c0-.3-.2-.5-.5-.5z",
    cemetery: "M12 2C8.1 2 5 5.1 5 9v13h14V9c0-3.9-3.1-7-7-7zm1 5v3h3v2h-3v6h-2v-6H8v-2h3V7z",
    monument: "M12 1l-2 2-1 14H7v2H5v3h14v-3h-2v-2h-2L14 3z",
    other:    "M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z",
    farm:     "M12 2L2 8v3h2v11h6v-6h4v6h6V11h2V8zm0 4.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
    camp:     "M12 3L1 21h22zm0 7l5.5 9h-3.3L12 14.5 9.8 19H6.5z",
    library:  "M4 4h4v16H4zm5 0h4v16H9zm5.2.6l3.8-1.3 4.6 15.4-3.8 1.3z",
    museum:   "M12 2L2 7v2h20V7zM4 10v8h3v-8zm6.5 0v8h3v-8zM17 10v8h3v-8zM2 19v3h20v-3z"
};

export const TYPES = {
    House:    { label: "House",                icon: "house",    color: "#a0522d" },
    Farm:     { label: "Farm",                 icon: "farm",     color: "#827717" },
    Camp:     { label: "Summer camp",          icon: "camp",     color: "#0277bd" },
    School:   { label: "School",               icon: "school",   color: "#d32f2f" },
    Church:   { label: "Church / meetinghouse", icon: "church",  color: "#3949ab" },
    Town:     { label: "Town building",        icon: "town",     color: "#00897b" },
    Mill:     { label: "Mill / industry",      icon: "mill",     color: "#6d4c41" },
    Railroad: { label: "Railroad",             icon: "railroad", color: "#455a64" },
    Store:    { label: "Store",                icon: "store",    color: "#ef6c00" },
    Tavern:   { label: "Tavern",               icon: "tavern",   color: "#ad1457" },
    Library:  { label: "Library",              icon: "library",  color: "#5d4037" },
    Museum:   { label: "Museum",               icon: "museum",   color: "#6a1b9a" },
    Cemetery: { label: "Cemetery",             icon: "cemetery", color: "#2e7d32" },
    Monument: { label: "Monument / memorial",  icon: "monument", color: "#1e88e5" },
    Other:    { label: "Other",                icon: "other",    color: "#8e24aa" }
};
const GONE_COLOR = "#9e9e9e";

// Access: can you go and see it? (Access field; empty means not known yet)
//   badge: a small symbol on the pin's corner (none for Public)
const BADGES = {
    eye:  "M12 5C6.5 5 2.7 9.3 1.5 12c1.2 2.7 5 7 10.5 7s9.3-4.3 10.5-7C21.3 9.3 17.5 5 12 5zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm0-6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
    lock: "M17 9V7A5 5 0 0 0 7 7v2H5v12h14V9h-2zm-8-2a3 3 0 0 1 6 0v2H9V7zm4 9.7V19h-2v-2.3a2 2 0 1 1 2 0z"
};
export const ACCESS = {
    Public:  { label: "Public", text: "Open to the public", badge: null },
    Road:    { label: "View from road", text: "Private property: please view it from the road", badge: "eye" },
    Private: { label: "Private", text: "Private property: no public access", badge: "lock" }
};

function accessOf(props) {
    return ACCESS[props.Access] || null;
}

// The access line for the card and hover: its text, and the note if there is one
function accessText(props) {
    const a = accessOf(props);
    const note = props.AccessNote ? String(props.AccessNote) : "";
    if (!a) return note;
    return note ? `${a.text} (${note})` : a.text;
}
const SMALL_SCREEN = window.matchMedia("(max-width: 768px), (hover: none) and (pointer: coarse)");   // As the gallery's
const LABEL_ZOOM = 16.5;          // Names beside the icons from this zoom in
const CLUSTER_RADIUS = 45;        // Pixels: icons closer than this gather (zoomed out)

// Its type as of the year slider's later year (the timeline's)
function typeOf(props) {
    return TYPES[landmarkTypeKey(props)] || TYPES.Other;
}
export function landmarkTypeKey(props) {
    const type = props._timeline ? useAt(props, yearRange()[1]).type : props.Type;
    return TYPES[type] ? type : "Other";
}

export function landmarkIconSvg(type, size) {
    const t = TYPES[type] || TYPES.Other;
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="${ICONS[t.icon]}"/></svg>`;
}

// ---------- Settings ----------

// On pages with the Landmarks or the 1980s Survey (whose buildings are landmarks)
const available = preset.defaults.landmarks !== undefined || preset.defaults.survey !== undefined;
const ownButtons = preset.defaults.landmarks !== undefined;

function landmarksChoice(val) {
    return ["ALL", "STANDING", "OFF"].includes(val) ? val : null;
}
export const startLandmarks = ownButtons ? (landmarksChoice(saved.landmarks) || landmarksChoice(preset.defaults.landmarks) || "ALL") : "OFF";
export const landmarksAvailable = ownButtons;
let choice = "OFF";      // The Landmarks buttons: the Featured ones (and those without a survey)
let svChoice = "OFF";    // The 1980s Survey's buttons (survey.js): those with a survey

// ---------- Photos (as for the boundary markers) ----------

const PHOTO_FOLDER = "photos";
const PHOTOS_DIR = new URL(`../../assets/images/${PHOTO_FOLDER}/`, import.meta.url);
let photoSizes = {};
let articleSizes = {};
fetchJSON(new URL("../data/Photos.json", import.meta.url), function (data) {
    photoSizes = (data.folders && data.folders[PHOTO_FOLDER]) || {};
    articleSizes = (data.folders && data.folders[ARTICLE_FOLDER]) || {};
});

// Newspaper articles and other clippings (assets/images/articles/): not photos
// of their own in the collection, but shown in histories: ![caption](article:Name.jpg)
const ARTICLE_FOLDER = "articles";
const ARTICLES_DIR = new URL(`../../assets/images/${ARTICLE_FOLDER}/`, import.meta.url);

export function articleUrls(file) {
    const info = articleSizes[file];
    const url = (sub, name) => new URL(sub + String(name).split("/").map(encodeURIComponent).join("/"), ARTICLES_DIR).href;
    const stem = file.replace(/\.[^.]+$/, "");
    return info ? { screen: url("screen/", stem + ".webp"), thumb: url("thumbs/", stem + ".webp"), original: url("", file), width: info.width, height: info.height }
        : { screen: url("", file), thumb: url("", file), original: url("", file) };
}

export function articleGalleryItem(file, caption) {
    const u = articleUrls(file);
    const name = caption || file.split("/").pop().replace(/\.[^.]+$/, "");
    return { src: u.screen, thumb: u.thumb, original: u.original, width: u.width, height: u.height, caption: name,
             info: { title: name, line: "Article" } };
}

function photoUrl(sub, file) {
    // A photo in a subfolder is named by its path, e.g. "Schools/District 4.jpg"
    return new URL(sub + String(file).split("/").map(encodeURIComponent).join("/"), PHOTOS_DIR).href;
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

// Its photos as shown: in its order, without the ones hidden in the editor
// (HiddenPhotos: e.g. one of its cameras' photos it doesn't show)
export function landmarkPhotos(props) {
    const hidden = new Set(splitList(props.HiddenPhotos));
    return splitList(props.Photos).filter(f => !hidden.has(f));
}

function thumbnailOf(props) {
    const photos = landmarkPhotos(props);
    return props.Photo && photos.includes(props.Photo) ? props.Photo : photos[0] || null;
}

// A photo's gallery item, with its Then & Now pair if it has one (photopairs.js),
// and its title and details (photocatalog.js) under it
export function landmarkGalleryItem(file) {
    const sv = /^survey:([^:]+):(\d+)$/.exec(file);
    if (sv) return surveyPictures(surveyFacts(sv[1]) || {})[Number(sv[2])] || null;
    if (/^streetview:/.test(file)) return svItems.get(Number(file.slice(11))) || null;
    if (/^assessor:/.test(file)) return assessorItems.get(Number(file.slice(9))) || null;
    const u = landmarkPhotoUrls(file);
    const d = photoDetails(file), title = photoTitle(file);
    return { src: u.screen, thumb: u.thumb, original: u.original, width: u.width, height: u.height, caption: title,
             info: { title: title, line: detailsLine(d), parts: detailsParts(d),
                     // "Send a correction" under it (gallery.js), not in the editor
                     correction: document.documentElement.dataset.preset === "edit" ? null : title + " (" + file + ")" }, file: file,
             compare: compareFor(file, photoSizes, landmarkPhotoUrls, (tag, inNames) => pairLabel(file, tag, inNames)) };
}
loadCatalog();

// The gallery's key for a landmark's photos (history.js opens them the same way)
export function landmarkGalleryKey(props) {
    return "landmark:" + props.id;
}

// Its gallery, as names: its own photos, the survey's photo and sketch
// ("survey:12:0", "survey:12:1"), then Street View today ("streetview:7",
// once found: findStreetView)
export function landmarkGalleryList(props) {
    const out = landmarkPhotos(props).slice();
    if (props._survey) surveyPictures(props._survey).forEach((p, i) => out.push(`survey:${props._survey.key}:${i}`));
    const sv = svFound.get(svKey(props));
    if (sv) out.push("streetview:" + props.id);
    if (!props.Gone && assessorFound.get(svKey(props))) out.push("assessor:" + props.id);
    return out;
}

// The assessor's photo (the town's, on CAI's AxisGIS), after Street View, for a
// landmark still standing on a Hampstead parcel: found once per place, kept
// only if the picture loads (not every parcel has one)
const assessorFound = new Map();   // "id lat lng" -> its gallery item, or null
const assessorAsking = new Map();
const assessorItems = new Map();   // id -> its gallery item
function findAssessor(props) {
    const key = svKey(props);
    if (props.Gone || props._lat == null) return Promise.resolve(null);
    if (assessorFound.has(key)) return Promise.resolve(assessorFound.get(key));
    if (assessorAsking.has(key)) return assessorAsking.get(key);
    const ask = hampsteadParcelAt(props._lat, props._lng).then(function (parcel) {
        const src = parcel && assessorPhotoFor(parcel.pid);
        if (!src) return null;
        return new Promise(function (resolve) {
            const img = new Image();
            img.referrerPolicy = "no-referrer";   // CAI's server refuses the picture when told which site asked for it
            img.onload = () => resolve({
                src: src, thumb: src, original: src, width: img.naturalWidth, height: img.naturalHeight,
                caption: "Assessor photo", badge: "Assessor's photo",   // Marked on its tile, like Street View
                info: { title: "Assessor photo", parts: ["From ",
                    { text: "Tax card", href: taxCardFor(parcel.pid), title: "The town's property card for this parcel (opens in a new tab)" },
                    " on ", { text: "CAI Axis GIS", href: AXIS_GIS_URL, title: "Hampstead's maps and property records (opens in a new tab)" }] }
            });
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }).catch(() => null).then(function (item) {
        assessorFound.set(key, item);
        assessorAsking.delete(key);
        if (item) assessorItems.set(props.id, item);
        refreshButtons();
        return item;
    });
    assessorAsking.set(key, ask);
    return ask;
}
// Street View and the assessor's photo: the gallery's last pictures
function findExtras(props) {
    return Promise.all([findStreetView(props), findAssessor(props)]);
}

// Google Street View today: the panorama nearest it (within STREET_VIEW_REACH m,
// for buildings set back from the road), facing its pin. Found once per place.
const STREET_VIEW_REACH = 90;
const svFound = new Map();   // "id lat lng" -> its gallery item, or null (none)
const svAsking = new Map();
const svItems = new Map();   // id -> its gallery item
function svKey(props) { return `${props.id} ${props._lat} ${props._lng}`; }
function findStreetView(props) {
    const key = svKey(props);
    if (!streetViewOn || props.NoStreetView === true || props._lat == null) return Promise.resolve(null);
    if (svFound.has(key)) return Promise.resolve(svFound.get(key));
    if (svAsking.has(key)) return svAsking.get(key);
    const ask = streetViewAt(props._lat, props._lng, STREET_VIEW_REACH).then(function (found) {
        if (!found.ok || found.lat == null) return null;
        const item = streetViewGalleryItem(found.lat, found.lng, headingTo(found.lat, found.lng, props._lat, props._lng), found);
        if (props.Gone) item.caption = item.caption.replace(/^Google Street View/, "The site today, Google Street View");
        item.info = { title: props.Name || "Landmark", line: item.caption };
        return item;
    }).catch(() => null).then(function (item) {
        svFound.set(key, item);
        svAsking.delete(key);
        if (item) svItems.set(props.id, item);
        refreshButtons();
        return item;
    });
    svAsking.set(key, ask);
    return ask;
}

// more: other gallery options (the photo browser's next and prev, browse.js);
// start: a number, or a name in its gallery (e.g. "streetview:7")
function showPhotos(props, start, layout, more) {
    findExtras(props).then(function () {
        const list = landmarkGalleryList(props);
        if (!list.length) return;
        const at = typeof start === "string" ? Math.max(0, list.indexOf(start)) : start;
        openGallery(Object.assign({
            title: props.Name || "Landmark",
            key: landmarkGalleryKey(props),
            items: list.map(landmarkGalleryItem),
            start: at || 0,
            layout: layout || (at === undefined && list.length > 1 ? "tiles" : "single")
        }, more || {}));
    });
}

// Chosen with the history or the gallery open: they show this one instead
// (as for boundary markers and plans). With no photos the gallery stays open
// with a note; with no history the panel shows what its card says.
function followChoice(props) {
    if (isHistoryOpen() && historyOpenId() !== props.id) readHistory(props);
    if (isGalleryOpen() && galleryKey() !== landmarkGalleryKey(props)) {
        if (landmarkGalleryList(props).length || (streetViewOn && props.NoStreetView !== true)) showPhotos(props, undefined, "same");
        else showGalleryMessage(props.Name || "Landmark", "No photos for this landmark yet.");
    }
}

// The editor: the one being edited (its feature, as it is now), for an open
// reading panel or gallery to follow; again: show it afresh even if it's the
// one they show (its survey changed, say)
export function followLandmark(f, again) {
    const c = f.geometry && f.geometry.coordinates ? (Array.isArray(f.geometry.coordinates[0]) ? f.geometry.coordinates[0] : f.geometry.coordinates) : null;
    if (!c) return;
    const props = effectiveProps(f.properties || {});
    props._lng = c[0];
    props._lat = c[1];
    if (!again) { followChoice(props); return; }
    if (isHistoryOpen()) readHistory(props);
    if (isGalleryOpen()) {
        if (landmarkGalleryList(props).length || (streetViewOn && props.NoStreetView !== true)) showPhotos(props, undefined, "same");
        else showGalleryMessage(props.Name || "Landmark", "No photos for this landmark yet.");
    }
}

// The tooltip's photo, its size set from the start (Photos.json) so the
// tooltip, placed above the pin, doesn't grow down over it as the photo loads
const TIP_PHOTO_MAX = { width: 220, height: 180 };   // As .marker-tip-photo (markers.css)
function tipPhotoHtml(file) {
    const pair = landmarkGalleryItem(file).compare;
    if (pair) return pairFadeHtml(pair, `class="marker-tip-photo"${tipSize(pair.width, pair.height)} alt=""`, true);
    const u = landmarkPhotoUrls(file);
    let size = "";
    if (u.width && u.height) {
        const scale = Math.min(TIP_PHOTO_MAX.width / u.width, TIP_PHOTO_MAX.height / u.height);
        size = ` width="${Math.round(u.width * scale)}" height="${Math.round(u.height * scale)}"`;
    }
    return `<img class="marker-tip-photo" src="${esc(u.thumb)}"${size} alt="">`;
}

function surveyTipPhoto(s) {
    const p = surveyPictures(s)[0];
    return p ? `<img class="marker-tip-photo" src="${esc(p.thumb)}"${tipSize(p.width, p.height)} alt="">` : "";
}

function tipSize(width, height) {
    if (!width || !height) return "";
    const scale = Math.min(TIP_PHOTO_MAX.width / width, TIP_PHOTO_MAX.height / height);
    return ` width="${Math.round(width * scale)}" height="${Math.round(height * scale)}"`;
}

// The card's photo (a Then & Now pair fades)
function cardPhotoHtml(file, name) {
    if (/^survey:/.test(file)) {
        const p = landmarkGalleryItem(file);
        return p ? `<img class="marker-tip-photo" src="${esc(p.thumb)}" alt="Photo of ${esc(name)}">` : "";
    }
    const pair = landmarkGalleryItem(file).compare;
    const alt = `alt="Photo of ${esc(name)}"`;
    return pair ? pairFadeHtml(pair, `class="marker-tip-photo" ${alt}`, true)
        : `<img class="marker-tip-photo" src="${esc(landmarkPhotoUrls(file).thumb)}" ${alt}>`;
}

// ---------- Years ----------

export function yearOf(text) {
    const m = /\b(1[6-9]\d\d|20\d\d)\b/.exec(String(text == null ? "" : text));
    return m ? Number(m[1]) : null;
}

const GONE_NO_YEAR = 1984;   // Gone with no year given (e.g. "after the survey", 1981–83): gone from then
// As of the slider's later year: "hidden" (not built yet), "gone" or "standing"
function stateOf(props) {
    const to = yearRange()[1];
    const built = props._timeline ? props._builtYr : yearOf(props.Built);
    const gone = props._timeline ? props._goneYr : yearOf(props.Gone) || (props.Gone ? GONE_NO_YEAR : null);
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

// ---------- From the 1980s Survey ----------

// What a landmark with a survey leaves blank, from the survey (a copy; the
// editor's data stays as it is). _survey: the survey's facts.
export function effectiveProps(props) {
    if (!props) return props;
    const s = props.Survey ? surveyFacts(props.Survey) : null;
    const out = Object.assign({}, props);
    if (s) {
        out.Name = props.Name || surveyTitle(s);
        out.Address = props.Address || s.address || null;
        out._survey = s;
    }
    const tl = timelineOf(props, s);
    const built = tl[0], gone = tl.find(r => r.kind === "gone"), moves = tl.filter(r => r.kind === "move");
    Object.assign(out, {
        _timeline: tl,
        _builtYr: built.yr,
        _goneYr: gone ? gone.yr : null,
        Type: built.type,                       // Its first use (the icon follows the timeline: typeOf)
        Built: built.year || null,
        Gone: gone ? gone.year || "gone" : null,
        GoneHow: gone ? gone.how || null : null,
        Remains: gone ? gone.remains || null : null,
        Moved: moves.length > 0,
        OldSite: moves.length ? moves[moves.length - 1].site || "" : null,
        _maps: mapNamesOf(props, s)
    });
    return out;
}

// What can be left of one that's gone (or at a moved one's old site)
export const REMAINS = { foundation: "Foundation or cellar hole", ruins: "Ruins", newbuilding: "New building" };
// Whether something of it is still to be found there (a dashed ring round its pin)
// (anything but a new building: a foundation, ruins, or your own words such as a memorial stone)
export const leftThere = remains => Boolean(remains) && remains !== "newbuilding";
// "(foundation or cellar hole left)", "(a new building there now)"
export function remainsNote(remains, there) {
    if (!remains) return "";
    if (remains === "newbuilding") return " (a new building there now)";
    if (REMAINS[remains]) return ` (${REMAINS[remains].toLowerCase()} left${there ? " there" : ""})`;
    // Your own words, e.g. "Memorial stone": as typed, but in lower case unless it starts with a name ("Smith's stone")
    const own = String(remains).trim();
    const words = /^[A-Z][a-z]/.test(own) && !/^[A-Z][a-z]*'s\b/.test(own) ? own[0].toLowerCase() + own.slice(1) : own;
    return ` (${words}${there ? " there" : ""})`;
}
// The old maps a landmark can be named on (survey: the survey's row for it;
// title: its row in the reading panel, else "On the <key> map")
export const MAPS = [
    { key: "HHS Pin Map", survey: null, title: "On the HHS Pin Map" },
    { key: "1857 Chace", survey: "1857 Chace map" },
    { key: "1892 Hurd", survey: "1892 Hurd map" },
    { key: "1899 Noyes", survey: null, noyes: true }   // Blank: the name on the Noyes label linked to it (noyes.js)
];
export function mapNamesOf(props, s) {
    const own = props.MapNames || {};
    const rows = s && s.facts && s.facts.maps ? s.facts.maps : [];
    return MAPS.map(function (m) {
        const fromSurvey = m.survey ? (rows.find(r => r[0] === m.survey) || [])[1] || null : m.noyes ? noyesNameFor(props.id) : null;
        return { key: m.key, title: m.title || `On the ${m.key} map`, name: own[m.key] || fromSurvey || null, own: Boolean(own[m.key]), fromSurvey: fromSurvey };
    }).filter(m => m.name);
}

// Its timeline, with each row's year (yr: a number; a row with no year takes
// the row before's) and the built row's blanks from the survey
const NO_YEAR_SURVEY = 1984;   // "after the survey" (1981–83)
export function timelineOf(props, s) {
    const rows = Array.isArray(props.Timeline) ? props.Timeline.map(r => Object.assign({}, r)) : [];
    if (!rows.length || rows[0].kind !== "built") rows.unshift({ kind: "built", year: props.Built || null, type: props.Type || null, name: null });
    const b = rows[0];
    if (s) {
        if (!b.year) b.year = s.date || null;
        if (!b.type) b.type = surveyLandmarkType(s);
    }
    if (!b.type) b.type = "Other";
    let prev = null;
    rows.forEach(function (r, i) {
        r.i = i;
        const y = yearOf(r.year);
        r.yr = y || (r.year && /survey/i.test(r.year) ? Math.max(prev || 0, NO_YEAR_SURVEY) : prev);
        prev = r.yr;
    });
    return rows;
}

// As of a year: its use (type and name: the last built/use row by then), where
// it stood (a move after then: that move's old site), and the old sites by then
export function useAt(props, year) {
    let use = null;
    (props._timeline || []).forEach(function (r) {
        if ((r.kind === "built" || r.kind === "use") && (use === null || r.yr == null || r.yr <= year)) use = r;
    });
    return use ? { type: use.type || (props._timeline[0] || {}).type, name: rowName(props._timeline, use) } : { type: props.Type, name: null };
}
// A row's name in the timeline: its own, else the one before's while it's the
// same type (a store changing hands without a new name keeps the old one);
// none: the landmark's Name is used
function rowName(tl, row) {
    let name = null, type = null;
    tl.forEach(function (r) {
        if (r.i > row.i || !(r.kind === "built" || r.kind === "use")) return;
        name = r.name || (r.type === type ? name : null);
        type = r.type;
    });
    return name;
}
function placeAt(props, year) {
    const next = (props._timeline || []).find(r => r.kind === "move" && r.yr != null && r.yr > year && typeof r.lat === "number");
    return next ? [next.lat, next.lng] : [props._lat, props._lng];
}
function oldSitesAt(props, year) {
    const tl = props._timeline || [];
    const moves = tl.filter(r => r.kind === "move" && typeof r.lat === "number");
    return moves.filter(m => m.yr == null || m.yr <= year).map(function (m) {
        const k = moves.indexOf(m);
        const to = moves[k + 1] && !(moves[k + 1].yr == null || moves[k + 1].yr <= year) ? [moves[k + 1].lat, moves[k + 1].lng]
            : moves[k + 1] ? [moves[k + 1].lat, moves[k + 1].lng] : [props._lat, props._lng];
        let then = tl[0];   // What it was when it left: the last use before the move
        tl.forEach(r => { if ((r.kind === "built" || r.kind === "use") && r.i < m.i) then = r; });
        return { move: m, from: [m.lat, m.lng], to: to, via: Array.isArray(m.via) ? m.via : null, type: then.type || tl[0].type, name: rowName(tl, then) };
    });
}
// Its label as of the slider: the timeline's name then (rowName), else its Name
function nameNow(props) {
    return (props._timeline ? useAt(props, yearRange()[1]).name : null) || props.Name;
}

// Shown with the Landmarks buttons (Featured, or no survey), with the 1980s Survey's (a survey)
function inLandmarks(props) { return props.Featured === true || !props.Survey; }
function inSurvey(props) { return Boolean(props.Survey); }

// Whether the buttons now show it (by Featured / Survey and Standing), ignoring the years
export function landmarkListed(props) {
    const gone = Boolean(props.Gone);
    const ok = c => c !== "OFF" && !(c === "STANDING" && gone);
    return (inLandmarks(props) && ok(choice)) || (inSurvey(props) && ok(svChoice));
}

// ---------- Look ----------

function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function iconFor(props, look) {
    const t = typeOf(props);
    const cls = ["lm-icon", "lm-" + look.state];
    if (look.state === "gone" && leftThere(props.Remains)) cls.push("lm-remains");   // A cellar hole or ruins: a dashed ring
    if (look.chosen) cls.push("lm-chosen");
    if (look.search) cls.push("lm-" + look.search);
    return L.divIcon({
        className: cls.join(" "),
        html: `<div class="lm-pin" style="--lm-color:${look.state === "gone" ? GONE_COLOR : t.color}">` +
              `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${ICONS[t.icon]}"/></svg></div>` +
              (accessOf(props) && accessOf(props).badge
                  ? `<span class="lm-badge lm-badge-${accessOf(props).badge}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${BADGES[accessOf(props).badge]}"/></svg></span>` : "") +
              `<span class="lm-label">${esc(nameNow(props))}${editing && props.Survey ? ` (#${esc(props.Survey)})` : ""}</span>`,   // The editor: its survey's number too
        iconSize: [26, 26],
        iconAnchor: [13, 13]
    });
}

// The one being edited (edit.js): its pin, ringed, as of the slider's years
export function landmarkEditIcon(raw) {
    const props = effectiveProps(raw);
    const icon = iconFor(props, { state: stateOf(props) === "gone" ? "gone" : "standing", chosen: true });
    icon.options.className += " lm-editing";
    return icon;
}

// ---------- The layer ----------

const canHover = window.matchMedia("(hover: hover)");
const editing = presetName === "edit";   // The editor: no gathering (every pin can be clicked), no hover labels
const cluster = L.markerClusterGroup && !editing ? L.markerClusterGroup({
    maxClusterRadius: CLUSTER_RADIUS,
    disableClusteringAtZoom: 16,       // No gathering from here in
    showCoverageOnHover: false,
    spiderfyOnMaxZoom: true,
    iconCreateFunction: function (c) {
        const n = c.getChildCount();
        return L.divIcon({ className: "lm-cluster" + clusterSearchClass(c), html: `<div>${n}</div>`, iconSize: [34, 34] });
    }
}) : L.featureGroup();   // The add-on didn't load: no gathering

const all = [];                  // { marker, props, look }

// A numbered circle while a search is on: " cl-match" if a match is in it
// (ringed green), " cl-ghost" if everything in it is faded (landmarks.css);
// each marker carries its own look (searchLook, set by refresh)
export function clusterSearchClass(c) {
    const looks = c.getAllChildMarkers().map(m => m.searchLook || "");
    if (looks.includes("match")) return " cl-match";
    if (looks.length && looks.every(l => l === "ghost")) return " cl-ghost";
    return "";
}
let chosen = null;               // The entry whose card is open

function lookKey(look) {
    if (look && look.type !== undefined) return [look.state, look.chosen, look.search, look.type, look.name].join("|");
    return [look.state, look.chosen, look.search].join("|");
}

function searchLook(entry) {
    const s = searchState(entry.search, "landmarks");
    if (s === "match") return "match";
    if (s === "other") return searchMode() === "hide" ? "hidden" : searchMode() === "ghost" ? "ghost" : null;
    return null;
}

// Which landmarks are on the map now, and how each looks
function refresh() {
    const keep = [];
    let looksChanged = false;
    all.forEach(function (entry) {
        const state = stateOf(entry.props);
        const search = searchLook(entry);
        const ok = c => c !== "OFF" && !(c === "STANDING" && state === "gone");
        const show = state !== "hidden" && search !== "hidden" &&
            ((inLandmarks(entry.props) && ok(choice)) || (inSurvey(entry.props) && ok(svChoice)));
        const now = yearRange()[1];
        const use = useAt(entry.props, now);
        const look = { state: state, chosen: entry === chosen, search: search, type: use.type, name: use.name };
        const at = placeAt(entry.props, now);   // Before a move: where it stood
        const ll = entry.marker.getLatLng();
        if (at[0] != null && (ll.lat !== at[0] || ll.lng !== at[1])) {
            if (cluster.hasLayer(entry.marker)) cluster.removeLayer(entry.marker);
            entry.marker.setLatLng(at);
        }
        if (lookKey(look) !== lookKey(entry.look)) {
            if (look.search !== entry.look.search) looksChanged = true;
            entry.look = look;
            entry.marker.setIcon(iconFor(entry.props, look));
        }
        entry.marker.searchLook = look.search;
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
    // Their circles' rings and fading (only while on the map: markercluster has no circles otherwise)
    if (looksChanged && cluster.refreshClusters && map.hasLayer(cluster)) cluster.refreshClusters();
    drawMoved();
    map.fire("landmarkschange");   // Search's count (search.js)
}

function pointOf(geometry) {
    if (!geometry) return null;
    if (geometry.type === "Point") return geometry.coordinates;
    if (geometry.type === "MultiPoint" && geometry.coordinates.length) return geometry.coordinates[0];   // As the editor saves them
    return null;
}

let lastData = null;
function draw(data) {
    lastData = data;
    const chosenId = chosen ? chosen.props.id : null;
    all.forEach(e => cluster.removeLayer(e.marker));
    all.length = 0;
    chosen = null;
    (data.features || []).forEach(function (f) {
        const point = pointOf(f.geometry);
        if (!point) return;
        const [lng, lat] = point;
        const props = effectiveProps(f.properties || {});
        props._lat = lat;
        props._lng = lng;
        // What search looks through (a copy: the editor's data stays as it is)
        const search = Object.assign({}, props, {
            TypeLabel: [...new Set(props._timeline.filter(r => r.type).map(r => (TYPES[r.type] || TYPES.Other).label))].join(" "),
            Names: props._timeline.map(r => r.name || r.site).filter(Boolean).join(" ") || null,
            AccessLabel: accessOf(props) ? accessOf(props).label : null,
            Review: props.Seed || props.ToCheck ? "to check" : null,
            SurveyNo: props.Survey ? "#" + props.Survey : null,
            Style: props._survey ? props._survey.style || null : null
        });
        const entry = { props: props, search: search, look: {} };
        const marker = L.marker([lat, lng], { icon: iconFor(props, { state: "standing" }), keyboard: true, title: "" , riseOnHover: true });
        marker.feature = f;
        entry.marker = marker;
        if (canHover.matches && !editing) {
            marker.bindTooltip(function () {
                const years = yearsText(props);
                const access = accessText(props);
                const thumb = thumbnailOf(props);
                const then = nameNow(props) !== props.Name ? `<div class="lm-tip-later">${esc(nameNow(props))}</div>` : "";
                return `<b>${esc(props.Name)}</b>${then}${esc(typeOf(props).label)}${years ? " · " + esc(years) : ""}` +
                       (access ? `<br><span class="lm-tip-access">${esc(access)}</span>` : "") +
                       (props.Address ? `<div class="lm-tip-address">${esc(props.Address)}</div>` : "") +
                       (props.Summary ? `<div class="lm-tip-summary">${esc(props.Summary)}</div>` : "") +
                       (props.Moved && props.OldSite ? `<div class="lm-tip-later"><b>Moved</b> from ${esc(props.OldSite)}</div>` : "") +
                       (thumb ? tipPhotoHtml(thumb) : props._survey && props._survey.photo ? surveyTipPhoto(props._survey) : "");
            }, { direction: "top", offset: [0, -12], className: "lm-tip" });
            // A photo whose size wasn't known: the tooltip moves up to fit it once it's in
            marker.on("tooltipopen", function (e) {
                const img = e.tooltip.getElement().querySelector("img.marker-tip-photo");
                if (img && !img.complete) img.addEventListener("load", () => e.tooltip.update(), { once: true });
            });
        }
        marker.on("click", function (e) {
            if (choiceOverride) { choiceOverride(e); return; }   // The editor picks it instead (edit.js)
            // A second click soon after: a double-click (counted here, as the
            // first click redraws its icon, so the browser sees two single clicks)
            const now = Date.now();
            const double = lastClick.entry === entry && now - lastClick.time < DOUBLE_CLICK_MS;
            lastClick = double ? {} : { entry: entry, time: now };
            holdDoubleClickZoom();
            choose(entry);
            if (!double) passClicksThroughCard();
            if (double) openBoth(entry.props);
            else followChoice(entry.props);
        });
        marker.on("dblclick", e => L.DomEvent.stopPropagation(e));   // Not the map's zoom
        all.push(entry);
        if (props.id === chosenId) chosen = entry;
    });
    refresh();
    if (chosen) card.innerHTML = cardHtml(chosen.props);
    map.fire("landmarksloaded");
    if (sharedPick && sharedPick.kind === "survey" && !sharedDone && surveyFacts(sharedPick.key) && all.length) {   // Once Survey.json is in
        // An old link to a survey's report (?s=survey-12): its landmark
        const found = all.find(e => e.props.Survey && String(e.props.Survey).toLowerCase() === sharedPick.key);
        if (found) { sharedDone = true; setTimeout(() => browseLandmark(found.props.id, { onMap: !saved.center, photos: false }), 0); }
    }
    if (sharedPick && sharedPick.kind === "landmark" && !chosen && !sharedDone) {
        sharedDone = true;
        const found = all.find(e => e.props.id === sharedPick.id);
        if (found && sharedPick.history && (found.props.History || found.props.Survey)) readHistory(found.props);   // Its history, or its survey's report
        if (found) choose(found);
    }
}

let choiceOverride = null;
const DOUBLE_CLICK_MS = 450;
let lastClick = {};

// The card opens on the first click of a double-click and may cover the pin
// (bottom left): the second click goes through it, to the pin, meanwhile
let cardPass = null;
function passClicksThroughCard() {
    card.classList.add("lm-card-passing");
    clearTimeout(cardPass);
    cardPass = setTimeout(() => card.classList.remove("lm-card-passing"), DOUBLE_CLICK_MS);
}

// The browser sends a double-click on a landmark to the map (its icon is
// redrawn by the first click): the map's double-click zoom waits a moment
let zoomHold = null;
function holdDoubleClickZoom() {
    if (!map.doubleClickZoom) return;
    if (zoomHold) clearTimeout(zoomHold);
    else if (map.doubleClickZoom.enabled()) map.doubleClickZoom.disable();
    else return;   // Off anyway
    zoomHold = setTimeout(function () { zoomHold = null; map.doubleClickZoom.enable(); }, DOUBLE_CLICK_MS + 150);
}
let sharedDone = false;   // A shared link's landmark is opened once
if (!editing && available) fetchJSON(new URL("../data/Landmarks.geojson", import.meta.url), draw);   // The editor hands them over (setLandmarksData)
map.on("surveyfacts", function () {   // Survey.json came in: the blanks from the surveys
    if (!lastData) return;
    draw(lastData);
    const open = all.find(x => x.props.id === historyOpenId());
    if (open) readHistory(open.props);   // Opened before: again, with its survey
});

// ---------- For the editor (edit.js) ----------

// The landmarks to draw (the editor's, with its unsaved changes)
export function setLandmarksData(data) {
    draw(data);
}

// Clicking a landmark calls this instead of opening its card
export function overrideLandmarkChoice(fn) {
    choiceOverride = fn;
}

// Whether they're on, and which are showing now (by the year slider and Standing)
export function landmarksShown() {
    return choice !== "OFF" || svChoice !== "OFF";
}

export function shownLandmarkIds() {
    const ids = new Set();
    all.forEach(e => { if (cluster.hasLayer(e.marker)) ids.add(e.props.id); });
    return ids;
}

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
    const photos = landmarkGalleryList(props);
    const thumb = thumbnailOf(props) || (props._survey && props._survey.photo ? `survey:${props._survey.key}:0` : null);
    const gone = stateOf(props) === "gone";
    return `
        <div class="lm-card-head">
            <span class="lm-card-icon" style="--lm-color:${gone ? GONE_COLOR : t.color}">${landmarkIconSvg(landmarkTypeKey(props), 16)}</span>
            <div>
                <div class="plan-info-title">${esc(props.Name || "Landmark")}</div>
                <div class="plan-info-owner">${nameNow(props) !== props.Name ? esc(nameNow(props)) + " · " : ""}${esc(t.label)}${years ? " · " + esc(years) : ""}</div>
            </div>
        </div>
        ${accessText(props) ? `<div class="lm-card-access${accessOf(props) && accessOf(props).badge ? " lm-card-private" : ""}">${esc(accessText(props))}</div>` : ""}
        ${props.Address ? `<div class="lm-card-address">${esc(props.Address)}</div>` : ""}
        ${props.Summary ? `<div class="lm-card-summary">${esc(props.Summary)}</div>` : ""}
        ${props.Moved && props.OldSite ? `<div class="lm-card-later"><b>Moved</b> from ${esc(props.OldSite)}</div>` : ""}
        ${thumb ? `<a href="#" data-lm-photos="${photos.indexOf(thumb)}" title="View the photo${photos.length > 1 ? "s" : ""}">${cardPhotoHtml(thumb, props.Name)}</a>` : ""}
        <div class="lm-card-buttons">${buttonsHtml(props)}</div>
        ${props.Sources ? `<div class="lm-card-sources"><b>Sources:</b> ${esc(props.Sources)}</div>` : ""}
        ${props.Test ? `<div class="lm-card-seed">Test entry: delete before going live.</div>` :
          props.Seed ? `<div class="lm-card-seed">Entered from published sources: its place and dates are still to be checked.</div>` : ""}
        <button type="button" class="plan-info-close" aria-label="Close">&times;</button>
    `;
}

// The buttons under its photo: each only while there's one to open that isn't
// open already; Open Both only where the two sit side by side
function buttonsHtml(props) {
    const history = Boolean(props.History) && historyOpenId() !== props.id;
    const count = landmarkGalleryList(props).length;
    const photos = count > 0 && galleryKey() !== landmarkGalleryKey(props);
    const both = history && photos && !SMALL_SCREEN.matches && !galleryCoversPage();
    // Its details and the 1980s Survey's report, in the reading panel, when no history is written
    const details = !props.History && props._survey && historyOpenId() !== props.id;
    return (history ? `<button type="button" data-lm-history>Read History</button>` : "") +
        (details ? `<button type="button" data-lm-history title="Its report in the regional council's survey, 1981–83">${esc(SURVEY_NAME)}</button>` : "") +
        (photos ? `<button type="button" data-lm-photos>Open ${count} photo${count > 1 ? "s" : ""}</button>` : "") +
        (both ? `<button type="button" data-lm-both>Open Both</button>` : "");
}

function refreshButtons() {
    if (!chosen) return;
    const row = card.querySelector(".lm-card-buttons");
    if (row) row.innerHTML = buttonsHtml(chosen.props);
}
window.addEventListener("gallerychange", refreshButtons);
map.on("historychange", refreshButtons);
SMALL_SCREEN.addEventListener("change", refreshButtons);

// Its history and photos together: the history first, then the gallery over it
// (beside each other on wide screens)
function openBoth(props) {
    if (historyOpenId() !== props.id) readHistory(props);   // Its details there, if no history is written
    if (landmarkGalleryList(props).length && galleryKey() !== landmarkGalleryKey(props)) showPhotos(props);
    keepInView(props);
}

// After a panel opens beside the map (which narrows to make room), the
// landmark may be under it or off the edge: the map moves to show it.
// Not on phones, where the panels cover the map anyway.
function keepInView(props) {
    const entry = all.find(x => x.props.id === props.id);
    if (!entry || window.matchMedia("(max-width: 768px)").matches) return;
    setTimeout(function () {
        map.invalidateSize({ pan: false });   // The map's new width (the panels' docking)
        map.panInside(entry.marker.getLatLng(), { padding: [70, 70] });
    }, 350);
}

card.addEventListener("click", function (e) {
    if (e.target.closest(".plan-info-close")) { e.preventDefault(); unchoose(); return; }
    if (e.target.closest("[data-lm-history]") && chosen) { readHistory(chosen.props); keepInView(chosen.props); return; }
    if (e.target.closest("[data-lm-both]") && chosen) { openBoth(chosen.props); return; }
    const photos = e.target.closest("[data-lm-photos]");
    if (photos && chosen) {
        e.preventDefault();
        const at = photos.dataset.lmPhotos;
        showPhotos(chosen.props, at === "" ? undefined : Number(at));
        keepInView(chosen.props);
    }
});

function choose(entry) {
    const was = chosen;
    chosen = entry;
    unpinPlan();
    map.fire("landmarkchosen");   // A marker's or parcel's card closes (markers.js, parcels.js)
    card.innerHTML = cardHtml(entry.props);
    card.classList.add("visible");
    findExtras(entry.props);   // Its gallery's last photos, ready for when it opens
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

// ---------- Histories (history.js) ----------

// What the reading panel needs to know about landmarks
export const HISTORY_HELPERS = {
    photos: landmarkGalleryList,
    photoUrls: landmarkPhotoUrls,
    galleryKey: landmarkGalleryKey,
    galleryItem: landmarkGalleryItem,
    articleUrls: articleUrls,
    articleItem: articleGalleryItem,
    // After its history (or its details): its facts, then the 1980s Survey's report
    after: function (props) {
        return factsHtml(props) + (props._survey ? surveySectionHtml(props._survey, props) : taxCardRow(props));   // The tax card: under the survey's Street View, else here
    },
    details: function (props) {
        return (props.Summary ? `<p>${esc(props.Summary)}</p>` : "") +
            (props.Test ? `<div class="lm-card-seed">Test entry: delete before going live.</div>` :
             props.Seed ? `<div class="lm-card-seed">Entered from published sources: its place and dates are still to be checked.</div>` : "");
    },
    subtitle: function (props) {
        const years = yearsText(props);
        const access = accessText(props);
        return [typeOf(props).label, years, props.Address, access].filter(Boolean).join(" · ");
    }
};

// The facts under its history: its timeline, the tax card's and the survey's
// built years, its names on the old maps, and today's address
export function timelineHtml(props) {
    const tl = props._timeline || [];
    const label = type => (TYPES[type] || TYPES.Other).label;
    return tl.map(function (r) {
        const year = r.year ? esc(r.year) : "";
        let what = "";
        if (r.kind === "built") what = `Built: ${esc(label(r.type))}${r.name ? ` (${esc(r.name)})` : ""}`;
        else if (r.kind === "use") what = `${esc(label(r.type))}${r.name ? ` (${esc(r.name)})` : ""}`;
        else if (r.kind === "move") what = `Moved from <a href="#" data-lm-was="${esc(props.id)}" data-lm-was-at="${r.i}">${esc(r.site || "its old site")}</a>` +
            `${r.approx ? " (exact old site still to be placed)" : ""}${esc(remainsNote(r.remains, true))}`;
        else if (r.kind === "gone") what = `Gone${r.how ? `: ${esc(r.how)}` : ""}${esc(remainsNote(r.remains))}`;
        return `<tr><th>${year}</th><td>${what}</td></tr>`;
    }).join("");
}
function factsHtml(props) {
    const s = props._survey;
    const rows = [
        ["Built (tax card)", props.BuiltTaxCard],
        ["Built (1980s survey)", s && s.date],
        ...(props._maps || []).map(m => [m.title, m.name]),
        ["Address today", props.Address]
    ].filter(r => r[1]);
    let html = "";
    const tl = props._timeline || [];
    if (tl.length > 1 || (tl[0] && tl[0].year)) html += `<h3 class="lm-facts-head">Timeline</h3><table class="lm-facts lm-timeline"><tbody>${timelineHtml(props)}</tbody></table>`;
    if (rows.length) html += `<table class="lm-facts"><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>`;
    return html;
}

function readHistory(props) {
    openHistory(props, HISTORY_HELPERS);
    findExtras(props);
}

// Its old site (the moved note's link): the map goes there
document.addEventListener("click", function (e) {
    const a = e.target.closest && e.target.closest("[data-lm-was]");
    if (!a) return;
    e.preventDefault();
    const entry = all.find(x => String(x.props.id) === a.dataset.lmWas);
    const m = entry && entry.props._timeline[Number(a.dataset.lmWasAt)];
    if (m && typeof m.lat === "number") map.setView([m.lat, m.lng], Math.max(map.getZoom(), 18));
});
// A picture in the survey's report: its gallery, there
document.addEventListener("click", function (e) {
    const a = e.target.closest && e.target.closest("[data-lm-picture]");
    if (!a) return;
    e.preventDefault();
    const entry = all.find(x => x.props.id === historyOpenId());
    if (entry) showPhotos(entry.props, a.dataset.lmPicture, "single");
});

// ---------- Moved: the old site's faded pin, and a dotted line to where it stands now ----------

const MOVED_ZOOM = 15;
const moved = L.layerGroup();
function drawMoved() {
    moved.clearLayers();
    if (map.getZoom() < MOVED_ZOOM) { if (!map.hasLayer(moved)) moved.addTo(map); return; }
    const now = yearRange()[1];
    all.forEach(function (entry) {
        const p = entry.props;
        if (!p.Moved || !cluster.hasLayer(entry.marker)) return;
        oldSitesAt(p, now).forEach(function (site) {
            const was = L.marker(site.from, { icon: oldSiteIcon(p, false, site), keyboard: false, title: "" });
            const line = L.polyline(movePath(site.from, site.to, site.via, OLD_SITE_RADIUS + (leftThere(site.move.remains) ? 6 : 0), PIN_RADIUS),
                { className: "lm-move-line", color: (TYPES[site.type] || TYPES.Other).color, weight: 3, dashArray: "2 7", lineCap: "round", interactive: false });
            if (canHover.matches && !editing) was.bindTooltip(`<b>${esc(site.name || p.Name)}</b><div>Stood here until ${esc(site.move.year || "it moved")}` +
                `${esc(remainsNote(site.move.remains))}</div>${p.Address ? `<div>Now at ${esc(p.Address)}</div>` : ""}`,
                { direction: "top", offset: [0, -10], className: "lm-tip" });
            was.on("click", function (e) {
                if (choiceOverride) { choiceOverride({ latlng: entry.marker.getLatLng(), originalEvent: e.originalEvent }); return; }
                choose(entry);
                followChoice(entry.props);
            });
            moved.addLayer(line);
            moved.addLayer(was);
        });
    });
    if (!map.hasLayer(moved)) moved.addTo(map);
}
map.on("zoomend", drawMoved);

// A move's line: from its old site to where it went, straight or curved
// through via (the editor's middle handle: the curve passes through it), cut
// back to the edges of the two pins (radii in pixels, at this zoom)
export const PIN_RADIUS = 14, OLD_SITE_RADIUS = 11;
export function movePath(from, to, via, rFrom, rTo) {
    const a = map.latLngToLayerPoint(from), b = map.latLngToLayerPoint(to);
    const v = via ? map.latLngToLayerPoint(via) : a.add(b).divideBy(2);
    const c = v.multiplyBy(2).subtract(a.add(b).divideBy(2));   // The control point that puts v at the middle
    const at = s => L.point((1 - s) * (1 - s) * a.x + 2 * (1 - s) * s * c.x + s * s * b.x, (1 - s) * (1 - s) * a.y + 2 * (1 - s) * s * c.y + s * s * b.y);
    const steps = via ? Math.max(48, Math.ceil((a.distanceTo(v) + v.distanceTo(b)) / 2)) : 1;   // A point every 2 px or so: its ends land close to the pins' edges
    let pts = [];
    for (let i = 0; i <= steps; i++) pts.push(at(i / steps));
    if (!via) {   // Straight: just its ends, moved in
        const len = a.distanceTo(b);
        if (len <= rFrom + rTo) return [from, from];
        pts = [a.add(b.subtract(a).multiplyBy(rFrom / len)), b.add(a.subtract(b).multiplyBy(rTo / len))];
    } else {
        pts = pts.filter(p => p.distanceTo(a) >= rFrom && p.distanceTo(b) >= rTo);
        if (pts.length < 2) return [from, from];
    }
    return pts.map(p => map.layerPointToLatLng(p));
}

// A move's old site: a gray pin of what it was when it left, labelled with its
// name then (or "Old site"); ringed when something's left there.
// site: oldSitesAt's (else the last move); editingIt: the editor's draggable one
export function oldSiteIcon(props, editingIt, site) {
    const p = props._timeline ? props : effectiveProps(props);
    if (!site) {
        const tl = p._timeline || [];
        const m = editingIt && typeof editingIt === "object" ? editingIt : tl.filter(r => r.kind === "move").pop() || {};
        let then = tl[0] || {};
        tl.forEach(r => { if ((r.kind === "built" || r.kind === "use") && r.i < m.i) then = r; });
        site = { move: m, type: then.type, name: then.i != null ? rowName(tl, then) : then.name };
    }
    const t = TYPES[site.type] || TYPES.Other;
    const editStyle = Boolean(editingIt);
    return L.divIcon({
        className: "lm-icon lm-was lm-gone" + (site.move && leftThere(site.move.remains) ? " lm-remains" : "") + (editStyle ? " lm-editing lm-was-editing" : ""),
        html: `<div class="lm-pin" style="--lm-color:${GONE_COLOR}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${ICONS[t.icon]}"/></svg></div>` +
              `<span class="lm-label">${esc(site.name || p.Name || "Old site")}</span>`,   // Its last name before it moved
        iconSize: [26, 26],   // As a pin's, so it shrinks about the same middle (landmarks.css)
        iconAnchor: [13, 13]
    });
}

// [words](landmark:12) in a history: go there and open its card (and its
// history or photos, where those are open)
map.on("historylandmark", function (e) {
    const entry = all.find(x => x.props.id === e.id);
    if (!entry) return;
    if (choice === "OFF" || !cluster.hasLayer(entry.marker)) {
        // Turned off, or outside the years: its card still opens, where it is
        map.setView(entry.marker.getLatLng(), Math.max(map.getZoom(), 17));
    } else if (cluster.zoomToShowLayer) {
        cluster.zoomToShowLayer(entry.marker, () => {});
        if (map.getZoom() < 17) map.setView(entry.marker.getLatLng(), 17);
    } else {
        map.setView(entry.marker.getLatLng(), Math.max(map.getZoom(), 17));
    }
    choose(entry);
    followChoice(entry.props);
});


// ---------- For the landmark browser (browse.js) ----------

export function allLandmarks() {
    return all.map(e => e.props);
}

export function landmarkType(props) {
    return typeOf(props);
}

export function landmarkYears(props) {
    return yearsText(props);
}

// Opens its history (or details) and its photos; onMap: shows it on the map
// too and opens its card; photos: false leaves the gallery be (phones);
// more: the gallery's other options (next, prev)
export function browseLandmark(id, options) {
    const o = options || {};
    const entry = all.find(x => x.props.id === id);
    if (!entry) return;
    if (o.onMap) {
        if (cluster.hasLayer(entry.marker) && cluster.zoomToShowLayer && map.getZoom() < 17) cluster.zoomToShowLayer(entry.marker, () => {});
        else if (map.getZoom() < 15) map.setView(entry.marker.getLatLng(), 17);
        choose(entry);
        keepInView(entry.props);
    }
    if (historyOpenId() !== id) readHistory(entry.props);
    if (o.photos === false) return;
    if (landmarkPhotos(entry.props).length) showPhotos(entry.props, 0, "single", o.more);
    else if (isGalleryOpen()) showGalleryMessage(entry.props.Name || "Landmark", "No photos for this landmark yet.");
}

// ---------- Search (search.js) ----------

registerSearch({
    key: "landmarks", one: "landmark", many: "landmarks", mapOnly: true, order: 2,
    hint: "Landmarks: names, types, addresses or styles (#12 finds the 1980s Survey's no. 12; \"to check\" finds the ones still to be checked)",
    fields: [
        { field: "Name", label: "Name" },
        { field: "TypeLabel", label: "Type" },
        { field: "Address", label: "Address" },
        { field: "AccessLabel", label: "Access" },
        { field: "SurveyNo", label: "1980s Survey" },   // #12: survey 12
        { field: "Style", label: "Style" },
        { field: "Review", label: "Review" }      // "to check": the ones entered from sources (Seed)
    ],
    features: () => all.map(e => e.search),
    on: () => choice !== "OFF" || svChoice !== "OFF",
    shown: props => { const s = stateOf(props); return s !== "hidden" && landmarkListed(props); }
});

// ---------- On / off ----------

// "ALL", "STANDING" or "OFF"
export function setLandmarks(val) {
    choice = ownButtons ? (landmarksChoice(val) || "OFF") : "OFF";
    turnOn();
    if (ownButtons) saveSettings({ landmarks: choice });
}

// The 1980s Survey's buttons (survey.js): its buildings
export function setSurveyLandmarks(val) {
    svChoice = available ? (landmarksChoice(val) || "OFF") : "OFF";
    turnOn();
}

function turnOn() {
    const on = choice !== "OFF" || svChoice !== "OFF";
    if (on && !map.hasLayer(cluster)) cluster.addTo(map);
    if (!on && map.hasLayer(cluster)) { map.removeLayer(cluster); unchoose(); }
    document.body.classList.toggle("landmarks-on", on);   // Shows the year slider (plans.css)
    setYearFloor(on);   // The landmarks' early years
    refresh();
}
