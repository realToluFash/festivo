import type { SeatingPlan } from '@soirely/api-client';
import { type FloorItem, isRoundShape } from '@soirely/domain';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { AtScale, Upright, toPixels } from '../../components/seating/SeatingRoomLayers.tsx';
import { SECTION_INK } from '../../components/seating/SeatingMarks.tsx';
import type { Place } from '../../kit/seatingGrips.ts';
import { type RoomView, rotationOf } from '../../kit/seatingRoom.ts';
import { tokens } from '../../theme/tokens.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import type { Box } from './seatingPadBeside.ts';
import { FRAME_PAD, TURN_OFF, cornerOf, outlineOf, padded } from './seatingPadFrame.ts';
import { COUNT, type Handle, NAME, looseWords, tableWords } from './seatingPadLabels.ts';
import { featureBox } from './seatingRoomFloor.ts';
import { HOLDS_INITIALS, chairSpots, chairsDrawn } from './seatingRoomSight.ts';
import { type Language, landmarkName } from './seatingRoomWords.ts';
import { SpaceShape } from './SeatingSpaceMark.tsx';

const BOLD = 'InstrumentSans-Bold';
const SEMIBOLD = 'InstrumentSans-SemiBold';
const MEDIUM = 'InstrumentSans-Medium';
const TABLE_FILL = '#FAFAFC';
const FLOOR_LINE = '#F0F0F5';
export const LANDMARK = '#ECECF1';
const FADED = 0.3;

export const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export type ChairLook = 'taken' | 'held' | 'empty' | 'unusable' | 'target';

function Chair({
  x,
  y,
  r,
  look,
  space,
}: {
  x: number;
  y: number;
  r: number;
  look: ChairLook;
  space: boolean;
}) {
  if (space) return <SpaceShape x={x} y={y} side={2 * r + 2} look={look} />;
  if (look === 'taken') return <Circle cx={x} cy={y} r={r} fill={tokens.seatTaken} />;
  if (look === 'target')
    return (
      <>
        <Circle
          cx={x}
          cy={y}
          r={r + 1}
          fill={tokens.colorAccentTint}
          stroke={tokens.colorAccent}
          strokeWidth={2}
        />
        <Path
          d={`M${x - 3.5} ${y}h7M${x} ${y - 3.5}v7`}
          stroke={tokens.colorAccent}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </>
    );
  const own = r - 1;
  if (look === 'held')
    return (
      <>
        <Circle
          cx={x}
          cy={y}
          r={own}
          fill={tokens.colorCard}
          stroke={tokens.seatTaken}
          strokeWidth={2}
        />
        <Path d={`M${x} ${y - own}A${own} ${own} 0 0 0 ${x} ${y + own}Z`} fill={tokens.seatTaken} />
      </>
    );
  if (look === 'unusable') {
    const k = r * 0.45;

    return (
      <>
        <Circle
          cx={x}
          cy={y}
          r={own}
          fill={tokens.seatUnusable}
          stroke={tokens.seatUnusableEdge}
          strokeWidth={2}
        />
        <Path
          d={`M${x - k} ${y - k}L${x + k} ${y + k}M${x + k} ${y - k}L${x - k} ${y + k}`}
          stroke={tokens.colorInkSecondary}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </>
    );
  }

  return (
    <Circle
      cx={x}
      cy={y}
      r={own}
      fill={tokens.colorCard}
      stroke={tokens.seatEdge}
      strokeWidth={2}
    />
  );
}

export interface ItemLook {
  ink: string;
  chairs: readonly ChairLook[];
  /** The seats that are wheelchair spaces. */
  spaces: readonly number[];
  /** In seat order, while a chair is wide enough to be read. */
  initials: readonly (string | null)[] | null;
  faded: boolean;
}

export function inkOf(plan: SeatingPlan, item: FloorItem): string {
  const colour = plan.sections.find(({ id }) => id === item.one.sectionId)?.colour;

  return colour == null ? tokens.seatEdge : SECTION_INK[colour];
}

/** Drawn again only when something about this item changes, so a room that only moved leaves it alone. */
export const ItemPicture = memo(
  function ItemPicture({ item, s, box, look }: PictureProps) {
    if (box == null) return null;
    const { left, top, width, height } = box;
    const { r, spots } = chairSpots(item, s);

    return (
      <Svg
        width={width}
        height={height}
        viewBox={`${left} ${top} ${width} ${height}`}
        style={{ position: 'absolute', left, top }}
        pointerEvents="none"
        {...hidden}
      >
        <G opacity={look.faded ? FADED : 1}>
          {item.kind === 'table' && <TableTop item={item} s={s} ink={look.ink} />}
          {(item.kind !== 'table' || chairsDrawn(s)) &&
            spots.map(({ seat, x, y }, index) => (
              <Chair
                key={seat}
                x={x}
                y={y}
                r={r}
                look={look.chairs[index] ?? 'empty'}
                space={look.spaces.includes(seat)}
              />
            ))}
        </G>
      </Svg>
    );
  },
  (a, b) =>
    a.item === b.item &&
    a.s === b.s &&
    JSON.stringify([a.box, a.look]) === JSON.stringify([b.box, b.look]),
);

interface PictureProps {
  item: FloorItem;
  s: number;
  box: Box | null;
  look: ItemLook;
}

function TableTop({
  item,
  s,
  ink,
}: {
  item: Extract<FloorItem, { kind: 'table' }>;
  s: number;
  ink: string;
}) {
  const { shape, widthCm, lengthCm, rotation } = item.one;
  const edge = { fill: TABLE_FILL, stroke: ink, strokeWidth: 2 };
  if (isRoundShape(shape)) return <Circle cx={0} cy={0} r={(widthCm / 2) * s} {...edge} />;
  const [wide, long] = [widthCm * s, lengthCm * s];

  return (
    <Rect
      x={-wide / 2}
      y={-long / 2}
      width={wide}
      height={long}
      rx={cornerOf(lengthCm, s)}
      transform={`rotate(${rotation})`}
      {...edge}
    />
  );
}

/** The words over an item. They stay level however it is turned, also while two fingers turn it. */
export const ItemWords = memo(
  function ItemWords({ place, item, name, count, wide, s, look, scale }: WordsProps) {
    const { r, spots } = chairSpots(item, s);
    const initials = r >= HOLDS_INITIALS ? look.initials : null;

    return (
      <View style={look.faded && styles.faded}>
        {item.kind === 'table' && (
          <Upright place={place} item={item} at={{ x: 0, y: 0 }}>
            <TableName item={item} name={name} count={count} wide={wide} s={s} scale={scale} />
          </Upright>
        )}
        {item.kind !== 'table' && (
          <LooseName item={item} name={name} place={place} scale={scale} s={s} />
        )}
        {initials != null &&
          spots.map(({ seat, x, y }, index) => {
            const letters = initials[index];

            return letters == null ? null : (
              <Upright key={seat} place={place} item={item} at={{ x, y }}>
                <Centred wide={2 * r} tall={2 * r}>
                  <SvgText
                    y={4.5}
                    textAnchor="middle"
                    fontFamily={BOLD}
                    fontSize={13}
                    fill={tokens.colorInkOnDark}
                  >
                    {letters}
                  </SvgText>
                </Centred>
              </Upright>
            );
          })}
      </View>
    );
  },
  (a, b) =>
    a.place === b.place &&
    a.item === b.item &&
    a.name === b.name &&
    a.count === b.count &&
    a.wide === b.wide &&
    a.s === b.s &&
    a.scale === b.scale &&
    JSON.stringify(a.look) === JSON.stringify(b.look),
);

interface WordsProps {
  place: SharedValue<Place>;
  item: FloorItem;
  name: string;
  count: string;
  /** The count's width at `COUNT`, or null until it has been measured. */
  wide: number | null;
  s: number;
  look: ItemLook;
  scale: number;
}

function Centred({
  wide,
  tall,
  children,
}: {
  wide: number;
  tall: number;
  children: React.ReactNode;
}) {
  return (
    <Svg
      width={wide}
      height={tall}
      viewBox={`${-wide / 2} ${-tall / 2} ${wide} ${tall}`}
      style={{ position: 'absolute', left: -wide / 2, top: -tall / 2 }}
      pointerEvents="none"
      {...hidden}
    >
      {children}
    </Svg>
  );
}

function TableName({
  item,
  name,
  count,
  wide,
  s,
  scale,
}: {
  item: Extract<FloorItem, { kind: 'table' }>;
  name: string;
  count: string;
  wide: number | null;
  s: number;
  scale: number;
}) {
  const { words, both, grown, slants, across, tall, room } = tableWords(item, name, {
    s,
    scale,
    count: wide,
  });
  if (words === '') return null;
  const [big, small] = [NAME * grown, COUNT * grown];
  const written = {
    y: both ? -3 * grown : 4.5 * grown,
    textAnchor: 'middle',
    fontSize: big,
  } as const;

  return (
    <Centred wide={Math.max(across, room)} tall={Math.max(tall, big * 1.4)}>
      {slants && (
        <SvgText
          {...written}
          fontFamily={BOLD}
          stroke={tokens.colorCard}
          strokeWidth={4}
          strokeLinejoin="round"
        >
          {words}
        </SvgText>
      )}
      <SvgText {...written} fontFamily={BOLD} fill={tokens.colorInk}>
        {words}
      </SvgText>
      {both && (
        <SvgText
          y={12 * grown}
          textAnchor="middle"
          fontFamily={MEDIUM}
          fontSize={small}
          fill={tokens.colorInkSecondary}
        >
          {count}
        </SvgText>
      )}
    </Centred>
  );
}

const LOOSE_WIDE = 120;
const LOOSE_TALL = 24;

function LooseName({
  item,
  name,
  place,
  scale,
  s,
}: {
  item: FloorItem;
  name: string;
  place: SharedValue<Place>;
  scale: number;
  s: number;
}) {
  const at = looseWords(item, { s, scale });
  if (at == null) return null;

  return (
    <Upright place={place} item={item} at={{ x: at.x, y: at.y }}>
      <Centred wide={2 * LOOSE_WIDE} tall={2 * LOOSE_TALL}>
        <SvgText
          y={4.5}
          textAnchor={at.anchor}
          fontFamily={SEMIBOLD}
          fontSize={at.size}
          fill={tokens.colorInkSecondary}
        >
          {name}
        </SvgText>
      </Centred>
    </Upright>
  );
}

const RING = 2.5;
const RING_OFF = 6;
const RING_OFF_FAR = 3;

const SQUARE_CORNER = 0.23;

export function ChairRing({
  x,
  y,
  r,
  s,
  space,
}: {
  x: number;
  y: number;
  r: number;
  s: number;
  space: boolean;
}) {
  const off = s >= 0.5 ? RING_OFF : RING_OFF_FAR;
  const side = 2 * (r + off) + RING;

  return (
    <View
      style={[
        styles.ring,
        {
          left: x - side / 2,
          top: y - side / 2,
          width: side,
          height: side,
          borderRadius: side * (space ? SQUARE_CORNER : 0.5),
        },
      ]}
    />
  );
}

/** What is chosen, said by its shape: a frame round the item and its chairs, a handle at each corner, and one above to turn it. */
export function ChosenFrame({
  item,
  s,
  handles,
}: {
  item: FloorItem;
  s: number;
  handles: readonly Handle[];
}) {
  const frame = padded(outlineOf(item, s), FRAME_PAD);
  const { x0, y0, x1, y1 } = frame;
  const { x0: left, y0: top, x1: right, y1: bottom } = padded(frame, TURN_OFF + 12);
  const [wide, tall, middle] = [right - left, bottom - top, (x0 + x1) / 2];
  const over = y0 - TURN_OFF;

  return (
    <View style={[styles.origin, { transform: [{ rotate: `${rotationOf(item)}deg` }] }]}>
      <Svg
        width={wide}
        height={tall}
        viewBox={`${left} ${top} ${wide} ${tall}`}
        style={{ position: 'absolute', left, top }}
        pointerEvents="none"
        {...hidden}
      >
        <Rect
          x={x0}
          y={y0}
          width={x1 - x0}
          height={y1 - y0}
          rx={14}
          fill={tokens.colorAccent}
          fillOpacity={0.06}
          stroke={tokens.colorAccent}
          strokeWidth={2}
        />
        {[
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ].map(
          ([x, y], corner) =>
            handles.includes(corner) && (
              <Circle
                key={corner}
                cx={x}
                cy={y}
                r={5.5}
                fill={tokens.colorCard}
                stroke={tokens.colorAccent}
                strokeWidth={2}
              />
            ),
        )}
        {handles.includes('turn') && (
          <>
            <Path d={`M${middle} ${y0}v-16`} stroke={tokens.colorAccent} strokeWidth={2} />
            <Circle cx={middle} cy={over} r={9} fill={tokens.colorAccent} />
            <Path
              d={`M${middle - 4} ${over}a4 4 0 1 1 1.4 3M${middle - 4.2} ${over - 3.2}v3.4h3.4`}
              fill="none"
              stroke={tokens.colorInkOnDark}
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}
      </Svg>
    </View>
  );
}

const CHIP_LETTER = 7.2;
const EXIT_LEAST = 5;
const EDGE = 1.5;

export function RoomGround({
  plan,
  view,
  language,
  scale,
}: {
  plan: SeatingPlan;
  view: RoomView;
  language: Language;
  scale: number;
}) {
  const { s } = view;
  const [wide, long] = [plan.widthCm * s, plan.lengthCm * s];
  const metres = (cm: number) => Array.from({ length: Math.ceil(cm / 100) - 1 }, (_, i) => i + 1);

  return (
    <AtScale s={s} nudge={toPixels({ x: view.ox, y: view.oy })}>
      <View style={[styles.floor, { width: wide, height: long }]} />
      {metres(plan.widthCm).map((m) => (
        <View
          key={`x${m}`}
          style={[styles.line, { left: m * 100 * s - 0.5, top: 1, width: 1, height: long - 2 }]}
        />
      ))}
      {metres(plan.lengthCm).map((m) => (
        <View
          key={`y${m}`}
          style={[styles.line, { left: 1, top: m * 100 * s - 0.5, width: wide - 2, height: 1 }]}
        />
      ))}
      {plan.features.map((feature) => (
        <Landmark
          key={feature.id}
          name={landmarkName(language, feature)}
          feature={feature}
          room={plan}
          s={s}
          scale={Math.min(scale, 1.5)}
        />
      ))}
    </AtScale>
  );
}

function Landmark({
  name,
  feature,
  room,
  s,
  scale,
}: {
  name: string;
  feature: SeatingPlan['features'][number];
  room: Pick<SeatingPlan, 'widthCm' | 'lengthCm'>;
  s: number;
  scale: number;
}) {
  const { kind, shape, xCm, yCm, widthCm, lengthCm, rotation } = feature;
  const [wide, long] = [widthCm * s, lengthCm * s];
  const [x, y] = [xCm * s, yCm * s];
  const chip = { wide: CHIP_LETTER * scale * name.length + 16, tall: 20 * scale };
  if (kind === 'exit') {
    const { box, inward } = exitAt(feature, room, s);
    const middle = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
    const off = {
      x: (box.x1 - box.x0) / 2 + OFF_EXIT + chip.wide / 2,
      y: (box.y1 - box.y0) / 2 + OFF_EXIT + chip.tall / 2,
    };

    return (
      <>
        <View
          style={[
            styles.exit,
            { left: box.x0, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 },
          ]}
        />
        <Chip
          name={name}
          {...chip}
          x={middle.x + inward.x * off.x}
          y={middle.y + inward.y * off.y}
          scale={scale}
        />
      </>
    );
  }

  return (
    <>
      <View
        style={[
          styles.landmark,
          kind === 'area' && styles.area,
          shape === 'oval' && styles.oval,
          {
            left: x - wide / 2 - EDGE / 2,
            top: y - long / 2 - EDGE / 2,
            width: wide + EDGE,
            height: long + EDGE,
            transform: [{ rotate: `${rotation}deg` }],
          },
        ]}
      />
      <Chip
        name={name}
        {...chip}
        x={x}
        y={kind === 'pillar' ? y + long / 2 + UNDER_PILLAR : y}
        scale={scale}
      />
    </>
  );
}

const OFF_EXIT = 8;
const UNDER_PILLAR = 14;

/** An exit is drawn at the wall it is nearest, at least as thick as can be seen, with its name on the side of the room. */
function exitAt(
  feature: SeatingPlan['features'][number],
  room: Pick<SeatingPlan, 'widthCm' | 'lengthCm'>,
  s: number,
) {
  const { x0, y0, x1, y1 } = featureBox(feature);
  const { widthCm, lengthCm } = room;
  const far = { left: x0, right: widthCm - x1, top: y0, bottom: lengthCm - y1 };
  const least = Math.min(...Object.values(far));
  const box = { x0: x0 * s, y0: y0 * s, x1: x1 * s, y1: y1 * s };
  const [wide, long] = [
    Math.max(EXIT_LEAST, box.x1 - box.x0),
    Math.max(EXIT_LEAST, box.y1 - box.y0),
  ];
  if (far.left === least) return { box: { ...box, x0: 0, x1: wide }, inward: { x: 1, y: 0 } };
  if (far.right === least)
    return { box: { ...box, x0: widthCm * s - wide, x1: widthCm * s }, inward: { x: -1, y: 0 } };
  if (far.top === least) return { box: { ...box, y0: 0, y1: long }, inward: { x: 0, y: 1 } };

  return { box: { ...box, y0: lengthCm * s - long, y1: lengthCm * s }, inward: { x: 0, y: -1 } };
}

function Chip({
  name,
  wide,
  tall,
  x,
  y,
  scale,
}: {
  name: string;
  wide: number;
  tall: number;
  x: number;
  y: number;
  scale: number;
}) {
  return (
    <>
      <View
        style={[
          styles.chip,
          {
            left: x - wide / 2,
            top: y - tall / 2,
            width: wide,
            height: tall,
            borderRadius: tall / 2,
          },
        ]}
      />
      <View style={[styles.origin, { left: x, top: y }]}>
        <Centred wide={wide} tall={tall}>
          <SvgText
            y={4.2 * scale}
            textAnchor="middle"
            fontFamily={SEMIBOLD}
            fontSize={12 * scale}
            fill={tokens.colorInk}
          >
            {name}
          </SvgText>
        </Centred>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  /** Never of no size: iOS then draws what is inside through the outline the view had when it was last something else. */
  origin: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 1,
    height: 1,
    transformOrigin: 'top left',
  },
  faded: { opacity: FADED },
  floor: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderWidth: EDGE,
    borderColor: BOARD.colorLine,
    borderRadius: 10,
    backgroundColor: tokens.colorCard,
  },
  line: { position: 'absolute', backgroundColor: FLOOR_LINE },
  landmark: {
    position: 'absolute',
    borderWidth: EDGE,
    borderColor: tokens.colorInk,
    borderRadius: 3,
    backgroundColor: LANDMARK,
  },
  area: { borderStyle: 'dashed' },
  oval: { borderRadius: '50%' },
  exit: { position: 'absolute', borderRadius: 1.5, backgroundColor: tokens.colorInk },
  chip: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: BOARD.colorLine,
    backgroundColor: tokens.colorCard,
  },
  ring: { position: 'absolute', borderWidth: RING, borderColor: tokens.colorAccent },
});
