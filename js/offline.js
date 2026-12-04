// Offline storage: starts the service worker (sw.js), which keeps viewed tiles
// and the site's files in the browser so they load instantly and work offline.
// See sw.js for what is and isn't kept.

export function setupOffline() {
    if (!("serviceWorker" in navigator)) return; // Very old browsers: the map just works online

    navigator.serviceWorker.register("./sw.js").catch(function (err) {
        console.warn("Offline storage unavailable:", err);
    });

    // Once the service worker is running, send it everything this page has
    // already loaded, so this first visit is stored too
    navigator.serviceWorker.ready.then(function (registration) {
        const urls = performance.getEntriesByType("resource").map(function (e) { return e.name; });
        registration.active.postMessage({ type: "store", urls: urls, page: location.href });
    });

    // Ask the browser not to clear the stored tiles when it's short of space.
    // Browsers decide this themselves; if refused, tiles are still stored but may be cleared.
    if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(function () {});
    }
}
