// Then & Now pairs: two extra photos of the same view as one of a feature's
// photos, years apart, named after it with -Then and -Now added:
//
//   OldMeetingHouse/OldMeetingHouse-Front-Postcard.jpg         the photo (in the gallery)
//   OldMeetingHouse/OldMeetingHouse-Front-Postcard-Then.jpg    its pair: the old view...
//   OldMeetingHouse/OldMeetingHouse-Front-Postcard-Now.jpg     ...and the same view today
//
// The pair sits in the same folder as its photo, and both should be the same
// size and lined up (as for a GIF). More old views of the same scene can go
// between them, oldest first: -Then2, -Then3... (Then & Now then shows them
// all: compare.js). Nothing else needs setting: a photo with
// a pair gets Then & Now buttons in the gallery (assets/gallery/compare.js).
// The pair itself isn't listed among the feature's photos, and the editor
// leaves such files out of its photo lists. The editor's Then & Now dialog
// (a photo's ◐ button) adds or replaces a pair, as JPEGs, and makes GIFs.

const PAIR = /-(then\d*|now)\.(jpe?g|png|webp|tiff?)$/i;
const EXTENSIONS = ["jpg", "jpeg", "png", "webp", "tif", "tiff"];

// Is this file one half of a pair (rather than a photo of its own)?
export function isPairPhoto(file) {
    return PAIR.test(String(file || ""));
}

// The pair's two file names for a photo, or null. has(name): whether a file is
// there (in the photo index, or the folder).
export function pairFor(file, has) {
    if (!file || isPairPhoto(file)) return null;
    const stem = String(file).replace(/\.[^./]+$/, "");
    const find = function (tag) {
        for (const t of [tag, tag.toLowerCase(), tag.toUpperCase()]) {
            for (const ext of EXTENSIONS) {
                for (const e of [ext, ext.toUpperCase()]) {
                    const name = `${stem}-${t}.${e}`;
                    if (has(name)) return name;
                }
            }
        }
        return null;
    };
    const then = find("Then"), now = find("Now");
    if (!then || !now) return null;
    // Any more old views between them: -Then2, -Then3...
    const more = [];
    for (let k = 2; k < 10; k++) {
        const name = find("Then" + k);
        if (!name) break;
        more.push({ tag: "Then" + k, file: name });
    }
    return { then: then, now: now, more: more };
}

// The names a new pair gets (always JPEG), with its optional second Then
export function pairNames(file) {
    const stem = String(file).replace(/\.[^./]+$/, "");
    return { then: `${stem}-Then.jpg`, then2: `${stem}-Then2.jpg`, now: `${stem}-Now.jpg` };
}

// A photo with a pair, where it's shown small (tooltips, cards, a history's
// lead photo): the pair's Now with its Then fading in and out over it, on the
// gallery's timing (markers.css .pair-fade); with a Then2, Then fades to
// Then2, Then2 to Now and Now back to Then. attrs: the <img>'s other
// attributes (class, size, alt); thumb: the thumbnails rather than the larger copies
export function pairFadeHtml(compare, attrs, thumb) {
    const q = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const now = thumb ? compare.nowThumb : compare.now, then = thumb ? compare.thenThumb : compare.then;
    const then2 = thumb ? compare.then2Thumb : compare.then2;
    return `<span class="pair-fade${then2 ? " pair-fade-3" : ""}"><img src="${q(now)}" ${attrs || ""}>` +
        (then2 ? `<img class="pair-fade-then2" src="${q(then2)}" alt="" draggable="false">` : "") +
        `<img class="pair-fade-then" src="${q(then)}" alt="" draggable="false"></span>`;
}

// A gallery item's compare field for a photo (or nothing): urls(file) gives
// { screen, width, height } as the layer's photoUrls does; label(tag), what
// each picture is called ("Then", "Then2", "Now" -> 1906, 1950, 2025:
// photocatalog.js pairLabel). frames (compare.js) when there's a Then2 or
// the pictures have years; then2 for the small fades
export function compareFor(file, has, urls, label) {
    const pair = pairFor(file, has);
    if (!pair) return undefined;
    const t = urls(pair.then), n = urls(pair.now);
    const out = { then: t.screen, now: n.screen, thenThumb: t.thumb, nowThumb: n.thumb, width: t.width || n.width, height: t.height || n.height };
    const pics = [{ tag: "Then", src: t.screen }]
        .concat(pair.more.map(m => ({ tag: m.tag, src: urls(m.file).screen })))
        .concat([{ tag: "Now", src: n.screen }]);
    pics.forEach(p => { p.label = (label && label(p.tag)) || p.tag; });
    if (pair.more.length || pics.some(p => p.label !== p.tag)) out.frames = pics.map(p => ({ src: p.src, label: p.label }));
    if (pair.more.length) {
        const m = urls(pair.more[0].file);
        out.then2 = m.screen;
        out.then2Thumb = m.thumb;
    }
    return out;
}
