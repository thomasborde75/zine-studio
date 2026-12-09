# Zine Studio

> **Make something worth printing.**

Zine Studio is a personal, browser-based editorial design tool for creating
independent A5 photographic zines — saddle-stitched booklets with an
underground, DIY, photocopy-and-risograph visual identity. It is **not** a
Canva clone and **not** a conventional photo-album maker: there are no
corporate templates, no accounts, and no backend. Everything — photos and
project data — lives locally in your browser via IndexedDB.

## Status

This is a working, incrementally-built MVP covering the full pipeline:
import photos → lay out pages → apply editorial effects → export a reading
PDF and a correctly-imposed, saddle-stitch print PDF — all tested.

## Features implemented

- **Three-panel editorial workspace**: photo library (left), A5 page
  canvas (center, React-Konva), properties inspector (right), page
  thumbnail strip (bottom).
- **Photo library**: drag-and-drop or click-to-import JPG/PNG/WEBP,
  thumbnail grid, search, recently-used shelf, stored as unmodified
  original blobs in IndexedDB (no recompression).
- **Page editor**: free positioning, resizing, rotation, cropping,
  layering (z-order), duplication, deletion, multi-select, undo/redo.
- **9 editable layout presets**: full image, two images (horizontal /
  vertical), three-image collage, four-image grid, asymmetric editorial,
  documentary, experimental (overlapping/rotated), typography-led. Presets
  simply pre-populate elements — everything stays fully editable afterwards.
- **Editorial effects** (non-destructive, computed at render/export time
  from the original asset): black & white, contrast, per-image grain,
  photocopy and halftone approximations, borders, plus a whole-page
  **"Zine grain"** overlay (gritty photocopy/film-grain texture across the
  entire spread — background, photos and text alike, with an intensity
  slider) rendered consistently on-screen and in both PDF exports.
- High-resolution source photos (e.g. 24MP+ camera JPEGs) are rendered with
  high-quality canvas downsampling and a boosted Konva pixel ratio, so they
  stay sharp even when placed smaller than full-page in grids/collages
  rather than only looking crisp full-bleed.
- **Page management**: add/duplicate/delete/reorder (drag and drop),
  automatic numbering, single-page and spread views. Deletion is blocked
  below the 8-page minimum; the page count is always kept a multiple of 4.
- **Project storage**: automatic debounced autosave + a periodic safety-net
  save to IndexedDB, project list/duplicate/delete, and a portable
  `.zinezip` package (project JSON + every referenced image) for
  export/import between machines. Projects saved before a data-model change
  (e.g. before the zine grain effect existed) are transparently migrated on
  load via `normalizeProject`.
- **Two separate PDF export engines**:
  - **Reading PDF** — true A5 pages in normal reading order.
  - **Print PDF** — A4 (or A3) landscape sheets, automatically imposed for
    saddle-stitch printing via a dedicated, unit-tested imposition
    algorithm, with configurable margins, optional crop marks, a duplex
    setting (short-edge/long-edge), and an auto-generated instructions page.
- **63 automated tests** (Vitest) covering page dimensions, element
  positioning, undo/redo, project/image persistence (IndexedDB), reading
  PDF export, the imposition algorithm (8/12/16/24/48-page booklets,
  structural invariants, duplex modes), and font resolution.

## Tech stack

React 19 · TypeScript · Vite · Tailwind CSS v4 · React-Konva / Konva.js ·
Zustand · pdf-lib (+ `@pdf-lib/fontkit`) · idb (IndexedDB) · JSZip ·
react-router-dom (HashRouter) · Vitest.

## Getting started

```bash
npm install
npm run dev       # start the dev server
npm run build     # type-check + production build -> dist/
npm run test      # run the Vitest suite once
npm run test:watch
npm run lint      # oxlint
```

## Folder structure

```
src/
  models/types.ts          Core data model (project, page, elements, effects)
  db/database.ts           IndexedDB layer (projects + image assets)
  store/
    useProjectStore.ts      Active project, selection, undo/redo, autosave
    useLibraryStore.ts       Photo library (import, search, recently used)
  presets/layoutPresets.ts  9 editable layout presets
  components/
    layout/                 ThreePanelLayout, TopBar
    library/                PhotoLibraryPanel
    editor/                 PageCanvas (Konva), EditorToolbar, element renderers
    inspector/              PropertiesPanel (position, typography, crop, effects)
    pages/                  PageThumbnailsBar
  pdf/
    imposition.ts            Saddle-stitch imposition algorithm (pure, tested)
    imposition.test.ts
    readingPdf.ts             Reading PDF export engine
    printPdf.ts               Print PDF export engine (uses imposition.ts)
    renderPageContent.ts      Shared page-content renderer for both engines
    imageEffects.ts           Non-destructive effect rasterization
    fonts.ts                  Font resolution / embedding for PDF export
  routes/
    ProjectsHome.tsx          Project list / create / import / export
    Editor.tsx                Three-panel editor screen
  utils/                     Unit conversion, image loading, project package (zip)
```

## The imposition algorithm

For an N-page booklet (N a multiple of 4, 8–48), sheet `s` (0-based, out of
`N/4` sheets) is imposed as:

```
front: left = N - 2s,  right = 1 + 2s
back:  left = 2 + 2s,  right = N - 1 - 2s
```

The outermost sheet therefore pairs the last page with the first page on
one side, and pages 2 and N-1 on the other — matching the physical
saddle-stitch fold. See [`src/pdf/imposition.ts`](src/pdf/imposition.ts) and
its 22 tests in [`src/pdf/imposition.test.ts`](src/pdf/imposition.test.ts),
covering 8/12/16/24/48-page booklets, both duplex modes, and structural
invariants (every page used exactly once, correct sheet/page counts).

Reading order and print order are intentionally different — the print PDF
exporter always runs pages through the imposition algorithm rather than
assuming a 1:1 page mapping.

## Fonts

All fonts from the spec are wired into the editor (Anton, Archivo Black,
Syne, Bricolage Grotesque, Unbounded, IBM Plex Mono, Space Mono, Special
Elite, Instrument Serif, Young Serif, Fraunces, Inter) via Google Fonts for
on-screen editing, with full typography controls (family, weight, size,
letter spacing, line height, alignment, italic, uppercase/lowercase).

PDF export embeds the **actual font file** when available under
`public/fonts/<slug>.ttf` (see [`public/fonts/README.md`](public/fonts/README.md)
for the exact filenames) and otherwise gracefully falls back to the closest
built-in PDF standard font, so export never fails even without bundled font
binaries. This repository does not ship font binaries by default to keep
the git history lean — add them locally per the instructions in that file
to get fully embedded, pixel-accurate print typography.

## Known limitations / honesty notes

- **Full bleed on A4 is not offered.** Two A5 pages (296mm) barely fit an
  A4 landscape sheet (297mm) with ~1mm to spare — there is no room for a
  true bleed margin. The print settings expose an **A3** paper option for
  projects that need a bleed-safe workflow; this is a sheet-size switch
  today, not yet an automatic bleed-extension of artwork beyond trim marks.
- **Halftone and photocopy effects are stylistic approximations** (dot
  overlay / extreme contrast + threshold via canvas filters), not a true
  frequency-based halftone screen.
- **Rotation fidelity in PDF export**: 0°/180° page-level rotation (used by
  the imposition algorithm) is exact. Arbitrary small element rotations
  (e.g. the "Experimental" preset) are reproduced in the PDF but the pivot
  point may differ slightly from the on-screen editor.
- **A physical print test is still required** before fully trusting the
  print PDF end-to-end (crop marks, duplex setting, actual paper
  registration) — this is explicitly called out as a manual verification
  step in the original spec and has not been performed in this environment.
- Browser support assumed: a modern Chromium/Firefox/Safari with IndexedDB,
  Canvas 2D, and the Fetch API.

## Deployment (Render Static Site)

- Build command: `npm install && npm run build`
- Publish directory: `dist`
- `render.yaml` is included with a SPA rewrite rule. The app itself uses a
  `HashRouter`, so it already works correctly as a static site without any
  server-side rewrite — the rewrite rule (and `public/_redirects`) are
  provided for completeness / future migration to a path-based router.

## Development methodology

This project was built incrementally: imposition algorithm and its tests
first (the most safety-critical, spec-mandated piece), then the data model
and persistence layer, then the three-panel UI and page editor, then
effects, then both PDF export engines, finishing with the remaining test
coverage, deployment config and this README — validating along the way
with `tsc -b`, `npm run build`, and the Vitest suite.
