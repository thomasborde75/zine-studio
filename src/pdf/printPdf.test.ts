import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { generatePrintPdf } from './printPdf';
import { createEmptyProject } from '../models/types';
import { mmToPt } from './geometry';

describe('generatePrintPdf', () => {
  it('produces N/2 content sheets (front+back pages) plus one instructions page', async () => {
    const project = createEmptyProject('Print test', 16);
    const { pdfBytes, sheetCount } = await generatePrintPdf(project, () => undefined);
    expect(sheetCount).toBe(4); // 16 / 4

    const pdf = await PDFDocument.load(pdfBytes);
    // 4 sheets * 2 sides (front/back) + 1 instructions page.
    expect(pdf.getPageCount()).toBe(4 * 2 + 1);
  });

  it('every imposed sheet is A4 landscape sized', async () => {
    const project = createEmptyProject('A4 test', 8);
    const { pdfBytes } = await generatePrintPdf(project, () => undefined, {
      paperSize: 'A4',
      marginMm: 10,
      cropMarks: false,
      duplexMode: 'short-edge',
    });
    const pdf = await PDFDocument.load(pdfBytes);
    const sheetPages = pdf.getPages().slice(0, -1); // exclude instructions page
    const expectedW = mmToPt(297);
    const expectedH = mmToPt(210);
    for (const page of sheetPages) {
      const { width, height } = page.getSize();
      expect(width).toBeCloseTo(expectedW, 1);
      expect(height).toBeCloseTo(expectedH, 1);
    }
  });

  it('supports the A3 paper option with larger sheets', async () => {
    const project = createEmptyProject('A3 test', 8);
    const { pdfBytes } = await generatePrintPdf(project, () => undefined, { paperSize: 'A3' });
    const pdf = await PDFDocument.load(pdfBytes);
    const { width, height } = pdf.getPages()[0].getSize();
    expect(width).toBeCloseTo(mmToPt(420), 1);
    expect(height).toBeCloseTo(mmToPt(297), 1);
  });

  it('rejects page counts that are not multiples of 4', async () => {
    const project = createEmptyProject('Invalid', 8);
    project.pages.pop(); // now 7 pages, invalid
    await expect(generatePrintPdf(project, () => undefined)).rejects.toThrow();
  });

  for (const n of [8, 12, 16, 24, 48]) {
    it(`computes the correct sheet count for a ${n}-page booklet`, async () => {
      const project = createEmptyProject(`N${n}`, n);
      const { sheetCount } = await generatePrintPdf(project, () => undefined);
      expect(sheetCount).toBe(n / 4);
    });
  }
});
