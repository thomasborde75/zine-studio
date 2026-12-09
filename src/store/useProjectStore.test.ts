import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { useProjectStore } from './useProjectStore';
import { MIN_PAGES } from '../models/types';

function resetStore() {
  useProjectStore.setState({
    project: null,
    currentPageIndex: 0,
    selectedElementIds: [],
    viewMode: 'single',
    zoom: 1,
    past: [],
    future: [],
    isDirty: false,
    lastSavedAt: null,
  });
}

describe('useProjectStore — pages', () => {
  beforeEach(() => {
    resetStore();
    useProjectStore.getState().newProject('Test', 8);
  });

  it('starts with the requested page count', () => {
    expect(useProjectStore.getState().project?.pages).toHaveLength(8);
  });

  it('adds a page', () => {
    useProjectStore.getState().addPage();
    expect(useProjectStore.getState().project?.pages).toHaveLength(9);
  });

  it('refuses to delete below the minimum page count', () => {
    const store = useProjectStore.getState();
    // Project starts at MIN_PAGES (8); deleting should be a no-op.
    const firstPageId = store.project!.pages[0].id;
    store.deletePage(firstPageId);
    expect(useProjectStore.getState().project?.pages).toHaveLength(MIN_PAGES);
  });

  it('duplicates a page with new element ids', () => {
    const store = useProjectStore.getState();
    const page = store.project!.pages[0];
    store.addElement(page.id, {
      id: 'el-1',
      type: 'shape',
      shapeKind: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      zIndex: 0,
      fill: '#000',
      stroke: 'transparent',
      strokeWidth: 0,
    });
    store.duplicatePage(page.id);
    const pages = useProjectStore.getState().project!.pages;
    expect(pages).toHaveLength(9);
    expect(pages[1].elements[0].id).not.toBe('el-1');
  });

  it('reorders pages', () => {
    const store = useProjectStore.getState();
    const originalIds = store.project!.pages.map((p) => p.id);
    store.reorderPages(0, 3);
    const newIds = useProjectStore.getState().project!.pages.map((p) => p.id);
    expect(newIds[3]).toBe(originalIds[0]);
  });
});

describe('useProjectStore — structural sharing (performance)', () => {
  beforeEach(() => {
    resetStore();
    useProjectStore.getState().newProject('Perf test', 16);
  });

  it('editing one page leaves every other page object reference untouched', () => {
    const store = useProjectStore.getState();
    const before = store.project!.pages;
    const targetPageId = before[3].id;

    store.addElement(targetPageId, {
      id: 'perf-el-1',
      type: 'shape',
      shapeKind: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      zIndex: 0,
      fill: '#000',
      stroke: 'transparent',
      strokeWidth: 0,
    });

    const after = useProjectStore.getState().project!.pages;
    // The edited page got a new reference...
    expect(after[3]).not.toBe(before[3]);
    // ...but every other page kept the exact same object reference, proving
    // the store does not deep-clone the whole project on every edit.
    for (let i = 0; i < after.length; i++) {
      if (i === 3) continue;
      expect(after[i]).toBe(before[i]);
    }
  });

  it('updating an element leaves sibling elements on the same page untouched', () => {
    const store = useProjectStore.getState();
    const pageId = store.project!.pages[0].id;
    store.addElement(pageId, {
      id: 'sibling-1',
      type: 'shape',
      shapeKind: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      zIndex: 0,
      fill: '#000',
      stroke: 'transparent',
      strokeWidth: 0,
    });
    store.addElement(pageId, {
      id: 'sibling-2',
      type: 'shape',
      shapeKind: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      zIndex: 1,
      fill: '#000',
      stroke: 'transparent',
      strokeWidth: 0,
    });

    const siblingBefore = useProjectStore
      .getState()
      .project!.pages[0].elements.find((e) => e.id === 'sibling-2');

    store.updateElement(pageId, 'sibling-1', { x: 99 });

    const siblingAfter = useProjectStore
      .getState()
      .project!.pages[0].elements.find((e) => e.id === 'sibling-2');

    expect(siblingAfter).toBe(siblingBefore);
  });

  it('undo restores the exact previous page references (no re-clone)', () => {
    const store = useProjectStore.getState();
    const originalPages = store.project!.pages;
    store.addPage();
    store.undo();
    expect(useProjectStore.getState().project!.pages).toBe(originalPages);
  });
});

describe('useProjectStore — undo/redo', () => {
  beforeEach(() => {
    resetStore();
    useProjectStore.getState().newProject('Test', 8);
  });

  it('undoes an add-page action', () => {
    const store = useProjectStore.getState();
    store.addPage();
    expect(useProjectStore.getState().project?.pages).toHaveLength(9);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project?.pages).toHaveLength(8);
  });

  it('redoes after an undo', () => {
    useProjectStore.getState().addPage();
    useProjectStore.getState().undo();
    useProjectStore.getState().redo();
    expect(useProjectStore.getState().project?.pages).toHaveLength(9);
  });

  it('clears redo history after a new action', () => {
    useProjectStore.getState().addPage();
    useProjectStore.getState().undo();
    useProjectStore.getState().addPage();
    expect(useProjectStore.getState().canRedo()).toBe(false);
  });

  it('reports canUndo/canRedo correctly', () => {
    expect(useProjectStore.getState().canUndo()).toBe(false);
    useProjectStore.getState().addPage();
    expect(useProjectStore.getState().canUndo()).toBe(true);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().canRedo()).toBe(true);
  });
});

describe('useProjectStore — elements', () => {
  beforeEach(() => {
    resetStore();
    useProjectStore.getState().newProject('Test', 8);
  });

  it('adds and updates an element position', () => {
    const store = useProjectStore.getState();
    const pageId = store.project!.pages[0].id;
    store.addElement(pageId, {
      id: 'el-x',
      type: 'shape',
      shapeKind: 'rect',
      x: 5,
      y: 5,
      width: 20,
      height: 20,
      rotation: 0,
      zIndex: 0,
      fill: '#fff',
      stroke: 'transparent',
      strokeWidth: 0,
    });
    store.updateElement(pageId, 'el-x', { x: 40, y: 50 });
    const el = useProjectStore.getState().project!.pages[0].elements[0];
    expect(el.x).toBe(40);
    expect(el.y).toBe(50);
  });

  it('deletes elements and clears selection', () => {
    const store = useProjectStore.getState();
    const pageId = store.project!.pages[0].id;
    store.addElement(pageId, {
      id: 'el-y',
      type: 'shape',
      shapeKind: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      zIndex: 0,
      fill: '#000',
      stroke: 'transparent',
      strokeWidth: 0,
    });
    store.selectElements(['el-y']);
    store.deleteElements(pageId, ['el-y']);
    expect(useProjectStore.getState().project!.pages[0].elements).toHaveLength(0);
    expect(useProjectStore.getState().selectedElementIds).toHaveLength(0);
  });
});
