/**
 * Project store — holds the active ZineProject, selection state, and an
 * undo/redo history stack. Persists to IndexedDB with debounced autosave.
 *
 * Performance note: edits use *structural sharing* rather than deep-cloning
 * the whole project. Only the page(s)/element(s) actually touched get new
 * object references; every unrelated page keeps the exact same reference
 * it had before. This makes editing cheap regardless of project size, and
 * lets consumers (e.g. page thumbnails) cheaply detect "did this specific
 * page change?" via `===` instead of re-deriving everything on every edit.
 */
import { create } from 'zustand';
import { nanoid } from 'nanoid';
import * as db from '../db/database';
import {
  MAX_PAGES,
  MIN_PAGES,
  createEmptyPage,
  createEmptyProject,
  normalizeProject,
  type Page,
  type PageBackground,
  type ZineElement,
  type ZineProject,
} from '../models/types';
import type { LayoutPreset } from '../presets/layoutPresets';

const HISTORY_LIMIT = 60;
const AUTOSAVE_DELAY_MS = 800;

interface ProjectState {
  project: ZineProject | null;
  currentPageIndex: number;
  selectedElementIds: string[];
  viewMode: 'single' | 'spread';
  zoom: number;
  /** True once the user has explicitly changed zoom (+/-), so the
   * auto-fit-to-viewport logic in PageCanvas stops overriding their
   * choice until they switch single/spread view. */
  zoomIsManual: boolean;
  past: ZineProject[];
  future: ZineProject[];
  isDirty: boolean;
  lastSavedAt: number | null;

  newProject: (name?: string, pageCount?: number) => void;
  loadProject: (project: ZineProject) => void;
  saveNow: () => Promise<void>;

  setCurrentPageIndex: (i: number) => void;
  setViewMode: (mode: 'single' | 'spread') => void;
  setZoom: (z: number) => void;
  requestAutoFitZoom: () => void;
  setAutoFitZoom: (z: number) => void;

  selectElements: (ids: string[]) => void;
  clearSelection: () => void;

  addPage: (atIndex?: number) => void;
  deletePage: (pageId: string) => void;
  duplicatePage: (pageId: string) => void;
  reorderPages: (fromIndex: number, toIndex: number) => void;

  addElement: (pageId: string, element: ZineElement) => void;
  updateElement: (pageId: string, elementId: string, patch: Partial<ZineElement>) => void;
  deleteElements: (pageId: string, elementIds: string[]) => void;
  duplicateElements: (pageId: string, elementIds: string[]) => void;
  reorderElementZ: (pageId: string, elementId: string, direction: 'up' | 'down') => void;

  applyPreset: (pageId: string, preset: LayoutPreset, assetIds: string[]) => void;
  setPageBackground: (pageId: string, color: string) => void;
  setPageGrain: (pageId: string, patch: Partial<Pick<PageBackground, 'grain' | 'grainIntensity'>>) => void;
  setAllowOverflow: (allow: boolean) => void;

  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleAutosave(get: () => ProjectState) {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    void get().saveNow();
  }, AUTOSAVE_DELAY_MS);
}

/**
 * Replaces a single page within a project, returning a new project object
 * and a new `pages` array, but leaving every *other* page's object
 * reference untouched (structural sharing).
 */
function withPage(
  project: ZineProject,
  pageId: string,
  updater: (page: Page) => Page,
): ZineProject {
  const idx = project.pages.findIndex((p) => p.id === pageId);
  if (idx === -1) return project;
  const nextPages = project.pages.slice();
  nextPages[idx] = updater(project.pages[idx]);
  return { ...project, pages: nextPages };
}

/**
 * Commits a new project state produced by `mutate` (which must return a
 * *new* project value — e.g. via `withPage` — rather than mutating the
 * current one in place) and records the previous project for undo. No
 * deep-cloning happens here: the previous project is simply the existing
 * reference, which is safe to keep forever since nothing ever mutates a
 * committed project in place again.
 */
function commit(
  set: (partial: Partial<ProjectState> | ((s: ProjectState) => Partial<ProjectState>)) => void,
  get: () => ProjectState,
  mutate: (project: ZineProject) => ZineProject,
) {
  const state = get();
  if (!state.project) return;
  const previous = state.project;
  const nextProject = mutate(previous);
  if (nextProject === previous) return; // no-op mutation, nothing changed
  nextProject.updatedAt = Date.now();

  const past = [...state.past, previous].slice(-HISTORY_LIMIT);
  set({ project: nextProject, past, future: [], isDirty: true });
  scheduleAutosave(get);
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  project: null,
  currentPageIndex: 0,
  selectedElementIds: [],
  viewMode: 'single',
  zoom: 1,
  zoomIsManual: false,
  past: [],
  future: [],
  isDirty: false,
  lastSavedAt: null,

  newProject(name = 'Untitled Zine', pageCount = MIN_PAGES) {
    const project = createEmptyProject(name, pageCount);
    set({
      project,
      currentPageIndex: 0,
      selectedElementIds: [],
      past: [],
      future: [],
      isDirty: true,
      zoomIsManual: false,
    });
    void db.saveProject(project);
  },

  loadProject(project: ZineProject) {
    set({
      project: normalizeProject(project),
      currentPageIndex: 0,
      selectedElementIds: [],
      past: [],
      future: [],
      isDirty: false,
      zoomIsManual: false,
    });
  },

  async saveNow() {
    const { project } = get();
    if (!project) return;
    await db.saveProject(project);
    set({ isDirty: false, lastSavedAt: Date.now() });
  },

  setCurrentPageIndex(i) {
    const { project } = get();
    if (!project) return;
    const clamped = Math.max(0, Math.min(i, project.pages.length - 1));
    set({ currentPageIndex: clamped, selectedElementIds: [] });
  },

  setViewMode(mode) {
    // Switching single/spread changes how many pages must fit the
    // viewport, so let PageCanvas's auto-fit logic choose a fresh zoom
    // again rather than keeping whatever the user had set manually before.
    set({ viewMode: mode, zoomIsManual: false });
  },

  setZoom(z) {
    set({ zoom: Math.max(0.1, Math.min(z, 4)), zoomIsManual: true });
  },

  setAutoFitZoom(z) {
    set({ zoom: Math.max(0.1, Math.min(z, 4)) });
  },

  requestAutoFitZoom() {
    set({ zoomIsManual: false });
  },

  selectElements(ids) {
    set({ selectedElementIds: ids });
  },

  clearSelection() {
    set({ selectedElementIds: [] });
  },

  addPage(atIndex) {
    commit(set, get, (project) => {
      if (project.pages.length >= MAX_PAGES) return project;
      const page = createEmptyPage();
      const index = atIndex ?? project.pages.length;
      const nextPages = project.pages.slice();
      nextPages.splice(index, 0, page);
      return { ...project, pages: nextPages };
    });
  },

  deletePage(pageId) {
    const { project } = get();
    if (!project) return;
    if (project.pages.length <= MIN_PAGES) return;
    commit(set, get, (p) => {
      if (p.pages.length <= MIN_PAGES) return p;
      return { ...p, pages: p.pages.filter((pg) => pg.id !== pageId) };
    });
    set((state) => ({
      currentPageIndex: Math.min(state.currentPageIndex, (get().project?.pages.length ?? 1) - 1),
    }));
  },

  duplicatePage(pageId) {
    const { project } = get();
    if (!project) return;
    if (project.pages.length >= MAX_PAGES) return;
    commit(set, get, (p) => {
      const idx = p.pages.findIndex((pg) => pg.id === pageId);
      if (idx === -1) return p;
      const source = p.pages[idx];
      const copy: Page = {
        ...source,
        id: nanoid(),
        background: { ...source.background },
        elements: source.elements.map((el) => ({ ...el, id: nanoid() })),
      };
      const nextPages = p.pages.slice();
      nextPages.splice(idx + 1, 0, copy);
      return { ...p, pages: nextPages };
    });
  },

  reorderPages(fromIndex, toIndex) {
    commit(set, get, (p) => {
      const nextPages = p.pages.slice();
      const [moved] = nextPages.splice(fromIndex, 1);
      nextPages.splice(toIndex, 0, moved);
      return { ...p, pages: nextPages };
    });
  },

  addElement(pageId, element) {
    commit(set, get, (p) =>
      withPage(p, pageId, (page) => ({ ...page, elements: [...page.elements, element] })),
    );
  },

  updateElement(pageId, elementId, patch) {
    commit(set, get, (p) =>
      withPage(p, pageId, (page) => {
        const idx = page.elements.findIndex((e) => e.id === elementId);
        if (idx === -1) return page;
        const nextElements = page.elements.slice();
        nextElements[idx] = { ...nextElements[idx], ...patch } as ZineElement;
        return { ...page, elements: nextElements };
      }),
    );
  },

  deleteElements(pageId, elementIds) {
    commit(set, get, (p) =>
      withPage(p, pageId, (page) => ({
        ...page,
        elements: page.elements.filter((e) => !elementIds.includes(e.id)),
      })),
    );
    set({ selectedElementIds: [] });
  },

  duplicateElements(pageId, elementIds) {
    const newIds: string[] = [];
    commit(set, get, (p) =>
      withPage(p, pageId, (page) => {
        const copies = page.elements
          .filter((e) => elementIds.includes(e.id))
          .map((e) => {
            const id = nanoid();
            newIds.push(id);
            return { ...e, id, x: e.x + 5, y: e.y + 5, zIndex: page.elements.length };
          });
        return { ...page, elements: [...page.elements, ...copies] };
      }),
    );
    set({ selectedElementIds: newIds });
  },

  reorderElementZ(pageId, elementId, direction) {
    commit(set, get, (p) =>
      withPage(p, pageId, (page) => {
        const sorted = [...page.elements].sort((a, b) => a.zIndex - b.zIndex);
        const idx = sorted.findIndex((e) => e.id === elementId);
        const swapIdx = direction === 'up' ? idx + 1 : idx - 1;
        if (idx === -1 || swapIdx < 0 || swapIdx >= sorted.length) return page;
        const aId = sorted[idx].id;
        const bId = sorted[swapIdx].id;
        const aZ = sorted[idx].zIndex;
        const bZ = sorted[swapIdx].zIndex;
        return {
          ...page,
          elements: page.elements.map((e) => {
            if (e.id === aId) return { ...e, zIndex: bZ };
            if (e.id === bId) return { ...e, zIndex: aZ };
            return e;
          }),
        };
      }),
    );
  },

  applyPreset(pageId, preset, assetIds) {
    commit(set, get, (p) =>
      withPage(p, pageId, (page) => ({
        ...page,
        elements: preset.build(assetIds).map((el, i) => ({ ...el, zIndex: i })),
      })),
    );
  },

  setPageBackground(pageId, color) {
    commit(set, get, (p) =>
      withPage(p, pageId, (page) => ({ ...page, background: { ...page.background, color } })),
    );
  },

  setPageGrain(pageId, patch) {
    commit(set, get, (p) =>
      withPage(p, pageId, (page) => ({ ...page, background: { ...page.background, ...patch } })),
    );
  },

  setAllowOverflow(allow) {
    commit(set, get, (p) => ({ ...p, settings: { ...p.settings, allowOverflow: allow } }));
  },

  undo() {
    const { past, project } = get();
    if (past.length === 0 || !project) return;
    const previous = past[past.length - 1];
    const newPast = past.slice(0, -1);
    set((state) => ({
      project: previous,
      past: newPast,
      future: [project, ...state.future].slice(0, HISTORY_LIMIT),
      isDirty: true,
    }));
    scheduleAutosave(get);
  },

  redo() {
    const { future, project } = get();
    if (future.length === 0 || !project) return;
    const next = future[0];
    const newFuture = future.slice(1);
    set((state) => ({
      project: next,
      past: [...state.past, project].slice(-HISTORY_LIMIT),
      future: newFuture,
      isDirty: true,
    }));
    scheduleAutosave(get);
  },

  canUndo() {
    return get().past.length > 0;
  },

  canRedo() {
    return get().future.length > 0;
  },
}));
