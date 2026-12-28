import type { SeatingPlan } from '@soirely/api-client';
import { type FloorItem, footprintOf } from '@soirely/domain';
import { type ReactNode, memo, useState } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import Svg from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import type { Box } from '../../kit/seatingCard.ts';
import type { Place } from '../../kit/seatingGrips.ts';
import { LIT_PAD, RING, ROOM_RING_STEP } from '../../kit/seatingRing.ts';
import {
  HANDLE_DRAWN,
  type Point,
  type RoomView,
  type Size,
  TARGET,
  type TipArea,
  rotationOf,
  tipPlace,
} from '../../kit/seatingRoom.ts';
import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';
import { useScreenReaderOn } from '../screenReaderFocus.ts';
import { type ShapeLook, hidden, placeShape } from './SeatingShapes.tsx';

const WALL = 2.5;
const GRID = '#F0F0F4';
const GRID_FIVE = '#E3E3EA';
const HANDLE_LINE = 2.4;
const HANDLE = HANDLE_DRAWN + HANDLE_LINE;
const FRAME_LINE = 1.5;
const BODY_EDGE = LIT_PAD + RING + 8;

/** What a layer moves by so its middle, at rest, lies on whole pixels and its words are drawn sharp. */
export function toPixels(at: Point): Point {
  return steady({
    x: PixelRatio.roundToNearestPixel(at.x) - at.x,
    y: PixelRatio.roundToNearestPixel(at.y) - at.y,
  });
}

/** With no trace of where the room is left by the arithmetic: a room only moved gives the same numbers, and nothing in it is drawn again. */
export function steady({ x, y }: Point): Point {
  return { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
}

/** Never `scale` in here: it scales depth too, and iOS then draws a layer inside another to a picture first and stretches it, so words go soft. */
function scaledBy(s: number): [{ scaleX: number }, { scaleY: number }] {
  'worklet';

  return [{ scaleX: s }, { scaleY: s }];
}

/** The room as the fingers have it: its children stand in it by the cm. `room` gives it the room's own size, which a layer holding anything a screen reader reads needs: iOS leaves out what is inside a view of no size. */
export function RoomLayer({
  live,
  room,
  children,
}: {
  live: SharedValue<RoomView>;
  room?: { widthCm: number; lengthCm: number };
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const { s, ox, oy } = live.get();

    return { transform: [{ translateX: ox }, { translateY: oy }, ...scaledBy(s)] };
  });

  return (
    <Animated.View
      style={[styles.origin, room != null && { width: room.widthCm, height: room.lengthCm }, style]}
      pointerEvents="box-none"
    >
      {children}
    </Animated.View>
  );
}

/** Laid out back by the corner, not moved back: Android cuts what TalkBack is told of a view to the box of each view around it. */
export function OnCorner({
  live,
  from,
  children,
}: {
  live: SharedValue<RoomView>;
  from: Point;
  children: ReactNode;
}) {
  // Android's explore by touch finds nothing inside `none`.
  const pointerEvents = useScreenReaderOn() ? 'box-none' : 'none';
  const nudge = toPixels(from);
  const [x, y] = [from.x + nudge.x, from.y + nudge.y];
  const style = useAnimatedStyle(() => {
    const { ox, oy } = live.get();

    return { transform: [{ translateX: ox }, { translateY: oy }] };
  });

  return (
    <Animated.View
      pointerEvents={pointerEvents}
      style={[StyleSheet.absoluteFill, { left: -x, right: x, top: -y, bottom: y }, style]}
      testID="seating.roomCorner"
    >
      <View
        pointerEvents={pointerEvents}
        style={[
          StyleSheet.absoluteFill,
          { transform: [{ translateX: nudge.x }, { translateY: nudge.y }] },
        ]}
      >
        {children}
      </View>
    </Animated.View>
  );
}

/** Children laid out in px at the scale `s` last drawn, under a layer that scales by the cm. The two cancel out, so a new drawing and the gesture it follows need not land on the same frame. */
export function AtScale({
  s,
  nudge,
  turnedBack = 0,
  at = { x: 0, y: 0 },
  children,
}: {
  s: number;
  nudge: Point;
  turnedBack?: number;
  at?: Point;
  children: ReactNode;
}) {
  return (
    <View
      style={[
        styles.origin,
        {
          transform: [
            { translateX: at.x },
            { translateY: at.y },
            { rotate: `${-turnedBack}deg` },
            ...scaledBy(1 / s),
            { translateX: nudge.x },
            { translateY: nudge.y },
          ],
        },
      ]}
    >
      {children}
    </View>
  );
}

export function OnItem({
  place,
  item,
  view,
  turns = false,
  children,
}: {
  place: SharedValue<Place>;
  item: FloorItem;
  view: RoomView;
  turns?: boolean;
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const { xCm, yCm, rotation } = place.get();

    return {
      transform: [
        { translateX: xCm },
        { translateY: yCm },
        { rotate: `${turns ? rotation : 0}deg` },
      ],
    };
  });

  return (
    <Animated.View style={[styles.origin, style]}>
      <AtScale
        s={view.s}
        nudge={toPixels(middleOf(item, view))}
        turnedBack={turns ? rotationOf(item) : 0}
      >
        {children}
      </AtScale>
    </Animated.View>
  );
}

export function TapBox({
  place,
  s,
  box,
  children,
}: {
  place: SharedValue<Place>;
  s: number;
  box: Box;
  children: ReactNode;
}) {
  const [x, y] = [box.x / s, box.y / s];
  const style = useAnimatedStyle(() => {
    const { xCm, yCm } = place.get();

    return { transform: [{ translateX: xCm + x }, { translateY: yCm + y }] };
  });

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.origin, { width: box.w / s, height: box.h / s }, style]}
    >
      {children}
    </Animated.View>
  );
}

export function Upright({
  place,
  item,
  at,
  children,
}: {
  place: SharedValue<Place>;
  item: FloorItem;
  at: Point;
  children: ReactNode;
}) {
  const from = rotationOf(item);
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${from - place.get().rotation}deg` }],
  }));

  return (
    <Animated.View style={[styles.origin, { left: at.x, top: at.y }, style]}>
      {children}
    </Animated.View>
  );
}

export function middleOf(item: FloorItem, view: RoomView): Point {
  return { x: view.ox + item.one.xCm * view.s, y: view.oy + item.one.yCm * view.s };
}

/** The part of an item's drawing one gesture can bring into sight, in px about its middle: a row can be far longer than any picture a device can hold. */
export function bodyBox(item: FloorItem, view: RoomView, size: Size, look: ShapeLook): Box | null {
  const { half, round } = footprintOf(item);
  const a = (rotationOf(item) * Math.PI) / 180;
  const [c, n] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  const rings = Object.values(look.chairs ?? {}).reduce(
    (most, marks) => Math.max(most, marks.length),
    look.colleagues?.length ?? 0,
  );
  const edge = BODY_EDGE + rings * ROOM_RING_STEP;
  const hx = (round ? half[0] : half[0] * c + half[1] * n) * view.s + edge;
  const hy = (round ? half[1] : half[0] * n + half[1] * c) * view.s + edge;
  const at = middleOf(item, view);
  const x = Math.floor(Math.max(-hx, -size.w - at.x));
  const y = Math.floor(Math.max(-hy, -size.h - at.y));
  const w = Math.ceil(Math.min(hx, 2 * size.w - at.x)) - x;
  const h = Math.ceil(Math.min(hy, 2 * size.h - at.y)) - y;

  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

interface ShapeProps {
  plan: SeatingPlan;
  item: FloorItem;
  s: number;
  box: Box | null;
  look: ShapeLook;
}

function ItemShapeDrawn({ plan, item, s, box, look }: ShapeProps) {
  if (box == null) return null;
  const v = { s, ox: -box.x - item.one.xCm * s, oy: -box.y - item.one.yCm * s };

  return (
    <Svg
      width={box.w}
      height={box.h}
      style={{ position: 'absolute', left: box.x, top: box.y }}
      pointerEvents="none"
      {...hidden}
    >
      {placeShape({ plan, item, v, look, labels: [] })}
    </Svg>
  );
}

/** Drawn again only when something about this item changes, so a room only moved, or another table resized, leaves it alone. */
export const ItemShape = memo(
  ItemShapeDrawn,
  (a, b) =>
    a.plan === b.plan &&
    a.item === b.item &&
    a.s === b.s &&
    JSON.stringify([a.box, a.look]) === JSON.stringify([b.box, b.look]),
);

function floorLines(cm: number): { at: number; five: boolean }[] {
  const lines = [];
  for (let i = 1; i < cm / 100; i += 1) lines.push({ at: i * 100, five: i % 5 === 0 });

  return lines;
}

export function RoomFloor({
  widthCm,
  lengthCm,
  view,
}: {
  widthCm: number;
  lengthCm: number;
  view: RoomView;
}) {
  const { s } = view;
  const [w, h] = [widthCm * s, lengthCm * s];
  const ink = (five: boolean) => ({ backgroundColor: five ? GRID_FIVE : GRID });

  return (
    <AtScale s={s} nudge={toPixels({ x: view.ox, y: view.oy })}>
      <View style={[styles.floor, { width: w, height: h }]} />
      {floorLines(widthCm).map(({ at, five }) => (
        <View
          key={`x${at}`}
          style={[styles.line, ink(five), { left: at * s - 0.5, width: 1, height: h }]}
        />
      ))}
      {floorLines(lengthCm).map(({ at, five }) => (
        <View
          key={`y${at}`}
          style={[styles.line, ink(five), { top: at * s - 0.5, height: 1, width: w }]}
        />
      ))}
    </AtScale>
  );
}

export function RoomWalls({
  widthCm,
  lengthCm,
  view,
}: {
  widthCm: number;
  lengthCm: number;
  view: RoomView;
}) {
  return (
    <AtScale s={view.s} nudge={toPixels({ x: view.ox, y: view.oy })}>
      <View
        style={[styles.walls, { width: widthCm * view.s + WALL, height: lengthCm * view.s + WALL }]}
      />
    </AtScale>
  );
}

export function Handles({ at, framed }: { at: readonly Point[]; framed: boolean }) {
  const [from, , to] = at;

  return (
    <>
      {framed && from != null && to != null && (
        <View
          style={[
            styles.frame,
            {
              left: from.x - FRAME_LINE / 2,
              top: from.y - FRAME_LINE / 2,
              width: to.x - from.x + FRAME_LINE,
              height: to.y - from.y + FRAME_LINE,
            },
          ]}
        />
      )}
      {at.map((h, i) => (
        <View key={i} style={[styles.handle, { left: h.x - HANDLE / 2, top: h.y - HANDLE / 2 }]} />
      ))}
    </>
  );
}

/** Over every item, so a tap on a handle is not one on what lies under it. */
export function HandleTargets({
  place,
  at,
  s,
}: {
  place: SharedValue<Place>;
  at: readonly Point[];
  s: number;
}) {
  return at.map(({ x, y }, i) => (
    <TapBox
      key={i}
      place={place}
      s={s}
      box={{ x: x - TARGET / 2, y: y - TARGET / 2, w: TARGET, h: TARGET }}
    >
      <View style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true} {...hidden} />
    </TapBox>
  ));
}

export function DragTip({
  live,
  at,
  area,
  words,
}: {
  live: SharedValue<RoomView>;
  at: SharedValue<[number, number] | null>;
  area: TipArea;
  words: (at: [number, number]) => string;
}) {
  const [said, setSaid] = useState<[number, number] | null>(null);
  const size = useSharedValue<Size | null>(null);

  useAnimatedReaction(
    () => at.get(),
    (now, was) => {
      if (now != null && (was == null || now[0] !== was[0] || now[1] !== was[1]))
        scheduleOnRN(setSaid, now);
    },
  );
  const style = useAnimatedStyle(() => {
    const point = at.get();
    const measured = size.get();
    const { s, ox, oy } = live.get();
    if (point == null || measured == null) return { opacity: 0 };
    const { x, y } = tipPlace({ x: ox + point[0] * s, y: oy + point[1] * s }, measured, area);

    return { opacity: 1, transform: [{ translateX: x }, { translateY: y }] };
  });
  if (said == null) return null;

  return (
    <Animated.View
      pointerEvents="none"
      {...hidden}
      onLayout={(e) => size.set({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={[styles.tip, style]}
      testID="seating.dragTip"
    >
      <Text size={13} weight="semibold" accessible={false} style={styles.tipText}>
        {words(said)}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  /** Never of no size: iOS then draws what is inside through the outline the view had when it was last something else, such as the Assistant's sheet. */
  origin: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 1,
    height: 1,
    transformOrigin: 'top left',
  },
  floor: { position: 'absolute', left: 0, top: 0, backgroundColor: tokens.colorCard },
  line: { position: 'absolute', left: 0, top: 0 },
  walls: {
    position: 'absolute',
    left: -WALL / 2,
    top: -WALL / 2,
    borderWidth: WALL,
    borderColor: tokens.colorInk,
  },
  frame: { position: 'absolute', borderWidth: FRAME_LINE, borderColor: tokens.colorAccent },
  handle: {
    position: 'absolute',
    width: HANDLE,
    height: HANDLE,
    borderRadius: HANDLE_DRAWN / 4.8 + HANDLE_LINE / 2,
    borderWidth: HANDLE_LINE,
    borderColor: tokens.colorAccent,
    backgroundColor: tokens.colorCard,
  },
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
});
