// The landing page's photo buttons: "✦ 12 new photos, 3 new Then & Now's"
// under their counts when photos have been added since the visitor's last
// visit (or, for a first visit, this past week). newness.js says what's new.
import { isNew, noteAddedDates, isPairHalf } from "../app/js/newness.js";

const data = new URL("../app/data/", import.meta.url);
Promise.all([
    fetch(new URL("Photos.json", data), { cache: "no-cache" }).then(r => r.json()),
    fetch(new URL("PhotoLocations.geojson", data), { cache: "no-cache" }).then(r => r.json()).catch(() => null)
]).then(function ([index, spots]) {
    const files = (index.folders && index.folders.photos) || {};
    const main = Object.keys(files).filter(f => !isPairHalf(f));
    noteAddedDates(main.map(f => files[f].added).filter(Boolean));
    const fresh = main.filter(f => isNew(files[f].added));
    if (!fresh.length) return;
    const hasPair = f => Object.prototype.hasOwnProperty.call(files, f.replace(/(\.[^.]+)$/, "-Then$1"));
    // The Photo Map shows only the photos that have a place on it
    const placed = new Set();
    ((spots && spots.features) || []).forEach(s => String((s.properties && s.properties.Photos) || "").split(",")
        .forEach(f => { if (f.trim()) placed.add(f.trim()); }));
    show("catalog", fresh);
    show("map", spots ? fresh.filter(f => placed.has(f)) : fresh);

    function show(which, list) {
        const count = document.querySelector(`[data-count="${which}"]`);
        if (!count || !list.length) return;
        const pairs = list.filter(hasPair).length;
        const line = document.createElement("span");
        line.className = "map-card-new";
        line.innerHTML = `<span class="map-card-star" aria-hidden="true">✦</span> ${list.length} new photo${list.length === 1 ? "" : "s"}` +
            (pairs ? `, ${pairs} new Then &amp; Now${pairs === 1 ? "" : "&#8217;s"}` : "");
        count.after(line);
    }
}).catch(err => console.error("What's new:", err));
