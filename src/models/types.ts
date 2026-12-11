/**
 * Core data models for Zine Studio.
 *
 * A project is a saddle-stitched A5 booklet made of pages. Each page holds
 * freely positioned elements (images, text, shapes). Units for page/element
 * geometry are millimetres unless otherwise noted, matching real print
 * dimensions (A5 = 148 x 210mm).
 */

export type ElementType = 'image' | 'text' | 'shape';

/** Mirrors CSS object-fit: see src/utils/imageFit.ts for the placement logic. */
export type ImageFitMode = 'contain' | 'cover';

export interface EffectSettings {
  grayscale: boolean;
  contrast: number; // -100..100, 0 = none
  grain: number; // 0..100, intensity of grain overlay
  photocopy: boolean;
  halftone: boolean;
  paperTexture: boolean;
  borderWidth: number; // mm, 0 = none
  borderColor: string;
  irregularFrame: boolean;
}

export const defaultEffects = (): EffectSettings => ({
  grayscale: false,
  contrast: 0,
  grain: 0,
  photocopy: false,
  halftone: false,
  paperTexture: false,
  borderWidth: 0,
  borderColor: '#0c0c0c',
  irregularFrame: false,
});

export interface BaseElement {
  id: string;
  type: ElementType;
  x: number; // mm, relative to page top-left
  y: number; // mm
  width: number; // mm
  height: number; // mm
  rotation: number; // degrees
  zIndex: number;
  locked?: boolean;
  name?: string;
  opacity?: number; // 0..1, defaults to 1 (see normalizeProject)
}

export interface ImageElement extends BaseElement {
  type: 'image';
  assetId: string;
  /**
   * How the photo fills its frame — mirrors CSS object-fit. 'contain'
   * (the default) always shows the whole photo at its original aspect
   * ratio, letterboxed if needed; 'cover' fills the frame edge-to-edge by
   * cropping (never stretching). See src/utils/imageFit.ts.
   */
  fitMode: ImageFitMode;
  cropX: number; // 0..1, normalized crop rect within the source image (used in 'cover' mode)
  cropY: number;
  cropWidth: number; // 0..1
  cropHeight: number; // 0..1
  effects: EffectSettings;
}

export type TextAlign = 'left' | 'center' | 'right' | 'justify';

export interface TextElement extends BaseElement {
  type: 'text';
  text: string;
  fontFamily: string;
  fontWeight: number;
  fontSize: number; // pt
  letterSpacing: number; // px per 1000 units, applied as Konva letterSpacing
  lineHeight: number; // multiplier
  align: TextAlign;
  italic: boolean;
  uppercase: boolean;
  color: string;
  /** Solid chip behind the text block; 'transparent' = none (default). */
  backgroundColor?: string;
  /** Faux-stroke outline drawn around each glyph; 0 width = none. */
  outlineColor?: string;
  outlineWidth?: number; // mm, 0 = none
  /** Drop-shadow / overprint effect behind the text. */
  shadowColor?: string;
  shadowBlur?: number; // px-ish blur radius, 0 = hard-edged
  shadowOffsetX?: number; // mm
  shadowOffsetY?: number; // mm
}

export type ShapeKind = 'rect' | 'roundRect' | 'ellipse' | 'line' | 'arrow' | 'polygon';

export interface ShapeElement extends BaseElement {
  type: 'shape';
  shapeKind: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
  points?: number[]; // for 'line' and 'arrow'
  cornerRadius?: number; // mm, for 'roundRect'
  polygonSides?: number; // 3..12, for 'polygon' (default 5)
}

export type ZineElement = ImageElement | TextElement | ShapeElement;

export interface PageBackground {
  color: string;
  paperTexture: boolean;
  /** Whole-page "zine" grain overlay — gritty photocopy/film-grain look
   * applied across the entire spread (background, photos and text alike),
   * independent of the per-image grain effect in EffectSettings. */
  grain: boolean;
  grainIntensity: number; // 0..100
}

export interface Page {
  id: string;
  elements: ZineElement[];
  background: PageBackground;
}

export type DuplexMode = 'long-edge' | 'short-edge';

export interface PrintSettings {
  marginMm: number;
  cropMarks: boolean;
  duplexMode: DuplexMode;
  paperSize: 'A4' | 'A3';
}

export interface ProjectSettings {
  print: PrintSettings;
  /** When false (default), elements are clipped to their own page's
   * bounds and an overflow warning is shown if one is dragged/resized
   * past the edge — see PageCanvas. Toggle on to intentionally compose
   * bleeding/overflowing layouts across a spread. */
  allowOverflow: boolean;
}

export interface ZineProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  pages: Page[];
  settings: ProjectSettings;
}

export interface ImageAsset {
  id: string;
  name: string;
  mimeType: string;
  width: number;
  height: number;
  createdAt: number;
  lastUsedAt: number;
}

// A5 portrait, in millimetres.
export const A5_WIDTH_MM = 148;
export const A5_HEIGHT_MM = 210;

export const MIN_PAGES = 8;
export const MAX_PAGES = 48;

export const defaultPrintSettings = (): PrintSettings => ({
  marginMm: 10,
  cropMarks: false,
  duplexMode: 'short-edge',
  paperSize: 'A4',
});

export function createEmptyPage(): Page {
  return {
    id: crypto.randomUUID(),
    elements: [],
    background: { color: '#f2f0e9', paperTexture: false, grain: false, grainIntensity: 40 },
  };
}

export function createEmptyProject(name = 'Untitled Zine', pageCount = 8): ZineProject {
  const now = Date.now();
  const pages: Page[] = Array.from({ length: pageCount }, () => createEmptyPage());
  return {
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    pages,
    settings: { print: defaultPrintSettings(), allowOverflow: false },
  };
}

/**
 * Backfills fields added to the data model after a project may already
 * have been saved (e.g. the whole-page "zine grain" effect), so older
 * projects loaded from IndexedDB or an imported `.zinezip` never end up
 * with `undefined` values feeding into rendering/export math.
 */
export function normalizeProject(project: ZineProject): ZineProject {
  return {
    ...project,
    pages: project.pages.map((page) => ({
      ...page,
      background: {
        color: page.background?.color ?? '#f2f0e9',
        paperTexture: page.background?.paperTexture ?? false,
        grain: page.background?.grain ?? false,
        grainIntensity: page.background?.grainIntensity ?? 40,
      },
      elements: page.elements.map((el) => {
        const base = { ...el, opacity: el.opacity ?? 1 };
        if (base.type === 'image') return { ...base, fitMode: base.fitMode ?? 'contain' };
        if (base.type === 'shape') {
          return {
            ...base,
            cornerRadius: base.cornerRadius ?? 0,
            polygonSides: base.polygonSides ?? 5,
          };
        }
        if (base.type === 'text') {
          return {
            ...base,
            backgroundColor: base.backgroundColor ?? 'transparent',
            outlineColor: base.outlineColor ?? '#0c0c0c',
            outlineWidth: base.outlineWidth ?? 0,
            shadowColor: base.shadowColor ?? 'transparent',
            shadowBlur: base.shadowBlur ?? 0,
            shadowOffsetX: base.shadowOffsetX ?? 0,
            shadowOffsetY: base.shadowOffsetY ?? 0,
          };
        }
        return base;
      }),
    })),
    settings: {
      print: { ...defaultPrintSettings(), ...project.settings?.print },
      allowOverflow: project.settings?.allowOverflow ?? false,
    },
  };
}
