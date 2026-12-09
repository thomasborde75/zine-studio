import Konva from 'konva';
import { Text as KonvaText } from 'react-konva';
import type { TextElement } from '../../../models/types';
import { mmToPx } from '../../../utils/units';

interface Props {
  element: TextElement;
  zoom: number;
  isSelected: boolean;
  onSelect: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  onChange: (patch: Partial<TextElement>) => void;
  registerRef: (node: Konva.Text | null) => void;
  onDragMove?: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd?: () => void;
}

export default function TextElementView({
  element,
  zoom,
  isSelected,
  onSelect,
  onChange,
  registerRef,
  onDragMove,
  onDragEnd,
}: Props) {
  const displayText = element.uppercase ? element.text.toUpperCase() : element.text;

  return (
    <KonvaText
      ref={registerRef}
      x={mmToPx(element.x, zoom)}
      y={mmToPx(element.y, zoom)}
      width={mmToPx(element.width, zoom)}
      height={mmToPx(element.height, zoom)}
      rotation={element.rotation}
      text={displayText}
      fontFamily={element.fontFamily}
      fontSize={element.fontSize * zoom * 1.333}
      fontStyle={`${element.italic ? 'italic' : 'normal'} ${element.fontWeight}`}
      letterSpacing={element.letterSpacing}
      lineHeight={element.lineHeight}
      align={element.align}
      fill={element.color}
      draggable={!element.locked}
      stroke={isSelected ? '#ff3366' : undefined}
      strokeWidth={isSelected ? 0.6 : 0}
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
        onChange({ x: e.target.x() / (4 * zoom), y: e.target.y() / (4 * zoom) });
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
          width: Math.max(10, (node.width() * scaleX) / (4 * zoom)),
          height: Math.max(10, (node.height() * scaleY) / (4 * zoom)),
          rotation: node.rotation(),
        });
      }}
    />
  );
}
