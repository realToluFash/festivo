import type { SeatingPlan } from '@soirely/api-client';
import { FLOOR_STEPS, type FloorItem, guestOf, isRoundShape } from '@soirely/domain';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { type SharedValue, useAnimatedReaction } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import {
  DragTip,
  HandleTargets,
  OnItem,
  RoomLayer,
  TapBox,
  steady,
} from '../../components/seating/SeatingRoomLayers.tsx';
import { type GestureDone, useRoomGestures } from '../../components/seating/useRoomGestures.ts';
import { MeasuredWords } from '../../components/Title.tsx';
import { fieldText, sizeText, withOne } from '../../kit/seatingArrange.ts';
import { type Place, gripOf, onGrid, placeOf } from '../../kit/seatingGrips.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import {
  type Point,
  type RoomView,
  type Size,
  TARGET,
  itemTarget,
  resizedBy,
  tipArea,
  toRoom,
  twisted,
} from '../../kit/seatingRoom.ts';
import { placeName } from '../../kit/seatingWords.ts';
import { useTextScale } from '../overviewStages/StageMarks.tsx';
import {
  ChairRing,
  type ItemLook,
  ChosenFrame,
  ItemPicture,
  ItemWords,
  RoomGround,
  hidden,
  inkOf,
} from './SeatingPadDrawing.tsx';
import { type Pad, type Step, canChange, litPlaces, offering, ringedChairs } from './seatingPad.ts';
import { UNDER_BAR } from './seatingPadBeside.ts';
import { handleOf, pictureBox, turnsRound } from './seatingPadFrame.ts';
import { COUNT, type Handle, clearGrabs, grabsOf, labelBox } from './seatingPadLabels.ts';
import { chairSaid, placeSaid } from './seatingPadSaid.ts';
import { chairsIn, initialsIn, spacesOf } from './seatingRoomChairs.ts';
import type { Spot } from './seatingRoomFloor.ts';
import { chairsOf, rowsOf } from './seatingRoomRows.ts';
import { type Hit, INITIALS_FROM, chairSpots, chairsPress, middleAt } from './seatingRoomSight.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';

/** As it was left by the hand while its save is on its way, so it does not jump back and forth. */
function onItsWay(item: FloorItem, saving: Pad['saving']): FloorItem {
  const save = saving?.save;
  if (save == null || !('id' in save) || save.id !== item.one.id) return item;
  if (save.kind === 'move') return withOne(item, { xCm: save.at[0], yCm: save.at[1] });
  if (save.kind !== 'table' && save.kind !== 'row') return item;
  const { widthCm, lengthCm, rotation } = { ...item.one, ...save.changes } as Partial<{
    widthCm: number;
    lengthCm: number;
    rotation: number;
  }>;

  return withOne(item, {
    ...(widthCm != null && { widthCm }),
    ...(lengthCm != null && { lengthCm }),
    ...(rotation != null && { rotation }),
  });
}

export interface RoomProps {
  pad: Pad;
  plan: SeatingPlan;
  view: RoomView;
  size: Size;
  /** What a guest carried over the room would land on. */
  over: Hit | null;
  hold: (placeId: string) => (box: ViewInstance | null) => void;
  act: (step: Step) => void;
  onView: (view: RoomView) => void;
  /** The room, or something in it, is under a finger: what stands beside it waits. */
  onMoving: (moving: boolean) => void;
  onFloor: (at: Spot) => void;
}

/** What a handle is doing: a corner sizes the item, and the one over the frame turns it. */
interface Pull {
  item: FloorItem;
  handle: Handle;
  at: Point;
  began: Point | null;
  size: { widthCm: number; lengthCm: number } | null;
  rotation: number | null;
}

export function SeatingPadRoom({
  pad,
  plan,
  view,
  size,
  over,
  hold,
  act,
  onView,
  onMoving,
  onFloor,
}: RoomProps) {
  const { t, language } = useSpeech();
  const scale = useTextScale();
  const { floor, mode, chosen, snap, placing, saving } = pad;
  const { system, picked } = floor;
  const ringed = useMemo(() => ringedChairs(pad), [pad]);
  const { widthCm, lengthCm } = plan;
  const arranging = mode === 'arrange' && placing == null && canChange(pad);
  const grid = snap ? FLOOR_STEPS[system].grid : null;
  const [settled, setSettled] = useState(0);
  const [lifted, setLifted] = useState(false);
  const [resized, setResized] = useState<FloorItem | null>(null);
  const pulled = useRef<Pull | null>(null);
  const rows = useMemo(
    () =>
      rowsOf(plan).map((row): ListRow => {
        const item = onItsWay(row.item, saving);

        return item === row.item ? row : { ...row, item };
      }),
    [plan, saving],
  );
  const grips = useMemo(
    () => rows.map(({ item }) => gripOf(item, { widthCm, lengthCm })),
    [rows, widthCm, lengthCm],
  );
  const chosenAt = rows.findIndex(({ id }) => id === chosen);
  const chosenItem = rows[chosenAt]?.item ?? null;
  const shownItem = resized != null && resized.one.id === chosen ? resized : chosenItem;
  const sized = arranging && shownItem?.kind === 'table';
  const turns = arranging && shownItem != null && turnsRound(shownItem);
  const written = useMemo(
    () =>
      rows.map((row) => ({
        item: row.item,
        name: placeName(t, row),
        count: t('seating.listCount', { taken: row.taken, seats: chairsOf(row) }),
      })),
    [rows, t],
  );
  const [wide, setWide] = useState<Readonly<Record<string, number>>>({});
  const clear = useMemo(() => {
    if (chosenItem == null) return [];
    const labels = written.map(({ item, name, count }) => ({
      item,
      box: labelBox(item, name, { s: view.s, scale, count: wide[count] ?? null }),
    }));
    const grabs = grabsOf(chosenItem, view.s, { corners: sized, turns });

    return clearGrabs(chosenItem, view.s, grabs, labels).map(({ does }) => does);
  }, [chosenItem, sized, turns, view.s, written, wide, scale]);
  const grabs = useMemo(
    () =>
      shownItem == null
        ? []
        : grabsOf(shownItem, view.s, { corners: sized, turns }).filter(({ does }) =>
            clear.includes(does),
          ),
    [sized, turns, shownItem, view.s, clear],
  );
  const handles = useMemo(() => grabs.map(({ at }) => steady(at)), [grabs]);
  const lit = useMemo(() => litPlaces(pad, plan), [pad, plan]);
  const offers = useMemo(() => offering(pad), [pad]);
  const looks = useMemo(
    () => looksOf(plan, rows, offers, lit, view.s),
    [plan, rows, offers, lit, view.s],
  );

  const said = useMemo(() => rows.map((row) => placeSaid(t, plan, row)), [t, plan, rows]);

  const pullTo = (x: number, y: number) => {
    const pull = pulled.current;
    if (pull == null) return;
    const { item, handle, at } = pull;
    if (handle === 'turn') {
      const middle = middleAt(item, view);
      const angle = (to: Point) => (Math.atan2(to.y - middle.y, to.x - middle.x) * 180) / Math.PI;
      pull.began ??= { x, y };
      const { rotation } = placeOf(item);
      pull.rotation = twisted(rotation, angle({ x, y }) - angle(pull.began));
      places[chosenAt]?.set({ ...placeOf(item), rotation: pull.rotation });
      return;
    }
    const to = resizedBy(item, handleOf(item, handle), at, view, x, y);
    if (to == null) return;
    pull.size = { widthCm: onGrid(to.widthCm, grid), lengthCm: onGrid(to.lengthCm, grid) };
    dragged.set([item.one.xCm + pull.size.widthCm / 2, item.one.yCm]);
    setResized(withOne(item, pull.size));
  };
  const finish = (done: GestureDone) => {
    if (done.kind === 'view') return onView(done.view);
    if (done.kind === 'moved')
      return act({ pad: 'save', change: { kind: 'move', id: done.id, at: done.at } });
    if (done.kind === 'turned') return turnedTo(done.id, done.rotation);
    const { item, size: to, rotation } = pulled.current ?? {};
    if (item != null && rotation != null) return turnedTo(item.one.id, rotation);
    if (item != null && to != null)
      act({ pad: 'save', change: { kind: 'table', id: item.one.id, changes: to } });
  };
  const turnedTo = (id: string, rotation: number) => {
    const item = rows.find((row) => row.id === id)?.item;
    if (item == null || item.kind === 'seat' || item.one.rotation === rotation) return;
    act({ pad: 'save', change: { kind: item.kind, id, changes: { rotation } } });
  };
  const { gesture, live, places, dragged } = useRoomGestures({
    view,
    grips,
    chosen,
    handles,
    arranging,
    grid,
    settled,
    onNews: (news) => {
      if (news.kind === 'lifted') {
        setLifted(true);
        act({ pad: 'shut' });
      } else if (news.kind === 'grabbed') {
        const grab = grabs[news.handle];
        if (chosenItem == null || grab == null) return;
        const { does, at } = grab;
        const middle = middleAt(chosenItem, view);
        if (does === 'turn') setLifted(true);
        pulled.current = {
          item: chosenItem,
          handle: does,
          at: { x: middle.x + at.x, y: middle.y + at.y },
          began: null,
          size: null,
          rotation: null,
        };
      } else if (news.kind === 'resizing') pullTo(news.x, news.y);
      else if (news.kind === 'over' || news.kind === 'dropped') {
        if (news.kind === 'over') {
          finish(news.done);
          setSettled((n) => n + 1);
        } else if (pulled.current?.rotation != null)
          places[chosenAt]?.set(placeOf(pulled.current.item));
        pulled.current = null;
        setResized(null);
        setLifted(false);
      }
    },
  });
  const working = lifted || resized != null;

  useMoved(live, view, working, onMoving);

  const near = chairsPress(view.s);
  const asked = floor.swap == null ? null : (guestOf(plan, floor.swap.first)?.seat ?? null);
  const rings = useMemo(
    () => [
      ...ringed.map(({ id, seat }) => ({ id, seat })),
      ...(over?.kind === 'chair' ? [{ id: over.placeId, seat: over.seat }] : []),
      ...(asked == null ? [] : [asked]),
    ],
    [ringed, over, asked],
  );
  const words = (at: [number, number]): string => {
    if (resized?.kind !== 'table')
      return t('seating.dragWhere', {
        across: fieldText(t, language, 'position', at[0], system),
        down: fieldText(t, language, 'position', at[1], system),
      });

    return t(isRoundShape(resized.one.shape) ? 'seating.dragDiameter' : 'seating.dragWidth', {
      size: sizeText(t, language, resized.one.widthCm, system),
    });
  };

  return (
    <GestureHandlerRootView style={styles.fill} testID="demo.seatingPad.room">
      <MeasuredWords
        words={written.map(({ count }) => count)}
        size={COUNT}
        weight="medium"
        allowFontScaling={false}
        onWidth={(count, width) =>
          setWide((now) => (now[count] === width ? now : { ...now, [count]: width }))
        }
      />
      <GestureDetector gesture={gesture}>
        <Animated.View style={StyleSheet.absoluteFill} collapsable={false}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={({ nativeEvent }) =>
              onFloor(toRoom(view, nativeEvent.locationX, nativeEvent.locationY))
            }
            accessible={false}
            focusable={false}
            testID="demo.seatingPad.floor"
          />
          <View pointerEvents="none" style={StyleSheet.absoluteFill} {...hidden}>
            <RoomLayer live={live}>
              <RoomGround plan={plan} view={view} language={language} scale={scale} />
              {rows.map((row, index) => {
                const place = places[index];
                const look = looks[index];
                const words = written[index];
                if (place == null || look == null || words == null) return null;
                const item = resized?.one.id === row.id ? resized : row.item;
                const box = pictureBox(item, view, size);

                return (
                  <OnItem key={row.id} place={place} item={item} view={view} turns>
                    <ItemPicture item={item} s={view.s} box={box} look={look} />
                    {box != null && (
                      <ItemWords
                        place={place}
                        item={item}
                        name={words.name}
                        count={words.count}
                        wide={wide[words.count] ?? null}
                        s={view.s}
                        look={look}
                        scale={scale}
                      />
                    )}
                  </OnItem>
                );
              })}
              {shownItem != null && places[chosenAt] != null && (
                <OnItem place={places[chosenAt]} item={shownItem} view={view} turns>
                  <ChosenFrame
                    item={shownItem}
                    s={view.s}
                    handles={grabs.map(({ does }) => does)}
                  />
                </OnItem>
              )}
              {rings.map(({ id, seat }) => {
                const index = rows.findIndex((row) => row.id === id);
                const [row, place] = [rows[index], places[index]];
                if (row == null || place == null) return null;
                const { r, spots } = chairSpots(row.item, view.s);
                const spot = spots.find((one) => one.seat === seat);

                return spot == null ? null : (
                  <OnItem key={`${id}.${seat}`} place={place} item={row.item} view={view} turns>
                    <ChairRing
                      x={spot.x}
                      y={spot.y}
                      r={r}
                      s={view.s}
                      space={spacesOf(row.item).includes(seat)}
                    />
                  </OnItem>
                );
              })}
            </RoomLayer>
          </View>
          <View
            style={StyleSheet.absoluteFill}
            pointerEvents={placing == null ? 'box-none' : 'none'}
          >
            <RoomLayer live={live} room={plan}>
              {rows.map((row, index) => {
                const place = places[index];
                if (place == null) return null;
                const { width, height } = itemTarget(row.item, view);

                return (
                  <TapBox
                    key={row.id}
                    place={place}
                    s={view.s}
                    box={{ x: -width / 2, y: -height / 2, w: width, h: height }}
                  >
                    <Pressable
                      ref={hold(row.id)}
                      onPress={() =>
                        act(
                          picked != null && row.item.kind === 'seat'
                            ? { pad: 'tapChair', chair: { kind: 'seat', id: row.id, seat: 1 } }
                            : { pad: 'tapPlace', placeId: row.id },
                        )
                      }
                      style={StyleSheet.absoluteFill}
                      accessibilityRole="button"
                      accessibilityLabel={
                        picked == null ? said[index] : `${t('seating.seatHere')}, ${said[index]}`
                      }
                      accessibilityState={{ selected: chosen === row.id }}
                      testID={`demo.seatingPad.place.${row.id}`}
                    />
                  </TapBox>
                );
              })}
              {near &&
                rows.map((row, index) => {
                  const place = places[index];
                  if (place == null || row.item.kind === 'seat') return null;
                  if (pictureBox(row.item, view, size) == null) return null;

                  return (
                    <ChairTargets
                      key={`${row.id}.chairs`}
                      plan={plan}
                      row={row}
                      place={place}
                      s={view.s}
                      act={act}
                    />
                  );
                })}
              {handles.length > 0 && places[chosenAt] != null && (
                <HandleTargets place={places[chosenAt]} at={handles} s={view.s} />
              )}
            </RoomLayer>
          </View>
          {working && (
            <DragTip
              live={live}
              at={dragged}
              words={words}
              area={tipArea(size, UNDER_BAR, [size.h - OVER_FOOT])}
            />
          )}
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const OVER_FOOT = 76;

/** Tells the page the moment the room leaves where it was last drawn, and once it is there again. */
function useMoved(
  live: SharedValue<RoomView>,
  { s, ox, oy }: RoomView,
  working: boolean,
  onMoving: (moving: boolean) => void,
): void {
  const [away, setAway] = useState(false);

  useAnimatedReaction(
    () => {
      const now = live.get();

      return Math.abs(now.s - s) > 1e-4 || Math.abs(now.ox - ox) > 1 || Math.abs(now.oy - oy) > 1;
    },
    (moved, was) => {
      if (moved !== was) scheduleOnRN(setAway, moved);
    },
  );
  useLayoutEffect(() => onMoving(away || working), [away, working, onMoving]);
}

function looksOf(
  plan: SeatingPlan,
  rows: readonly ListRow[],
  offers: ReadonlySet<string>,
  lit: ReadonlySet<string>,
  s: number,
): ItemLook[] {
  return rows.map(({ item, id }) => ({
    ink: inkOf(plan, item),
    chairs: chairsIn(plan, item).map(({ state }) =>
      state === 'empty' && offers.has(id) ? 'target' : state,
    ),
    spaces: spacesOf(item),
    initials: s >= INITIALS_FROM ? initialsIn(plan, item) : null,
    faded: !lit.has(id),
  }));
}

function ChairTargets({
  plan,
  row,
  place,
  s,
  act,
}: {
  plan: SeatingPlan;
  row: ListRow;
  place: SharedValue<Place>;
  s: number;
  act: (step: Step) => void;
}) {
  const { t } = useSpeech();
  const { spots } = chairSpots(row.item, s);
  const chairs = chairsIn(plan, row.item);
  const left = Math.min(...spots.map(({ x }) => x)) - TARGET / 2;
  const top = Math.min(...spots.map(({ y }) => y)) - TARGET / 2;
  const right = Math.max(...spots.map(({ x }) => x)) + TARGET / 2;
  const bottom = Math.max(...spots.map(({ y }) => y)) + TARGET / 2;

  return (
    <TapBox place={place} s={s} box={{ x: left, y: top, w: right - left, h: bottom - top }}>
      {spots.map(({ seat, x, y }, index) => {
        const chair = chairs[index];

        return chair == null ? null : (
          <Pressable
            key={seat}
            onPress={() =>
              act({ pad: 'tapChair', chair: { kind: row.item.kind, id: row.id, seat } })
            }
            style={{
              position: 'absolute',
              left: (x - TARGET / 2 - left) / s,
              top: (y - TARGET / 2 - top) / s,
              width: TARGET / s,
              height: TARGET / s,
            }}
            accessibilityRole="button"
            accessibilityLabel={chairSaid(t, row, chair)}
            testID={`demo.seatingPad.chair.${row.id}.${seat}`}
          />
        );
      })}
    </TapBox>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
});
