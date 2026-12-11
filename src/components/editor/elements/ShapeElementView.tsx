import Konva from 'konva';
import { Arrow, Ellipse, Line, Rect, RegularPolygon } from 'react-konva';
import type { ShapeElement } from '../../../models/types';
import { mmToPx } from '../../../utils/units';

interface Props {
  element: ShapeElement;
  zoom: number;
  isSelected: boolean;
  onSelect: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  onChange: (patch: Partial<ShapeElement>) => void;
  registerRef: (node: Konva.Shape | null) => void;
  onDragMove?: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd?: () => void;
}

export default function ShapeElementView({
  element,
  zoom,
  isSelected,
  onSelect,
  onChange,
  registerRef,
  onDragMove,
  onDragEnd,
}: Props) {
  // Konva's Ellipse and RegularPolygon position their x/y at the shape's
  // *center* (Konva calls this "centroid" positioning), unlike Rect/Line
  // which position x/y at the top-left/start point. The zine data model
  // always stores el.x/el.y as the frame's top-left (see models/types.ts),
  // matching the PDF exporter and the page-thumbnail renderer — so for
  // centroid shapes we convert at the three boundaries (render, drag end,
  // transform end) to keep that contract intact instead of silently
  // drifting the stored position by half the frame's size on every edit.
  const isCentroid = element.shapeKind === 'ellipse' || element.shapeKind === 'polygon';
  const widthPx = mmToPx(element.width, zoom);
  const heightPx = mmToPx(element.height, zoom);
  const posX = isCentroid ? mmToPx(element.x + element.width / 2, zoom) : mmToPx(element.x, zoom);
  const posY = isCentroid ? mmToPx(element.y + element.height / 2, zoom) : mmToPx(element.y, zoom);

  const common = {
    x: posX,
    y: posY,
    rotation: element.rotation,
    opacity: element.opacity ?? 1,
    draggable: !element.locked,
    stroke: isSelected ? '#ff3366' : element.stroke,
    strokeWidth: isSelected ? Math.max(1.5, element.strokeWidth) : element.strokeWidth,
    onClick: onSelect,
    onTap: onSelect,
    onMouseEnter: (e: Konva.KonvaEventObject<MouseEvent>) => {
      const container = e.target.getStage()?.container();
      if (container && !element.locked) container.style.cursor = 'grab';
    },
    onMouseLeave: (e: Konva.KonvaEventObject<MouseEvent>) => {
      const container = e.target.getStage()?.container();
      if (container) container.style.cursor = 'default';
    },
    onDragStart: (e: Konva.KonvaEventObject<DragEvent>) => {
      const container = e.target.getStage()?.container();
      if (container) container.style.cursor = 'grabbing';
    },
    onDragMove,
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      const container = e.target.getStage()?.container();
      if (container) container.style.cursor = 'grab';
      const x = isCentroid
        ? e.target.x() / (4 * zoom) - element.width / 2
        : e.target.x() / (4 * zoom);
      const y = isCentroid
        ? e.target.y() / (4 * zoom) - element.height / 2
        : e.target.y() / (4 * zoom);
      onChange({ x, y });
      onDragEnd?.();
    },
    onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
      const node = e.target;
      const scaleX = node.scaleX();
      const scaleY = node.scaleY();
      node.scaleX(1);
      node.scaleY(1);
      const newWidth = Math.max(2, element.width * scaleX);
      const newHeight = Math.max(2, element.height * scaleY);
      const x = isCentroid ? node.x() / (4 * zoom) - newWidth / 2 : node.x() / (4 * zoom);
      const y = isCentroid ? node.y() / (4 * zoom) - newHeight / 2 : node.y() / (4 * zoom);
      onChange({
        x,
        y,
        width: newWidth,
        height: newHeight,
        rotation: node.rotation(),
      });
    },
  };

  if (element.shapeKind === 'ellipse') {
    return (
      <Ellipse
        ref={registerRef as never}
        {...common}
        radiusX={widthPx / 2}
        radiusY={heightPx / 2}
        fill={element.fill}
      />
    );
  }

  if (element.shapeKind === 'polygon') {
    return (
      <RegularPolygon
        ref={registerRef as never}
        {...common}
        sides={Math.max(3, Math.min(12, element.polygonSides ?? 5))}
        radius={Math.min(widthPx, heightPx) / 2}
        fill={element.fill}
      />
    );
  }

  if (element.shapeKind === 'line') {
    return (
      <Line
        ref={registerRef as never}
        {...common}
        points={(element.points ?? [0, 0, element.width, 0]).map((p) => mmToPx(p, zoom))}
      />
    );
  }

  if (element.shapeKind === 'arrow') {
    return (
      <Arrow
        ref={registerRef as never}
        {...common}
        points={(element.points ?? [0, 0, element.width, 0]).map((p) => mmToPx(p, zoom))}
        pointerLength={Math.max(6, mmToPx(4, zoom))}
        pointerWidth={Math.max(6, mmToPx(4, zoom))}
        fill={element.stroke !== 'transparent' ? element.stroke : element.fill}
      />
    );
  }

  return (
    <Rect
      ref={registerRef as never}
      {...common}
      width={widthPx}
      height={heightPx}
      cornerRadius={element.shapeKind === 'roundRect' ? mmToPx(element.cornerRadius ?? 4, zoom) : 0}
      fill={element.fill}
    />
  );
}

