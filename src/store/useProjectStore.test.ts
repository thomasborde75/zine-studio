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
