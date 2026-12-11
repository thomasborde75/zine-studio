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
  layering (z-order), duplication, deletion, multi-select, undo/redo,
  direct click-to-select and drag-to-move on canvas for every element type
  (with a grab/grabbing cursor affordance), and a Delete/Backspace keyboard
  shortcut to remove the selected element(s) (safely ignored while typing
  in a text field). A "Delete this page" button in the toolbar deletes the
  current page without needing to hover its thumbnail. Every element also
  has an **opacity** slider and a **lock** toggle (locked elements can't be
  dragged/resized by accident).
- **Page containment**: by default every element is clipped to its own
  page's bounds, so dragging/resizing a photo near an edge can never
  silently bleed onto the neighbouring page in spread view. An element
  that crosses the page edge is flagged with a discreet red dashed outline
  and a warning in the inspector. A toolbar toggle ("Overflow:
  confined/free") lets you turn containment off per-project for
  deliberate bleed compositions — see `src/utils/elementBounds.ts`.
- **Shapes**: rectangle, rounded rectangle, circle/ellipse, line, arrow and
  polygon (3-12 sides, adjustable), grouped under one "+ Shapes" tool with
  opacity, stroke, corner radius and polygon-sides controls.
- **Richer text tool**: in addition to font/weight/size/spacing/line-height/
  alignment/italic/uppercase, text blocks now support a solid **background
  chip**, a faux-stroke **outline**, and a **drop shadow/overprint** effect
  (offset + blur), plus free rotation and opacity — all rendered
  identically on-screen, in page thumbnails and in both PDF exports.
- **Photo placement respects real proportions**: every image defaults to a
  **Fit (contain)** mode — the whole photo is always shown at its true
  aspect ratio, never stretched or auto-cropped, letterboxed/pillarboxed
  within its frame if needed. An explicit **Fill (cover)** mode is
  available per-image for a traditional edge-to-edge crop, with manual
  pan/zoom controls that start from a sensibly auto-centered crop rather
  than an arbitrary default. See `src/utils/imageFit.ts` (11 unit tests)
  for the shared placement logic used identically by the on-screen editor,
  PDF export, and page thumbnails.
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
- **Page navigation with real content thumbnails**: the bottom page strip
  renders an actual small preview of each page's photos/text/shapes (not a
  flat colour swatch), regenerated only for the specific page that changed
  (see Performance below), with a clear "Page N/Total" indicator and an
  explicit "editing element" badge so switching pages while a textbox or
  other element is selected is always obviously possible.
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
- **108 automated tests** (Vitest) covering page dimensions, element
  positioning, overflow/page-containment geometry, undo/redo,
  project/image persistence (IndexedDB), reading PDF export, the
  imposition algorithm (8/12/16/24/48-page booklets, structural
  invariants, duplex modes), font resolution (including the SPA fallback
  bug and the dynamic Google Fonts embedding below), the shared image
  cache, library/page thumbnail rendering, store structural sharing, and
  image fit/placement logic.
- **Auto-fit page zoom**: the editor automatically computes a zoom level
  that fits the current page (or spread) snugly in the available canvas
  area whenever the window is resized or the view mode changes, instead of
  leaving large blank margins above/below the page. A manual zoom
  (+/-/percentage) always takes over once the user touches it; a "Fit"
  button in the top bar resets back to automatic fitting at any time.
- **Clear, task-oriented export buttons**: the two export actions are
  explicitly labelled "Export reading PDF (A5)" and "Export print PDF (A4,
  fold to A5)" in the top bar, so the fold-to-booklet print workflow
  (print double-sided on A4, fold each sheet in half, stack and staple
  through the spine) isn't hidden behind generic naming.

## Typography

The font library is organized into underground/editorial categories rather
than a flat list, picked from the properties panel's grouped dropdown:

| Category | Fonts |
|---|---|
| Punk / Underground | Bungee, UnifrakturCook, Permanent Marker |
| Fanzine / DIY / Photocopy | Special Elite, VT323 |
| Brutalist / Geometric | Anton, Archivo Black, Unbounded, Syne |
| Experimental / Glitch | Rubik Glitch, Rubik Wet Paint, Monoton |
| Monospace / Typewriter | IBM Plex Mono, Space Mono |
| Experimental Serif | Instrument Serif, Young Serif, Fraunces |
| Alternative Editorial | Inter, Bricolage Grotesque |

The single source of truth for this list is
[`src/constants/fonts.ts`](src/constants/fonts.ts), consumed by both the UI
font picker and the PDF font-resolution tests. We deliberately did not add
a token "ethnic-inspired" category: type styles marketed as pastiches of
other scripts/cultures (the "chop suey" genre of display fonts) are widely
considered offensive clichés in type design, so instead the library leans
on genuinely distinct experimental/geometric/brutalist typefaces for its
visual range. All fonts work identically in the editor (Google Fonts) and
in PDF export (see "Fonts" below for embedding).

## Performance

Several real bottlenecks were identified and fixed rather than papered over:

- **Store structural sharing**: every edit previously did *two full
  `structuredClone()` passes* over the entire project (one for the undo
  snapshot, one as the mutation base). The store now builds new objects
  only for the page/element actually touched — every other page and
  element keeps the exact same reference it had before — which also makes
  undo/redo history far cheaper to keep around. See the "structural
  sharing" test suite in `useProjectStore.test.ts` for a reference-equality
  regression test.
- **Shared decoded-image cache** (`src/utils/imageCache.ts`): the same
  photo used across multiple elements, page thumbnails, and PDF export used
  to be independently fetched and decoded every single time. It's now
  decoded once and reused everywhere, including by the PDF exporter.
- **Optimized library thumbnails**: imported photos get a small (≤480px)
  JPEG thumbnail generated once at import time for the library grid and
  recently-used shelf; the untouched original is only read when an image is
  actually placed on a page or exported. Import runs sequentially (not all
  at once) so the UI stays responsive and photos appear progressively —
  importing 30 simulated 12MP photos completes in ~2-3s without locking up
  the browser.
- **Real page thumbnails regenerate only when needed**: thanks to
  structural sharing, a page thumbnail's `useEffect` is keyed on the page
  object reference, so editing one page never triggers redraw work for the
  other dozens of thumbnails.
- **PDF export image embedding**: switched from `canvas.toDataURL()` +
  `fetch()` (a base64 round-trip) to `canvas.toBlob()` for converting
  rasterized images to PNG bytes before embedding — meaningfully faster
  with several large images per export.
- **Fixed a genuine export-breaking bug**: `resolveFont()`'s check for a
  bundled `/fonts/<slug>.ttf` file didn't account for static-host SPA
  fallback behaviour (this app's own dev server *and* its production
  `render.yaml` rewrite rule both respond 200 OK with `index.html` for any
  unmatched path, including a missing font file). That HTML was previously
  handed straight to `pdf-lib`'s font embedder, which threw "Unknown font
  format" and silently aborted the *entire* PDF export the moment a page
  used certain fonts. `resolveFont` now validates the response's
  content-type and the file's actual TTF/OTF binary signature before
  attempting to embed it, and the embed call itself is wrapped so a bad
  font can never take down the whole export. See the "SPA fallback
  resilience" tests in `src/pdf/fonts.test.ts`.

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

The full typography library (see "Typography" above for the categorized
breakdown — 19 fonts across 7 editorial categories) is wired into the
editor via Google Fonts for on-screen editing, with full typography
controls (family, weight, size, letter spacing, line height, alignment,
italic, uppercase/lowercase).

PDF export resolves and embeds the **actual font file** for the exact
family/weight/style the user picked, so printed typography matches the
editor instead of silently falling back to a generic font ("the font
doesn't stay" bug — now fixed). Resolution order, per
[`src/pdf/fonts.ts`](src/pdf/fonts.ts):

1. A locally bundled file at `public/fonts/<slug>.ttf`, if present (see
   [`public/fonts/README.md`](public/fonts/README.md)) — useful for fully
   offline builds or a specific licensed static file. None are bundled by
   default, so this step is normally skipped.
2. A **dynamic fetch of the real font file from Google Fonts' CDN**, using
   the same CSS2 API the editor's own `<link>` tag already relies on, for
   the exact family/weight/italic combination in use — no need to
   pre-bundle dozens of font files. Two non-obvious issues had to be
   handled here:
   - Google's CSS2 API only returns CORS headers on combinations it can
     actually serve; an unsupported weight for a single-static-weight
     display font (e.g. asking bold-only `UnifrakturCook` for weight 400)
     fails as an undiagnosable `TypeError: Failed to fetch` rather than a
     readable error. A `SAFE_DEFAULT_AXIS` map mirrors the exact axis
     string already proven to work in `index.html` per family, as a
     guaranteed-good fallback request.
   - Embedding with `{ subset: true }` (the smaller, faster PDF option)
     triggers a real bug in `pdf-lib`'s bundled `fontkit` for several
     variable fonts (`Syne`, `Bricolage Grotesque`, `Fraunces`, and
     others), throwing from inside an internal async queue in a way that
     **cannot be caught**, silently hanging the whole export forever. Font
     embedding therefore always uses `{ subset: false }` (full font
     program, slightly larger file, but reliable) instead.
3. The closest built-in PDF standard font (Helvetica/Times/Courier), so
   export never fails even without network access or bundled font
   binaries — including when a static host serves its SPA fallback page
   instead of a real 404 for a missing font file (see "Performance"
   above).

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
