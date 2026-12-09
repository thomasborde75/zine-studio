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

  it('embeds the real font for single-static-weight families even when requested at an unsupported default weight', async () => {
    // Regression test: UnifrakturCook only ships a 700 (bold) static
    // weight. Requesting it at the default 400 makes Google's CSS2 API
    // respond with an HTTP error for that specific weight (and, since
    // CORS headers are only sent on successful responses, the browser
    // reports it to fetch() as an opaque network failure) — resolveFont
    // must retry with the family's known-good default axis (wght@700,
    // matching index.html's own <link> tag) instead of silently falling
    // back to the generic Times-Bold standard font.
    resetFontCache();
    const realFetch = global.fetch;
    const fakeFontBytes = new Uint8Array([0x00, 0x01, 0x00, 0x00, 0, 0, 0, 0]).buffer; // valid TTF magic
    const calledUrls: string[] = [];
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('/fonts/')) {
        return new Response('', { status: 404 });
      }
      if (url.includes('css2') && url.includes('wght@400')) {
        // Simulate Google's real behaviour: the specific (wrong) weight
        // isn't available, surfaced to fetch() as a thrown network error
        // because the error response lacks CORS headers.
        throw new TypeError('Failed to fetch');
      }
      if (url.includes('css2') && url.includes('wght@700')) {
        // The family's known-good default axis succeeds.
        return new Response(
          "/* latin */\n@font-face {\n  font-family: 'UnifrakturCook';\n  src: url(https://fonts.gstatic.com/s/unifrakturcook/fake.ttf) format('truetype');\n}",
          { status: 200, headers: { 'content-type': 'text/css' } },
        );
      }
      if (url.startsWith('https://fonts.gstatic.com/')) {
        return new Response(fakeFontBytes, { status: 200 });
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const pdfDoc = await PDFDocument.create();
      const embedSpy = vi.spyOn(pdfDoc, 'embedFont');
      await resolveFont(pdfDoc, 'UnifrakturCook', 400, false);

      // The known-good fallback axis must have been attempted...
      expect(calledUrls.some((u) => u.includes('css2') && u.includes('wght@700'))).toBe(true);
      // ...and the actual (fake) font bytes must have been embedded, not
      // a StandardFonts fallback (which is embedded by name, not bytes).
      expect(embedSpy).toHaveBeenCalledWith(expect.anything(), { subset: false });
    } finally {
      global.fetch = realFetch;
      resetFontCache();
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
