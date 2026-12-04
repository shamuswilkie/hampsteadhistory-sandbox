# Hampstead History

Interactive Leaflet map of historical features in Hampstead, NH.

This is the **sandbox**: work in progress, published at https://shamuswilkie.github.io/hampsteadhistory-sandbox/ (every push to `main` goes live there). The public site will be **hampsteadhistory.com**, published from the separate `hampsteadhistory.com` repo; see "Sandbox and live site" in [IDEAS.md](IDEAS.md).

## Layout

One page (`index.html`) with all features; simpler "pages" will be the same map with some controls hidden.

| File | What it holds |
|---|---|
| `js/main.js` | Starting point; loads the others |
| `js/settings.js` | Saved settings (remembered in the browser between visits) |
| `js/utils.js` | Small shared helpers (`fetchJSON`) |
| `js/map.js` | The map, saved view, zoom/locate buttons |
| `js/basemaps.js` | Grouped basemap list (Basic, Satellite/Aerial, Topo/Terrain), NH GRANIT layer helper |
| `js/lidar.js` | NH GRANIT LiDAR hillshade (NW/NE), opacity, blend mode |
| `js/walls.js` | Stone walls drawn by survey status (Mono or Color), legend entries |
| `js/panel.js` | Opacity slider, LiDAR/Blend/Walls buttons, phone gear button |
| `js/offline.js` | Starts `sw.js` |
| `js/loading.js` | "Loading imagery…" notice while tiles load |
| `sw.js` | Service worker: stores viewed NH GRANIT and USGS tiles (up to 3,000) and the site's files, so viewed areas load instantly and work offline. Esri basemaps are not stored (Esri's terms) and only work online |
| `css/base.css`, `css/basemaps.css`, `css/panel.css`, `css/walls.css`, `css/loading.css` | Styles, split the same way |
| `data/` | GeoJSON data |
| `plans/` | The older plans map (historical survey plans filtered by year), to be folded into the main map |

## Ideas

Future ideas and fixes are listed in [IDEAS.md](IDEAS.md).

## Updating

When a file in `js/` or `css/` changes, bump its `?v=` number in `index.html` (the stylesheet links, and the import map for the JavaScript files) so browsers fetch the new copy. Bumping them all together is fine.

`sw.js` has its own `VERSION`; bump it only to clear the stored site files (stored tiles are kept). Browsers check `sw.js` for changes on every visit.

Pages load data with `fetch`, so open them through a web server rather than as `file://`.
