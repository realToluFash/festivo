import type { SeatingPlan } from '@soirely/api-client';
import {
  CHAIR_RADIUS_CM,
  type FloorItem,
  chairStateOf,
  isRoundShape,
  rowTabAt,
  tableExtent,
} from '@soirely/domain';
import type { ReactNode } from 'react';
import { Circle, G, Path, Rect } from 'react-native-svg';

import { chairPlaces, rotationOf, turn } from '../../kit/seatingRoom.ts';
import { tokens } from '../../theme/tokens.ts';
import { SECTION_INK } from './SeatingMarks.tsx';

const LIT_PAD = 10;
const LIT_CORNER = 12;
const TAB_WIDTH = 24;
const TAB_CORNER = 6;
const MIN_TAB = 20;
const CHAIRS_FROM = 0.25;
const NEAR_FROM = 0.75;
const RING = 3;
const GAP = 4;

export const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export interface ShapeLabel {
  key: string;
  x: number;
  y: number;
  words: string;
  secondary?: boolean;
  regular?: boolean;
  start?: boolean;
}

export interface ShapeLook {
  lit?: boolean;
  chosen?: boolean;
  overlap?: boolean;
  faint?: boolean;
  colleague?: { ink: string; initials: string };
}

export const PILL_WIDTH = 30;
export const PILL_HEIGHT = 22;

/** A colleague's initials, at the first of its places, each a top left, that covers no words. */
export interface ShapePill {
  key: string;
  places: { x: number; y: number }[];
  ink: string;
  words: string;
}

function colourOf(plan: SeatingPlan, item: FloorItem): string {
  const colour = plan.sections.find((one) => one.id === item.one.sectionId)?.colour;

  return colour == null ? tokens.seatEdge : SECTION_INK[colour];
}

function litHalf(item: FloorItem, chairs: boolean): [number, number] {
  if (item.kind === 'table') {
    if (chairs) return tableExtent(item.one);
    return isRoundShape(item.one.shape)
      ? [item.one.widthCm / 2, item.one.widthCm / 2]
      : [item.one.widthCm / 2, item.one.lengthCm / 2];
  }
  if (item.kind === 'row')
    return [((item.one.seats - 1) / 2) * item.one.spacingCm + CHAIR_RADIUS_CM, CHAIR_RADIUS_CM];
  return [CHAIR_RADIUS_CM, CHAIR_RADIUS_CM];
}

function Chair({
  x,
  y,
  r,
  state,
  square,
  edge,
}: {
  x: number;
  y: number;
  r: number;
  state: string;
  square: boolean;
  edge: number;
}) {
  const shape = (fill: string, stroke: string) =>
    square ? (
      <Rect
        x={x - r}
        y={y - r}
        width={2 * r}
        height={2 * r}
        rx={r * 0.35}
        fill={fill}
        stroke={stroke}
        strokeWidth={edge}
      />
    ) : (
      <Circle cx={x} cy={y} r={r} fill={fill} stroke={stroke} strokeWidth={edge} />
    );
  if (state === 'taken') return shape(tokens.seatTaken, tokens.seatTaken);
  if (state === 'held')
    return (
      <>
        {shape(tokens.colorCard, tokens.seatTaken)}
        <Path d={`M${x} ${y - r}A${r} ${r} 0 0 0 ${x} ${y + r}Z`} fill={tokens.seatTaken} />
      </>
    );
  if (state === 'unusable') {
    const k = r * 0.45;

    return (
      <>
        {shape(tokens.seatUnusable, tokens.seatUnusableEdge)}
        <Path
          d={`M${x - k} ${y - k}L${x + k} ${y + k}M${x + k} ${y - k}L${x - k} ${y + k}`}
          stroke={tokens.colorInkSecondary}
          strokeWidth={edge}
          strokeLinecap="round"
        />
      </>
    );
  }

  return shape(tokens.colorCard, tokens.seatEdge);
}

function colleagueRing(item: FloorItem, s: number): { gw: number; gh: number } {
  const [hx, hy] = litHalf(item, s >= CHAIRS_FROM);

  return { gw: hx * s + LIT_PAD + GAP / 2, gh: hy * s + LIT_PAD + GAP / 2 };
}

/** The box, in px, that a colleague's ring about the item reaches, so its words can sit outside it. */
export function colleagueReach(
  item: FloorItem,
  v: { s: number; ox: number; oy: number },
): { x: number; y: number; w: number; h: number } {
  const { gw, gh } = colleagueRing(item, v.s);
  const rx = gw + GAP / 2 + RING;
  const ry = gh + GAP / 2 + RING;
  const round = item.kind !== 'row' && (item.kind === 'seat' || isRoundShape(item.one.shape));
  const a = (rotationOf(item) * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const n = Math.abs(Math.sin(a));
  const [hx, hy] = round ? [rx, rx] : [rx * c + ry * n, rx * n + ry * c];
  const cx = v.ox + item.one.xCm * v.s;
  const cy = v.oy + item.one.yCm * v.s;

  return { x: cx - hx, y: cy - hy, w: 2 * hx, h: 2 * hy };
}

/** A plain call, not a component: it fills `labels` before they are drawn. */
export function placeShape({
  plan,
  item,
  v,
  look,
  labels,
  pills = [],
}: {
  plan: SeatingPlan;
  item: FloorItem;
  v: { s: number; ox: number; oy: number };
  look: ShapeLook;
  labels: ShapeLabel[];
  pills?: ShapePill[];
}) {
  const { s } = v;
  const cx = v.ox + item.one.xCm * s;
  const cy = v.oy + item.one.yCm * s;
  const rotation = rotationOf(item);
  const turned = `translate(${cx} ${cy}) rotate(${rotation})`;
  const col = colourOf(plan, item);
  const chairs = s >= CHAIRS_FROM;
  const chairEdge = s >= NEAR_FROM ? 2 : 1.4;
  const round = item.kind !== 'row' && (item.kind === 'seat' || isRoundShape(item.one.shape));
  const out: ReactNode[] = [];

  if (look.lit === true || look.chosen === true) {
    const [hx, hy] = litHalf(item, chairs);
    const ring = look.chosen === true ? { stroke: tokens.colorAccent, strokeWidth: RING } : {};
    out.push(
      round ? (
        <Circle
          key="lit"
          cx={cx}
          cy={cy}
          r={hx * s + LIT_PAD}
          fill={tokens.colorAccentTint}
          {...ring}
        />
      ) : (
        <Rect
          key="lit"
          x={-hx * s - LIT_PAD}
          y={-hy * s - LIT_PAD}
          width={2 * (hx * s + LIT_PAD)}
          height={2 * (hy * s + LIT_PAD)}
          rx={LIT_CORNER}
          fill={tokens.colorAccentTint}
          transform={turned}
          {...ring}
        />
      ),
    );
  }

  if (item.kind === 'table') {
    const { widthCm, lengthCm } = item.one;
    out.push(
      isRoundShape(item.one.shape) ? (
        <Circle
          key="body"
          cx={cx}
          cy={cy}
          r={(widthCm / 2) * s}
          fill={tokens.colorCard}
          stroke={col}
          strokeWidth={chairs ? 2.2 : 2}
        />
      ) : (
        <Rect
          key="body"
          x={(-widthCm / 2) * s}
          y={(-lengthCm / 2) * s}
          width={widthCm * s}
          height={lengthCm * s}
          rx={Math.min(4, (lengthCm * s) / 4)}
          fill={tokens.colorCard}
          stroke={col}
          strokeWidth={2.2}
          transform={turned}
        />
      ),
    );
  }

  if (item.kind === 'row') {
    const [tx, ty] = turn(rowTabAt(item.one), rotation);
    const height = Math.max(MIN_TAB, 2 * CHAIR_RADIUS_CM * s);
    out.push(
      <Rect
        key="tab"
        x={cx + tx * s - TAB_WIDTH / 2}
        y={cy + ty * s - height / 2}
        width={TAB_WIDTH}
        height={height}
        rx={TAB_CORNER}
        fill={tokens.colorNeutralFill}
        stroke={col}
        strokeWidth={1.6}
      />,
    );
    labels.push({
      key: `${item.one.id}.tab`,
      x: cx + tx * s,
      y: cy + ty * s,
      words: item.one.label,
    });
  }

  if (item.kind === 'seat' && !chairs)
    out.push(
      <Circle
        key="body"
        cx={cx}
        cy={cy}
        r={Math.max(5, CHAIR_RADIUS_CM * s)}
        fill={tokens.colorCard}
        stroke={col}
        strokeWidth={1.6}
        strokeDasharray="3 2"
      />,
    );

  if (chairs) {
    const r = CHAIR_RADIUS_CM * s;
    const unusable = item.kind === 'seat' ? (item.one.unusable ? [1] : []) : item.one.unusableSeats;

    for (const place of chairPlaces(item)) {
      const [px, py] = turn([place.x, place.y], rotation);
      const x = cx + px * s;
      const y = cy + py * s;
      const { state } = chairStateOf(plan, item.one.id, place.seat, unusable.includes(place.seat));

      if (item.kind === 'seat') {
        out.push(
          <Circle
            key={`c${place.seat}`}
            cx={x}
            cy={y}
            r={r}
            fill={tokens.colorCard}
            stroke={col}
            strokeWidth={1.6}
            strokeDasharray="3 2.5"
          />,
        );
        if (state === 'taken')
          out.push(
            <Circle
              key={`t${place.seat}`}
              cx={x}
              cy={y}
              r={Math.max(2.5, r - 3)}
              fill={tokens.seatTaken}
            />,
          );
      } else
        out.push(
          <Chair
            key={`c${place.seat}`}
            x={x}
            y={y}
            r={r}
            state={state}
            square={item.kind === 'table' && item.one.shape === 'cocktail'}
            edge={chairEdge}
          />,
        );
    }
  }

  if (look.colleague != null) {
    const { gw, gh } = colleagueRing(item, s);
    const gap = { fill: 'none', stroke: tokens.colorCard, strokeWidth: GAP };
    const line = { fill: 'none', stroke: look.colleague.ink, strokeWidth: RING };
    out.push(
      round ? (
        <G key="colleague">
          <Circle cx={cx} cy={cy} r={gw} {...gap} />
          <Circle cx={cx} cy={cy} r={gw + GAP / 2 + RING / 2} {...line} />
        </G>
      ) : (
        <G key="colleague" transform={turned}>
          <Rect x={-gw} y={-gh} width={2 * gw} height={2 * gh} rx={LIT_CORNER} {...gap} />
          <Rect
            x={-gw - GAP / 2 - RING / 2}
            y={-gh - GAP / 2 - RING / 2}
            width={2 * gw + GAP + RING}
            height={2 * gh + GAP + RING}
            rx={LIT_CORNER + 2}
            {...line}
          />
        </G>
      ),
    );
    const rx = gw + GAP / 2 + RING;
    const ry = gh + GAP / 2 + RING;
    const [dx, dy] = round ? [rx * 0.72, rx * 0.72] : [rx, ry];
    const corner = ([px, py]: [number, number]) => ({
      x: cx + px + (px < 0 ? -4 : 4 - PILL_WIDTH),
      y: cy + py - PILL_HEIGHT / 2,
    });
    const side = ([px, py]: [number, number]) => ({
      x: cx + px - PILL_WIDTH / 2,
      y: cy + py - PILL_HEIGHT / 2,
    });
    const at = (p: [number, number]) => (round ? p : turn(p, rotation));
    pills.push({
      key: `${item.one.id}.colleague`,
      places: [
        corner(at([-dx, -dy])),
        corner(at([dx, -dy])),
        corner(at([-dx, dy])),
        corner(at([dx, dy])),
        side(at([rx, 0])),
        side(at([-rx, 0])),
      ],
      ink: look.colleague.ink,
      words: look.colleague.initials,
    });
  }

  if (look.overlap === true) {
    const [hx, hy] = litHalf(item, true);
    const dashed = {
      fill: 'none',
      stroke: tokens.colorAttention,
      strokeWidth: 2,
      strokeDasharray: '6 4',
    };
    out.push(
      round ? (
        <Circle key="over" cx={cx} cy={cy} r={hx * s + 6} {...dashed} />
      ) : (
        <Rect
          key="over"
          x={-hx * s - 6}
          y={-hy * s - 6}
          width={2 * hx * s + 12}
          height={2 * hy * s + 12}
          rx={8}
          transform={turned}
          {...dashed}
        />
      ),
    );
  }

  return (
    <G key={item.one.id} opacity={look.faint === true ? 0.35 : 1}>
      {out}
    </G>
  );
}
