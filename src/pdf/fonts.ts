/**
 * Font resolution for PDF export.
 *
 * Zine Studio's UI fonts (Anton, Archivo Black, Syne, Bricolage Grotesque,
 * Unbounded, IBM Plex Mono, Space Mono, Special Elite, Instrument Serif,
 * Young Serif, Fraunces, Inter) are loaded from Google Fonts for on-screen
 * editing. For PDF export we attempt to embed the *real* font file so
 * printed typography matches the editor exactly.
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
};

let fontkitRegistered = false;
function ensureFontkit(pdfDoc: PDFDocument) {
  if (!fontkitRegistered) {
    pdfDoc.registerFontkit(fontkit);
    fontkitRegistered = true;
  }
}

const embeddedCache = new Map<string, PDFFont>();

async function tryFetchFontBytes(slug: string): Promise<ArrayBuffer | undefined> {
  try {
    const res = await fetch(`/fonts/${slug}.ttf`);
    if (!res.ok) return undefined;
    return await res.arrayBuffer();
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
      ensureFontkit(pdfDoc);
      const font = await pdfDoc.embedFont(bytes, { subset: true });
      embeddedCache.set(cacheKey, font);
      return font;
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
