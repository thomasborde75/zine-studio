/**
 * Reading PDF export engine — A5 pages in normal reading order, suitable
 * for on-screen viewing or single-page home printing.
 */
import { PDFDocument } from 'pdf-lib';
import { A5_HEIGHT_MM, A5_WIDTH_MM, type ZineProject } from '../models/types';
import { mmToPt } from './geometry';
import { drawZinePageIntoRegion, type ImageProvider } from './renderPageContent';

export async function generateReadingPdf(
  project: ZineProject,
  imageProvider: ImageProvider,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(project.name);
  pdfDoc.setProducer('Zine Studio');

  const widthPt = mmToPt(A5_WIDTH_MM);
  const heightPt = mmToPt(A5_HEIGHT_MM);

  for (const page of project.pages) {
    const pdfPage = pdfDoc.addPage([widthPt, heightPt]);
    await drawZinePageIntoRegion(
      pdfDoc,
      pdfPage,
      page,
      A5_HEIGHT_MM,
      { x: 0, y: 0 },
      0,
      imageProvider,
    );
  }

  return pdfDoc.save();
}
