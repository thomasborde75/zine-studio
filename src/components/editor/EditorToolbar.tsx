import { useState } from 'react';
import { layoutPresets } from '../../presets/layoutPresets';
import { useProjectStore } from '../../store/useProjectStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { nanoid } from 'nanoid';

export default function EditorToolbar() {
  const project = useProjectStore((s) => s.project);
  const currentPageIndex = useProjectStore((s) => s.currentPageIndex);
  const applyPreset = useProjectStore((s) => s.applyPreset);
  const addElement = useProjectStore((s) => s.addElement);
  const images = useLibraryStore((s) => s.images);
  const [presetOpen, setPresetOpen] = useState(false);

  const page = project?.pages[currentPageIndex];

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

  function addText() {
    if (!page) return;
    addElement(page.id, {
      id: nanoid(),
      type: 'text',
      text: 'New text',
      x: 20,
      y: 20,
      width: 100,
      height: 30,
      rotation: 0,
      zIndex: page.elements.length,
      fontFamily: 'Inter',
      fontWeight: 400,
      fontSize: 16,
      letterSpacing: 0,
      lineHeight: 1.2,
      align: 'left',
      italic: false,
      uppercase: false,
      color: '#0c0c0c',
    });
  }

  function addShape(shapeKind: 'rect' | 'ellipse' | 'line') {
    if (!page) return;
    addElement(page.id, {
      id: nanoid(),
      type: 'shape',
      shapeKind,
      x: 30,
      y: 30,
      width: 60,
      height: 60,
      rotation: 0,
      zIndex: page.elements.length,
      fill: '#ff3366',
      stroke: 'transparent',
      strokeWidth: 0,
      points: shapeKind === 'line' ? [0, 0, 60, 0] : undefined,
    });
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
      <button
        onClick={() => addShape('rect')}
        className="border border-panel-border text-[10px] font-mono-plex uppercase px-3 py-1.5 hover:border-paper"
      >
        + Rect
      </button>
      <button
        onClick={() => addShape('ellipse')}
        className="border border-panel-border text-[10px] font-mono-plex uppercase px-3 py-1.5 hover:border-paper"
      >
        + Ellipse
      </button>
      <button
        onClick={() => addShape('line')}
        className="border border-panel-border text-[10px] font-mono-plex uppercase px-3 py-1.5 hover:border-paper"
      >
        + Line
      </button>
    </div>
  );
}
