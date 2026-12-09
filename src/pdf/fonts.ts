/**
 * Font resolution for PDF export.
 *
 * Zine Studio's UI fonts — organized by editorial category in
 * src/constants/fonts.ts (Punk/Underground, Fanzine/DIY, Brutalist/
 * Geometric, Experimental/Glitch, Monospace/Typewriter, Experimental
 * Serif, Alternative Editorial) — are loaded from Google Fonts for
 * on-screen editing. For PDF export we embed the *real* font file so
 * printed typography matches the editor exactly, instead of silently
 * falling back to a generic PDF standard font (Helvetica/Times/Courier).
 *
 * Resolution order for a given family/weight/italic combination:
 *   1. A locally bundled file at `/fonts/<slug>.ttf` (see public/fonts) —
 *      useful for offline builds or a specific licensed static file.
 *   2. A fetch of the real TTF/OTF source file from Google's open-source
 *      font repository on GitHub (raw.githubusercontent.com) — see the
 *      long comment above tryFetchGithubFontBytes for why this is used
 *      instead of Google Fonts' own CDN.
 *   3. The closest built-in PDF standard font, so export never fails even
 *      if the network is unavailable.
 */
import { PDFDocument, PDFFont, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { ZineProject } from '../models/types';

/**
 * Every network request in this module (local font probe, GitHub's font
 * repository API/raw CDN) is wrapped with this timeout so a slow or
 * stalled connection can never hang the whole PDF export indefinitely —
 * plain `fetch()` has no built-in timeout, and before this was added a
 * stuck request would leave `resolveFont`'s promise unresolved forever,
 * which in turn left the export button permanently disabled (its
 * `finally` block never got a chance to run).
 */
const FETCH_TIMEOUT_MS = 6000;

async function fetchWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export interface FontSpec {
  family: string;
  weight: number;
  italic: boolean;
}

const SLUG_MAP: Record<string, string> = {
  Anton: 'anton-regular',
  'Archivo Black': 'archivo-black-regular',
  Syne: 'syne-regular',
  'Bricolage Grotesque': 'bricolage-grotesque-regular',
  Unbounded: 'unbounded-regular',
  'IBM Plex Mono': 'ibm-plex-mono-regular',
  'Space Mono': 'space-mono-regular',
  'Special Elite': 'special-elite-regular',
  'Instrument Serif': 'instrument-serif-regular',
  'Young Serif': 'young-serif-regular',
  Fraunces: 'fraunces-regular',
  Inter: 'inter-regular',
  Bungee: 'bungee-regular',
  UnifrakturCook: 'unifrakturcook-bold',
  'Permanent Marker': 'permanent-marker-regular',
  VT323: 'vt323-regular',
  'Rubik Glitch': 'rubik-glitch-regular',
  'Rubik Wet Paint': 'rubik-wet-paint-regular',
  Monoton: 'monoton-regular',
};

/**
 * Google's CSS2 CDN (fonts.gstatic.com) only ever serves WOFF2 to modern
 * browsers — a compressed container format, not a raw SFNT font program.
 * A client-side WOFF2→SFNT decompressor (the `wawoff2` WASM package) was
 * tried here and rejected: it never resolved when bundled by Vite and
 * actually run in a real browser (reproduced in both headed and headless
 * Chromium — the Emscripten runtime's init promise simply never settled),
 * which would have turned a cosmetic font bug into a hard, un-timeout-able
 * hang. Embedding the still-compressed WOFF2 bytes directly (the
 * behaviour this module previously had) produces a font program real PDF
 * readers can't parse — text silently renders with a generic substitute
 * font even though the export reports success and references the right
 * font name.
 *
 * Instead, this fetches the *actual, uncompressed* TTF/OTF source file
 * Google publishes for each font in its open-source repository at
 * github.com/google/fonts — the exact files used to generate every
 * Google Fonts webfont, so no decompression step is needed at all.
 */
const GITHUB_FONTS_API = 'https://api.github.com/repos/google/fonts/contents';
const GITHUB_LICENSE_DIRS = ['ofl', 'apache', 'ufl'];

/** "Bricolage Grotesque" -> "bricolagegrotesque", matching the repo's folder naming. */
function githubFolderSlug(family: string): string {
  return family.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const FONT_WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin',
  200: 'ExtraLight',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'SemiBold',
  700: 'Bold',
  800: 'ExtraBold',
  900: 'Black',
};

interface GithubDirEntry {
  name: string;
  download_url: string | null;
  type: string;
}

/** Scores how well a .ttf filename in the repo matches the requested weight/italic, lower is better. */
function scoreFontFilename(filename: string, weight: number, italic: boolean): number {
  const hasItalic = /italic/i.test(filename);
  let score = hasItalic === italic ? 0 : 1000; // style mismatch dominates

  const bracketMatch = filename.match(/\[wght\]/i);
  if (bracketMatch) {
    // Variable font: covers every weight in one file, so it's always a
    // reasonable match (the embedded instance defaults to the font's
    // own default weight, which is usually close enough visually).
    return score + 1;
  }

  const nameMatch = Object.entries(FONT_WEIGHT_NAMES).find(([, name]) =>
    new RegExp(name, 'i').test(filename.replace(/italic/i, '')),
  );
  const fileWeight = nameMatch ? Number(nameMatch[0]) : filename.match(/-Regular/i) ? 400 : undefined;
  if (fileWeight === undefined) return score + 500; // unrecognized naming, deprioritize
  return score + Math.abs(fileWeight - weight);
}

/**
 * GitHub's unauthenticated REST API allows only 60 requests/hour per IP —
 * generous for occasional exports, but easy to burn through if testing
 * repeatedly or exporting several times in a short window. The actual
 * font *file* download (raw.githubusercontent.com) isn't subject to this
 * limit — only the directory *listing* call is — so caching the listing
 * result per family in localStorage (which survives page reloads, unlike
 * the in-memory per-PDFDocument font cache) avoids most repeat listing
 * calls across a real editing session.
 */
const GITHUB_LISTING_CACHE_KEY_PREFIX = 'zine-studio-font-listing:';
const GITHUB_LISTING_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days — font file listings basically never change

interface CachedListing {
  license: string;
  files: { name: string; download_url: string }[];
  cachedAt: number;
}

function readListingCache(slug: string): CachedListing | undefined {
  try {
    const raw = localStorage.getItem(GITHUB_LISTING_CACHE_KEY_PREFIX + slug);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as CachedListing;
    if (Date.now() - parsed.cachedAt > GITHUB_LISTING_CACHE_TTL_MS) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

function writeListingCache(slug: string, entry: CachedListing): void {
  try {
    localStorage.setItem(GITHUB_LISTING_CACHE_KEY_PREFIX + slug, JSON.stringify(entry));
  } catch {
    // Storage unavailable/full — not fatal, just skip caching this time.
  }
}

/**
 * If GitHub's REST API returns 403 (rate limit exceeded — 60 req/hour
 * per IP, shared across every tab using this app from the same network),
 * every other license-directory attempt and every other font family
 * would also get 403'd uselessly, just slower. Remember that for the
 * rest of this page session (resets on reload) instead of re-probing a
 * known-dead API on every single font resolution, so a rate-limited
 * export still completes quickly (falling back to standard fonts)
 * rather than spending several seconds retrying a lost cause.
 */
let githubRateLimited = false;

async function tryFetchGithubFontBytes(
  family: string,
  weight: number,
  italic: boolean,
): Promise<ArrayBuffer | undefined> {
  const slug = githubFolderSlug(family);

  const cached = readListingCache(slug);
  if (cached) {
    const best = [...cached.files].sort(
      (a, b) => scoreFontFilename(a.name, weight, italic) - scoreFontFilename(b.name, weight, italic),
    )[0];
    if (best) {
      try {
        const fontRes = await fetchWithTimeout(best.download_url);
        if (fontRes.ok) {
          const bytes = await fontRes.arrayBuffer();
          if (looksLikeFontBinary(bytes)) return bytes;
        }
      } catch {
        // Cached URL stopped working — fall through to a fresh listing lookup below.
      }
    }
  }

  if (githubRateLimited) return undefined;

  for (const license of GITHUB_LICENSE_DIRS) {
    try {
      const listRes = await fetchWithTimeout(`${GITHUB_FONTS_API}/${license}/${slug}`);
      if (listRes.status === 403) {
        githubRateLimited = true;
        return undefined;
      }
      if (!listRes.ok) continue; // wrong license folder for this family, or family not found here
      const entries = (await listRes.json()) as GithubDirEntry[];
      const ttfFiles = entries.filter((e) => e.type === 'file' && /\.ttf$/i.test(e.name) && e.download_url);
      if (ttfFiles.length === 0) continue;

      writeListingCache(slug, {
        license,
        files: ttfFiles.map((e) => ({ name: e.name, download_url: e.download_url as string })),
        cachedAt: Date.now(),
      });

      const best = [...ttfFiles].sort(
        (a, b) => scoreFontFilename(a.name, weight, italic) - scoreFontFilename(b.name, weight, italic),
      )[0];
      const fontRes = await fetchWithTimeout(best.download_url as string);
      if (!fontRes.ok) continue;
      const bytes = await fontRes.arrayBuffer();
      if (!looksLikeFontBinary(bytes)) continue;
      return bytes;
    } catch {
      // Try the next license directory rather than giving up entirely.
    }
  }
  return undefined;
}

const STANDARD_FALLBACK: Record<string, StandardFonts> = {
  Anton: StandardFonts.HelveticaBold,
  'Archivo Black': StandardFonts.HelveticaBold,
  Syne: StandardFonts.HelveticaBold,
  'Bricolage Grotesque': StandardFonts.Helvetica,
  Unbounded: StandardFonts.HelveticaBold,
  'IBM Plex Mono': StandardFonts.Courier,
  'Space Mono': StandardFonts.Courier,
  'Special Elite': StandardFonts.Courier,
  'Instrument Serif': StandardFonts.TimesRoman,
  'Young Serif': StandardFonts.TimesRoman,
  Fraunces: StandardFonts.TimesRoman,
  Inter: StandardFonts.Helvetica,
  Bungee: StandardFonts.HelveticaBold,
  UnifrakturCook: StandardFonts.TimesRomanBold,
  'Permanent Marker': StandardFonts.Helvetica,
  VT323: StandardFonts.Courier,
  'Rubik Glitch': StandardFonts.HelveticaBold,
  'Rubik Wet Paint': StandardFonts.HelveticaBold,
  Monoton: StandardFonts.HelveticaBold,
};

// Both the fontkit registration and the resolved PDFFont cache must be
// scoped *per PDFDocument instance*, not module-global: `registerFontkit`
// only applies to the specific document it's called on, and a `PDFFont`
// object is bound to the document that embedded it — reusing one across
// a different PDFDocument silently corrupts the embed (pdf-lib throws an
// opaque "type NaN" validation error deep inside embedFont). Each PDF
// export (`generateReadingPdf`/`generatePrintPdf`) creates a brand new
// PDFDocument, so a single shared flag/cache would make every export
// after the very first one in a browser session fail to embed real
// fonts at all, falling back to generic standard fonts without any
// visible error.
const fontkitRegisteredDocs = new WeakSet<PDFDocument>();
function ensureFontkit(pdfDoc: PDFDocument) {
  if (!fontkitRegisteredDocs.has(pdfDoc)) {
    pdfDoc.registerFontkit(fontkit);
    fontkitRegisteredDocs.add(pdfDoc);
  }
}

const embeddedCacheByDoc = new WeakMap<PDFDocument, Map<string, PDFFont>>();
function getEmbeddedCache(pdfDoc: PDFDocument): Map<string, PDFFont> {
  let cache = embeddedCacheByDoc.get(pdfDoc);
  if (!cache) {
    cache = new Map();
    embeddedCacheByDoc.set(pdfDoc, cache);
  }
  return cache;
}

/**
 * Checks for a valid TTF/OTF/WOFF/WOFF2 binary signature (magic bytes) at
 * the start of the buffer. This matters because SPA static hosts —
 * including this app's own dev server and its production rewrite rule
 * (see render.yaml) — respond to *any* unmatched path with a 200 OK
 * `index.html` rather than a 404, so a missing `/fonts/<slug>.ttf` file
 * would otherwise look like a "successful" fetch of a few KB of HTML,
 * which is not a font.
 */
function looksLikeFontBinary(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 4) return false;
  const view = new DataView(bytes);
  const tag = view.getUint32(0, false);
  // 0x00010000 = TrueType, 'OTTO' = OpenType/CFF, 'true'/'ttcf' = other TT
  // variants, 'wOFF'/'wOF2' = WOFF/WOFF2 (what Google Fonts actually serves).
  return (
    tag === 0x00010000 ||
    tag === 0x4f54544f /* OTTO */ ||
    tag === 0x74727565 /* true */ ||
    tag === 0x74746366 /* ttcf */ ||
    tag === 0x774f4646 /* wOFF */ ||
    tag === 0x774f4632 /* wOF2 */
  );
}

async function tryFetchLocalFontBytes(slug: string): Promise<ArrayBuffer | undefined> {
  try {
    const res = await fetchWithTimeout(`/fonts/${slug}.ttf`);
    if (!res.ok) return undefined;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) return undefined; // SPA fallback page, not a font
    const bytes = await res.arrayBuffer();
    if (!looksLikeFontBinary(bytes)) return undefined;
    return bytes;
  } catch {
    return undefined;
  }
}

/**
 * Resolves a usable embedded PDFFont for the given family/weight/italic
 * combination: a locally bundled file first, then a live fetch from
 * Google Fonts, then a close built-in standard font so export never fails.
 */
export async function resolveFont(
  pdfDoc: PDFDocument,
  family: string,
  weight = 400,
  italic = false,
): Promise<PDFFont> {
  const cache = getEmbeddedCache(pdfDoc);
  const cacheKey = `${family}__${weight}__${italic}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const slug = SLUG_MAP[family];
  const localBytes = slug ? await tryFetchLocalFontBytes(slug) : undefined;
  const bytes = localBytes ?? (await tryFetchGithubFontBytes(family, weight, italic));

  if (bytes) {
    try {
      ensureFontkit(pdfDoc);
      const font = await pdfDoc.embedFont(bytes, { subset: true });
      cache.set(cacheKey, font);
      return font;
    } catch {
      // Malformed/unexpected font bytes — fall through to the standard
      // font below rather than failing the whole export.
    }
  }

  const standard = STANDARD_FALLBACK[family] ?? StandardFonts.Helvetica;
  const font = await pdfDoc.embedFont(standard);
  cache.set(cacheKey, font);
  return font;
}

/**
 * Resets the per-document font cache (a no-op in production — see below
 * — but also clears the GitHub rate-limit flag, which *is* test-relevant
 * since it's module-global by design).
 */
export function resetFontCache(): void {
  githubRateLimited = false;
}

/**
 * Resolves every distinct family/weight/italic combination used by a
 * project's text elements *up front, in parallel*, instead of one at a
 * time as each element is encountered while rendering pages sequentially.
 * A zine with several differently-styled text elements previously paid
 * for each font's network round-trip serially (noticeably "heavy"/slow to
 * export); now they all resolve concurrently, so the total wait is close
 * to the single slowest font instead of the sum of all of them. Safe to
 * call even with zero text elements (no-op).
 */
export async function preloadFontsFor(pdfDoc: PDFDocument, specs: FontSpec[]): Promise<void> {
  const unique = new Map<string, FontSpec>();
  for (const spec of specs) {
    unique.set(`${spec.family}__${spec.weight}__${spec.italic}`, spec);
  }
  await Promise.all([...unique.values()].map((spec) => resolveFont(pdfDoc, spec.family, spec.weight, spec.italic)));
}

/** Collects the distinct family/weight/italic combinations used by every text element across a project, for `preloadFontsFor`. */
export function collectProjectFontSpecs(project: ZineProject): FontSpec[] {
  const specs: FontSpec[] = [];
  for (const page of project.pages) {
    for (const el of page.elements) {
      if (el.type === 'text') {
        specs.push({ family: el.fontFamily, weight: el.fontWeight, italic: el.italic });
      }
    }
  }
  return specs;
}
