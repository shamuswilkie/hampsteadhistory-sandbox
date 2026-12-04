# Hampstead History

Interactive Leaflet map of historical features in Hampstead, NH.

Live site: https://shamuswilkie.github.io/hampstead-history/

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
| `css/base.css`, `css/basemaps.css`, `css/panel.css`, `css/walls.css` | Styles, split the same way |
| `data/` | GeoJSON data |
| `plans/` | The older plans map (historical survey plans filtered by year), to be folded into the main map |

## Updating

When a file in `js/` or `css/` changes, bump its `?v=` number in `index.html` (the stylesheet links, and the import map for the JavaScript files) so browsers fetch the new copy. Bumping them all together is fine.

Pages load data with `fetch`, so open them through a web server rather than as `file://`.
