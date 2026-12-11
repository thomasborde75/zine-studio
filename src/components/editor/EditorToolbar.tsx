import { useState } from 'react';
import { layoutPresets } from '../../presets/layoutPresets';
import { useProjectStore } from '../../store/useProjectStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { A5_HEIGHT_MM, A5_WIDTH_MM, MIN_PAGES, type ShapeKind } from '../../models/types';
import { nanoid } from 'nanoid';

const TEXT_WIDTH_MM = 90;
const TEXT_HEIGHT_MM = 30;
const SHAPE_SIZE_MM = 60;

const SHAPE_OPTIONS: { kind: ShapeKind; label: string }[] = [
  { kind: 'rect', label: 'Rectangle' },
  { kind: 'roundRect', label: 'Rounded rect' },
  { kind: 'ellipse', label: 'Circle / ellipse' },
  { kind: 'line', label: 'Line' },
  { kind: 'arrow', label: 'Arrow' },
  { kind: 'polygon', label: 'Polygon' },
];

export default function EditorToolbar() {
  const project = useProjectStore((s) => s.project);
  const currentPageIndex = useProjectStore((s) => s.currentPageIndex);
  const applyPreset = useProjectStore((s) => s.applyPreset);
  const addElement = useProjectStore((s) => s.addElement);
  const selectElements = useProjectStore((s) => s.selectElements);
  const deletePage = useProjectStore((s) => s.deletePage);
  const setAllowOverflow = useProjectStore((s) => s.setAllowOverflow);
  const images = useLibraryStore((s) => s.images);
  const [presetOpen, setPresetOpen] = useState(false);
  const [shapesOpen, setShapesOpen] = useState(false);

  const page = project?.pages[currentPageIndex];
  const canDeletePage = (project?.pages.length ?? 0) > MIN_PAGES;
  const allowOverflow = project?.settings.allowOverflow ?? false;

  function handleApplyPreset(presetId: string) {
    const preset = layoutPresets.find((p) => p.id === presetId);
    if (!preset || !page) return;
    const recent = [...images]
      .sort((a, b) => b.asset.lastUsedAt - a.asset.lastUsedAt)
      .slice(0, preset.imageSlots)
      .map((i) => i.asset.id);
    applyPreset(page.id, preset, recent);
    setPresetOpen(false);
  }

  function handleDeleteCurrentPage() {
    if (!page || !canDeletePage) return;
    if (!confirm(`Delete page ${currentPageIndex + 1}? This cannot be undone with Redo once saved.`)) return;
    deletePage(page.id);
  }

  function addText() {
    if (!page) return;
    const id = nanoid();
    addElement(page.id, {
      id,
      type: 'text',
      text: 'Type something...',
      // Centered on the page so a freshly added textbox is immediately
      // visible regardless of what else is already on the page, rather
      // than tucked away in the top-left corner.
      x: (A5_WIDTH_MM - TEXT_WIDTH_MM) / 2,
      y: (A5_HEIGHT_MM - TEXT_HEIGHT_MM) / 2,
      width: TEXT_WIDTH_MM,
      height: TEXT_HEIGHT_MM,
      rotation: 0,
      // Always on top of whatever else is on the page.
      zIndex: page.elements.length + 1,
      opacity: 1,
      fontFamily: 'Archivo Black',
      fontWeight: 400,
      fontSize: 22,
      letterSpacing: 0,
      lineHeight: 1.2,
      align: 'center',
      italic: false,
      uppercase: false,
      color: '#0c0c0c',
      backgroundColor: 'transparent',
      outlineColor: '#0c0c0c',
      outlineWidth: 0,
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
    });
    // Immediately select the new textbox so the Transformer handles show
    // up around it and the properties panel switches to its controls —
    // instant visual confirmation that something was just added.
    selectElements([id]);
  }

  function addShape(shapeKind: ShapeKind) {
    if (!page) return;
    const id = nanoid();
    addElement(page.id, {
      id,
      type: 'shape',
      shapeKind,
      x: (A5_WIDTH_MM - SHAPE_SIZE_MM) / 2,
      y: (A5_HEIGHT_MM - SHAPE_SIZE_MM) / 2,
      width: SHAPE_SIZE_MM,
      height: SHAPE_SIZE_MM,
      rotation: 0,
      zIndex: page.elements.length + 1,
      opacity: 1,
      fill: '#ff3366',
      stroke: 'transparent',
      strokeWidth: 0,
      cornerRadius: shapeKind === 'roundRect' ? 6 : 0,
      polygonSides: 5,
      points: shapeKind === 'line' || shapeKind === 'arrow' ? [0, 0, SHAPE_SIZE_MM, 0] : undefined,
    });
    selectElements([id]);
    setShapesOpen(false);
  }

  return (
    <div className="flex items-center gap-2 px-4 py-2 border-b border-panel-border bg-panel-raised relative">
      <div className="relative">
        <button
          onClick={() => setPresetOpen((v) => !v)}
          className="border border-panel-border text-[10px] font-mono-plex uppercase px-3 py-1.5 hover:border-paper"
        >
          Layout presets ▾
        </button>
        {presetOpen && (
          <div className="absolute top-full left-0 mt-1 w-64 bg-panel border border-panel-border z-20 shadow-xl">
            {layoutPresets.map((p) => (
              <button
                key={p.id}
                onClick={() => handleApplyPreset(p.id)}
                className="block w-full text-left px-3 py-2 text-[11px] font-mono-plex hover:bg-ink border-b border-panel-border last:border-0"
              >
                <span className="block text-paper uppercase tracking-wide">{p.label}</span>
                <span className="block text-muted text-[9px]">{p.description}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        onClick={addText}
        className="border border-panel-border text-[10px] font-mono-plex uppercase px-3 py-1.5 hover:border-paper"
      >
        + Text
      </button>

      <div className="relative">
        <button
          onClick={() => setShapesOpen((v) => !v)}
          className="border border-panel-border text-[10px] font-mono-plex uppercase px-3 py-1.5 hover:border-paper"
        >
          + Shapes ▾
        </button>
        {shapesOpen && (
          <div className="absolute top-full left-0 mt-1 w-48 bg-panel border border-panel-border z-20 shadow-xl">
            {SHAPE_OPTIONS.map((opt) => (
              <button
                key={opt.kind}
                onClick={() => addShape(opt.kind)}
                className="block w-full text-left px-3 py-2 text-[11px] font-mono-plex uppercase tracking-wide text-paper hover:bg-ink border-b border-panel-border last:border-0"
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        onClick={() => setAllowOverflow(!allowOverflow)}
        title={
          allowOverflow
            ? 'Elements can freely bleed past this page — click to confine them back to the page bounds'
            : 'Elements are clipped and flagged in red if they cross the page edge — click to allow free overflow'
        }
        className={`border text-[10px] font-mono-plex uppercase px-3 py-1.5 ${
          allowOverflow
            ? 'border-risograph-pink text-risograph-pink'
            : 'border-panel-border hover:border-paper'
        }`}
      >
        {allowOverflow ? 'Overflow: free' : 'Overflow: confined'}
      </button>

      <button
        onClick={handleDeleteCurrentPage}
        disabled={!canDeletePage}
        title={
          canDeletePage
            ? `Delete page ${currentPageIndex + 1}`
            : `Can't delete — a zine needs at least ${MIN_PAGES} pages`
        }
        className="ml-auto border border-risograph-pink text-risograph-pink text-[10px] font-mono-plex uppercase px-3 py-1.5 hover:bg-risograph-pink hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-risograph-pink"
      >
        Delete this page
      </button>
    </div>
  );
}
