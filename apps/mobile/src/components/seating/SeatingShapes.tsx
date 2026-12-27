import type { SeatingPlan } from '@soirely/api-client';
import {
  CHAIR_RADIUS_CM,
  type FloorItem,
  chairStateOf,
  isRoundShape,
  rowTabAt,
} from '@soirely/domain';
import type { ReactNode } from 'react';
import { Circle, G, Path, Rect } from 'react-native-svg';

import {
  LIT_PAD,
  RING,
  ROOM_RING_STEP,
  colleagueRing,
  isRound,
  litHalf,
} from '../../kit/seatingRing.ts';
import { CHAIRS_FROM_SCALE, chairPlaces, rotationOf, turn } from '../../kit/seatingRoom.ts';
import { MIN_TAB, type ShapeLabel, TAB_WIDTH } from '../../kit/seatingRoomWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { SECTION_INK } from './SeatingMarks.tsx';

const LIT_CORNER = 12;
const TAB_CORNER = 6;
const NEAR_FROM = 0.75;
const GAP = 4;

export const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export interface ShapeLook {
  lit?: boolean;
  chosen?: boolean;
  overlap?: boolean;
  faint?: boolean;
  /** The colleagues ringed about the item itself, in the order they chose it, nearest first. */
  colleagues?: readonly Mark[];
  /** The colleagues ringed about each drawn chair, by its seat number, in the order they chose it. */
  chairs?: Readonly<Record<number, readonly Mark[]>>;
  /** The assistant's proposed seats (sc-147449): a dashed amber ring round the place, and each chair dashed. */
  proposed?: readonly number[];
}

export interface Mark {
  ink: string;
  initials: string;
}

export const PILL_WIDTH = 30;
export const PILL_HEIGHT = 22;

/** One item's or one chair's colleagues' initials, a pill per ring from the nearest out, which move together to the first of their places, each a top left, where none covers a word (sc-140932). */
export interface ShapePill {
  key: string;
  stack: { places: { x: number; y: number }[]; ink: string; words: string }[];
}

/** Where a pill may sit on a round ring whose line is centred `r` from (cx, cy): its four corners, then its right and left. */
function roundPlaces(cx: number, cy: number, r: number): { x: number; y: number }[] {
  const d = (r - RING / 2) * 0.72;

  return [
    { x: cx - d - 4, y: cy - d - PILL_HEIGHT / 2 },
    { x: cx + d + 4 - PILL_WIDTH, y: cy - d - PILL_HEIGHT / 2 },
    { x: cx - d - 4, y: cy + d - PILL_HEIGHT / 2 },
    { x: cx + d + 4 - PILL_WIDTH, y: cy + d - PILL_HEIGHT / 2 },
    { x: cx + r - PILL_WIDTH / 2, y: cy - PILL_HEIGHT / 2 },
    { x: cx - r - PILL_WIDTH / 2, y: cy - PILL_HEIGHT / 2 },
  ];
}

/** A round ring's 2 px of white inside its line, then its 3 px of colour, its inner edge `rr` from (cx, cy). */
function roundRing(key: string, cx: number, cy: number, rr: number, ink: string) {
  return (
    <G key={key}>
      <Circle cx={cx} cy={cy} r={rr} fill="none" stroke={tokens.colorCard} strokeWidth={GAP} />
      <Circle cx={cx} cy={cy} r={rr + RING / 2} fill="none" stroke={ink} strokeWidth={RING} />
    </G>
  );
}

function colourOf(plan: SeatingPlan, item: FloorItem): string {
  const colour = plan.sections.find((one) => one.id === item.one.sectionId)?.colour;

  return colour == null ? tokens.seatEdge : SECTION_INK[colour];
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
  const shape = (fill: string, stroke: string, dash = 'none') =>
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
        strokeDasharray={dash}
      />
    ) : (
      <Circle
        cx={x}
        cy={y}
        r={r}
        fill={fill}
        stroke={stroke}
        strokeWidth={edge}
        strokeDasharray={dash}
      />
    );
  if (state === 'proposed') return shape(tokens.colorAttentionWash, tokens.colorAttention, '3 2');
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
  const chairs = s >= CHAIRS_FROM_SCALE;
  const chairEdge = s >= NEAR_FROM ? 2 : 1.4;
  const round = isRound(item);
  const out: ReactNode[] = [];
  const rings: ReactNode[] = [];

  if (look.lit === true || look.chosen === true) {
    const [hx, hy] = litHalf(item, chairs);
    out.push(
      round ? (
        <Circle key="lit" cx={cx} cy={cy} r={hx * s + LIT_PAD} fill={tokens.colorAccentTint} />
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
        />
      ),
    );
  }

  if ((look.proposed?.length ?? 0) > 0) {
    const [hx, hy] = litHalf(item, chairs);
    const ring = {
      fill: 'none',
      stroke: tokens.colorAttention,
      strokeWidth: 2,
      strokeDasharray: '5 3',
    };
    out.push(
      round ? (
        <Circle key="proposed" cx={cx} cy={cy} r={hx * s + LIT_PAD} {...ring} />
      ) : (
        <Rect
          key="proposed"
          x={-hx * s - LIT_PAD}
          y={-hy * s - LIT_PAD}
          width={2 * (hx * s + LIT_PAD)}
          height={2 * (hy * s + LIT_PAD)}
          rx={LIT_CORNER}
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
            state={
              state === 'empty' && look.proposed?.includes(place.seat) === true ? 'proposed' : state
            }
            square={item.kind === 'table' && item.one.shape === 'cocktail'}
            edge={chairEdge}
          />,
        );

      const onChair = look.chairs?.[place.seat] ?? [];
      if (onChair.length > 0) {
        const stack = onChair.map((mark, k) => {
          const rr = r + 2 + 3.5 + ROOM_RING_STEP * k;
          rings.push(roundRing(`ring${place.seat}.${k}`, x, y, rr, mark.ink));

          return { places: roundPlaces(x, y, rr + RING / 2), ink: mark.ink, words: mark.initials };
        });
        pills.push({ key: `${item.one.id}.${place.seat}.colleagues`, stack });
      }
    }
  }

  const colleagues = look.colleagues ?? [];
  if (colleagues.length > 0) {
    const lit = look.lit === true || look.chosen === true;
    const stack = colleagues.map((mark, k) => {
      const { gw, gh } = colleagueRing(item, s, lit, k);
      const line = { fill: 'none', stroke: mark.ink, strokeWidth: RING };
      const bend = LIT_PAD + ROOM_RING_STEP * k;
      if (round) out.push(roundRing(`colleague${k}`, cx, cy, gw, mark.ink));
      else
        out.push(
          <G key={`colleague${k}`} transform={turned}>
            {k > 0 && (
              <Rect
                x={-gw}
                y={-gh}
                width={2 * gw}
                height={2 * gh}
                rx={bend - 1}
                fill="none"
                stroke={tokens.colorCard}
                strokeWidth={GAP}
              />
            )}
            <Rect
              x={-gw - RING / 2}
              y={-gh - RING / 2}
              width={2 * gw + RING}
              height={2 * gh + RING}
              rx={bend}
              {...line}
            />
          </G>,
        );
      if (round)
        return { places: roundPlaces(cx, cy, gw + RING / 2), ink: mark.ink, words: mark.initials };
      const rx = gw + RING / 2;
      const corner = ([px, py]: [number, number]) => ({
        x: cx + px + (px < 0 ? -4 : 4 - PILL_WIDTH),
        y: cy + py - PILL_HEIGHT / 2,
      });
      const side = ([px, py]: [number, number]) => ({
        x: cx + px - PILL_WIDTH / 2,
        y: cy + py - PILL_HEIGHT / 2,
      });
      const at = (p: [number, number]) => turn(p, rotation);

      return {
        places: [
          corner(at([-gw, -gh])),
          corner(at([gw, -gh])),
          corner(at([-gw, gh])),
          corner(at([gw, gh])),
          side(at([rx, 0])),
          side(at([-rx, 0])),
        ],
        ink: mark.ink,
        words: mark.initials,
      };
    });
    pills.push({ key: `${item.one.id}.colleagues`, stack });
  }
  out.push(...rings);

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
    <G key={item.one.id} opacity={look.faint === true ? 0.45 : 1}>
      {out}
    </G>
  );
}
