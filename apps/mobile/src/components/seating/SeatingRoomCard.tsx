import type { SeatingPlan } from '@soirely/api-client';
import {
  CHAIR_RADIUS_CM,
  type FloorItem,
  boxOf,
  chairStateOf,
  chairsOf,
  isRoundShape,
  rowSeatsOf,
  rowTabAt,
  tableExtent,
} from '@soirely/domain';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { CARD_NAME_SIZE, type CardView, cardNames } from '../../kit/seatingCard.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { placeName } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';
import { SECTION_INK } from './SeatingMarks.tsx';

const EDGE = 6;
const FIRST_WIDTH = 362;
const LIT_PAD = 10;
const LIT_CORNER = 12;
const WALL = 2.5;
const TAB_WIDTH = 24;
const TAB_CORNER = 6;
const MIN_TAB = 20;
const LABEL_WIDTH = 160;
const LABEL_HEIGHT = 20;
const CHAIRS_FROM = 0.25;
const NEAR_FROM = 0.75;

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

interface Label {
  key: string;
  x: number;
  y: number;
  words: string;
}

function turn([x, y]: [number, number], degrees: number): [number, number] {
  const a = (degrees * Math.PI) / 180;

  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

function colourOf(plan: SeatingPlan, item: FloorItem): string {
  const colour = plan.sections.find((one) => one.id === item.one.sectionId)?.colour;

  return colour == null ? tokens.seatEdge : SECTION_INK[colour];
}

/** Half of what a lit Tint goes about, in cm: with chairs drawn, the chairs; without, a table alone. */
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

/** One item as the demo's card draws it (sc-4027): its lit Tint, its body edged in its section's colour, and its chairs once the room is drawn large enough to show them. A plain call, not a component: it fills `labels` before they are drawn. */
function placeShape({
  plan,
  item,
  v,
  lit,
  labels,
}: {
  plan: SeatingPlan;
  item: FloorItem;
  v: CardView;
  lit: boolean;
  labels: Label[];
}) {
  const { s } = v;
  const cx = v.ox + item.one.xCm * s;
  const cy = v.oy + item.one.yCm * s;
  const rotation = item.kind === 'seat' ? 0 : item.one.rotation;
  const turned = `translate(${cx} ${cy}) rotate(${rotation})`;
  const col = colourOf(plan, item);
  const chairs = s >= CHAIRS_FROM;
  const chairEdge = s >= NEAR_FROM ? 2 : 1.4;
  const round = item.kind !== 'row' && (item.kind === 'seat' || isRoundShape(item.one.shape));
  const out: ReactNode[] = [];

  if (lit) {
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
    const places =
      item.kind === 'table'
        ? chairsOf(item.one)
        : item.kind === 'row'
          ? rowSeatsOf(item.one)
          : [{ seat: 1, x: 0, y: 0 }];

    for (const place of places) {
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

  return <G key={item.one.id}>{out}</G>;
}

/** The room read only, to find a table, drawn as the demo's card (sc-4027): the floor inside its walls, each item edged in its section's colour, and its name placed beside it. Nothing on it moves or seats, and to a screen reader it is one image (sc-4016). */
export function SeatingRoomCard({
  plan,
  rows,
  lit,
  label,
}: {
  plan: SeatingPlan;
  rows: readonly ListRow[];
  lit: readonly string[];
  label: string;
}) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(FIRST_WIDTH);
  const inner = width - tokens.spaceSm * 2;
  const v: CardView = { s: (inner - EDGE * 2) / plan.widthCm, ox: EDGE, oy: EDGE };
  const height = Math.round(plan.lengthCm * v.s) + EDGE * 2;
  const labels: Label[] = [];
  const shapes = rows.map((row) =>
    placeShape({ plan, item: row.item, v, lit: lit.includes(row.id), labels }),
  );
  const names = cardNames(
    rows.map((row) => ({
      id: row.id,
      name: placeName(t, row),
      yCm: row.item.one.yCm,
      box: boxOf(row.item),
      table: row.item.kind === 'table',
    })),
    v,
    plan,
  );

  for (const name of names) {
    const row = rows.find((one) => one.id === name.id);
    if (row != null) labels.push({ key: `${name.id}.name`, ...name, words: placeName(t, row) });
  }

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={styles.card}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      testID="seating.room"
    >
      <View style={{ width: inner, height }} {...hidden}>
        <Svg width={inner} height={height} style={StyleSheet.absoluteFill}>
          <Rect
            x={v.ox}
            y={v.oy}
            width={plan.widthCm * v.s}
            height={plan.lengthCm * v.s}
            fill={tokens.colorCard}
          />
          {shapes}
          <Rect
            x={v.ox}
            y={v.oy}
            width={plan.widthCm * v.s}
            height={plan.lengthCm * v.s}
            fill="none"
            stroke={tokens.colorInk}
            strokeWidth={WALL}
          />
        </Svg>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {labels.map((one) => (
            <View
              key={one.key}
              style={[
                styles.label,
                { left: one.x - LABEL_WIDTH / 2, top: one.y - LABEL_HEIGHT / 2 },
              ]}
            >
              <Text
                size={CARD_NAME_SIZE}
                weight="bold"
                allowFontScaling={false}
                numberOfLines={1}
                accessible={false}
                style={styles.name}
              >
                {one.words}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: tokens.spaceSm,
    borderRadius: tokens.spaceXxl,
    backgroundColor: tokens.colorInset,
    overflow: 'hidden',
  },
  label: {
    position: 'absolute',
    width: LABEL_WIDTH,
    height: LABEL_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { color: tokens.colorInk, fontVariant: ['tabular-nums'] },
});
