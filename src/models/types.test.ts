import { describe, expect, it } from 'vitest';
import {
  A5_HEIGHT_MM,
  A5_WIDTH_MM,
  MAX_PAGES,
  MIN_PAGES,
  createEmptyPage,
  createEmptyProject,
  normalizeProject,
  type ShapeElement,
  type TextElement,
  type ZineProject,
} from './types';

describe('A5 page dimensions', () => {
  it('matches the physical A5 portrait spec (148 x 210mm)', () => {
    expect(A5_WIDTH_MM).toBe(148);
    expect(A5_HEIGHT_MM).toBe(210);
  });
});

describe('createEmptyProject', () => {
  it('creates the requested number of blank pages', () => {
    const project = createEmptyProject('Test Zine', 12);
    expect(project.pages).toHaveLength(12);
    expect(project.name).toBe('Test Zine');
  });

  it('defaults to the minimum page count', () => {
    const project = createEmptyProject();
    expect(project.pages.length).toBe(MIN_PAGES);
  });

  it('gives every page a unique id and empty element list', () => {
    const project = createEmptyProject('x', 8);
    const ids = new Set(project.pages.map((p) => p.id));
    expect(ids.size).toBe(8);
    for (const page of project.pages) {
      expect(page.elements).toEqual([]);
    }
  });

  it('bounds respect MIN_PAGES/MAX_PAGES constants and are multiples of 4', () => {
    expect(MIN_PAGES % 4).toBe(0);
    expect(MAX_PAGES % 4).toBe(0);
    expect(MIN_PAGES).toBeLessThan(MAX_PAGES);
  });
});

describe('createEmptyPage', () => {
  it('creates a page with a default paper-like background and no elements', () => {
    const page = createEmptyPage();
    expect(page.elements).toHaveLength(0);
    expect(page.background.color).toBeTruthy();
  });
});

describe('normalizeProject', () => {
  it('defaults allowOverflow to false for projects saved before the setting existed', () => {
    const project = createEmptyProject('x', 8);
    // Simulate an older saved project missing the field entirely.
    delete (project.settings as Partial<typeof project.settings>).allowOverflow;
    const normalized = normalizeProject(project as ZineProject);
    expect(normalized.settings.allowOverflow).toBe(false);
  });

  it('backfills opacity and new shape/text fields for elements saved before they existed', () => {
    const project = createEmptyProject('x', 8);
    const shape: ShapeElement = {
      id: 's1',
      type: 'shape',
      shapeKind: 'roundRect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      zIndex: 0,
      fill: '#fff',
      stroke: 'transparent',
      strokeWidth: 0,
    };
    const text: TextElement = {
      id: 't1',
      type: 'text',
      text: 'hi',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      zIndex: 1,
      fontFamily: 'Inter',
      fontWeight: 400,
      fontSize: 12,
      letterSpacing: 0,
      lineHeight: 1,
      align: 'left',
      italic: false,
      uppercase: false,
      color: '#000',
    };
    project.pages[0].elements = [shape, text];
    const normalized = normalizeProject(project);
    const normShape = normalized.pages[0].elements[0] as ShapeElement;
    const normText = normalized.pages[0].elements[1] as TextElement;
    expect(normShape.opacity).toBe(1);
    expect(normShape.cornerRadius).toBe(0);
    expect(normShape.polygonSides).toBe(5);
    expect(normText.opacity).toBe(1);
    expect(normText.backgroundColor).toBe('transparent');
    expect(normText.outlineWidth).toBe(0);
    expect(normText.shadowColor).toBe('transparent');
  });
});
