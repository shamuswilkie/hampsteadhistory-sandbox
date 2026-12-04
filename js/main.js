// Hampstead History map: starting point.
//
// Each feature is its own file, loaded in the order its imports need:
//   settings.js  saved settings (localStorage)
//   map.js       the map, saved view, zoom/locate buttons
//   basemaps.js  grouped basemap list
//   lidar.js     LiDAR hillshade overlay, opacity, blend mode
//   walls.js     stone walls and their legend entries
//   panel.js     slider, LiDAR/Blend/Walls buttons, phone gear button
//   offline.js   starts sw.js, which stores viewed tiles and site files for offline use
//   loading.js   "Loading imagery…" notice while tiles load
//
// Version numbers for these files are in the import map in index.html.

import "./basemaps.js";
import { setupPanel } from "./panel.js";
import { setupOffline } from "./offline.js";
import { setupLoadingIndicator } from "./loading.js";

setupLoadingIndicator();
setupPanel();
setupOffline();
