import { type ColleagueRing, type SeatingPlan, chairChosenBy, chosenBy } from '@soirely/api-client';
import {
  CHAIR_RADIUS_CM,
  type FloorItem,
  boxOf,
  chairStateOf,
  initialsOf,
  isRoundShape,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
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
} from 'react-native';
import Svg, { G, Line, Rect } from 'react-native-svg';

import { dateLocale } from '../../i18n/index.ts';
import { CARD_NAME_SIZE, cardNames, clearPlace, nameWidth } from '../../kit/seatingCard.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { ringedBy, sayChosen } from '../../kit/seatingPresence.ts';
import {
  HANDLE_DRAWN,
  type RoomView,
  TARGET,
  chairPoints,
  detailOf,
  handleAt,
  handlePoints,
  itemAt,
  itemTarget,
  resizedBy,
  toRoom,
  twisted,
  zoomAbout,
} from '../../kit/seatingRoom.ts';
import {
  BAR_BELOW,
  BAR_HEIGHT,
  BAR_WIDTH,
  COUNT_BELOW,
  type RingBox,
  lettersBox,
  nameAt,
  wordsApart,
  wordsAt,
} from '../../kit/seatingRoomWords.ts';
import { placeName } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';
import { presenceInk } from './SeatingMarks.tsx';
import {
  PILL_HEIGHT,
  PILL_WIDTH,
  type ShapeLabel,
  type ShapeLook,
  type ShapePill,
  colleagueReach,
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
  | { kind: 'move'; row: ListRow; from: [number, number] }
  | { kind: 'resize'; row: ListRow; handle: number }
  | {
      kind: 'pinch';
      view: RoomView;
      d0: number;
      a0: number;
      mid: [number, number];
      turns: ListRow | null;
    };

interface Live {
  view?: RoomView;
  item?: FloorItem;
}

interface Now {
  view: RoomView;
  rows: readonly ListRow[];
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
  const handleUnder = (p: [number, number]) => {
    const row = chosenRow();
    if (now == null || row == null || !now.arranging) return null;
    const at = handleAt(row.item, now.view, p[0], p[1]);

    return at == null ? null : { row, at };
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
    const p = local(e);
    const handle = handleUnder(p);
    if (handle != null) {
      gesture = { kind: 'resize', row: handle.row, handle: handle.at };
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
    gesture =
      row != null
        ? { kind: 'move', row, from: [row.item.one.xCm, row.item.one.yCm] }
        : { kind: 'pan', view, start: p };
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
      setLive({
        item: withOne(cur.row.item, {
          xCm: now.snap(cur.from[0] + g.dx / s),
          yCm: now.snap(cur.from[1] + g.dy / s),
        }),
      });
      return;
    }
    const [x, y] = local(e);
    const size = resizedBy(cur.row.item, cur.handle, now.view, x, y);
    if (size != null)
      setLive({
        item: withOne(cur.row.item, {
          widthCm: now.snap(size.widthCm),
          lengthCm: now.snap(size.lengthCm),
        }),
      });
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
    onStartShouldSetPanResponderCapture: (e) =>
      e.nativeEvent.touches.length >= 2 || handleUnder(local(e)) != null,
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
): { said: string; drawn: string; dark: boolean } {
  const unusable =
    row.item.kind === 'seat' ? row.item.one.unusable : row.item.one.unusableSeats.includes(seat);
  const { state, guest } = chairStateOf(plan, row.id, seat, unusable);
  const name = guest?.fullName ?? '';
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

/** What the room says (sc-5033, as the demo's RoomDrawing): from 50% each table's name on it, or beside it where it does not fit, and a single seat's to its right; below 50% every name, count and fill bar where none meet each other or a colleague's ring, else the names alone as the iPhone's card places them, else none. */
function roomWords(
  t: TFunction,
  plan: SeatingPlan,
  rows: readonly ListRow[],
  v: RoomView,
  rings: Readonly<Record<string, readonly ColleagueRing[]>>,
  tabs: readonly ShapeLabel[],
): { labels: ShapeLabel[]; bars: { key: string; x: number; y: number; share: number }[] } {
  const floor = v.oy + plan.lengthCm * v.s;
  const centre = (row: ListRow) => ({
    cx: v.ox + row.item.one.xCm * v.s,
    cy: v.oy + row.item.one.yCm * v.s,
  });

  if (detailOf(v.s) !== 'out')
    return {
      labels: [
        ...tabs,
        ...rows.flatMap((row): ShapeLabel[] => {
          const { cx, cy } = centre(row);
          const words = placeName(t, row);
          const key = `${row.id}.name`;
          if (row.item.kind === 'row') return [];
          if (row.item.kind === 'seat')
            return [
              {
                key,
                x: cx + CHAIR_RADIUS_CM * v.s + 6,
                y: cy,
                words,
                secondary: true,
                start: true,
              },
            ];

          return [{ key, x: cx, y: nameAt(row.item, words, cy, v.s, floor), words }];
        }),
      ],
      bars: [],
    };

  const ringOf = (row: ListRow): RingBox | null =>
    ringedBy(rings[row.id]) == null
      ? null
      : {
          ...colleagueReach(row.item, v),
          round:
            row.item.kind === 'seat' ||
            (row.item.kind === 'table' && isRoundShape(row.item.one.shape)),
        };
  const ringBoxes = rows.flatMap((row) => {
    const ring = ringOf(row);

    return ring == null ? [] : [ring];
  });
  const lettersOf = (said: readonly ShapeLabel[]) =>
    said.map((one) => lettersBox(one.x, one.y, one.words));
  const under = rows.map((row) => {
    const { cx, cy } = centre(row);
    const ring = ringOf(row);

    return { row, cx, by: wordsAt(row.item, cy, v.s, floor, ring == null ? 0 : ring.h / 2) };
  });
  const all = under.flatMap(({ row, cx, by }): ShapeLabel[] => {
    const name = { key: `${row.id}.name`, x: cx, y: by, words: placeName(t, row) };
    if (row.item.kind === 'seat') return [name];

    return [
      name,
      {
        key: `${row.id}.of`,
        x: cx,
        y: by + COUNT_BELOW,
        words: t('seating.listCount', { taken: row.taken, seats: row.taken + row.free }),
        secondary: true,
        regular: true,
      },
    ];
  });
  if (wordsApart(lettersOf(all), ringBoxes))
    return {
      labels: [...tabs, ...all],
      bars: under
        .filter(({ row }) => row.item.kind !== 'seat')
        .map(({ row, cx, by }) => ({
          key: `${row.id}.bar`,
          x: cx - BAR_WIDTH / 2,
          y: by + BAR_BELOW,
          share: row.taken / Math.max(1, row.taken + row.free),
        })),
    };

  const names = cardNames(
    rows.map((row) => ({
      id: row.id,
      name: placeName(t, row),
      yCm: row.item.one.yCm,
      box: boxOf(row.item),
      table: row.item.kind === 'table',
      ...(ringedBy(rings[row.id]) == null ? {} : { ring: colleagueReach(row.item, v) }),
    })),
    v,
    plan,
  ).flatMap((name): ShapeLabel[] => {
    const row = rows.find((one) => one.id === name.id);

    return row == null ? [] : [{ key: `${name.id}.name`, ...name, words: placeName(t, row) }];
  });

  return { labels: wordsApart(lettersOf(names), ringBoxes) ? names : [], bars: [] };
}

export type RoomCaption = {
  line: string;
  said: string;
  viewsEnd: number;
  bar: { top: number; bottom: number; right: number } | null;
};

const VIEWS_BAND = tokens.spaceXl + 48;
const NAME_LINE = 18;
const NAME_ABOVE = 26;

function Caption({ caption, v, width }: { caption: RoomCaption; v: RoomView; width: number }) {
  const { viewsEnd, bar } = caption;
  const nameTop = v.oy - NAME_ABOVE;
  const beside = viewsEnd > 0 && nameTop < VIEWS_BAND + 4 && v.ox < viewsEnd + tokens.spaceMd;
  const under =
    !beside &&
    bar != null &&
    v.ox < bar.right &&
    nameTop + NAME_LINE > bar.top &&
    nameTop < bar.bottom + tokens.spaceXxs;
  const at = beside
    ? {
        left: viewsEnd + tokens.spaceMd,
        top: tokens.spaceXl + 14 - tokens.spaceXxs,
        maxWidth: width - viewsEnd - 2 * tokens.spaceMd,
      }
    : {
        left: v.ox,
        top: under && bar != null ? bar.bottom + tokens.spaceXxs : nameTop,
        maxWidth: width - v.ox - tokens.spaceMd,
      };

  return (
    <Text
      size={12.5}
      weight="semibold"
      accessibilityRole="header"
      accessibilityLabel={caption.said}
      numberOfLines={1}
      style={[styles.caption, at, (beside || under) && styles.captionOver]}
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
  touch,
  caption = null,
  rings = NO_RINGS,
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
  touch: RoomTouch;
  caption?: RoomCaption | null;
  rings?: Readonly<Record<string, readonly ColleagueRing[]>>;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const box = useRef<ViewInstance>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [gestures] = useState(() => roomGestures(setLive));

  useEffect(
    () => gestures.sync({ view, rows, chosen, arranging, snap, touch }),
    [gestures, view, rows, chosen, arranging, snap, touch],
  );

  const measure = () => box.current?.measureInWindow((x, y) => gestures.place([x, y]));
  const v = live?.view ?? view;
  const detail = detailOf(v.s);
  const shownRows = rows.map((row) =>
    live?.item != null && live.item.one.id === row.id ? { ...row, item: live.item } : row,
  );
  const tabs: ShapeLabel[] = [];
  const pills: ShapePill[] = [];
  const shapes = shownRows.map((row) => {
    const by = ringedBy(rings[row.id]);
    const look: ShapeLook = {
      lit: lit.includes(row.id),
      chosen: chosen === row.id,
      overlap: overlaps.includes(row.id),
      ...(by == null
        ? {}
        : {
            colleague: { ink: presenceInk(by.tone), initials: by.initials },
          }),
    };

    return placeShape({ plan, item: row.item, v, look, labels: tabs, pills });
  });
  const { labels, bars } = roomWords(t, plan, shownRows, v, rings, tabs);
  const chairLabels =
    detail === 'near'
      ? shownRows.flatMap((row) =>
          chairPoints(row.item, v).map((p) => ({
            ...p,
            words: chairWords(t, plan, row, p.seat).drawn,
          })),
        )
      : [];
  const wordBoxes = [...labels, ...chairLabels].map((one) => {
    const w = nameWidth(one.words);

    return { x: one.x - w / 2, y: one.y - LABEL_HEIGHT / 2, w, h: LABEL_HEIGHT };
  });
  const taken = [...wordBoxes];
  const pillsAt = pills.map((one) => {
    const at = clearPlace(one.places, PILL_WIDTH, PILL_HEIGHT, taken);
    taken.push({ ...at, w: PILL_WIDTH, h: PILL_HEIGHT });

    return { ...one, at };
  });
  const chosenRow = shownRows.find((row) => row.id === chosen);
  const handles = arranging && chosenRow != null ? handlePoints(chosenRow.item, v) : [];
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

  return (
    <View
      ref={box}
      style={styles.fill}
      onLayout={measure}
      {...gestures.panHandlers}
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
      {caption != null && <Caption caption={caption} v={v} width={width} />}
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
              style={one.secondary === true ? styles.chairWords : styles.name}
            >
              {one.words}
            </Text>
          </View>
        ))}
        {detail === 'near' &&
          shownRows.flatMap((row) =>
            chairPoints(row.item, v).map((p) => {
              const words = chairWords(t, plan, row, p.seat);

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
      {rows.map((row) => {
        const at = itemTarget(row.item, v);
        const name = placeName(t, row);

        return (
          <Pressable
            key={row.id}
            onPress={() => touch.onTapItem(row)}
            style={[styles.hit, at]}
            accessibilityRole="button"
            accessibilityState={{ selected: chosen === row.id || lit.includes(row.id) }}
            accessibilityLabel={t('seating.placeSaid', {
              name: chosenBy(sayChosen(t), locale, name, rings[row.id] ?? NO_RING),
              taken: row.taken,
              seats: row.seats,
            })}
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
                `${placeName(t, row)}, ${chairWords(t, plan, row, p.seat).said}`,
                rings[row.id] ?? NO_RING,
                p.seat,
              )}
              testID={`seating.chair.${row.id}.${p.seat}`}
            />
          )),
        )}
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
});
