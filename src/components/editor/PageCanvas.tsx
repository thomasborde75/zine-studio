import { useEffect, useMemo, useRef, useState } from 'react';
import { Group, Layer, Rect, Stage, Transformer } from 'react-konva';
import Konva from 'konva';
import { useProjectStore } from '../../store/useProjectStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { A5_HEIGHT_MM, A5_WIDTH_MM, type ZineElement } from '../../models/types';
import { mmToPx } from '../../utils/units';
import { createGrainTileImage } from '../../utils/grainTexture';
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

  const pageWidthPx = mmToPx(A5_WIDTH_MM, zoom);
  const pageHeightPx = mmToPx(A5_HEIGHT_MM, zoom);
  const stageWidth = pagesToShow.length * pageWidthPx + (pagesToShow.length - 1) * PAGE_GAP_PX;
  const stageHeight = pageHeightPx;

  function renderElement(pageId: string, el: ZineElement) {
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

    if (el.type === 'image') {
      return (
        <ImageElementView
          key={el.id}
          element={el}
          src={assetUrlById.get(el.assetId)}
          zoom={zoom}
          isSelected={isSelected}
          onSelect={onSelect}
          onChange={(patch) => updateElement(pageId, el.id, patch)}
          registerRef={registerRef as (n: Konva.Group | null) => void}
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
          onChange={(patch) => updateElement(pageId, el.id, patch)}
          registerRef={registerRef as (n: Konva.Text | null) => void}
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
        onChange={(patch) => updateElement(pageId, el.id, patch)}
        registerRef={registerRef as (n: Konva.Shape | null) => void}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className="h-full w-full flex items-center justify-center overflow-auto scrollbar-thin bg-[#050505] texture-noise"
    >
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
          {pagesToShow.map((page, pIdx) =>
            [...page.elements]
              .sort((a, b) => a.zIndex - b.zIndex)
              .map((el) => (
                <GroupOffset key={el.id} offsetX={pIdx * (pageWidthPx + PAGE_GAP_PX)}>
                  {renderElement(page.id, el)}
                </GroupOffset>
              )),
          )}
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
  );
}

/**
 * Thin wrapper that offsets a single child node horizontally by `offsetX`
 * without introducing a nested Konva.Group coordinate space mismatch for
 * drag/transform math (children still compute positions in page-local mm).
 */
function GroupOffset({ offsetX, children }: { offsetX: number; children: React.ReactNode }) {
  if (offsetX === 0) return <>{children}</>;
  return (
    <Group x={offsetX} listening>
      {children}
    </Group>
  );
}
