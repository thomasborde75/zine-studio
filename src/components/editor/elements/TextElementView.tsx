import Konva from 'konva';
import { Group, Rect, Text as KonvaText } from 'react-konva';
import type { TextElement } from '../../../models/types';
import { mmToPx } from '../../../utils/units';

interface Props {
  element: TextElement;
  zoom: number;
  isSelected: boolean;
  onSelect: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  onChange: (patch: Partial<TextElement>) => void;
  registerRef: (node: Konva.Group | null) => void;
  onDragMove?: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd?: () => void;
}

/**
 * Renders a text block as a frame Group (same pattern as ImageElementView)
 * rather than a bare Konva.Text, so background chips, faux-stroke outline,
 * drop shadow and the selection indicator can all be layered independently
 * without fighting over Konva.Text's own single stroke/shadow props.
 */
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
  const widthPx = mmToPx(element.width, zoom);
  const heightPx = mmToPx(element.height, zoom);
  const hasBackground = !!element.backgroundColor && element.backgroundColor !== 'transparent';
  const hasOutline = (element.outlineWidth ?? 0) > 0;
  const hasShadow = !!element.shadowColor && element.shadowColor !== 'transparent';

  return (
    <Group
      ref={registerRef}
      x={mmToPx(element.x, zoom)}
      y={mmToPx(element.y, zoom)}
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
    >
      {/* Invisible hit-area spanning the full frame, so the textbox stays
          clickable/draggable everywhere within its bounds even when the
          text itself only fills part of it (short line, left-aligned...). */}
      <Rect width={widthPx} height={heightPx} fill="transparent" />
      {hasBackground && (
        <Rect width={widthPx} height={heightPx} fill={element.backgroundColor} listening={false} />
      )}
      {hasShadow && (
        <KonvaText
          width={widthPx}
          height={heightPx}
          x={mmToPx(element.shadowOffsetX ?? 0, zoom)}
          y={mmToPx(element.shadowOffsetY ?? 0, zoom)}
          text={displayText}
          fontFamily={element.fontFamily}
          fontSize={element.fontSize * zoom * 1.333}
          fontStyle={`${element.italic ? 'italic' : 'normal'} ${element.fontWeight}`}
          letterSpacing={element.letterSpacing}
          lineHeight={element.lineHeight}
          align={element.align}
          fill={element.shadowColor}
          shadowColor={element.shadowColor}
          shadowBlur={element.shadowBlur ?? 0}
          listening={false}
        />
      )}
      {hasOutline && (
        <KonvaText
          width={widthPx}
          height={heightPx}
          text={displayText}
          fontFamily={element.fontFamily}
          fontSize={element.fontSize * zoom * 1.333}
          fontStyle={`${element.italic ? 'italic' : 'normal'} ${element.fontWeight}`}
          letterSpacing={element.letterSpacing}
          lineHeight={element.lineHeight}
          align={element.align}
          fill="transparent"
          stroke={element.outlineColor}
          strokeWidth={mmToPx(element.outlineWidth ?? 0, zoom) * 2}
          listening={false}
        />
      )}
      <KonvaText
        width={widthPx}
        height={heightPx}
        text={displayText}
        fontFamily={element.fontFamily}
        fontSize={element.fontSize * zoom * 1.333}
        fontStyle={`${element.italic ? 'italic' : 'normal'} ${element.fontWeight}`}
        letterSpacing={element.letterSpacing}
        lineHeight={element.lineHeight}
        align={element.align}
        fill={element.color}
        listening={false}
      />
      {isSelected && (
        <Rect
          width={widthPx}
          height={heightPx}
          stroke="#ff3366"
          strokeWidth={1.5}
          dash={[4, 4]}
          listening={false}
        />
      )}
    </Group>
  );
}
