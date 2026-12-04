# Ideas for later

A running list of things to add or fix. Check items off (`- [x]`) when done, or delete them.

## Offline and speed

- [ ] **"Download this area for offline use"**: choose layers and a maximum zoom, see a size estimate before starting, download a few tiles at a time so UNH's server isn't overloaded, and keep downloads in separate storage that the 3,000-tile browsing cap doesn't trim.
  - Rough size for the Hampstead area, one layer: ~1,900 tiles up to zoom 18 (about 100–400 MB); each further zoom level is 4× more.
- [ ] **Stop each aerial at its real level of detail**: the 1962, 1974 and 2012 imagery is about 1 m per pixel, so zoom 17 shows all of it. Beyond that, enlarge those tiles instead of downloading new ones (Leaflet's `maxNativeZoom`). Fewer downloads, both browsing and for offline.
- [ ] **Offline fallback for Esri basemaps**: when offline and the saved basemap is an Esri one (which can't be stored), switch to an NH aerial automatically.

## Basemaps

- [ ] **Instant switching back to Esri basemaps**: keep the last Esri basemap running in the background. Costs memory, which matters most on phones.

## Page structure

- [ ] **Choose features by address**, e.g. `?view=lidar` or `?view=plans`: one page with all features; simpler "pages" are the same map with some controls hidden.
- [ ] **Landing page**, or redirect the old `/lidar/` address to the main map.

## Plans map

- [ ] **Bring the plans map into the main page** as its own feature file.
- [ ] **Merge the duplicate data**: `plans/data` and `data/` hold separate copies of the plans and trails files, and the two `StoneWalls.geojson` files are different versions (863 KB vs 961 KB).
- [ ] **Fix the hover panel**: it labels a value "Miles" but shows feet.
- [ ] **Fix the "Green" trail color**: it draws in blue.
