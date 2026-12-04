# Hampstead History

Interactive Leaflet maps of historical features in Hampstead, NH.

- **`plans/`** – Historical survey plans, filtered by a year-range slider, with stone walls and the West Road conservation trails.
- **`lidar/`** – NH GRANIT LiDAR bare-earth hillshade (NW/NE) with an opacity slider, historical NH aerials, and stone walls drawn by survey status (Mono or Color).

Each map is a static site: open its `index.html` through a web server (the GeoJSON files are loaded with `fetch`, which doesn't work from `file://`).

## Data

GeoJSON files are in each map's `data/` folder.
