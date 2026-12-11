import { useEffect, useMemo, useRef, useState } from 'react';
import { Group, Layer, Line, Rect, Stage, Transformer } from 'react-konva';
import Konva from 'konva';
import { useProjectStore } from '../../store/useProjectStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { A5_HEIGHT_MM, A5_WIDTH_MM, type ZineElement } from '../../models/types';
import { mmToPx } from '../../utils/units';
import { createGrainTileImage } from '../../utils/grainTexture';
import { computeSizeSnap, computeSnapPosition, type SnapGuides } from '../../utils/snapping';
import { computeElementBoundsMm, isElementOverflowingPage } from '../../utils/elementBounds';
import ImageElementView from './elements/ImageElementView';
import TextElementView from './elements/TextElementView';
import ShapeElementView from './elements/ShapeElementView';

const PAGE_GAP_PX = 24;

export default function PageCanvas() {
  const project = useProjectStore((s) => s.project);
  const currentPageIndex = useProjectStore((s) => s.currentPageIndex);
  const viewMode = useProjectStore((s) => s.viewMode);
  const zoom = useProjectStore((s) => s.zoom);
  const zoomIsManual = useProjectStore((s) => s.zoomIsManual);
  const selectedElementIds = useProjectStore((s) => s.selectedElementIds);
  const selectElements = useProjectStore((s) => s.selectElements);
  const updateElement = useProjectStore((s) => s.updateElement);
  const images = useLibraryStore((s) => s.images);

  const assetUrlById = useMemo(() => {
    const map = new Map<string, string>();
    for (const img of images) map.set(img.asset.id, img.objectUrl);
    return map;
  }, [images]);

  const transformerRef = useRef<Konva.Transformer>(null);
  const layerRef = useRef<Konva.Layer>(null);
  const nodeRefs = useRef<Map<string, Konva.Node>>(new Map());
  const containerRef = useRef<HTMLDivElement>(null);
  const [grainTileImage, setGrainTileImage] = useState<HTMLImageElement | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuides>({ v: [], h: [] });

  useEffect(() => {
    let cancelled = false;
    void createGrainTileImage().then((img) => {
      if (!cancelled) setGrainTileImage(img);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const pagesToShow = useMemo(() => {
    if (!project) return [];
    if (viewMode === 'single') return [project.pages[currentPageIndex]].filter(Boolean);
    // Spread view: pair pages (0,1), (2,3), ... like an open booklet.
    const base = currentPageIndex % 2 === 0 ? currentPageIndex : currentPageIndex - 1;
    return [project.pages[base], project.pages[base + 1]].filter(Boolean);
  }, [project, currentPageIndex, viewMode]);

  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    const nodes = selectedElementIds
      .map((id) => nodeRefs.current.get(id))
      .filter((n): n is Konva.Node => !!n);
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selectedElementIds, pagesToShow]);

  // The browser's default canvas downscale filter is low quality, which
  // makes high-resolution source photos look soft/aliased whenever an
  // image element is smaller than the full page (grids, collages, etc).
  // Request the browser's best downsampling algorithm instead.
  useEffect(() => {
    const ctx = layerRef.current?.getContext()?._context;
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    layerRef.current?.batchDraw();
  });

  // Delete/Backspace removes the currently selected element(s) — e.g. a
  // photo once it's been placed on the page — as long as focus isn't in a
  // text input/textarea/contentEditable field (so typing a caption or
  // adjusting a crop value in the properties panel never deletes anything).
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const active = document.activeElement;
      const isEditingText =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          (active as HTMLElement).isContentEditable);
      if (isEditingText) return;

      const state = useProjectStore.getState();
      const currentPage = state.project?.pages[state.currentPageIndex];
      if (!currentPage || state.selectedElementIds.length === 0) return;
      e.preventDefault();
      state.deleteElements(currentPage.id, state.selectedElementIds);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Auto-fit the page(s) to the available viewport so editing never shows
  // a cropped page or a half-empty canvas by default: the zoom level is
  // computed from the center panel's actual on-screen size rather than a
  // fixed 100%. This only runs until the user manually changes zoom
  // (zoomIsManual) or switches single/spread view (which resets it), so a
  // deliberate manual zoom is never fought on a later window resize.
  useEffect(() => {
    function computeAndApplyFit() {
      if (useProjectStore.getState().zoomIsManual) return;
      const el = containerRef.current;
      if (!el || pagesToShow.length === 0) return;
      const PADDING_PX = 48;
      const availW = Math.max(50, el.clientWidth - PADDING_PX);
      const availH = Math.max(50, el.clientHeight - PADDING_PX);
      const count = pagesToShow.length;
      const naturalPageW = mmToPx(A5_WIDTH_MM, 1);
      const naturalPageH = mmToPx(A5_HEIGHT_MM, 1);
      const naturalTotalW = count * naturalPageW + (count - 1) * PAGE_GAP_PX;
      const fitZoom = Math.min(availW / naturalTotalW, availH / naturalPageH);
      if (Number.isFinite(fitZoom) && fitZoom > 0) {
        useProjectStore.getState().setAutoFitZoom(fitZoom);
      }
    }
    computeAndApplyFit();
    const el = containerRef.current;
    if (!el) return;
    const resizeObserver = new ResizeObserver(() => computeAndApplyFit());
    resizeObserver.observe(el);
    return () => resizeObserver.disconnect();
  }, [pagesToShow.length, viewMode, zoomIsManual]);

  if (!project || pagesToShow.length === 0) return null;

  const allowOverflow = project.settings.allowOverflow;
  const pageWidthPx = mmToPx(A5_WIDTH_MM, zoom);
  const pageHeightPx = mmToPx(A5_HEIGHT_MM, zoom);
  const stageWidth = pagesToShow.length * pageWidthPx + (pagesToShow.length - 1) * PAGE_GAP_PX;
  const stageHeight = pageHeightPx;
  const pageGuidesPx: SnapGuides = { v: [0, pageWidthPx / 2, pageWidthPx], h: [0, pageHeightPx / 2, pageHeightPx] };

  /** Sibling element rects (page-local px, same space as node.x()/y()) used as snap targets. */
  function getSiblingRectsPx(pageId: string, excludeId: string) {
    const page = project!.pages.find((p) => p.id === pageId);
    if (!page) return [];
    return page.elements
      .filter((e) => e.id !== excludeId)
      .map((e) => ({
        left: mmToPx(e.x, zoom),
        top: mmToPx(e.y, zoom),
        width: mmToPx(e.width, zoom),
        height: mmToPx(e.height, zoom),
      }));
  }

  /**
   * Canva-style magnetic alignment: while dragging, snaps the element's
   * edges/center to sibling edges/centers or the page edges/center, and
   * shows the matched guide line(s) for as long as the drag continues.
   */
  function handleElementDragMove(pageId: string, elementId: string, pIdx: number, node: Konva.Node) {
    const siblings = getSiblingRectsPx(pageId, elementId);
    const moving = { left: node.x(), top: node.y(), width: node.width(), height: node.height() };
    const result = computeSnapPosition(moving, siblings, pageGuidesPx);
    if (result.dx !== 0) node.x(node.x() + result.dx);
    if (result.dy !== 0) node.y(node.y() + result.dy);
    const offsetX = pIdx * (pageWidthPx + PAGE_GAP_PX);
    setSnapGuides({
      v: result.guides.v.map((x) => x + offsetX),
      h: result.guides.h,
    });
  }

  function clearSnapGuides() {
    setSnapGuides({ v: [], h: [] });
  }

  /**
   * Canva-style "sticks to the same size": after a resize commits, if the
   * new width/height is close to another element's on the same page,
   * snap to that exact size instead of requiring pixel-perfect dragging.
   */
  function applySizeSnap<T extends Partial<ZineElement>>(pageId: string, elementId: string, patch: T): T {
    if (patch.width === undefined && patch.height === undefined) return patch;
    const page = project!.pages.find((p) => p.id === pageId);
    if (!page) return patch;
    const siblings = page.elements.filter((e) => e.id !== elementId);
    const next = { ...patch };
    const SIZE_SNAP_THRESHOLD_MM = 3;
    if (next.width !== undefined) {
      next.width = computeSizeSnap(
        next.width,
        siblings.map((s) => s.width),
        SIZE_SNAP_THRESHOLD_MM,
      );
    }
    if (next.height !== undefined) {
      next.height = computeSizeSnap(
        next.height,
        siblings.map((s) => s.height),
        SIZE_SNAP_THRESHOLD_MM,
      );
    }
    return next;
  }

  function renderElement(pageId: string, el: ZineElement, pIdx: number) {
    const isSelected = selectedElementIds.includes(el.id);
    const onSelect = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      e.cancelBubble = true;
      const additive = (e.evt as MouseEvent).shiftKey;
      if (additive) {
        const next = isSelected
          ? selectedElementIds.filter((id) => id !== el.id)
          : [...selectedElementIds, el.id];
        selectElements(next);
      } else {
        selectElements([el.id]);
      }
    };
    const registerRef = (node: Konva.Node | null) => {
      if (node) nodeRefs.current.set(el.id, node);
      else nodeRefs.current.delete(el.id);
    };
    const onDragMove = (e: Konva.KonvaEventObject<DragEvent>) => handleElementDragMove(pageId, el.id, pIdx, e.target);

    if (el.type === 'image') {
      return (
        <ImageElementView
          key={el.id}
          element={el}
          src={assetUrlById.get(el.assetId)}
          zoom={zoom}
          isSelected={isSelected}
          onSelect={onSelect}
          onChange={(patch) => updateElement(pageId, el.id, applySizeSnap(pageId, el.id, patch))}
          registerRef={registerRef as (n: Konva.Group | null) => void}
          onDragMove={onDragMove}
          onDragEnd={clearSnapGuides}
        />
      );
    }
    if (el.type === 'text') {
      return (
        <TextElementView
          key={el.id}
          element={el}
          zoom={zoom}
          isSelected={isSelected}
          onSelect={onSelect}
          onChange={(patch) => updateElement(pageId, el.id, applySizeSnap(pageId, el.id, patch))}
          registerRef={registerRef as (n: Konva.Group | null) => void}
          onDragMove={onDragMove}
          onDragEnd={clearSnapGuides}
        />
      );
    }
    return (
      <ShapeElementView
        key={el.id}
        element={el}
        zoom={zoom}
        isSelected={isSelected}
        onSelect={onSelect}
        onChange={(patch) => updateElement(pageId, el.id, applySizeSnap(pageId, el.id, patch))}
        registerRef={registerRef as (n: Konva.Shape | null) => void}
        onDragMove={onDragMove}
        onDragEnd={clearSnapGuides}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className="h-full w-full overflow-auto scrollbar-thin bg-[#050505] texture-noise"
    >
      {/* Inner wrapper only acts as a flex centering box while its content
          (the Stage) fits in the scroll container's view; once the Stage
          is larger (e.g. the user zoomed in past the auto-fit level), this
          wrapper simply grows to match it instead of centering, so the
          outer overflow-auto container can scroll to every edge rather
          than clipping part of the page on both sides (a known pitfall of
          centering an overflowing child directly inside a flex/grid
          scroll container). */}
      <div className="min-w-full min-h-full flex items-center justify-center p-6">
        <Stage
          width={stageWidth}
          height={stageHeight}
          onMouseDown={(e) => {
            if (e.target === e.target.getStage()) selectElements([]);
          }}
          className="shadow-[0_30px_60px_rgba(0,0,0,0.6)]"
        >
          <Layer ref={layerRef}>
            {pagesToShow.map((page, pIdx) => (
            <Rect
              key={page.id}
              x={pIdx * (pageWidthPx + PAGE_GAP_PX)}
              y={0}
              width={pageWidthPx}
              height={pageHeightPx}
              fill={page.background.color}
              stroke="#000"
              strokeWidth={1}
            />
          ))}
          {pagesToShow.map((page, pIdx) => {
            const offsetX = pIdx * (pageWidthPx + PAGE_GAP_PX);
            return (
              <Group
                key={`elements-${page.id}`}
                x={offsetX}
                // Confines every element's visible pixels to its own page
                // bounds by default, so dropping/resizing a photo near an
                // edge can never silently bleed onto the neighbouring page
                // in spread view. Toggled off project-wide via the
                // "Overflow" button in the toolbar for deliberate bleed
                // compositions.
                clipFunc={
                  allowOverflow
                    ? undefined
                    : (ctx) => {
                        ctx.rect(0, 0, pageWidthPx, pageHeightPx);
                      }
                }
              >
                {[...page.elements]
                  .sort((a, b) => a.zIndex - b.zIndex)
                  .map((el) => renderElement(page.id, el, pIdx))}
              </Group>
            );
          })}
          {/* Discreet red dashed outline on any element whose frame crosses
              its page's edge — shown regardless of the clip toggle, so the
              user always notices an overflow even while "Overflow: free"
              is active and nothing is visually clipped. */}
          {pagesToShow.map((page, pIdx) => {
            const offsetX = pIdx * (pageWidthPx + PAGE_GAP_PX);
            return page.elements
              .filter((el) => isElementOverflowingPage(el))
              .map((el) => {
                const b = computeElementBoundsMm(el);
                return (
                  <Rect
                    key={`overflow-${el.id}`}
                    x={offsetX + mmToPx(b.minX, zoom)}
                    y={mmToPx(b.minY, zoom)}
                    width={mmToPx(b.maxX - b.minX, zoom)}
                    height={mmToPx(b.maxY - b.minY, zoom)}
                    stroke="#ff3366"
                    strokeWidth={1.5}
                    dash={[6, 4]}
                    listening={false}
                  />
                );
              });
          })}
          {pagesToShow.map(
            (page, pIdx) =>
              page.background.grain &&
              grainTileImage && (
                <Rect
                  key={`grain-${page.id}`}
                  x={pIdx * (pageWidthPx + PAGE_GAP_PX)}
                  y={0}
                  width={pageWidthPx}
                  height={pageHeightPx}
                  fillPatternImage={grainTileImage}
                  fillPatternRepeat="repeat"
                  opacity={page.background.grainIntensity / 100}
                  listening={false}
                />
              ),
          )}
          {snapGuides.v.map((x) => (
            <Line
              key={`snap-v-${x}`}
              points={[x, 0, x, stageHeight]}
              stroke="#ff3366"
              strokeWidth={1}
              dash={[4, 4]}
              listening={false}
            />
          ))}
          {snapGuides.h.map((y) => (
            <Line
              key={`snap-h-${y}`}
              points={[0, y, stageWidth, y]}
              stroke="#ff3366"
              strokeWidth={1}
              dash={[4, 4]}
              listening={false}
            />
          ))}
          <Transformer
            ref={transformerRef}
            rotateEnabled
            flipEnabled={false}
            boundBoxFunc={(oldBox, newBox) =>
              newBox.width < 10 || newBox.height < 10 ? oldBox : newBox
            }
          />
        </Layer>
      </Stage>
      </div>
    </div>
  );
}
