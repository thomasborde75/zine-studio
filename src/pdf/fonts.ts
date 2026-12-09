/**
 * Font resolution for PDF export.
 *
 * Zine Studio's UI fonts — organized by editorial category in
 * src/constants/fonts.ts (Punk/Underground, Fanzine/DIY, Brutalist/
 * Geometric, Experimental/Glitch, Monospace/Typewriter, Experimental
 * Serif, Alternative Editorial) — are loaded from Google Fonts for
 * on-screen editing. For PDF export we attempt to embed the *real* font
 * file so printed typography matches the editor exactly.
 *
 * Font files are looked up at `/fonts/<slug>.ttf` (see public/fonts). If a
 * project is built without bundling the actual font binaries (for
 * licensing reasons, Google Fonts' OFL fonts can be redistributed — see
 * README "Fonts & licensing"), export gracefully falls back to the closest
 * built-in PDF standard font so export never fails.
 */
import { PDFDocument, PDFFont, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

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
 * Checks for a valid TTF/OTF binary signature (magic bytes) at the start
 * of the buffer. This matters because SPA static hosts — including this
 * app's own dev server and its production rewrite rule (see render.yaml)
 * — respond to *any* unmatched path with a 200 OK `index.html` rather
 * than a 404, so a missing `/fonts/<slug>.ttf` file would otherwise look
 * like a "successful" fetch of a few KB of HTML, which is not a font.
 */
function looksLikeFontBinary(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 4) return false;
  const view = new DataView(bytes);
  const tag = view.getUint32(0, false);
  // 0x00010000 = TrueType, 'OTTO' = OpenType/CFF, 'true'/'ttcf' = other TT variants.
  return (
    tag === 0x00010000 ||
    tag === 0x4f54544f /* OTTO */ ||
    tag === 0x74727565 /* true */ ||
    tag === 0x74746366 /* ttcf */
  );
}

async function tryFetchFontBytes(slug: string): Promise<ArrayBuffer | undefined> {
  try {
    const res = await fetch(`/fonts/${slug}.ttf`);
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
 * Resolves a usable embedded PDFFont for the given family, embedding the
 * real font file when available under /fonts, otherwise falling back to a
 * close built-in standard font.
 */
export async function resolveFont(pdfDoc: PDFDocument, family: string): Promise<PDFFont> {
  const cacheKey = family;
  const cached = embeddedCache.get(cacheKey);
  if (cached) return cached;

  const slug = SLUG_MAP[family];
  if (slug) {
    const bytes = await tryFetchFontBytes(slug);
    if (bytes) {
      try {
        ensureFontkit(pdfDoc);
        const font = await pdfDoc.embedFont(bytes, { subset: true });
        embeddedCache.set(cacheKey, font);
        return font;
      } catch {
        // Malformed/unexpected font bytes — fall through to the standard
        // font below rather than failing the whole export.
      }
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
