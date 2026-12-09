import Konva from 'konva';
import { Ellipse, Line, Rect } from 'react-konva';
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
  const common = {
    x: mmToPx(element.x, zoom),
    y: mmToPx(element.y, zoom),
    rotation: element.rotation,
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
      onChange({ x: e.target.x() / (4 * zoom), y: e.target.y() / (4 * zoom) });
      onDragEnd?.();
    },
    onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
      const node = e.target;
      const scaleX = node.scaleX();
      const scaleY = node.scaleY();
      node.scaleX(1);
      node.scaleY(1);
      onChange({
        x: node.x() / (4 * zoom),
        y: node.y() / (4 * zoom),
        width: Math.max(2, (element.width * scaleX)),
        height: Math.max(2, (element.height * scaleY)),
        rotation: node.rotation(),
      });
    },
  };

  if (element.shapeKind === 'ellipse') {
    return (
      <Ellipse
        ref={registerRef as never}
        {...common}
        radiusX={mmToPx(element.width, zoom) / 2}
        radiusY={mmToPx(element.height, zoom) / 2}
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

  return (
    <Rect
      ref={registerRef as never}
      {...common}
      width={mmToPx(element.width, zoom)}
      height={mmToPx(element.height, zoom)}
      fill={element.fill}
    />
  );
}
