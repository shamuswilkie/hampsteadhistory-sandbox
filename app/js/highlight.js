// The highlight colors every map feature uses, so they all look alike:
//   hover:  under the mouse (orange)
//   chosen: picked, with its card open or being edited (blue)
//   match:  found by a search set to "Highlight" (red; search.js)
// Features drawn see-through (plans) get the bright color on their edge and a
// see-through middle; features drawn solid (markers) keep a solid middle in a
// darker shade, with the bright color on their edge.
//
//   highlight("hover", false)  -> Leaflet path options for a see-through feature
//   highlight("chosen", true)  -> ... for a solid one

export const HIGHLIGHT = {
    hover:  { edge: "#FF8F00", dark: "#B35F00", seeThrough: 0.5 },
    chosen: { edge: "#00B7FF", dark: "#0077A8", seeThrough: 0.45 },
    match:  { edge: "#FF1744", dark: "#B2102F", seeThrough: 0.35 }
};

export function highlight(state, solid) {
    const h = HIGHLIGHT[state];
    return solid
        ? { color: h.edge, fillColor: h.dark, fillOpacity: 1 }
        : { color: h.edge, fillColor: h.edge, fillOpacity: h.seeThrough };
}
