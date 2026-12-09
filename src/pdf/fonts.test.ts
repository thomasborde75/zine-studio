import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { resolveFont, resetFontCache } from './fonts';
import { ALL_FONT_FAMILIES } from '../constants/fonts';

describe('resolveFont', () => {
  it('falls back to a built-in standard font when no bundled font file is available', async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await resolveFont(pdfDoc, 'Anton');
    expect(font).toBeDefined();
    // A usable font exposes width measurement, proving it was embedded.
    expect(font.widthOfTextAtSize('TEST', 12)).toBeGreaterThan(0);
  });

  it('resolves every font family in the library (all categories) without throwing', async () => {
    const pdfDoc = await PDFDocument.create();
    for (const family of ALL_FONT_FAMILIES) {
      await expect(resolveFont(pdfDoc, family)).resolves.toBeDefined();
    }
  });

  it('resolves every underground/punk/experimental font added for the expanded library', async () => {
    const pdfDoc = await PDFDocument.create();
    const newFamilies = [
      'Bungee',
      'UnifrakturCook',
      'Permanent Marker',
      'VT323',
      'Rubik Glitch',
      'Rubik Wet Paint',
      'Monoton',
    ];
    for (const family of newFamilies) {
      const font = await resolveFont(pdfDoc, family);
      expect(font.widthOfTextAtSize('ZINE', 12)).toBeGreaterThan(0);
    }
  });

  describe('SPA fallback resilience', () => {
    const realFetch = global.fetch;

    afterEach(() => {
      global.fetch = realFetch;
      resetFontCache();
    });

    it('does not crash the whole export when a static host serves index.html (200 OK) instead of a 404 for a missing font file', async () => {
      // Reproduces a real bug: Vite's dev server *and* this app's own
      // production SPA rewrite (render.yaml) respond 200 with index.html's
      // HTML for any unmatched path, including a missing /fonts/*.ttf —
      // resolveFont must detect this isn't actually a font and fall back
      // instead of letting pdf-lib throw "Unknown font format" and abort
      // the entire PDF generation.
      global.fetch = vi.fn(async () =>
        new Response('<!doctype html><html><body>Zine Studio</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
      ) as unknown as typeof fetch;

      const pdfDoc = await PDFDocument.create();
      const font = await resolveFont(pdfDoc, 'IBM Plex Mono');
      expect(font.widthOfTextAtSize('TEST', 12)).toBeGreaterThan(0);
    });

    it('falls back gracefully if a 200 response has a font-ish content-type but garbage bytes', async () => {
      global.fetch = vi.fn(async () =>
        new Response(new TextEncoder().encode('not a real font file'), {
          status: 200,
          headers: { 'content-type': 'font/ttf' },
        }),
      ) as unknown as typeof fetch;

      const pdfDoc = await PDFDocument.create();
      const font = await resolveFont(pdfDoc, 'Bungee');
      expect(font.widthOfTextAtSize('TEST', 12)).toBeGreaterThan(0);
    });
  });
});
