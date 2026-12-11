import { useEffect, useRef } from 'react';
import { Group, Image as KonvaImage, Rect } from 'react-konva';
import Konva from 'konva';
import type { ImageElement } from '../../../models/types';
import { useHTMLImage } from '../../../utils/useHTMLImage';
import { mmToPx } from '../../../utils/units';
import { computeImageFit } from '../../../utils/imageFit';

interface Props {
  element: ImageElement;
  src: string | undefined;
  zoom: number;
  isSelected: boolean;
  onSelect: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  onChange: (patch: Partial<ImageElement>) => void;
  registerRef: (node: Konva.Group | null) => void;
  onDragMove?: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd?: () => void;
}

/**
 * Renders a single image element with "object-fit"-style placement
 * (contain/cover — see computeImageFit), normalized crop and non-
 * destructive editorial effects (grayscale, contrast, grain, photocopy/
 * halftone approximations) applied via Konva's canvas filter pipeline,
 * leaving the source asset untouched.
 */
export default function ImageElementView({
  element,
  src,
  zoom,
  isSelected,
  onSelect,
  onChange,
  registerRef,
  onDragMove,
  onDragEnd,
}: Props) {
  const htmlImage = useHTMLImage(src, element.assetId);
  const imageRef = useRef<Konva.Image>(null);

  const { effects } = element;
  const hasFilters = effects.grayscale || effects.contrast !== 0 || effects.grain > 0;

  useEffect(() => {
    if (imageRef.current && hasFilters) {
      imageRef.current.cache();
      imageRef.current.getLayer()?.batchDraw();
    }
  }, [hasFilters, effects.grayscale, effects.contrast, effects.grain, htmlImage]);

  const filters = [];
  if (effects.grayscale) filters.push(Konva.Filters.Grayscale);
  if (effects.contrast !== 0) filters.push(Konva.Filters.Contrast);
  if (effects.grain > 0) filters.push(Konva.Filters.Noise);
  if (effects.photocopy) filters.push(Konva.Filters.Threshold);
  if (effects.halftone) filters.push(Konva.Filters.Posterize);

  // The Group below always represents the full element *frame* (what the
  // user drags/resizes/rotates). The image itself is placed within that
  // frame according to fitMode: in 'contain' it may be smaller than the
  // frame (letterboxed, centered) — the canvas zoom level only scales
  // pixels uniformly and never changes this fit math or the stored crop.
  const fit = htmlImage
    ? computeImageFit(element.width, element.height, htmlImage.naturalWidth, htmlImage.naturalHeight, element.fitMode, {
        cropX: element.cropX,
        cropY: element.cropY,
        cropWidth: element.cropWidth,
        cropHeight: element.cropHeight,
      })
    : undefined;

  const cropRect =
    htmlImage && fit
      ? {
          x: fit.srcX * htmlImage.naturalWidth,
          y: fit.srcY * htmlImage.naturalHeight,
          width: fit.srcW * htmlImage.naturalWidth,
          height: fit.srcH * htmlImage.naturalHeight,
        }
      : undefined;

  return (
    <Group
      ref={registerRef}
      x={mmToPx(element.x, zoom)}
      y={mmToPx(element.y, zoom)}
      width={mmToPx(element.width, zoom)}
      height={mmToPx(element.height, zoom)}
      rotation={element.rotation}
      opacity={element.opacity ?? 1}
      draggable={!element.locked}
      onClick={onSelect}
      onTap={onSelect}
      onMouseEnter={(e) => {
        const container = e.target.getStage()?.container();
        if (container && !element.locked) container.style.cursor = 'grab';
      }}
      onMouseLeave={(e) => {
        const container = e.target.getStage()?.container();
        if (container) container.style.cursor = 'default';
      }}
      onDragStart={(e) => {
        const container = e.target.getStage()?.container();
        if (container) container.style.cursor = 'grabbing';
      }}
      onDragMove={onDragMove}
      onDragEnd={(e) => {
        const container = e.target.getStage()?.container();
        if (container) container.style.cursor = 'grab';
        onChange({
          x: e.target.x() / (4 * zoom),
          y: e.target.y() / (4 * zoom),
        });
        onDragEnd?.();
      }}
      onTransformEnd={(e) => {
        const node = e.target;
        const scaleX = node.scaleX();
        const scaleY = node.scaleY();
        node.scaleX(1);
        node.scaleY(1);
        onChange({
          x: node.x() / (4 * zoom),
          y: node.y() / (4 * zoom),
          width: Math.max(5, (node.width() * scaleX) / (4 * zoom)),
          height: Math.max(5, (node.height() * scaleY) / (4 * zoom)),
          rotation: node.rotation(),
        });
      }}
    >
      {/* Invisible hit-area spanning the full frame (not just the visible
          fitted image, which may be letterboxed/smaller in 'contain' mode)
          — this is what actually makes the element clickable/selectable,
          since the image and decoration rects below are listening={false}
          to stay purely visual. */}
      <Rect width={mmToPx(element.width, zoom)} height={mmToPx(element.height, zoom)} fill="transparent" />
      {htmlImage && fit && (
        <KonvaImage
          ref={imageRef}
          image={htmlImage}
          crop={cropRect}
          x={mmToPx(fit.destX, zoom)}
          y={mmToPx(fit.destY, zoom)}
          width={mmToPx(fit.destW, zoom)}
          height={mmToPx(fit.destH, zoom)}
          filters={hasFilters ? filters : []}
          contrast={effects.contrast}
          noise={effects.grain / 100}
          threshold={0.5}
          listening={false}
        />
      )}
      {!htmlImage && (
        <Rect
          width={mmToPx(element.width, zoom)}
          height={mmToPx(element.height, zoom)}
          fill="#2a2a28"
          stroke="#555"
          dash={[4, 4]}
        />
      )}
      {element.effects.borderWidth > 0 && (
        <Rect
          width={mmToPx(element.width, zoom)}
          height={mmToPx(element.height, zoom)}
          stroke={element.effects.borderColor}
          strokeWidth={mmToPx(element.effects.borderWidth, zoom)}
          listening={false}
        />
      )}
      {isSelected && (
        <Rect
          width={mmToPx(element.width, zoom)}
          height={mmToPx(element.height, zoom)}
          stroke="#ff3366"
          strokeWidth={1.5}
          listening={false}
        />
      )}
    </Group>
  );
}
