/**
 * Editable layout presets.
 *
 * A preset is a function that generates a fresh set of page elements given
 * zero or more image asset ids to place. The resulting elements are plain
 * ZineElement objects dropped onto the page — after application they are
 * fully editable like any other element (move, resize, restyle, delete).
 */
import { A5_HEIGHT_MM, A5_WIDTH_MM, defaultEffects } from '../models/types';
import type { ImageElement, ShapeElement, TextElement, ZineElement } from '../models/types';
import { nanoid } from 'nanoid';

const W = A5_WIDTH_MM;
const H = A5_HEIGHT_MM;

function img(
  assetId: string | undefined,
  x: number,
  y: number,
  width: number,
  height: number,
  z: number,
): ImageElement {
  return {
    id: nanoid(),
    type: 'image',
    assetId: assetId ?? '',
    x,
    y,
    width,
    height,
    rotation: 0,
    zIndex: z,
    // FIT (contain) by default everywhere, including presets — never
    // stretch or auto-crop a photo without the user choosing to. Switch
    // an individual image to 'cover' from the properties panel for a
    // traditional full-bleed/cropped look.
    fitMode: 'contain',
    cropX: 0,
    cropY: 0,
    cropWidth: 1,
    cropHeight: 1,
    effects: defaultEffects(),
  };
}

function text(
  value: string,
  x: number,
  y: number,
  width: number,
  height: number,
  z: number,
  overrides: Partial<TextElement> = {},
): TextElement {
  return {
    id: nanoid(),
    type: 'text',
    text: value,
    x,
    y,
    width,
    height,
    rotation: 0,
    zIndex: z,
    fontFamily: 'Archivo Black',
    fontWeight: 400,
    fontSize: 24,
    letterSpacing: 0,
    lineHeight: 1.1,
    align: 'left',
    italic: false,
    uppercase: true,
    color: '#0c0c0c',
    ...overrides,
  };
}

function shape(
  shapeKind: ShapeElement['shapeKind'],
  x: number,
  y: number,
  width: number,
  height: number,
  z: number,
  overrides: Partial<ShapeElement> = {},
): ShapeElement {
  return {
    id: nanoid(),
    type: 'shape',
    shapeKind,
    x,
    y,
    width,
    height,
    rotation: 0,
    zIndex: z,
    fill: '#0c0c0c',
    stroke: 'transparent',
    strokeWidth: 0,
    ...overrides,
  };
}

export interface LayoutPreset {
  id: string;
  label: string;
  description: string;
  /** Number of images the preset expects (may be used with fewer). */
  imageSlots: number;
  build: (assetIds: string[]) => ZineElement[];
}

export const layoutPresets: LayoutPreset[] = [
  {
    id: 'full-image',
    label: 'Full image',
    description: 'A single photograph bleeding to the page edges.',
    imageSlots: 1,
    build: ([a]) => [img(a, 0, 0, W, H, 0)],
  },
  {
    id: 'two-horizontal',
    label: 'Two images, horizontal',
    description: 'Two photographs stacked top and bottom.',
    imageSlots: 2,
    build: ([a, b]) => [img(a, 0, 0, W, H / 2, 0), img(b, 0, H / 2, W, H / 2, 1)],
  },
  {
    id: 'two-vertical',
    label: 'Two images, vertical',
    description: 'Two photographs side by side.',
    imageSlots: 2,
    build: ([a, b]) => [img(a, 0, 0, W / 2, H, 0), img(b, W / 2, 0, W / 2, H, 1)],
  },
  {
    id: 'three-collage',
    label: 'Three-image collage',
    description: 'One large image with two smaller supporting shots.',
    imageSlots: 3,
    build: ([a, b, c]) => [
      img(a, 0, 0, W, H * 0.6, 0),
      img(b, 0, H * 0.6, W / 2, H * 0.4, 1),
      img(c, W / 2, H * 0.6, W / 2, H * 0.4, 2),
    ],
  },
  {
    id: 'four-grid',
    label: 'Four-image grid',
    description: 'An even 2x2 documentary grid.',
    imageSlots: 4,
    build: ([a, b, c, d]) => [
      img(a, 0, 0, W / 2, H / 2, 0),
      img(b, W / 2, 0, W / 2, H / 2, 1),
      img(c, 0, H / 2, W / 2, H / 2, 2),
      img(d, W / 2, H / 2, W / 2, H / 2, 3),
    ],
  },
  {
    id: 'asymmetric-editorial',
    label: 'Asymmetric editorial',
    description: 'Off-grid composition with a floating caption block.',
    imageSlots: 2,
    build: ([a, b]) => [
      img(a, -8, -6, W * 0.72, H * 0.78, 0),
      img(b, W * 0.5, H * 0.62, W * 0.58, H * 0.5, 1),
      text('NOTES\nFROM\nTHE EDGE', W * 0.04, H * 0.68, W * 0.4, H * 0.28, 2, {
        fontFamily: 'Anton',
        fontSize: 20,
      }),
    ],
  },
  {
    id: 'documentary',
    label: 'Documentary layout',
    description: 'Full-bleed photo with a caption strip, reportage style.',
    imageSlots: 1,
    build: ([a]) => [
      img(a, 0, 0, W, H * 0.82, 0),
      shape('rect', 0, H * 0.82, W, H * 0.18, 1, { fill: '#0c0c0c' }),
      text('FIG. 01 — UNTITLED, 2024', 6, H * 0.84, W - 12, H * 0.12, 2, {
        fontFamily: 'IBM Plex Mono',
        fontSize: 8,
        color: '#f2f0e9',
        uppercase: true,
        letterSpacing: 1,
      }),
    ],
  },
  {
    id: 'experimental',
    label: 'Experimental layout',
    description: 'Overlapping, rotated fragments for a DIY cut-and-paste feel.',
    imageSlots: 3,
    build: ([a, b, c]) => [
      { ...img(a, -10, 10, W * 0.75, H * 0.5, 0), rotation: -6 },
      { ...img(b, W * 0.35, H * 0.3, W * 0.6, H * 0.45, 1), rotation: 4 },
      { ...img(c, 4, H * 0.62, W * 0.5, H * 0.34, 2), rotation: -2 },
      shape('line', 0, H * 0.58, W, 0, 3, {
        stroke: '#ff3366',
        strokeWidth: 1.2,
        points: [0, 0, W, 0],
      }),
    ],
  },
  {
    id: 'typography-led',
    label: 'Typography-led',
    description: 'A bold headline treatment with a single supporting image.',
    imageSlots: 1,
    build: ([a]) => [
      text('ZINE\nSTUDIO', 6, 10, W - 12, H * 0.42, 1, {
        fontFamily: 'Unbounded',
        fontSize: 34,
        fontWeight: 800,
      }),
      img(a, 6, H * 0.48, W - 12, H * 0.46, 0),
    ],
  },
];

export function getPresetById(id: string): LayoutPreset | undefined {
  return layoutPresets.find((p) => p.id === id);
}
