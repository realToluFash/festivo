import {
  type ColleagueRing,
  type MeasurementSystem,
  type SeatingPlan,
  chairChosenBy,
  chosenBy,
} from '@soirely/api-client';
import { type FloorItem, chairStateOf, initialsOf, isRoundShape } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type GestureResponderEvent,
  PanResponder,
  type PanResponderGestureState,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import Svg, { G, Line, Rect } from 'react-native-svg';

import { SeatingPlanHoldView } from '../../../modules/seating-plan-hold/index.ts';
import { dateLocale } from '../../i18n/index.ts';
import { fieldText, sizeText } from '../../kit/seatingArrange.ts';
import { type CaptionSize, besideLeft, rowPlace } from '../../kit/seatingCaption.ts';
import { CARD_NAME_SIZE, clearStack, nameWidth, stackPlaces } from '../../kit/seatingCard.ts';
import { fingersAfterDown, fingersAfterUp } from '../../kit/seatingHold.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { colleagueReach } from '../../kit/seatingRing.ts';
import { sayChosen, stackOn } from '../../kit/seatingPresence.ts';
import {
  CHAIRS_FROM_SCALE,
  type Floor,
  HANDLE_DRAWN,
  type Point,
  type RoomView,
  TARGET,
  type TipArea,
  chairPoints,
  detailOf,
  draggedTo,
  handleAt,
  handlePoints,
  itemAt,
  itemTarget,
  resizedBy,
  tipArea,
  tipPlace,
  toRoom,
  twisted,
  zoomAbout,
} from '../../kit/seatingRoom.ts';
import { BAR_HEIGHT, BAR_WIDTH, type ShapeLabel, roomWords } from '../../kit/seatingRoomWords.ts';
import {
  type ProposedSeats,
  proposedChairWord,
  proposedPlaceSaid,
  proposedSeatsAt,
} from '../../kit/seatingProposed.ts';
import { placeName, placeOccupancySaid } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';
import { presenceInk } from './SeatingMarks.tsx';
import { SEATING_SEGMENTS_MIN_HEIGHT } from './SeatingSegments.tsx';
import { useProposedSeats } from './proposedSeats.ts';
import {
  PILL_HEIGHT,
  PILL_WIDTH,
  type ShapeLook,
  type ShapePill,
  hidden,
  placeShape,
} from './SeatingShapes.tsx';

const WALL = 2.5;
const GRID = '#F0F0F4';
const GRID_FIVE = '#E3E3EA';
const LABEL_WIDTH = 160;
const LABEL_HEIGHT = 20;
const MOVE_FROM = 8;
const TWIST_FROM = 10;
const PINCH_STILL = 0.15;
const CHAIR_WORDS = 12;

export interface Moved {
  id: string;
  xCm: number;
  yCm: number;
}

export interface RoomTouch {
  onTapItem: (row: ListRow) => void;
  onTapChair: (row: ListRow, seat: number) => void;
  onTapFloor: (at: [number, number]) => void;
  onView: (view: RoomView) => void;
  onMoved: (row: ListRow, at: [number, number]) => void;
  onResized: (row: ListRow, size: { widthCm: number; lengthCm: number }) => void;
  onTurned: (row: ListRow, rotation: number) => void;
}

type Gesture =
  | { kind: 'pan'; view: RoomView; start: [number, number] }
  | { kind: 'move'; row: ListRow }
  | { kind: 'resize'; row: ListRow; handle: number; at: Point }
  | {
      kind: 'pinch';
      view: RoomView;
      d0: number;
      a0: number;
      mid: [number, number];
      turns: ListRow | null;
    };

type Tip = { at: [number, number] } & (
  { where: [number, number] } | { width: number; round: boolean }
);

interface Live {
  view?: RoomView;
  item?: FloorItem;
  ghost?: FloorItem;
  tip?: Tip;
}

interface Now {
  view: RoomView;
  rows: readonly ListRow[];
  room: { widthCm: number; lengthCm: number };
  chosen: string | null;
  arranging: boolean;
  snap: (cm: number) => number;
  touch: RoomTouch;
}

function withOne(item: FloorItem, change: Partial<FloorItem['one']>): FloorItem {
  return { ...item, one: { ...item.one, ...change } } as FloorItem;
}

function roomGestures(show: (live: Live | null) => void) {
  let now: Now | null = null;
  let origin: [number, number] = [0, 0];
  let gesture: Gesture | null = null;
  let live: Live | null = null;
  let down: [number, number] = [0, 0];
  const setLive = (next: Live | null) => {
    live = next;
    show(next);
  };
  const local = (e: GestureResponderEvent): [number, number] => [
    e.nativeEvent.pageX - origin[0],
    e.nativeEvent.pageY - origin[1],
  ];
  const twoOf = (e: GestureResponderEvent) => {
    const [a, b] = e.nativeEvent.touches;
    if (a == null || b == null) return null;

    return {
      d: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
      a: Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX),
      mid: [(a.pageX + b.pageX) / 2 - origin[0], (a.pageY + b.pageY) / 2 - origin[1]] as [
        number,
        number,
      ],
    };
  };
  const chosenRow = () =>
    now == null || now.chosen == null ? null : (now.rows.find((r) => r.id === now?.chosen) ?? null);
  const floorOf = (at: Now): Floor => ({ room: at.room, items: at.rows.map((r) => r.item) });
  const handleUnder = (p: [number, number]) => {
    const row = chosenRow();
    if (now == null || row == null || !now.arranging) return null;
    const floor = floorOf(now);
    const at = handleAt(row.item, now.view, floor, p[0], p[1]);
    const point = at == null ? undefined : handlePoints(row.item, now.view, floor)[at];

    return at == null || point == null ? null : { row, at, point };
  };
  const begin = (e: GestureResponderEvent) => {
    if (now == null) return;
    const view = live?.view ?? now.view;
    const two = twoOf(e);

    if (two != null) {
      const row = chosenRow();
      const turns =
        now.arranging && row?.item.kind === 'table' && row.item.one.shape !== 'round'
          ? row
          : now.arranging && row?.item.kind === 'row'
            ? row
            : null;
      gesture = { kind: 'pinch', view, d0: two.d, a0: two.a, mid: two.mid, turns };
      return;
    }
    const p = down;
    const handle = handleUnder(p);
    if (handle != null) {
      gesture = { kind: 'resize', row: handle.row, handle: handle.at, at: handle.point };
      return;
    }
    const item = now.arranging
      ? itemAt(
          now.rows.map((r) => r.item),
          toRoom(view, p[0], p[1]),
          TARGET / 2 / view.s,
        )
      : null;
    const row = item == null ? null : now.rows.find((r) => r.id === item.one.id);
    gesture = row != null ? { kind: 'move', row } : { kind: 'pan', view, start: p };
  };
  const move = (e: GestureResponderEvent, g: PanResponderGestureState) => {
    const two = twoOf(e);
    if (two != null && gesture?.kind !== 'pinch') begin(e);
    const cur = gesture;
    if (cur == null || now == null) return;
    if (cur.kind === 'pinch') {
      if (two == null) return;
      const turned = ((two.a - cur.a0) * 180) / Math.PI;
      if (
        cur.turns != null &&
        cur.turns.item.kind !== 'seat' &&
        Math.abs(turned) > TWIST_FROM &&
        Math.abs(two.d / cur.d0 - 1) < PINCH_STILL
      ) {
        setLive({
          item: withOne(cur.turns.item, {
            rotation: twisted(cur.turns.item.one.rotation, turned),
          }),
        });
        return;
      }
      setLive({ view: zoomAbout(cur.view, two.d / cur.d0, cur.mid[0], cur.mid[1]) });
      return;
    }
    if (cur.kind === 'pan') {
      setLive({ view: { ...cur.view, ox: cur.view.ox + g.dx, oy: cur.view.oy + g.dy } });
      return;
    }
    const { s } = now.view;
    if (cur.kind === 'move') {
      const at = draggedTo(cur.row.item, [g.dx, g.dy], s, now.snap, now.room);
      setLive({
        item: withOne(cur.row.item, { xCm: at[0], yCm: at[1] }),
        ghost: cur.row.item,
        tip: { at, where: at },
      });
      return;
    }
    const [x, y] = local(e);
    const size = resizedBy(cur.row.item, cur.handle, cur.at, now.view, x, y);
    if (size != null) {
      const widthCm = now.snap(size.widthCm);
      const { xCm, yCm } = cur.row.item.one;
      setLive({
        item: withOne(cur.row.item, { widthCm, lengthCm: now.snap(size.lengthCm) }),
        tip: {
          at: [xCm + widthCm / 2, yCm],
          width: widthCm,
          round: cur.row.item.kind === 'table' && isRoundShape(cur.row.item.one.shape),
        },
      });
    }
  };
  const end = (_: GestureResponderEvent, g: PanResponderGestureState) => {
    const cur = gesture;
    const shown = live;
    gesture = null;
    setLive(null);
    if (cur == null || now == null) return;
    const { touch } = now;

    if (cur.kind === 'pan') {
      if (Math.hypot(g.dx, g.dy) < MOVE_FROM) touch.onTapFloor(toRoom(cur.view, ...cur.start));
      else if (shown?.view != null) touch.onView(shown.view);
      return;
    }
    if (cur.kind === 'pinch') {
      if (shown?.view != null) touch.onView(shown.view);
      if (shown?.item != null && cur.turns != null && shown.item.kind !== 'seat')
        touch.onTurned(cur.turns, shown.item.one.rotation);
      return;
    }
    const item = shown?.item;
    if (item == null) return;
    if (cur.kind === 'move') touch.onMoved(cur.row, [item.one.xCm, item.one.yCm]);
    else if (item.kind === 'table')
      touch.onResized(cur.row, { widthCm: item.one.widthCm, lengthCm: item.one.lengthCm });
  };
  const { panHandlers } = PanResponder.create({
    onStartShouldSetPanResponderCapture: (e) => {
      down = local(e);

      return e.nativeEvent.touches.length >= 2 || handleUnder(down) != null;
    },
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: (e, g) =>
      e.nativeEvent.touches.length >= 2 || Math.hypot(g.dx, g.dy) > MOVE_FROM,
    onMoveShouldSetPanResponder: (_, g) => Math.hypot(g.dx, g.dy) > MOVE_FROM,
    onPanResponderGrant: begin,
    onPanResponderMove: move,
    onPanResponderRelease: end,
    onPanResponderTerminate: end,
    onPanResponderTerminationRequest: () => false,
  });

  return {
    panHandlers,
    sync: (next: Now) => {
      now = next;
    },
    place: (at: [number, number]) => {
      origin = at;
    },
  };
}

function chairWords(
  t: ReturnType<typeof useTranslation>['t'],
  plan: SeatingPlan,
  row: ListRow,
  seat: number,
  proposed: ProposedSeats,
): { said: string; drawn: string; dark: boolean } {
  const unusable =
    row.item.kind === 'seat' ? row.item.one.unusable : row.item.one.unusableSeats.includes(seat);
  const { state, guest } = chairStateOf(plan, row.id, seat, unusable);
  const name = guest?.fullName ?? '';
  const proposal = proposedChairWord(t, proposed, row.id, seat, state);
  if (proposal != null)
    return { said: t('seating.seatSaid', { seat, state: proposal }), drawn: '?', dark: false };
  const word =
    state === 'taken'
      ? name
      : state === 'held'
        ? t('seating.held')
        : state === 'unusable'
          ? t('seating.unusable')
          : t('seating.empty');

  return {
    said: t('seating.seatSaid', { seat, state: word }),
    drawn: state === 'taken' ? initialsOf(name) : String(seat),
    dark: state === 'taken',
  };
}

export type RoomCaption = {
  line: string;
  said: string;
  viewsEnd: number;
  /** Where Print starts at the room's top right, 0 before it is measured (sc-5034). */
  printStart: number;
  /** The line at its full size, null before it is measured. */
  size: CaptionSize | null;
  /** Its size again when it takes its own row under the view switch and Print (sc-208108). */
  row: CaptionSize | null;
  bar: { top: number; bottom: number; right: number } | null;
};

const VIEWS_BAND = tokens.spaceXl + SEATING_SEGMENTS_MIN_HEIGHT;
const NAME_LINE = 18;
const NAME_GAP = 8;
const NAME_BESIDE_VIEWS =
  tokens.spaceXl + (SEATING_SEGMENTS_MIN_HEIGHT - NAME_LINE) / 2 - tokens.spaceXxs;

function Caption({ caption, v, width }: { caption: RoomCaption; v: RoomView; width: number }) {
  const { viewsEnd, printStart, size, bar } = caption;
  const nameLine = NAME_LINE * useWindowDimensions().fontScale;
  const end = printStart > 0 ? printStart : width;
  const nameTop = v.oy - NAME_GAP - nameLine;
  const beside = viewsEnd > 0 && nameTop < VIEWS_BAND + 4;
  const under =
    !beside &&
    bar != null &&
    v.ox < bar.right &&
    nameTop + nameLine > bar.top &&
    nameTop < bar.bottom + tokens.spaceXxs;
  const row = caption.row == null ? null : rowPlace(caption.row, v, width, bar);
  const tools = beside
    ? {
        left: besideLeft(size, v.ox, viewsEnd, end),
        top: NAME_BESIDE_VIEWS,
        maxWidth: end - viewsEnd - 2 * tokens.spaceMd,
      }
    : {
        left: v.ox,
        top: under && bar != null ? bar.bottom + tokens.spaceXxs : nameTop,
        maxWidth: width - v.ox - tokens.spaceMd,
      };
  const at = row == null ? tools : { left: row.left, top: row.top, maxWidth: row.maxWidth };
  const over = row == null ? beside || under : row.over;

  return (
    <Text
      size={12.5}
      weight="semibold"
      accessibilityRole="header"
      accessibilityLabel={caption.said}
      numberOfLines={row == null ? 1 : undefined}
      style={[styles.caption, at, over && styles.captionOver]}
      testID="seating.roomCaption"
    >
      {caption.line}
    </Text>
  );
}

/** Rows are passed in the plan's reading order, so the platform reads the targets by where each stands (pm, 22 Nov 2026). */
const NO_RING: readonly ColleagueRing[] = [];
const NO_RINGS: Readonly<Record<string, readonly ColleagueRing[]>> = {};

export function SeatingRoomSurface({
  plan,
  rows,
  view,
  width,
  height,
  lit,
  chosen,
  overlaps,
  arranging,
  picking,
  snap,
  system,
  touch,
  footTops,
  caption = null,
  rings = NO_RINGS,
  onHold,
}: {
  plan: SeatingPlan;
  rows: readonly ListRow[];
  view: RoomView;
  width: number;
  height: number;
  lit: readonly string[];
  chosen: string | null;
  overlaps: readonly string[];
  arranging: boolean;
  picking: boolean;
  snap: (cm: number) => number;
  system: MeasurementSystem;
  touch: RoomTouch;
  /** The tops of the controls over the room's foot, which the drag label stays above (sc-150266). */
  footTops: readonly number[];
  caption?: RoomCaption | null;
  rings?: Readonly<Record<string, readonly ColleagueRing[]>>;
  /** Whether a finger is on the plan, so the page around it stays still while the plan moves. */
  onHold: (held: boolean) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const proposed = useProposedSeats();
  const box = useRef<ViewInstance>(null);
  const fingers = useRef<unknown[]>([]);
  const [live, setLive] = useState<Live | null>(null);
  const [gestures] = useState(() => roomGestures(setLive));

  useEffect(
    () =>
      gestures.sync({
        view,
        rows,
        room: { widthCm: plan.widthCm, lengthCm: plan.lengthCm },
        chosen,
        arranging,
        snap,
        touch,
      }),
    [gestures, view, rows, plan.widthCm, plan.lengthCm, chosen, arranging, snap, touch],
  );

  useEffect(() => () => onHold(false), [onHold]);

  const holdWith = (now: unknown[]) => {
    fingers.current = now;
    onHold(now.length > 0);
  };
  const lifted = (e: GestureResponderEvent) =>
    holdWith(fingersAfterUp(fingers.current, e.nativeEvent));

  const measure = () =>
    box.current?.measure((_x, _y, _w, _h, pageX, pageY) => gestures.place([pageX, pageY]));
  const v = live?.view ?? view;
  const detail = detailOf(v.s);
  const shownRows = rows.map((row) =>
    live?.item != null && live.item.one.id === row.id ? { ...row, item: live.item } : row,
  );
  const tabs: ShapeLabel[] = [];
  const pills: ShapePill[] = [];
  const chairs = v.s >= CHAIRS_FROM_SCALE;
  const markOf = (ring: ColleagueRing) => ({
    ink: presenceInk(ring.tone),
    initials: ring.initials,
  });
  const ghost =
    live?.ghost == null
      ? null
      : placeShape({
          plan,
          item: withOne(live.ghost, { id: `ghost.${live.ghost.one.id}` }),
          v,
          look: { faint: true },
          labels: [],
        });
  const tip = live?.tip;
  const tipWords =
    tip == null
      ? null
      : 'where' in tip
        ? t('seating.dragWhere', {
            across: fieldText(t, locale, 'position', tip.where[0], system),
            down: fieldText(t, locale, 'position', tip.where[1], system),
          })
        : t(tip.round ? 'seating.dragDiameter' : 'seating.dragWidth', {
            size: sizeText(t, locale, tip.width, system),
          });
  const shapes = shownRows.map((row) => {
    const on = rings[row.id] ?? NO_RING;
    const onChairs: Record<number, ReturnType<typeof markOf>[]> = {};
    if (chairs)
      for (const ring of on)
        if (ring.chair != null) (onChairs[ring.chair] ??= []).push(markOf(ring));
    const look: ShapeLook = {
      lit: lit.includes(row.id),
      chosen: chosen === row.id,
      overlap: overlaps.includes(row.id),
      colleagues: stackOn(on, chairs).map(markOf),
      chairs: onChairs,
      proposed: proposedSeatsAt(proposed, row.id),
    };

    return placeShape({ plan, item: row.item, v, look, labels: tabs, pills });
  });
  const { labels, bars } = roomWords(t, plan, shownRows, v, tabs, (item) => {
    const deep = stackOn(rings[item.one.id], chairs).length;

    return deep === 0
      ? null
      : colleagueReach(item, v, chosen === item.one.id || lit.includes(item.one.id), deep);
  });
  const chairLabels =
    detail === 'near'
      ? shownRows.flatMap((row) =>
          chairPoints(row.item, v).map((p) => ({
            ...p,
            words: chairWords(t, plan, row, p.seat, proposed).drawn,
          })),
        )
      : [];
  const wordBoxes = [...labels, ...chairLabels].map((one) => {
    const w = nameWidth(one.words);

    return { x: one.x - w / 2, y: one.y - LABEL_HEIGHT / 2, w, h: LABEL_HEIGHT };
  });
  const viewsEnd = caption?.viewsEnd ?? 0;
  const printStart = caption?.printStart ?? 0;
  const taken = [
    ...(viewsEnd > 0 ? [{ x: 0, y: 0, w: viewsEnd + tokens.spaceXs, h: VIEWS_BAND }] : []),
    ...(printStart > 0
      ? [
          {
            x: printStart - tokens.spaceXs,
            y: 0,
            w: width - printStart + tokens.spaceXs,
            h: VIEWS_BAND,
          },
        ]
      : []),
    ...wordBoxes,
  ];
  const canvas = { x: 0, y: 0, w: width, h: height };
  const pillsAt = pills.flatMap((one) => {
    const places = one.stack.map((pill) => pill.places);
    const placed = stackPlaces(
      places,
      clearStack(places, PILL_WIDTH, PILL_HEIGHT, taken, canvas),
      PILL_HEIGHT,
    );

    return one.stack.flatMap((pill, k) => {
      const at = placed[k];
      if (at == null) return [];
      taken.push({ ...at, w: PILL_WIDTH, h: PILL_HEIGHT });

      return [{ key: `${one.key}.${k}`, ink: pill.ink, words: pill.words, at }];
    });
  });
  const chosenRow = shownRows.find((row) => row.id === chosen);
  const handles =
    arranging && chosenRow != null
      ? handlePoints(chosenRow.item, v, {
          room: { widthCm: plan.widthCm, lengthCm: plan.lengthCm },
          items: shownRows.map((row) => row.item),
        })
      : [];
  const framed = chosenRow?.item.kind === 'table' && isRoundShape(chosenRow.item.one.shape);
  const [from, , to] = framed ? handles : [];
  const lines = [];
  for (let i = 1; i < plan.widthCm / 100; i += 1)
    lines.push(
      <Line
        key={`x${i}`}
        x1={v.ox + i * 100 * v.s}
        y1={v.oy}
        x2={v.ox + i * 100 * v.s}
        y2={v.oy + plan.lengthCm * v.s}
        stroke={i % 5 === 0 ? GRID_FIVE : GRID}
        strokeWidth={1}
      />,
    );
  for (let j = 1; j < plan.lengthCm / 100; j += 1)
    lines.push(
      <Line
        key={`y${j}`}
        x1={v.ox}
        y1={v.oy + j * 100 * v.s}
        x2={v.ox + plan.widthCm * v.s}
        y2={v.oy + j * 100 * v.s}
        stroke={j % 5 === 0 ? GRID_FIVE : GRID}
        strokeWidth={1}
      />,
    );

  const surface = (
    <View
      ref={box}
      style={styles.fill}
      onLayout={measure}
      {...gestures.panHandlers}
      onStartShouldSetResponderCapture={(e) => {
        measure();
        return gestures.panHandlers.onStartShouldSetResponderCapture?.(e) ?? false;
      }}
      onTouchStart={(e) => holdWith(fingersAfterDown(fingers.current, e.nativeEvent))}
      onTouchEnd={lifted}
      onTouchCancel={lifted}
      testID="seating.roomSurface"
    >
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} {...hidden}>
        <Rect
          x={v.ox}
          y={v.oy}
          width={plan.widthCm * v.s}
          height={plan.lengthCm * v.s}
          fill={tokens.colorCard}
        />
        {lines}
        {ghost}
        {shapes}
        {bars.map((bar) => (
          <G key={bar.key}>
            <Rect
              x={bar.x}
              y={bar.y}
              width={BAR_WIDTH}
              height={BAR_HEIGHT}
              rx={BAR_HEIGHT / 2}
              fill={tokens.colorNeutralFill}
            />
            <Rect
              x={bar.x}
              y={bar.y}
              width={BAR_WIDTH * bar.share}
              height={BAR_HEIGHT}
              rx={BAR_HEIGHT / 2}
              fill={tokens.colorInkSecondary}
            />
          </G>
        ))}
        <Rect
          x={v.ox}
          y={v.oy}
          width={plan.widthCm * v.s}
          height={plan.lengthCm * v.s}
          fill="none"
          stroke={tokens.colorInk}
          strokeWidth={WALL}
        />
        {from != null && to != null && (
          <Rect
            x={from.x}
            y={from.y}
            width={to.x - from.x}
            height={to.y - from.y}
            fill="none"
            stroke={tokens.colorAccent}
            strokeWidth={1.5}
          />
        )}
        {handles.map((h, i) => (
          <Rect
            key={`h${i}`}
            x={h.x - HANDLE_DRAWN / 2}
            y={h.y - HANDLE_DRAWN / 2}
            width={HANDLE_DRAWN}
            height={HANDLE_DRAWN}
            rx={HANDLE_DRAWN / 4.8}
            fill={tokens.colorCard}
            stroke={tokens.colorAccent}
            strokeWidth={2.4}
          />
        ))}
      </Svg>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} {...hidden}>
        {pillsAt.map((one) => (
          <View
            key={one.key}
            style={[styles.pill, { left: one.at.x, top: one.at.y, backgroundColor: one.ink }]}
          >
            <Text
              size={12}
              weight="bold"
              allowFontScaling={false}
              numberOfLines={1}
              accessible={false}
              style={styles.onDark}
            >
              {one.words}
            </Text>
          </View>
        ))}
      </View>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} {...hidden}>
        {labels.map((one) => (
          <View
            key={one.key}
            style={[
              styles.label,
              one.start === true
                ? { left: one.x, top: one.y - LABEL_HEIGHT / 2, alignItems: 'flex-start' }
                : { left: one.x - LABEL_WIDTH / 2, top: one.y - LABEL_HEIGHT / 2 },
            ]}
          >
            <Text
              size={CARD_NAME_SIZE}
              weight={one.regular === true ? 'medium' : 'bold'}
              allowFontScaling={false}
              numberOfLines={1}
              accessible={false}
              style={[
                one.secondary === true ? styles.chairWords : styles.name,
                one.plate === true && styles.plate,
              ]}
            >
              {one.words}
            </Text>
          </View>
        ))}
        {detail === 'near' &&
          shownRows.flatMap((row) =>
            chairPoints(row.item, v).map((p) => {
              const words = chairWords(t, plan, row, p.seat, proposed);

              return (
                <View
                  key={`${row.id}.${p.seat}.w`}
                  style={[
                    styles.label,
                    { left: p.x - LABEL_WIDTH / 2, top: p.y - LABEL_HEIGHT / 2 },
                  ]}
                >
                  <Text
                    size={CHAIR_WORDS}
                    weight="bold"
                    allowFontScaling={false}
                    numberOfLines={1}
                    accessible={false}
                    style={words.dark ? styles.chairOnDark : styles.chairWords}
                  >
                    {words.drawn}
                  </Text>
                </View>
              );
            }),
          )}
      </View>
      {caption != null && <Caption caption={caption} v={v} width={width} />}
      {rows.map((row) => {
        const at = itemTarget(row.item, v);
        const name =
          detail === 'near'
            ? placeName(t, row)
            : proposedPlaceSaid(t, proposed, row.id, placeName(t, row));

        return (
          <Pressable
            key={row.id}
            onPress={() => touch.onTapItem(row)}
            style={[styles.hit, at]}
            accessibilityRole="button"
            accessibilityState={{ selected: chosen === row.id || lit.includes(row.id) }}
            accessibilityLabel={placeOccupancySaid(
              t,
              chosenBy(sayChosen(t), locale, name, rings[row.id] ?? NO_RING),
              row,
            )}
            accessibilityHint={picking ? t('seating.seatHere') : undefined}
            testID={`seating.item.${row.id}`}
          />
        );
      })}
      {detail === 'near' &&
        rows.flatMap((row) =>
          chairPoints(row.item, v).map((p) => (
            <Pressable
              key={`${row.id}.${p.seat}`}
              onPress={() => touch.onTapChair(row, p.seat)}
              style={[styles.hit, styles.chair, { left: p.x - TARGET / 2, top: p.y - TARGET / 2 }]}
              accessibilityRole="button"
              accessibilityLabel={chairChosenBy(
                sayChosen(t),
                locale,
                `${placeName(t, row)}, ${chairWords(t, plan, row, p.seat, proposed).said}`,
                rings[row.id] ?? NO_RING,
                p.seat,
              )}
              testID={`seating.chair.${row.id}.${p.seat}`}
            />
          )),
        )}
      {tip != null && tipWords != null && (
        <DragTip
          words={tipWords}
          at={{ x: v.ox + tip.at[0] * v.s, y: v.oy + tip.at[1] * v.s }}
          area={tipArea({ w: width, h: height }, caption?.bar?.bottom ?? 0, footTops)}
        />
      )}
    </View>
  );

  return SeatingPlanHoldView == null ? (
    surface
  ) : (
    <SeatingPlanHoldView style={StyleSheet.absoluteFill}>{surface}</SeatingPlanHoldView>
  );
}

function DragTip({ words, at, area }: { words: string; at: Point; area: TipArea }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const place = tipPlace(at, size ?? { w: 0, h: 0 }, area);

  return (
    <View
      pointerEvents="none"
      {...hidden}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={[
        styles.tip,
        size == null && styles.unmeasured,
        { transform: [{ translateX: place.x }, { translateY: place.y }] },
      ]}
      testID="seating.dragTip"
    >
      <Text size={13} weight="semibold" accessible={false} style={styles.tipText}>
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  label: {
    position: 'absolute',
    width: LABEL_WIDTH,
    height: LABEL_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { color: tokens.colorInk, fontVariant: ['tabular-nums'] },
  plate: { backgroundColor: tokens.colorCard, paddingHorizontal: 3, borderRadius: 2 },
  chairWords: { color: tokens.colorInkSecondary, fontVariant: ['tabular-nums'] },
  chairOnDark: { color: tokens.colorInkOnDark, fontVariant: ['tabular-nums'] },
  caption: { position: 'absolute', color: tokens.colorInkSecondary },
  captionOver: {
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXxs,
    borderRadius: tokens.spaceSm,
    overflow: 'hidden',
    backgroundColor: tokens.colorCard,
  },
  hit: { position: 'absolute' },
  pill: {
    position: 'absolute',
    height: PILL_HEIGHT,
    minWidth: PILL_WIDTH,
    paddingHorizontal: 6,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onDark: { color: tokens.colorInkOnDark },
  chair: { width: TARGET, height: TARGET, borderRadius: TARGET / 2 },
  tip: {
    position: 'absolute',
    left: 0,
    top: 0,
    paddingHorizontal: tokens.spaceMd,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.spaceMd,
    backgroundColor: tokens.colorInk,
  },
  tipText: { color: tokens.colorInkOnDark, fontVariant: ['tabular-nums'] },
  unmeasured: { opacity: 0 },
});
