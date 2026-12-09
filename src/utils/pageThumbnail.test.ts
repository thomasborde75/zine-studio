import { describe, expect, it, vi, afterEach } from 'vitest';
import { renderPageThumbnailDataUrl } from './pageThumbnail';
import { createEmptyPage } from '../models/types';

function stubCanvas(dataUrl = 'data:image/png;base64,fake') {
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    filter: 'none',
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    ellipse: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
  };
  const realCreateElement = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    if (tag !== 'canvas') return realCreateElement(tag);
    const canvas = realCreateElement('canvas') as HTMLCanvasElement;
    vi.spyOn(canvas, 'getContext').mockReturnValue(fakeCtx as unknown as CanvasRenderingContext2D);
    vi.spyOn(canvas, 'toDataURL').mockReturnValue(dataUrl);
    return canvas;
  });
  return fakeCtx;
}

describe('renderPageThumbnailDataUrl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns a data URL for an empty page', () => {
    stubCanvas();
    const page = createEmptyPage();
    const result = renderPageThumbnailDataUrl(page, () => undefined, 96);
    expect(result).toBe('data:image/png;base64,fake');
  });

  it('draws each element type without throwing', () => {
    const ctx = stubCanvas();
    const page = createEmptyPage();
    page.elements.push(
      {
        id: 'img-1',
        type: 'image',
        assetId: 'asset-1',
        x: 0,
        y: 0,
        width: 50,
        height: 50,
        rotation: 0,
        zIndex: 0,
        fitMode: 'contain',
        cropX: 0,
        cropY: 0,
        cropWidth: 1,
        cropHeight: 1,
        effects: {
          grayscale: false,
          contrast: 0,
          grain: 0,
          photocopy: false,
          halftone: false,
          paperTexture: false,
          borderWidth: 0,
          borderColor: '#000',
          irregularFrame: false,
        },
      },
      {
        id: 'text-1',
        type: 'text',
        text: 'Hello\nZine',
        x: 10,
        y: 10,
        width: 60,
        height: 20,
        rotation: 10,
        zIndex: 1,
        fontFamily: 'Inter',
        fontWeight: 400,
        fontSize: 16,
        letterSpacing: 0,
        lineHeight: 1.2,
        align: 'left',
        italic: false,
        uppercase: false,
        color: '#0c0c0c',
      },
      {
        id: 'shape-1',
        type: 'shape',
        shapeKind: 'ellipse',
        x: 5,
        y: 5,
        width: 20,
        height: 20,
        rotation: 0,
        zIndex: 2,
        fill: '#ff3366',
        stroke: 'transparent',
        strokeWidth: 0,
      },
    );

    const fakeImage = { naturalWidth: 800, naturalHeight: 600 } as HTMLImageElement;
    const result = renderPageThumbnailDataUrl(page, (id) => (id === 'asset-1' ? fakeImage : undefined), 96);

    expect(result).toBeDefined();
    expect(ctx.drawImage).toHaveBeenCalled();
    expect(ctx.fillText).toHaveBeenCalled();
    expect(ctx.fill).toHaveBeenCalled();
  });

  it('falls back to a placeholder fill when the image is not yet decoded', () => {
    const ctx = stubCanvas();
    const page = createEmptyPage();
    page.elements.push({
      id: 'img-missing',
      type: 'image',
      assetId: 'missing-asset',
      x: 0,
      y: 0,
      width: 50,
      height: 50,
      rotation: 0,
      zIndex: 0,
      fitMode: 'contain',
      cropX: 0,
      cropY: 0,
      cropWidth: 1,
      cropHeight: 1,
      effects: {
        grayscale: false,
        contrast: 0,
        grain: 0,
        photocopy: false,
        halftone: false,
        paperTexture: false,
        borderWidth: 0,
        borderColor: '#000',
        irregularFrame: false,
      },
    });

    renderPageThumbnailDataUrl(page, () => undefined, 96);
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });
});
