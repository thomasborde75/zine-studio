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
 *   2. A dynamic fetch of the actual font file from Google Fonts' CDN
 *      (the same CSS2 API the editor's <link> tag already uses), so the
 *      exact family/weight/style the user picked is embedded without
 *      needing to manually bundle dozens of font files.
 *   3. The closest built-in PDF standard font, so export never fails even
 *      if the network is unavailable.
 */
import { PDFDocument, PDFFont, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { ZineProject } from '../models/types';

/**
 * Every network request in this module (local font probe, Google Fonts
 * CSS, the actual font binary) is wrapped with this timeout so a slow or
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
 * Google's CSS2 API only sends `Access-Control-Allow-Origin` on responses
 * it can actually serve — an unsupported family/weight/style combination
 * (e.g. asking a bold-only display font like UnifrakturCook for weight
 * 400) comes back as an error *without* CORS headers, which the browser
 * then reports to `fetch()` as a generic, undiagnosable "Failed to fetch"
 * network error rather than a readable 4xx status. A per-family axis
 * string that's known to always resolve successfully (mirroring exactly
 * what index.html's own <link> tag requests, which is guaranteed to work
 * since the page itself renders with it) is used as a guaranteed-valid
 * last resort before giving up on embedding the real font.
 */
const SAFE_DEFAULT_AXIS: Record<string, string> = {
  Anton: '',
  'Archivo Black': '',
  Syne: 'wght@700',
  'Bricolage Grotesque': 'wght@400',
  Unbounded: 'wght@400',
  'IBM Plex Mono': 'wght@400',
  'Space Mono': 'wght@400',
  'Special Elite': '',
  'Instrument Serif': '',
  'Young Serif': '',
  Fraunces: 'wght@400',
  Inter: 'wght@400',
  Bungee: '',
  UnifrakturCook: 'wght@700',
  'Permanent Marker': '',
  VT323: '',
  'Rubik Glitch': '',
  'Rubik Wet Paint': '',
  Monoton: '',
};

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

let fontkitRegistered = false;
function ensureFontkit(pdfDoc: PDFDocument) {
  if (!fontkitRegistered) {
    pdfDoc.registerFontkit(fontkit);
    fontkitRegistered = true;
  }
}

const embeddedCache = new Map<string, PDFFont>();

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
 * Fetches the actual font file (usually WOFF2) for a given family/weight/
 * italic combination straight from Google Fonts' CDN — the same CSS the
 * `<link>` tag in index.html uses for on-screen rendering, parsed to find
 * the binary font URL rather than relying on a locally bundled copy.
 */
async function fetchFontCss(url: string): Promise<string | undefined> {
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) return undefined;
    return await res.text();
  } catch {
    // Google's CSS2 API omits CORS headers on error responses (an
    // unsupported family/weight/style combo), which the browser reports
    // to fetch() as an opaque network failure rather than a readable 4xx —
    // treat it the same as "this request didn't work, try the next one".
    return undefined;
  }
}

function extractFontUrl(css: string): string | undefined {
  // Google's CSS2 response contains one @font-face block per unicode
  // subset, each preceded by a comment like `/* latin */`. Prefer the
  // plain "latin" subset (covers English + most French/Western-European
  // accented characters) over latin-ext/cyrillic/vietnamese/etc.
  const blocks = css.split(/(?=\/\*)/g);
  const latinBlock = blocks.find((b) => /^\/\*\s*latin\s*\*\//.test(b));
  const chosenBlock = latinBlock ?? blocks[blocks.length - 1] ?? css;
  const urlMatch = chosenBlock.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/);
  return urlMatch?.[1];
}

async function tryFetchGoogleFontBytes(
  family: string,
  weight: number,
  italic: boolean,
): Promise<ArrayBuffer | undefined> {
  try {
    const encodedFamily = family.trim().replace(/\s+/g, '+');
    const requestedAxis = italic ? `ital,wght@1,${weight}` : `wght@${weight}`;
    const safeAxis = SAFE_DEFAULT_AXIS[family];

    // Try the exact weight/style the user picked first, then fall back to
    // a per-family axis string that mirrors index.html's own <link> tag
    // (guaranteed to resolve, since the app itself loads successfully with
    // it), then finally a bare family name as a last resort. Some families
    // only ship a single static weight (e.g. UnifrakturCook is bold-only,
    // Bungee/Monoton are regular-only), so an arbitrary requested weight
    // can legitimately be unavailable — this cascade ensures a valid,
    // CORS-permitted request is always attempted before giving up.
    const candidateUrls = [
      `https://fonts.googleapis.com/css2?family=${encodedFamily}:${requestedAxis}&display=swap`,
      safeAxis !== undefined
        ? safeAxis
          ? `https://fonts.googleapis.com/css2?family=${encodedFamily}:${safeAxis}&display=swap`
          : `https://fonts.googleapis.com/css2?family=${encodedFamily}&display=swap`
        : undefined,
      `https://fonts.googleapis.com/css2?family=${encodedFamily}&display=swap`,
    ].filter((u): u is string => !!u);

    let fontUrl: string | undefined;
    for (const url of candidateUrls) {
      const css = await fetchFontCss(url);
      if (!css) continue;
      fontUrl = extractFontUrl(css);
      if (fontUrl) break;
    }
    if (!fontUrl) return undefined;

    const fontRes = await fetchWithTimeout(fontUrl);
    if (!fontRes.ok) return undefined;
    const bytes = await fontRes.arrayBuffer();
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
  const cacheKey = `${family}__${weight}__${italic}`;
  const cached = embeddedCache.get(cacheKey);
  if (cached) return cached;

  const slug = SLUG_MAP[family];
  const localBytes = slug ? await tryFetchLocalFontBytes(slug) : undefined;
  const googleBytes = localBytes ? undefined : await tryFetchGoogleFontBytes(family, weight, italic);
  const bytes = localBytes ?? googleBytes;

  if (bytes) {
    try {
      // Deliberately *not* using `{ subset: true }`: pdf-lib's bundled
      // fontkit has a real bug subsetting certain variable fonts served
      // by Google Fonts (Syne/Unbounded/Fraunces and others all triggered
      // an "Index out of range" crash while encoding the reduced glyph
      // set) — and critically, that error is thrown from an internal
      // async queue outside the awaited promise chain, so it can't be
      // reliably caught with try/catch and silently hangs the whole PDF
      // export instead of just failing this one font. Embedding the full,
      // non-subset font program uses the entirely separate (and correct)
      // CustomFontEmbedder code path, trading some file size for
      // reliability.
      ensureFontkit(pdfDoc);
      const font = await pdfDoc.embedFont(bytes, { subset: false });
      embeddedCache.set(cacheKey, font);
      return font;
    } catch {
      // Malformed/unexpected font bytes — fall through to the standard
      // font below rather than failing the whole export.
    }
  }

  const standard = STANDARD_FALLBACK[family] ?? StandardFonts.Helvetica;
  const font = await pdfDoc.embedFont(standard);
  embeddedCache.set(cacheKey, font);
  return font;
}

export function resetFontCache(): void {
  embeddedCache.clear();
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
