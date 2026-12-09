import { describe, expect, it } from 'vitest';
import {
  A5_HEIGHT_MM,
  A5_WIDTH_MM,
  MAX_PAGES,
  MIN_PAGES,
  createEmptyPage,
  createEmptyProject,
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
