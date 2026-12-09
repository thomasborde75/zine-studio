/**
 * Project store — holds the active ZineProject, selection state, and an
 * undo/redo history stack. Persists to IndexedDB with debounced autosave.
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

function clone<T>(value: T): T {
  return structuredClone(value);
}

interface ProjectState {
  project: ZineProject | null;
  currentPageIndex: number;
  selectedElementIds: string[];
  viewMode: 'single' | 'spread';
  zoom: number;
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

/** Pushes current project onto `past` before applying `mutate`, for undo support. */
function commit(
  set: (partial: Partial<ProjectState> | ((s: ProjectState) => Partial<ProjectState>)) => void,
  get: () => ProjectState,
  mutate: (project: ZineProject) => ZineProject,
) {
  const state = get();
  if (!state.project) return;
  const snapshot = clone(state.project);
  const nextProject = mutate(clone(state.project));
  nextProject.updatedAt = Date.now();

  const past = [...state.past, snapshot].slice(-HISTORY_LIMIT);
  set({ project: nextProject, past, future: [], isDirty: true });
  scheduleAutosave(get);
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  project: null,
  currentPageIndex: 0,
  selectedElementIds: [],
  viewMode: 'single',
  zoom: 1,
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
    });
    void db.saveProject(project);
  },

  loadProject(project: ZineProject) {
    set({
      project: normalizeProject(clone(project)),
      currentPageIndex: 0,
      selectedElementIds: [],
      past: [],
      future: [],
      isDirty: false,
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
    set({ viewMode: mode });
  },

  setZoom(z) {
    set({ zoom: Math.max(0.1, Math.min(z, 4)) });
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
      project.pages.splice(index, 0, page);
      return project;
    });
  },

  deletePage(pageId) {
    const { project } = get();
    if (!project) return;
    if (project.pages.length <= MIN_PAGES) return;
    commit(set, get, (p) => {
      p.pages = p.pages.filter((pg) => pg.id !== pageId);
      return p;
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
      const copy: Page = clone(p.pages[idx]);
      copy.id = nanoid();
      copy.elements = copy.elements.map((el) => ({ ...el, id: nanoid() }));
      p.pages.splice(idx + 1, 0, copy);
      return p;
    });
  },

  reorderPages(fromIndex, toIndex) {
    commit(set, get, (p) => {
      const [moved] = p.pages.splice(fromIndex, 1);
      p.pages.splice(toIndex, 0, moved);
      return p;
    });
  },

  addElement(pageId, element) {
    commit(set, get, (p) => {
      const page = p.pages.find((pg) => pg.id === pageId);
      if (page) page.elements.push(element);
      return p;
    });
  },

  updateElement(pageId, elementId, patch) {
    commit(set, get, (p) => {
      const page = p.pages.find((pg) => pg.id === pageId);
      const el = page?.elements.find((e) => e.id === elementId);
      if (el) Object.assign(el, patch);
      return p;
    });
  },

  deleteElements(pageId, elementIds) {
    commit(set, get, (p) => {
      const page = p.pages.find((pg) => pg.id === pageId);
      if (page) page.elements = page.elements.filter((e) => !elementIds.includes(e.id));
      return p;
    });
    set({ selectedElementIds: [] });
  },

  duplicateElements(pageId, elementIds) {
    const newIds: string[] = [];
    commit(set, get, (p) => {
      const page = p.pages.find((pg) => pg.id === pageId);
      if (!page) return p;
      const copies = page.elements
        .filter((e) => elementIds.includes(e.id))
        .map((e) => {
          const id = nanoid();
          newIds.push(id);
          return { ...clone(e), id, x: e.x + 5, y: e.y + 5, zIndex: page.elements.length };
        });
      page.elements.push(...copies);
      return p;
    });
    set({ selectedElementIds: newIds });
  },

  reorderElementZ(pageId, elementId, direction) {
    commit(set, get, (p) => {
      const page = p.pages.find((pg) => pg.id === pageId);
      if (!page) return p;
      const sorted = [...page.elements].sort((a, b) => a.zIndex - b.zIndex);
      const idx = sorted.findIndex((e) => e.id === elementId);
      const swapIdx = direction === 'up' ? idx + 1 : idx - 1;
      if (idx === -1 || swapIdx < 0 || swapIdx >= sorted.length) return p;
      const a = sorted[idx];
      const b = sorted[swapIdx];
      const tmp = a.zIndex;
      a.zIndex = b.zIndex;
      b.zIndex = tmp;
      return p;
    });
  },

  applyPreset(pageId, preset, assetIds) {
    commit(set, get, (p) => {
      const page = p.pages.find((pg) => pg.id === pageId);
      if (!page) return p;
      const built = preset.build(assetIds).map((el, i) => ({ ...el, zIndex: i }));
      page.elements = built;
      return p;
    });
  },

  setPageBackground(pageId, color) {
    commit(set, get, (p) => {
      const page = p.pages.find((pg) => pg.id === pageId);
      if (page) page.background.color = color;
      return p;
    });
  },

  setPageGrain(pageId, patch) {
    commit(set, get, (p) => {
      const page = p.pages.find((pg) => pg.id === pageId);
      if (page) Object.assign(page.background, patch);
      return p;
    });
  },

  undo() {
    const { past, project } = get();
    if (past.length === 0 || !project) return;
    const previous = past[past.length - 1];
    const newPast = past.slice(0, -1);
    set((state) => ({
      project: previous,
      past: newPast,
      future: [clone(project), ...state.future].slice(0, HISTORY_LIMIT),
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
      past: [...state.past, clone(project)].slice(-HISTORY_LIMIT),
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
