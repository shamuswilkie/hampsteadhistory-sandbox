// Google Street View from a photo location (camera): in the gallery as one
// more picture (photospots.js), and in the editor's corner while a camera is
// being placed (edit.js).
//
// It's Google's Maps Embed API: a Street View panorama in an <iframe>, no
// script of Google's in our pages. It's free with no usage limit, but needs an
// API key. Until STREET_VIEW_KEY is set, the site shows no Street View and the
// editor's corner says it needs one.
//
// Making the key (once): in the Google Cloud console (console.cloud.google.com),
// make a project, turn on the "Maps Embed API", then Credentials > Create
// credentials > API key. Restrict it: Application restrictions "Websites", with
// the site's addresses (hampsteadhistory.com/*, *.hampsteadhistory.com/*,
// shamuswilkie.github.io/*, rawcdn.githack.com/*); API restrictions: only the
// Maps Embed API. A key restricted like that is safe to have in the page, where
// anyone can read it (as with the map tiles' keys).

export const STREET_VIEW_KEY = "AIzaSyC7UTbo20u3NSa8ekcOB0-H_JTJ2PPc7QU";

export const streetViewOn = Boolean(STREET_VIEW_KEY);

const round = n => Math.round(n * 1e6) / 1e6;

// The panorama nearest the spot, facing `heading` (degrees clockwise from north)
export function streetViewEmbedUrl(lat, lng, heading) {
    const h = ((Math.round(Number(heading) || 0) % 360) + 360) % 360;
    return "https://www.google.com/maps/embed/v1/streetview?key=" + encodeURIComponent(STREET_VIEW_KEY) +
        `&location=${round(lat)},${round(lng)}&heading=${h}&pitch=0&fov=80`;
}

// The same in Google Maps itself (a new tab; needs no key)
export function streetViewMapsUrl(lat, lng, heading) {
    const h = ((Math.round(Number(heading) || 0) % 360) + 360) % 360;
    return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${round(lat)},${round(lng)}&heading=${h}&pitch=0`;
}

const PICTURE = new URL("../../assets/gallery/streetview.svg", import.meta.url).href;

// The gallery's item for it (gallery.js shows item.embed in place of a picture)
export function streetViewGalleryItem(lat, lng, heading) {
    return {
        src: PICTURE, thumb: PICTURE, width: 4, height: 3,
        caption: "Street View today (Google)",
        original: streetViewMapsUrl(lat, lng, heading),
        originalTitle: "Open it in Google Maps, in a new tab",
        embed: { url: streetViewEmbedUrl(lat, lng, heading), title: "Google Street View" },
        badge: "Street View"
    };
}
