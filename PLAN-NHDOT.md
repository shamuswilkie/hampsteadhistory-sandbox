# Plan: plan sets (deeds vs. NHDOT and others)

Started 2026-12-07; to continue.

## Goals (from Shamus)
- Different sets of plans, treated differently. Deed plans (most of
  HampsteadPlans.geojson) are NOT public until permission is given.
- One GeoJSON per set. Some plans now in HampsteadPlans.geojson are not deeds
  (e.g. NH:S-3187) and move out to their own set.
- Add NHDOT plans from https://maps.dot.nh.gov/reports/plan-inventory/ :
  Hampstead first, plus neighbouring towns only where a plan covers both.
- Each PDF has many pages (sheets): a plan object per sheet. The gallery shows
  that sheet's page; a link opens the whole PDF at that page (#page=N).
- Automatic plan objects if possible; otherwise semi-automatic (Shamus draws).
- Not every file in the inventory has plans: find the ones that do.

## NHDOT inventory: what's there
Data: https://maps.dot.nh.gov/reports/plan-inventory/data/data.json (6,669
projects; fields project_name, project_number, federal_project_number, route,
plan_year, plan_sets [{lnk, txt}]). PDF folders: /plan/ (Construction "POP",
As Built "ASB", Geotechnical "GEO"), /row_plan/ (Right of Way marked up,
Return of Layout), /proposal/ (bid documents: mostly text, few drawings).

Hampstead projects (project_name contains HAMPSTEAD; "HUDSON - HAMPSTEAD"
24518 is a proposal only; "DERRY 50866 HAMPSTEAD ROAD 1923" is in Derry):
| Project | Year | Route | Sets (size) |
|---|---|---|---|
| S3187 (Atkinson-Hampstead) | 1958 | NH 111 | Construction 3.4MB, ROW mark-ups 40MB, Return of Layout 0.3MB |
| S3342 | 1958 | NH 111 | Construction 2.7MB, ROW 44MB, Return of Layout 0.8MB |
| 2323 | 1937 | Hampstead Road | Construction 0.2MB |
| S7759 (Hampstead-Danville-Kingston) | 1977 | NH 111 | Construction 13MB, ROW 35MB, Return of Layout 2.3MB |
| S3799 | 1984 | NH 111 | As Built 4.2MB |
| 51643 | 1997 | NH 121A | ROW 4.2MB |
| 12665 | 1999 | NH 111/121 | As Built 2.5MB |
| 13462 | 2004 | East Rd / NH 111 | As Built 3.7MB, Construction 30MB, Proposal 12MB |
| 15606 | 2011 | NH 111 | As Built, Construction, Proposal |
| 15655 | 2011 | NH 121 | As Built, Construction, Geotech, Proposal, ROW |
| 15663 (Hampstead-Atkinson) | 2011 | NH 111 | As Built, Construction 20MB, Geotech, Proposal |
| 43275 | 2022 | NH 111 | Construction 2.4MB, Proposal 11MB |
Also check projects named only for a neighbouring town whose route runs into
Hampstead (NH 111, 121, 121A, 111A...): look at their sheets.

## Approach (draft)
1. Sets: app/data/plans/<set>.geojson with a set list (name, public yes/no,
   colour/label). The public map loads only public sets; the editor loads all.
   Note: files on the public website can be downloaded by anyone even if the
   map hides them, so private sets must not be pushed live (keep them local or
   in the sandbox only) until permission.
2. NHDOT: a script lists Hampstead projects, downloads the plan PDFs (drawing
   sets only: Construction, As Built, ROW, Return of Layout), counts pages,
   and renders each page to an image (thumbnail + full) for the gallery, kept
   like the existing plan PNGs. Skip text pages (cover, notes, quantities) by
   checking for drawings, then Shamus confirms.
3. Plan objects per sheet: older sheets have stations along the route, not
   coordinates, so fully automatic placement isn't reliable. Semi-automatic:
   the editor offers "next unplaced sheet", shows it beside the map, Shamus
   draws its outline (snapping to the road), and it saves with project, set,
   sheet/page number. Later idea: place sheets from station numbers along
   the NH road centerline.
4. Gallery: the sheet's image, plus "Open PDF at this page" (link #page=N).

## Decisions (2026-12-11)
- Deeds stay public for now (dealt with later). NHDOT is its own, public set.
- Copies of the sheets on our site (gallery, and later on the map), with
  links to NHDOT's PDFs at the page.
- Sub-folders per set under assets/images/plans/: NHDOT/ now; the deeds to
  move into Deeds/ later (a big move: the deploy re-uploads ~420 MB).
- The old S-3187 images in assets/images/plans/ can be ignored (maybe deleted
  once the NHDOT sheets are in).

## Done (version 120, sandbox)
- tools/nhdot_projects.json: the 12 Hampstead projects, 23 drawing PDFs.
- tools/build_nhdot_sheets.py <PDF folder>: every page to
  assets/images/plans/NHDOT/screen|thumbs/<file>-p<NNN>.webp, and
  app/data/NHDOTSheets.json. Shamus downloaded the PDFs to
  C:\HampsteadHistoryPDFs\NHDOT (Download-NHDOT-Plans.ps1).
- app/data/NHDOTPlans.geojson: the NHDOT set (one plan per sheet: File,
  Page, Sheet, PlanName; PLAN and Date from the project; ids from 100001).
- plans.js loads both sets; NHDOT cards: View sheet (gallery of the PDF's
  pages), On map, PDF (#page=N).
- Editor: "NHDOT sheets" layer with a sheet chooser (picture, back/next,
  skip placed ones, "Place this sheet" draws its outline with File/Page set).
- Plan images on the map (planoverlay.js): "On map" in a plan's card and the
  gallery's map button; rough placing from the outline until fitted; in the
  editor, Adjust (drag to move, corners to turn and scale) and Save fits
  (app/data/PlanImageFits.json).

## Next
- Read the PDFs (folder access to C:\HampsteadHistoryPDFs), run the script,
  check the pages, commit the images.
- Later: place sheets from station numbers; neighbouring towns' projects
  (Chester S1461, Salem-Atkinson 15504, Salem-Derry-Atkinson S7778B,
  Plaistow-Atkinson 12359, Kingston S2450) if their sheets reach Hampstead.
