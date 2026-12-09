/**
 * Print PDF export engine — imposes the booklet onto A4 (or A3) landscape
 * sheets for double-sided saddle-stitch printing, using the imposition
 * algorithm in `imposition.ts`. Reading order is intentionally NOT the
 * same as print order: pages are reordered and paired per sheet so that,
 * once printed duplex, folded at the spine and stapled, pages read
 * correctly from front to back.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  A5_HEIGHT_MM,
  A5_WIDTH_MM,
  type PrintSettings,
  type ZineProject,
} from '../models/types';
import { mmToPt } from './geometry';
import { computeImposition, validatePageCount } from './imposition';
import { drawZinePageIntoRegion, type ImageProvider } from './renderPageContent';
import { collectProjectFontSpecs, preloadFontsFor } from './fonts';

const SHEET_SIZES_MM: Record<PrintSettings['paperSize'], { width: number; height: number }> = {
  // A4 landscape fits two A5 pages edge to edge with ~1mm to spare — no
  // room for true full bleed. A3 landscape gives generous bleed margin.
  A4: { width: 297, height: 210 },
  A3: { width: 420, height: 297 },
};

function drawCropMarks(
  pdfPage: import('pdf-lib').PDFPage,
  sheetHeightMm: number,
  slotOriginsMm: { x: number; y: number }[],
) {
  const markLenMm = 4;
  const markOffsetMm = 2;
  const color = rgb(0, 0, 0);
  for (const origin of slotOriginsMm) {
    const corners = [
      { x: origin.x, y: origin.y },
      { x: origin.x + A5_WIDTH_MM, y: origin.y },
      { x: origin.x, y: origin.y + A5_HEIGHT_MM },
      { x: origin.x + A5_WIDTH_MM, y: origin.y + A5_HEIGHT_MM },
    ];
    for (const corner of corners) {
      const xPt = mmToPt(corner.x);
      const yPt = mmToPt(sheetHeightMm - corner.y);
      // Horizontal tick
      pdfPage.drawLine({
        start: { x: xPt - mmToPt(markOffsetMm), y: yPt },
        end: { x: xPt - mmToPt(markOffsetMm + markLenMm), y: yPt },
        thickness: 0.3,
        color,
      });
      // Vertical tick
      pdfPage.drawLine({
        start: { x: xPt, y: yPt + mmToPt(markOffsetMm) },
        end: { x: xPt, y: yPt + mmToPt(markOffsetMm + markLenMm) },
        thickness: 0.3,
        color,
      });
    }
  }
}

export interface PrintPdfResult {
  pdfBytes: Uint8Array;
  sheetCount: number;
}

export async function generatePrintPdf(
  project: ZineProject,
  imageProvider: ImageProvider,
  overrideSettings?: Partial<PrintSettings>,
  onProgress?: (doneCount: number, totalCount: number) => void,
): Promise<PrintPdfResult> {
  const settings: PrintSettings = { ...project.settings.print, ...overrideSettings };
  const pageCount = project.pages.length;
  validatePageCount(pageCount);

  const sheets = computeImposition(pageCount, { duplexMode: settings.duplexMode });
  const sheetSize = SHEET_SIZES_MM[settings.paperSize];
  const widthPt = mmToPt(sheetSize.width);
  const heightPt = mmToPt(sheetSize.height);

  const offsetXmm = (sheetSize.width - 2 * A5_WIDTH_MM) / 2;
  const offsetYmm = (sheetSize.height - A5_HEIGHT_MM) / 2;
  const leftSlot = { x: offsetXmm, y: offsetYmm };
  const rightSlot = { x: offsetXmm + A5_WIDTH_MM, y: offsetYmm };

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${project.name} — Print imposition`);
  pdfDoc.setProducer('Zine Studio');

  // Resolve every distinct font used across the whole project up front, in
  // parallel (see readingPdf.ts for the same optimization/rationale).
  await preloadFontsFor(pdfDoc, collectProjectFontSpecs(project));

  const totalSides = sheets.length * 2;
  let sideIndex = 0;
  for (const sheet of sheets) {
    for (const side of [sheet.front, sheet.back] as const) {
      const pdfPage = pdfDoc.addPage([widthPt, heightPt]);

      const leftPage = project.pages[side.left.pageNumber - 1];
      const rightPage = project.pages[side.right.pageNumber - 1];

      if (leftPage) {
        await drawZinePageIntoRegion(
          pdfDoc,
          pdfPage,
          leftPage,
          sheetSize.height,
          leftSlot,
          side.left.rotation,
          imageProvider,
        );
      }
      if (rightPage) {
        await drawZinePageIntoRegion(
          pdfDoc,
          pdfPage,
          rightPage,
          sheetSize.height,
          rightSlot,
          side.right.rotation,
          imageProvider,
        );
      }

      if (settings.cropMarks) {
        drawCropMarks(pdfPage, sheetSize.height, [leftSlot, rightSlot]);
      }
      sideIndex += 1;
      onProgress?.(sideIndex, totalSides);
    }
  }

  await addInstructionsPage(pdfDoc, project, settings, sheets.length);

  return { pdfBytes: await pdfDoc.save(), sheetCount: sheets.length };
}

async function addInstructionsPage(
  pdfDoc: PDFDocument,
  project: ZineProject,
  settings: PrintSettings,
  sheetCount: number,
) {
  const font = await pdfDoc.embedFont(StandardFonts.Courier);
  const bold = await pdfDoc.embedFont(StandardFonts.CourierBold);
  const page = pdfDoc.addPage([mmToPt(210), mmToPt(297)]); // A4 portrait instructions sheet
  const lines = [
    `${project.name} — print instructions`,
    '',
    `Pages: ${project.pages.length}  |  Sheets: ${sheetCount}  |  Paper: ${settings.paperSize} landscape`,
    `Duplex setting: ${settings.duplexMode === 'short-edge' ? 'Flip on SHORT edge (booklet)' : 'Flip on LONG edge'}`,
    `Margin: ${settings.marginMm}mm  |  Crop marks: ${settings.cropMarks ? 'on' : 'off'}`,
    '',
    '1. Print this document double-sided, selecting the duplex setting above',
    '   in your printer driver (do not let the driver auto-detect).',
    '2. Print at 100% scale / "Actual size" — do not let the printer "fit to page".',
    '3. Stack the printed sheets in order, sheet 1 on top.',
    '4. Fold the whole stack in half at the vertical centre line.',
    '5. Staple along the folded spine (saddle stitch), 2-3 staples.',
    '6. Trim the open edges flush if your printer/paper leaves excess margin.',
    '',
    note(settings),
  ];

  let y = mmToPt(270);
  page.drawText(lines[0], { x: mmToPt(20), y, size: 16, font: bold, color: rgb(0, 0, 0) });
  y -= mmToPt(14);
  for (const line of lines.slice(1)) {
    page.drawText(line, { x: mmToPt(20), y, size: 10, font, color: rgb(0, 0, 0) });
    y -= mmToPt(7);
  }
}

function note(settings: PrintSettings): string {
  if (settings.paperSize === 'A4') {
    return 'Note: A4 fits two A5 pages with ~1mm to spare — no room for true full bleed.\nSwitch to A3 paper for a bleed-safe print workflow.';
  }
  return 'A3 paper selected: extra margin is available for a bleed-safe workflow.';
}
