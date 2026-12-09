/**
 * Reading PDF export engine — A5 pages in normal reading order, suitable
 * for on-screen viewing or single-page home printing.
 */
import { PDFDocument } from 'pdf-lib';
import { A5_HEIGHT_MM, A5_WIDTH_MM, type ZineProject } from '../models/types';
import { mmToPt } from './geometry';
import { drawZinePageIntoRegion, type ImageProvider } from './renderPageContent';
import { collectProjectFontSpecs, preloadFontsFor } from './fonts';

export async function generateReadingPdf(
  project: ZineProject,
  imageProvider: ImageProvider,
  onProgress?: (doneCount: number, totalCount: number) => void,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(project.name);
  pdfDoc.setProducer('Zine Studio');

  // Resolve every distinct font used across the whole project up front,
  // in parallel, instead of one network round-trip at a time as each text
  // element is encountered while rendering pages sequentially below.
  await preloadFontsFor(pdfDoc, collectProjectFontSpecs(project));

  const widthPt = mmToPt(A5_WIDTH_MM);
  const heightPt = mmToPt(A5_HEIGHT_MM);
  const total = project.pages.length;

  for (let i = 0; i < project.pages.length; i++) {
    const page = project.pages[i];
    const pdfPage = pdfDoc.addPage([widthPt, heightPt]);
    await drawZinePageIntoRegion(
      pdfDoc,
      pdfPage,
      page,
      A5_HEIGHT_MM,
      { x: 0, y: 0 },
      0,
      imageProvider,
      // The reading PDF is for on-screen viewing / casual home printing,
      // not the saddle-stitch print workflow — 220dpi is still sharp at
      // A5 size while meaningfully cutting pixel count (and therefore
      // encode time + file size) versus full print-grade 300dpi.
      { imageDpi: 220 },
    );
    onProgress?.(i + 1, total);
  }

  return pdfDoc.save();
}
