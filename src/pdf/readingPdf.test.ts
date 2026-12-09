import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { generateReadingPdf } from './readingPdf';
import { A5_HEIGHT_MM, A5_WIDTH_MM, createEmptyProject } from '../models/types';
import { mmToPt } from './geometry';
import { nanoid } from 'nanoid';

describe('generateReadingPdf', () => {
  it('produces one PDF page per zine page, in reading order', async () => {
    const project = createEmptyProject('Reading test', 8);
    const bytes = await generateReadingPdf(project, () => undefined);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(8);
  });

  it('every page matches exact A5 dimensions in points', async () => {
    const project = createEmptyProject('Dimensions test', 12);
    const bytes = await generateReadingPdf(project, () => undefined);
    const pdf = await PDFDocument.load(bytes);
    const expectedWidth = mmToPt(A5_WIDTH_MM);
    const expectedHeight = mmToPt(A5_HEIGHT_MM);
    for (const page of pdf.getPages()) {
      const { width, height } = page.getSize();
      expect(width).toBeCloseTo(expectedWidth, 1);
      expect(height).toBeCloseTo(expectedHeight, 1);
    }
  });

  it('renders text and shape elements without throwing', async () => {
    const project = createEmptyProject('Content test', 8);
    project.pages[0].elements.push({
      id: nanoid(),
      type: 'text',
      text: 'HELLO ZINE',
      x: 10,
      y: 10,
      width: 100,
      height: 20,
      rotation: 0,
      zIndex: 0,
      fontFamily: 'Inter',
      fontWeight: 400,
      fontSize: 18,
      letterSpacing: 0,
      lineHeight: 1.2,
      align: 'left',
      italic: false,
      uppercase: true,
      color: '#000000',
    });
    project.pages[0].elements.push({
      id: nanoid(),
      type: 'shape',
      shapeKind: 'rect',
      x: 20,
      y: 40,
      width: 40,
      height: 40,
      rotation: 0,
      zIndex: 1,
      fill: '#ff3366',
      stroke: 'transparent',
      strokeWidth: 0,
    });

    const bytes = await generateReadingPdf(project, () => undefined);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(8);
  });

  it('exports successfully with the whole-page zine grain overlay enabled', async () => {
    const project = createEmptyProject('Grain test', 8);
    project.pages[0].background.grain = true;
    project.pages[0].background.grainIntensity = 60;

    const bytes = await generateReadingPdf(project, () => undefined);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(8);
  });
});
