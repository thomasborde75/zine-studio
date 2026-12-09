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
  }, 30000);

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
  }, 30000);

  it('fetches the real TTF source file from GitHub, picking the best weight/style match, instead of embedding Google Fonts WOFF2 directly', async () => {
    // Regression test for the "font doesn't actually render" bug: Google
    // Fonts' own CDN only ever serves WOFF2 to modern browsers (there's
    // no way to make fetch() request a raw TTF instead), and WOFF2 is a
    // *compressed container*, not a raw font program — embedding those
    // bytes directly (as this module used to do) produced a font program
    // real PDF readers can't parse, so viewers silently substituted a
    // generic font even though the export reported success. resolveFont
    // now fetches the genuine, uncompressed TTF source file Google
    // publishes for each font on GitHub instead, so no decompression step
    // (and its own real bundling/runtime problems — a WASM-based WOFF2
    // decoder was tried and rejected because it never resolved once
    // bundled for a real browser) is needed at all.
    resetFontCache();
    localStorage.clear();
    const realFetch = global.fetch;
    const fakeBoldTtf = new Uint8Array([0x00, 0x01, 0x00, 0x00, 0, 0, 0, 0]).buffer;
    const requestedUrls: string[] = [];
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.startsWith('/fonts/')) return new Response('', { status: 404 });
      if (url.includes('api.github.com') && url.includes('/ofl/unifrakturcook')) {
        return new Response(
          JSON.stringify([
            { name: 'UnifrakturCook-Bold.ttf', type: 'file', download_url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/unifrakturcook/UnifrakturCook-Bold.ttf' },
            { name: 'OFL.txt', type: 'file', download_url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/unifrakturcook/OFL.txt' },
          ]),
          { status: 200 },
        );
      }
      if (url.endsWith('UnifrakturCook-Bold.ttf')) {
        return new Response(fakeBoldTtf, { status: 200 });
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const pdfDoc = await PDFDocument.create();
      const embedSpy = vi.spyOn(pdfDoc, 'embedFont');
      // UnifrakturCook only ships a bold weight; requesting the default
      // 400 must still resolve to the one real file the repo has, rather
      // than giving up and falling back to a generic standard font.
      await resolveFont(pdfDoc, 'UnifrakturCook', 400, false);

      expect(requestedUrls.some((u) => u.includes('api.github.com') && u.includes('ofl/unifrakturcook'))).toBe(true);
      expect(embedSpy).toHaveBeenCalledWith(expect.anything(), { subset: true });
      const embeddedBytes = embedSpy.mock.calls[0][0] as ArrayBuffer;
      const view = new DataView(embeddedBytes);
      expect(view.getUint32(0, false)).toBe(0x00010000); // real TTF magic, not WOFF2
    } finally {
      global.fetch = realFetch;
      resetFontCache();
      localStorage.clear();
    }
  });

  it('falls back to the next license directory (apache/ufl) when a family is not found under ofl', async () => {
    resetFontCache();
    localStorage.clear();
    const realFetch = global.fetch;
    const fakeTtf = new Uint8Array([0x00, 0x01, 0x00, 0x00, 0, 0, 0, 0]).buffer;
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/fonts/')) return new Response('', { status: 404 });
      if (url.includes('api.github.com/repos/google/fonts/contents/ofl/')) {
        return new Response('Not Found', { status: 404 });
      }
      if (url.includes('api.github.com/repos/google/fonts/contents/apache/')) {
        return new Response(
          JSON.stringify([
            { name: 'Inter-Regular.ttf', type: 'file', download_url: 'https://raw.githubusercontent.com/google/fonts/main/apache/inter/Inter-Regular.ttf' },
          ]),
          { status: 200 },
        );
      }
      if (url.endsWith('Inter-Regular.ttf')) return new Response(fakeTtf, { status: 200 });
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const pdfDoc = await PDFDocument.create();
      const embedSpy = vi.spyOn(pdfDoc, 'embedFont');
      await resolveFont(pdfDoc, 'Inter', 400, false);
      expect(embedSpy).toHaveBeenCalledWith(expect.anything(), { subset: true });
    } finally {
      global.fetch = realFetch;
      resetFontCache();
      localStorage.clear();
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
