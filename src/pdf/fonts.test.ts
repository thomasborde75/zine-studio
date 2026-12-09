import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { resolveFont } from './fonts';

describe('resolveFont', () => {
  it('falls back to a built-in standard font when no bundled font file is available', async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await resolveFont(pdfDoc, 'Anton');
    expect(font).toBeDefined();
    // A usable font exposes width measurement, proving it was embedded.
    expect(font.widthOfTextAtSize('TEST', 12)).toBeGreaterThan(0);
  });

  it('resolves every font family referenced in the spec without throwing', async () => {
    const pdfDoc = await PDFDocument.create();
    const families = [
      'Anton',
      'Archivo Black',
      'Syne',
      'Bricolage Grotesque',
      'Unbounded',
      'IBM Plex Mono',
      'Space Mono',
      'Special Elite',
      'Instrument Serif',
      'Young Serif',
      'Fraunces',
      'Inter',
    ];
    for (const family of families) {
      await expect(resolveFont(pdfDoc, family)).resolves.toBeDefined();
    }
  });
});
