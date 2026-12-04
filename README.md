# Hampstead History

Interactive Leaflet map of historical features in Hampstead, NH.

This is the **sandbox**: work in progress, published at https://shamuswilkie.github.io/hampsteadhistory-sandbox/ (every push to `main` goes live there). The public site will be **hampsteadhistory.com**, published from the separate `hampsteadhistory.com` repo; see "Sandbox and live site" in [IDEAS.md](IDEAS.md).

## Layout

One set of map code (`app/`) shared by every map page. Each page names a **preset** (its starting choices; later also which controls it shows) and includes `app/boot.js`.

| Page | Address | Preset |
|---|---|---|
| `index.html` | `/` | `full`: every feature (will become the history landing page, with the full map moving to `/map/`) |
| `lidar/index.html` | `/lidar/` | `lidar`: ArcGIS Navigation, LiDAR NW, Normal blend, walls off |

| File | What it holds |
|---|---|
| `app/boot.js` | Shared start-up: loads the map libraries, styles and code, adds the map and controls to the page. Holds the `VERSION` number |
| `app/js/presets.js` | How each page is set up (starting basemap, LiDAR, blend, opacity, walls) |
| `app/js/main.js` | Starting point of the map code; loads the others |
| `app/js/settings.js` | Saved settings: each page remembers its own choices; the map position is shared |
| `app/js/utils.js` | Small shared helpers (`fetchJSON`) |
| `app/js/map.js` | The map, saved view, zoom/locate buttons |
| `app/js/basemaps.js` | Grouped basemap list (Basic, Satellite/Aerial, Topo/Terrain), NH GRANIT layer helper |
| `app/js/lidar.js` | NH GRANIT LiDAR hillshade (NW/NE), opacity, blend mode |
| `app/js/walls.js` | Stone walls drawn by survey status (Mono or Color), legend entries |
| `app/js/panel.js` | Opacity slider, LiDAR/Blend/Walls buttons, phone gear button |
| `app/js/offline.js` | Starts `sw.js` |
| `app/js/loading.js` | "Loading map…" / "Loading imagery…" notice |
| `app/css/` | Styles, split the same way |
| `app/data/` | GeoJSON data |
| `sw.js` | Service worker (at the top level so it covers every page): stores viewed NH GRANIT and USGS tiles (up to 3,000) and the site's files, so viewed areas load instantly and work offline. Esri basemaps are not stored (Esri's terms) and only work online |
| `plans/` | The older plans map (historical survey plans filtered by year), to be folded into the main map |

### Adding a map page

1. Add a preset to `app/js/presets.js`.
2. Create `<name>/index.html` like `lidar/index.html`, with `data-preset="<name>"` and a `<title>`.

## Ideas

Future ideas and fixes are listed in [IDEAS.md](IDEAS.md).

## Updating

When any file in `app/` changes, bump `VERSION` in `app/boot.js` so browsers fetch the new copies.

`sw.js` has its own `VERSION`; bump it only to clear the stored site files (stored tiles are kept). Browsers check `sw.js` for changes on every visit.

Pages load data with `fetch`, so open them through a web server rather than as `file://`.
