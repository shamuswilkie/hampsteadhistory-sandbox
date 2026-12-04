# Hampstead History

Interactive Leaflet map of historical features in Hampstead, NH.

Live site: https://shamuswilkie.github.io/hampstead-history/

## Layout

- `index.html`, `js/code.js`, `css/lidar-controls.css` – the main map: grouped basemaps (Basic, Satellite/Aerial, Topo/Terrain), NH GRANIT LiDAR bare-earth hillshade (NW/NE) with opacity and blend mode, and stone walls drawn by survey status (Mono or Color). Settings are remembered in the browser between visits.
- `data/` – GeoJSON data for the main map.
- `plans/` – the older plans map (historical survey plans filtered by year), to be folded into the main map.

The plan is one page with all features, where simpler "pages" are the same map with some controls hidden.

## Updating

When `js/code.js` or `css/lidar-controls.css` changes, bump the `?v=` number on both links in `index.html` so browsers fetch the new files.

Pages load data with `fetch`, so open them through a web server rather than as `file://`.
