import { useProjectStore } from '../../store/useProjectStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { FONT_CATEGORIES } from '../../constants/fonts';
import { computeImageFit } from '../../utils/imageFit';
import { isElementOverflowingPage } from '../../utils/elementBounds';
import type { ImageElement, ShapeElement, TextElement, ZineElement } from '../../models/types';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block mb-3">
      <span className="block text-[10px] font-mono-plex uppercase tracking-wide text-muted mb-1">
        {label}
      </span>
      {children}
    </label>
  );
}

const inputCls =
  'w-full bg-ink border border-panel-border text-xs font-mono-plex px-2 py-1.5 text-paper focus:outline-none focus:border-risograph-pink';

export default function PropertiesPanel() {
  const project = useProjectStore((s) => s.project);
  const currentPageIndex = useProjectStore((s) => s.currentPageIndex);
  const selectedElementIds = useProjectStore((s) => s.selectedElementIds);
  const updateElement = useProjectStore((s) => s.updateElement);
  const deleteElements = useProjectStore((s) => s.deleteElements);
  const duplicateElements = useProjectStore((s) => s.duplicateElements);
  const reorderElementZ = useProjectStore((s) => s.reorderElementZ);
  const setPageBackground = useProjectStore((s) => s.setPageBackground);
  const setPageGrain = useProjectStore((s) => s.setPageGrain);

  const page = project?.pages[currentPageIndex];
  const selected: ZineElement[] = page
    ? page.elements.filter((e) => selectedElementIds.includes(e.id))
    : [];
  const el = selected.length === 1 ? selected[0] : undefined;

  if (!page) return null;

  function patch(p: Partial<ZineElement>) {
    if (!el) return;
    updateElement(page!.id, el.id, p);
  }

  return (
    <div className="h-full flex flex-col bg-panel border-l border-panel-border overflow-y-auto scrollbar-thin">
      <div className="px-4 pt-4 pb-3 border-b border-panel-border">
        <h2 className="font-display-archivo text-xs uppercase tracking-widest text-risograph-pink mb-1">
          Inspector
        </h2>
        <p className="text-[10px] font-mono-plex text-muted">
          {selected.length === 0
            ? 'Nothing selected'
            : selected.length > 1
              ? `${selected.length} elements selected`
              : el?.type}
        </p>
      </div>

      {selected.length === 0 && (
        <div className="p-4">
          <Field label="Page background">
            <input
              type="color"
              value={page.background.color}
              onChange={(e) => setPageBackground(page.id, e.target.value)}
              className="w-full h-8 bg-ink border border-panel-border"
            />
          </Field>

          <div className="border-t border-panel-border pt-3 mt-1">
            <p className="text-[10px] font-mono-plex uppercase tracking-wide text-muted mb-2">
              Zine grain
            </p>
            <label className="flex items-center gap-1.5 text-[10px] font-mono-plex uppercase mb-2">
              <input
                type="checkbox"
                checked={page.background.grain}
                onChange={(e) => setPageGrain(page.id, { grain: e.target.checked })}
              />
              Gritty photocopy grain overlay
            </label>
            {page.background.grain && (
              <Field label={`Intensity (${page.background.grainIntensity})`}>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={page.background.grainIntensity}
                  onChange={(e) =>
                    setPageGrain(page.id, { grainIntensity: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </Field>
            )}
          </div>
        </div>
      )}

      {el && (
        <div className="p-4">
          {/* Position & dimensions — common to every element type */}
          <div className="grid grid-cols-2 gap-2">
            <Field label="X (mm)">
              <input
                type="number"
                className={inputCls}
                value={Math.round(el.x * 10) / 10}
                onChange={(e) => patch({ x: Number(e.target.value) })}
              />
            </Field>
            <Field label="Y (mm)">
              <input
                type="number"
                className={inputCls}
                value={Math.round(el.y * 10) / 10}
                onChange={(e) => patch({ y: Number(e.target.value) })}
              />
            </Field>
            <Field label="Width (mm)">
              <input
                type="number"
                className={inputCls}
                value={Math.round(el.width * 10) / 10}
                onChange={(e) => patch({ width: Number(e.target.value) })}
              />
            </Field>
            <Field label="Height (mm)">
              <input
                type="number"
                className={inputCls}
                value={Math.round(el.height * 10) / 10}
                onChange={(e) => patch({ height: Number(e.target.value) })}
              />
            </Field>
            <Field label="Rotation (°)">
              <input
                type="number"
                className={inputCls}
                value={Math.round(el.rotation)}
                onChange={(e) => patch({ rotation: Number(e.target.value) })}
              />
            </Field>
            <Field label={`Opacity (${Math.round((el.opacity ?? 1) * 100)}%)`}>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={el.opacity ?? 1}
                onChange={(e) => patch({ opacity: Number(e.target.value) })}
                className="w-full"
              />
            </Field>
          </div>

          {isElementOverflowingPage(el) && (
            <p className="text-[9px] font-mono-plex uppercase tracking-wide text-risograph-pink border border-risograph-pink px-2 py-1 mt-2">
              ⚠ This element crosses the page edge
            </p>
          )}

          <div className="flex gap-2 my-3">
            <button
              className="flex-1 border border-panel-border text-[10px] font-mono-plex uppercase py-1.5 hover:border-paper"
              onClick={() => reorderElementZ(page.id, el.id, 'up')}
            >
              Bring forward
            </button>
            <button
              className="flex-1 border border-panel-border text-[10px] font-mono-plex uppercase py-1.5 hover:border-paper"
              onClick={() => reorderElementZ(page.id, el.id, 'down')}
            >
              Send back
            </button>
            <button
              className={`flex-1 border text-[10px] font-mono-plex uppercase py-1.5 ${
                el.locked ? 'border-risograph-pink text-risograph-pink' : 'border-panel-border hover:border-paper'
              }`}
              onClick={() => patch({ locked: !el.locked })}
              title={el.locked ? 'Unlock to move/resize again' : 'Lock in place to avoid accidental moves'}
            >
              {el.locked ? 'Unlock' : 'Lock'}
            </button>
          </div>

          {el.type === 'text' && <TextControls el={el} patch={patch} />}
          {el.type === 'image' && <ImageControls el={el} patch={patch} />}
          {el.type === 'shape' && <ShapeControls el={el} patch={patch} />}
        </div>
      )}

      {selected.length > 0 && (
        <div className="mt-auto p-4 border-t border-panel-border flex gap-2">
          <button
            className="flex-1 border border-panel-border text-[10px] font-mono-plex uppercase py-2 hover:border-paper"
            onClick={() => duplicateElements(page.id, selectedElementIds)}
          >
            Duplicate
          </button>
          <button
            className="flex-1 border border-risograph-pink text-risograph-pink text-[10px] font-mono-plex uppercase py-2 hover:bg-risograph-pink hover:text-ink"
            onClick={() => deleteElements(page.id, selectedElementIds)}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

function TextControls({
  el,
  patch,
}: {
  el: TextElement;
  patch: (p: Partial<TextElement>) => void;
}) {
  return (
    <div className="border-t border-panel-border pt-3 mt-1">
      <Field label="Content">
        <textarea
          className={inputCls}
          rows={3}
          value={el.text}
          onChange={(e) => patch({ text: e.target.value })}
        />
      </Field>
      <Field label="Font family">
        <select
          className={inputCls}
          style={{ fontFamily: el.fontFamily }}
          value={el.fontFamily}
          onChange={(e) => patch({ fontFamily: e.target.value })}
        >
          {FONT_CATEGORIES.map((category) => (
            <optgroup key={category.label} label={category.label}>
              {category.fonts.map((f) => (
                <option key={f} value={f} style={{ fontFamily: f }}>
                  {f}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Weight">
          <select
            className={inputCls}
            value={el.fontWeight}
            onChange={(e) => patch({ fontWeight: Number(e.target.value) })}
          >
            {[200, 300, 400, 500, 600, 700, 800, 900].map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Size (pt)">
          <input
            type="number"
            className={inputCls}
            value={el.fontSize}
            onChange={(e) => patch({ fontSize: Number(e.target.value) })}
          />
        </Field>
        <Field label="Letter spacing">
          <input
            type="number"
            className={inputCls}
            value={el.letterSpacing}
            onChange={(e) => patch({ letterSpacing: Number(e.target.value) })}
          />
        </Field>
        <Field label="Line height">
          <input
            type="number"
            step={0.05}
            className={inputCls}
            value={el.lineHeight}
            onChange={(e) => patch({ lineHeight: Number(e.target.value) })}
          />
        </Field>
      </div>
      <Field label="Alignment">
        <select
          className={inputCls}
          value={el.align}
          onChange={(e) => patch({ align: e.target.value as TextElement['align'] })}
        >
          <option value="left">Left</option>
          <option value="center">Center</option>
          <option value="right">Right</option>
          <option value="justify">Justify</option>
        </select>
      </Field>
      <Field label="Color">
        <input
          type="color"
          className="w-full h-8 bg-ink border border-panel-border"
          value={el.color}
          onChange={(e) => patch({ color: e.target.value })}
        />
      </Field>
      <div className="flex gap-4">
        <label className="flex items-center gap-1.5 text-[10px] font-mono-plex uppercase">
          <input
            type="checkbox"
            checked={el.italic}
            onChange={(e) => patch({ italic: e.target.checked })}
          />
          Italic
        </label>
        <label className="flex items-center gap-1.5 text-[10px] font-mono-plex uppercase">
          <input
            type="checkbox"
            checked={el.uppercase}
            onChange={(e) => patch({ uppercase: e.target.checked })}
          />
          Uppercase
        </label>
      </div>

      <div className="border-t border-panel-border pt-3 mt-3">
        <p className="text-[10px] font-mono-plex uppercase tracking-wide text-muted mb-2">
          Background chip
        </p>
        <div className="flex gap-2 mb-3">
          <label className="flex items-center gap-1.5 text-[10px] font-mono-plex uppercase">
            <input
              type="checkbox"
              checked={!!el.backgroundColor && el.backgroundColor !== 'transparent'}
              onChange={(e) => patch({ backgroundColor: e.target.checked ? '#ff3366' : 'transparent' })}
            />
            Enabled
          </label>
          {el.backgroundColor && el.backgroundColor !== 'transparent' && (
            <input
              type="color"
              className="flex-1 h-6 bg-ink border border-panel-border"
              value={el.backgroundColor}
              onChange={(e) => patch({ backgroundColor: e.target.value })}
            />
          )}
        </div>

        <p className="text-[10px] font-mono-plex uppercase tracking-wide text-muted mb-2">Outline</p>
        <div className="grid grid-cols-2 gap-2 mb-3">
          <Field label="Width (mm)">
            <input
              type="number"
              min={0}
              step={0.1}
              className={inputCls}
              value={el.outlineWidth ?? 0}
              onChange={(e) => patch({ outlineWidth: Number(e.target.value) })}
            />
          </Field>
          <Field label="Color">
            <input
              type="color"
              className="w-full h-8 bg-ink border border-panel-border"
              value={el.outlineColor ?? '#0c0c0c'}
              onChange={(e) => patch({ outlineColor: e.target.value })}
            />
          </Field>
        </div>

        <p className="text-[10px] font-mono-plex uppercase tracking-wide text-muted mb-2">
          Shadow / overprint
        </p>
        <div className="flex gap-2 mb-2">
          <label className="flex items-center gap-1.5 text-[10px] font-mono-plex uppercase">
            <input
              type="checkbox"
              checked={!!el.shadowColor && el.shadowColor !== 'transparent'}
              onChange={(e) => patch({ shadowColor: e.target.checked ? '#ff3366' : 'transparent' })}
            />
            Enabled
          </label>
          {el.shadowColor && el.shadowColor !== 'transparent' && (
            <input
              type="color"
              className="flex-1 h-6 bg-ink border border-panel-border"
              value={el.shadowColor}
              onChange={(e) => patch({ shadowColor: e.target.value })}
            />
          )}
        </div>
        {el.shadowColor && el.shadowColor !== 'transparent' && (
          <div className="grid grid-cols-3 gap-2">
            <Field label="Offset X">
              <input
                type="number"
                step={0.5}
                className={inputCls}
                value={el.shadowOffsetX ?? 0}
                onChange={(e) => patch({ shadowOffsetX: Number(e.target.value) })}
              />
            </Field>
            <Field label="Offset Y">
              <input
                type="number"
                step={0.5}
                className={inputCls}
                value={el.shadowOffsetY ?? 0}
                onChange={(e) => patch({ shadowOffsetY: Number(e.target.value) })}
              />
            </Field>
            <Field label="Blur">
              <input
                type="number"
                min={0}
                step={1}
                className={inputCls}
                value={el.shadowBlur ?? 0}
                onChange={(e) => patch({ shadowBlur: Number(e.target.value) })}
              />
            </Field>
          </div>
        )}
      </div>
    </div>
  );
}

function ImageControls({
  el,
  patch,
}: {
  el: ImageElement;
  patch: (p: Partial<ImageElement>) => void;
}) {
  const e = el.effects;
  const asset = useLibraryStore((s) => s.images.find((i) => i.asset.id === el.assetId)?.asset);
  function patchEffects(p: Partial<ImageElement['effects']>) {
    patch({ effects: { ...e, ...p } });
  }

  const isDefaultCrop = el.cropX === 0 && el.cropY === 0 && el.cropWidth === 1 && el.cropHeight === 1;
  // While the stored crop is still the untouched default, show (and base
  // edits on) the *effective* auto-fitted crop rather than the raw
  // 0,0,1,1 sentinel — otherwise the first manual nudge would jump from a
  // correctly-fitted crop straight to an undistorted-but-wrong one.
  const displayCrop =
    isDefaultCrop && asset && el.fitMode === 'cover'
      ? computeImageFit(el.width, el.height, asset.width, asset.height, 'cover')
      : null;
  const cropX = displayCrop ? displayCrop.srcX : el.cropX;
  const cropY = displayCrop ? displayCrop.srcY : el.cropY;
  const cropWidth = displayCrop ? displayCrop.srcW : el.cropWidth;
  const cropHeight = displayCrop ? displayCrop.srcH : el.cropHeight;

  return (
    <div className="border-t border-panel-border pt-3 mt-1">
      <p className="text-[10px] font-mono-plex uppercase tracking-wide text-muted mb-2">
        Display mode
      </p>
      <div className="flex border border-panel-border mb-3">
        <button
          type="button"
          onClick={() => patch({ fitMode: 'contain' })}
          className={`flex-1 text-[10px] font-mono-plex uppercase py-1.5 ${
            el.fitMode === 'contain' ? 'bg-paper text-ink' : 'text-paper hover:bg-ink'
          }`}
          title="Show the whole photo, original proportions, never cropped or stretched (default)"
        >
          Fit
        </button>
        <button
          type="button"
          onClick={() => patch({ fitMode: 'cover' })}
          className={`flex-1 text-[10px] font-mono-plex uppercase py-1.5 border-l border-panel-border ${
            el.fitMode === 'cover' ? 'bg-paper text-ink' : 'text-paper hover:bg-ink'
          }`}
          title="Fill the frame edge-to-edge, cropping instead of stretching — adjust pan/zoom below"
        >
          Fill
        </button>
      </div>
      <p className="text-[9px] font-mono-plex text-muted mb-3 leading-snug">
        {el.fitMode === 'contain'
          ? 'Whole photo shown at its original proportions — never cropped or distorted.'
          : 'Frame filled edge-to-edge; the photo is cropped (not stretched) to fit.'}
      </p>

      {el.fitMode === 'cover' && (
        <>
          <p className="text-[10px] font-mono-plex uppercase tracking-wide text-muted mb-2">
            Zoom &amp; pan
          </p>
          <div className="grid grid-cols-2 gap-2 mb-3">
            <Field label="Crop X">
              <input
                type="number"
                step={0.01}
                min={0}
                max={1}
                className={inputCls}
                value={Math.round(cropX * 1000) / 1000}
                onChange={(ev) =>
                  patch({
                    cropX: Number(ev.target.value),
                    cropY,
                    cropWidth,
                    cropHeight,
                  })
                }
              />
            </Field>
            <Field label="Crop Y">
              <input
                type="number"
                step={0.01}
                min={0}
                max={1}
                className={inputCls}
                value={Math.round(cropY * 1000) / 1000}
                onChange={(ev) =>
                  patch({
                    cropX,
                    cropY: Number(ev.target.value),
                    cropWidth,
                    cropHeight,
                  })
                }
              />
            </Field>
            <Field label="Crop width">
              <input
                type="number"
                step={0.01}
                min={0.05}
                max={1}
                className={inputCls}
                value={Math.round(cropWidth * 1000) / 1000}
                onChange={(ev) =>
                  patch({
                    cropX,
                    cropY,
                    cropWidth: Number(ev.target.value),
                    cropHeight,
                  })
                }
              />
            </Field>
            <Field label="Crop height">
              <input
                type="number"
                step={0.01}
                min={0.05}
                max={1}
                className={inputCls}
                value={Math.round(cropHeight * 1000) / 1000}
                onChange={(ev) =>
                  patch({
                    cropX,
                    cropY,
                    cropWidth,
                    cropHeight: Number(ev.target.value),
                  })
                }
              />
            </Field>
          </div>
        </>
      )}

      <p className="text-[10px] font-mono-plex uppercase tracking-wide text-muted mb-2">
        Editorial effects
      </p>
      <label className="flex items-center gap-1.5 text-[10px] font-mono-plex uppercase mb-2">
        <input
          type="checkbox"
          checked={e.grayscale}
          onChange={(ev) => patchEffects({ grayscale: ev.target.checked })}
        />
        Black &amp; white
      </label>
      <Field label={`Contrast (${e.contrast})`}>
        <input
          type="range"
          min={-100}
          max={100}
          value={e.contrast}
          onChange={(ev) => patchEffects({ contrast: Number(ev.target.value) })}
          className="w-full"
        />
      </Field>
      <Field label={`Grain (${e.grain})`}>
        <input
          type="range"
          min={0}
          max={100}
          value={e.grain}
          onChange={(ev) => patchEffects({ grain: Number(ev.target.value) })}
          className="w-full"
        />
      </Field>
      <div className="flex gap-4 mb-3">
        <label className="flex items-center gap-1.5 text-[10px] font-mono-plex uppercase">
          <input
            type="checkbox"
            checked={e.photocopy}
            onChange={(ev) => patchEffects({ photocopy: ev.target.checked })}
          />
          Photocopy
        </label>
        <label className="flex items-center gap-1.5 text-[10px] font-mono-plex uppercase">
          <input
            type="checkbox"
            checked={e.halftone}
            onChange={(ev) => patchEffects({ halftone: ev.target.checked })}
          />
          Halftone
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Border (mm)">
          <input
            type="number"
            min={0}
            step={0.5}
            className={inputCls}
            value={e.borderWidth}
            onChange={(ev) => patchEffects({ borderWidth: Number(ev.target.value) })}
          />
        </Field>
        <Field label="Border color">
          <input
            type="color"
            className="w-full h-8 bg-ink border border-panel-border"
            value={e.borderColor}
            onChange={(ev) => patchEffects({ borderColor: ev.target.value })}
          />
        </Field>
      </div>
    </div>
  );
}

function ShapeControls({
  el,
  patch,
}: {
  el: ShapeElement;
  patch: (p: Partial<ShapeElement>) => void;
}) {
  return (
    <div className="border-t border-panel-border pt-3 mt-1">
      <Field label="Fill">
        <input
          type="color"
          className="w-full h-8 bg-ink border border-panel-border"
          value={el.fill}
          onChange={(e) => patch({ fill: e.target.value })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Stroke">
          <input
            type="color"
            className="w-full h-8 bg-ink border border-panel-border"
            value={el.stroke === 'transparent' ? '#000000' : el.stroke}
            onChange={(e) => patch({ stroke: e.target.value })}
          />
        </Field>
        <Field label="Stroke width">
          <input
            type="number"
            min={0}
            step={0.1}
            className={inputCls}
            value={el.strokeWidth}
            onChange={(e) => patch({ strokeWidth: Number(e.target.value) })}
          />
        </Field>
      </div>
      {el.shapeKind === 'roundRect' && (
        <Field label="Corner radius (mm)">
          <input
            type="number"
            min={0}
            step={0.5}
            className={inputCls}
            value={el.cornerRadius ?? 4}
            onChange={(e) => patch({ cornerRadius: Number(e.target.value) })}
          />
        </Field>
      )}
      {el.shapeKind === 'polygon' && (
        <Field label={`Sides (${el.polygonSides ?? 5})`}>
          <input
            type="range"
            min={3}
            max={12}
            step={1}
            value={el.polygonSides ?? 5}
            onChange={(e) => patch({ polygonSides: Number(e.target.value) })}
            className="w-full"
          />
        </Field>
      )}
    </div>
  );
}
