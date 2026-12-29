import type { ChairState } from '@soirely/domain';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { ChairMark } from '../../components/seating/SeatingMarks.tsx';
import { tokens } from '../../theme/tokens.ts';

const EDGE = 1.5;
const CORNER = 0.16;
const GLYPH = 0.7;
const GLYPH_BOX = 16;

const FREE = { fill: tokens.colorCard, edge: tokens.colorInk, ink: tokens.colorInk };
const TAKEN = { fill: tokens.seatTaken, edge: tokens.seatTaken, ink: tokens.colorInkOnDark };
const TARGET = { fill: tokens.colorAccentTint, edge: tokens.colorAccent, ink: tokens.colorAccent };

/** A wheelchair space as the website draws it, told from a chair by its shape. */
export function SpaceShape({
  x,
  y,
  side,
  look,
}: {
  x: number;
  y: number;
  side: number;
  look: ChairState | 'target';
}) {
  const { fill, edge, ink } = look === 'taken' ? TAKEN : look === 'target' ? TARGET : FREE;
  const wide = side - EDGE;
  const glyph = side * GLYPH;

  return (
    <>
      <Rect
        x={x - wide / 2}
        y={y - wide / 2}
        width={wide}
        height={wide}
        rx={side * CORNER}
        fill={fill}
        stroke={edge}
        strokeWidth={EDGE}
      />
      <G
        transform={`translate(${x - glyph / 2} ${y - glyph / 2}) scale(${glyph / GLYPH_BOX})`}
        fill="none"
        stroke={ink}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Circle cx={7} cy={2.4} r={1.5} />
        <Path d="M7 4.6v5h4.4l1.6 4M7 7h3.6" />
        <Path d="M5 7.6a4 4 0 1 0 5.6 4.6" />
      </G>
    </>
  );
}

export function SeatMark({
  state,
  space,
  side,
}: {
  state: ChairState;
  space: boolean;
  side: number;
}) {
  if (!space) return <ChairMark state={state} side={side} />;

  return (
    <Svg
      width={side}
      height={side}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SpaceShape x={side / 2} y={side / 2} side={side} look={state} />
    </Svg>
  );
}
