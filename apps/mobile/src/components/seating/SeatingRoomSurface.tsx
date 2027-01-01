import {
  type ColleagueRing,
  type MeasurementSystem,
  type SeatingPlan,
  chairChosenBy,
  chosenBy,
} from '@soirely/api-client';
import { type FloorItem, isRoundShape } from '@soirely/domain';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { SeatingPlanHoldView } from '../../../modules/seating-plan-hold/index.ts';
import { dateLocale } from '../../i18n/index.ts';
import { fieldText, sizeText, withOne } from '../../kit/seatingArrange.ts';
import { type CaptionSize, besideLeft, rowPlace } from '../../kit/seatingCaption.ts';
import type { Box } from '../../kit/seatingCard.ts';
import { gripOf, onGrid } from '../../kit/seatingGrips.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { sayChosen } from '../../kit/seatingPresence.ts';
import {
  type Point,
  type RoomView,
  TARGET,
  chairPoints,
  detailOf,
  handlePoints,
  itemTarget,
  resizedBy,
  tipArea,
  toRoom,
} from '../../kit/seatingRoom.ts';
import { proposedPlaceSaid } from '../../kit/seatingProposed.ts';
import { placeName, placeOccupancySaid } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { useScreenReaderOn } from '../screenReaderFocus.ts';
import { Text } from '../Text.tsx';
import { NO_RING, RoomDrawing, chairWords } from './SeatingRoomDrawing.tsx';
import {
  AtScale,
  DragTip,
  HandleTargets,
  ItemShape,
  OnCorner,
  RoomFloor,
  RoomLayer,
  TapBox,
  bodyBox,
  middleOf,
  steady,
  toPixels,
} from './SeatingRoomLayers.tsx';
import { SEATING_SEGMENTS_MIN_HEIGHT } from './SeatingSegments.tsx';
import { useProposedSeats } from './proposedSeats.ts';
import { type ShapeLook, hidden } from './SeatingShapes.tsx';
import { type Answer, useAwaitedSteps } from './useAwaitedSteps.ts';
import { type GestureDone, useRoomGestures } from './useRoomGestures.ts';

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
  onMoved: (row: ListRow, at: [number, number]) => Answer;
  onResized: (row: ListRow, size: { widthCm: number; lengthCm: number }) => Answer;
  onTurned: (row: ListRow, rotation: number) => Answer;
  /** What was under the finger left the plan before the finger lifted. */
  onGone: () => void;
}

interface Resize {
  item: FloorItem;
  width: number;
  round: boolean;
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
  const readerOn = useScreenReaderOn();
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
    // Pressable so that it keeps the hover of a finger on it: TalkBack goes on to the whole plan when nothing does.
    <Pressable
      style={[styles.caption, at]}
      accessible={false}
      focusable={readerOn}
      importantForAccessibility="no"
      testID="seating.captionTouch"
    >
      <Text
        size={12.5}
        weight="semibold"
        accessible
        accessibilityRole="header"
        accessibilityLabel={caption.said}
        numberOfLines={row == null ? 1 : undefined}
        style={[styles.captionWords, over && styles.captionOver]}
        testID="seating.roomCaption"
      >
        {caption.line}
      </Text>
    </Pressable>
  );
}

/** The box that every chair's whole 48 target is in. */
function aroundAll(chairs: readonly Point[]): Box {
  const x = Math.min(...chairs.map((p) => p.x)) - TARGET / 2;
  const y = Math.min(...chairs.map((p) => p.y)) - TARGET / 2;
  const w = Math.max(...chairs.map((p) => p.x)) + TARGET / 2 - x;
  const h = Math.max(...chairs.map((p) => p.y)) + TARGET / 2 - y;

  return { x, y, w, h };
}

/** Rows are passed in the plan's reading order, so the platform reads the targets by where each stands (pm, 22 Nov 2026). */
const NO_RINGS: Readonly<Record<string, readonly ColleagueRing[]>> = {};
const GHOST: ShapeLook = { faint: true };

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
  grid,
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
  /** The step things snap to, in cm, or null with Snap to grid off. */
  grid: number | null;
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
  const [resize, setResize] = useState<Resize | null>(null);
  const [lifted, setLifted] = useState<string | null>(null);
  const [settled, setSettled] = useState(0);
  const resizing = useRef<{
    row: ListRow;
    handle: number;
    at: Point;
    /** The size under the finger now: a lift can come before React has drawn the last move. */
    to: { widthCm: number; lengthCm: number } | null;
  } | null>(null);
  const { widthCm, lengthCm } = plan;
  const size = useMemo(() => ({ w: width, h: height }), [width, height]);
  const resized = resize?.item ?? null;
  const { shown: placed, awaitStep } = useAwaitedSteps(rows);
  const shownRows = useMemo(
    () => placed.map((row) => (resized?.one.id === row.id ? { ...row, item: resized } : row)),
    [placed, resized],
  );
  const grips = useMemo(
    () => placed.map((row) => gripOf(row.item, { widthCm, lengthCm })),
    [placed, widthCm, lengthCm],
  );
  const chosenAt = shownRows.findIndex((row) => row.id === chosen);
  const chosenRow = shownRows[chosenAt];
  const handles = useMemo(() => {
    if (!arranging || chosenRow == null) return [];
    const items = shownRows.map((row) => row.item);
    const mid = middleOf(chosenRow.item, view);

    return handlePoints(chosenRow.item, view, { room: { widthCm, lengthCm }, items }).map((h) =>
      steady({ x: h.x - mid.x, y: h.y - mid.y }),
    );
  }, [arranging, chosenRow, shownRows, view, widthCm, lengthCm]);

  useEffect(() => () => onHold(false), [onHold]);

  const rowOf = (id: string) => placed.find((row) => row.id === id);
  const resizeTo = (x: number, y: number) => {
    const from = resizing.current;
    const to = from == null ? null : resizedBy(from.row.item, from.handle, from.at, view, x, y);
    if (from == null || to == null) return;
    const across = onGrid(to.widthCm, grid);
    const { item } = from.row;
    from.to = { widthCm: across, lengthCm: onGrid(to.lengthCm, grid) };
    dragged.set([item.one.xCm + across / 2, item.one.yCm]);
    setResize({
      item: withOne(item, from.to),
      width: across,
      round: item.kind === 'table' && isRoundShape(item.one.shape),
    });
  };
  const finish = (done: GestureDone) => {
    if (done.kind === 'view') touch.onView(done.view);
    else if (done.kind === 'resized') {
      const { row, to } = resizing.current ?? {};
      if (row == null || to == null) return;
      awaitStep(row.id, to, touch.onResized(row, to));
    } else {
      const row = rowOf(done.id);
      if (row == null) return touch.onGone();
      if (done.kind === 'moved') {
        const [xCm, yCm] = done.at;
        awaitStep(row.id, { xCm, yCm }, touch.onMoved(row, done.at));
      } else {
        const { rotation } = done;
        awaitStep(row.id, { rotation }, touch.onTurned(row, rotation));
      }
    }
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
      if (news.kind === 'held' || news.kind === 'let go') onHold(news.kind === 'held');
      else if (news.kind === 'lifted') setLifted(news.id);
      else if (news.kind === 'resizing') resizeTo(news.x, news.y);
      else if (news.kind === 'grabbed') {
        const at = handles[news.handle];
        if (chosenRow == null || at == null) return;
        const mid = middleOf(chosenRow.item, view);
        resizing.current = {
          row: chosenRow,
          handle: news.handle,
          at: { x: mid.x + at.x, y: mid.y + at.y },
          to: null,
        };
      } else {
        if (news.kind === 'over') {
          finish(news.done);
          setSettled((n) => n + 1);
        }
        resizing.current = null;
        setResize(null);
        setLifted(null);
      }
    },
  });

  const detail = detailOf(view.s);
  const viewsEnd = caption?.viewsEnd ?? 0;
  const printStart = caption?.printStart ?? 0;
  const bands = useMemo(
    () => [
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
    ],
    [viewsEnd, printStart, width],
  );
  const ghost = lifted == null ? undefined : rowOf(lifted);
  const from = { x: view.ox, y: view.oy };

  // TalkBack focuses the last thing drawn under the finger. VoiceOver opens a table by tapping its middle, so there the card stays beneath.
  const captionLast = useScreenReaderOn() && Platform.OS === 'android';
  const roomCaption = caption != null && (
    <OnCorner live={live} from={from}>
      <Caption caption={caption} v={view} width={width} />
    </OnCorner>
  );

  const surface = (
    <GestureHandlerRootView style={styles.fill} testID="seating.roomSurface">
      <GestureDetector gesture={gesture}>
        <Animated.View style={StyleSheet.absoluteFill} collapsable={false}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={(e) =>
              touch.onTapFloor(toRoom(view, e.nativeEvent.locationX, e.nativeEvent.locationY))
            }
            accessible={false}
            importantForAccessibility="no"
            testID="seating.floor"
          />
          <View pointerEvents="none" style={StyleSheet.absoluteFill} {...hidden}>
            <RoomLayer live={live}>
              <RoomFloor widthCm={widthCm} lengthCm={lengthCm} view={view} />
              {ghost != null && (
                <AtScale
                  s={view.s}
                  at={{ x: ghost.item.one.xCm, y: ghost.item.one.yCm }}
                  nudge={toPixels(middleOf(ghost.item, view))}
                >
                  <ItemShape
                    plan={plan}
                    item={withOne(ghost.item, { id: `ghost.${ghost.id}` })}
                    s={view.s}
                    box={bodyBox(ghost.item, view, size, GHOST)}
                    look={GHOST}
                  />
                </AtScale>
              )}
              <RoomDrawing
                plan={plan}
                rows={shownRows}
                places={places}
                view={view}
                size={size}
                lit={lit}
                chosen={chosen}
                handles={handles}
                overlaps={overlaps}
                rings={rings}
                proposed={proposed}
                bands={bands}
              />
            </RoomLayer>
          </View>
          {!captionLast && roomCaption}
          <RoomLayer live={live} room={plan}>
            {placed.map((row, i) => {
              const { width: w, height: h } = itemTarget(row.item, view);
              const name =
                detail === 'near'
                  ? placeName(t, row)
                  : proposedPlaceSaid(t, proposed, row.id, placeName(t, row));

              return (
                <TapBox
                  key={row.id}
                  place={places[i]!}
                  s={view.s}
                  box={{ x: -w / 2, y: -h / 2, w, h }}
                >
                  <Pressable
                    onPress={() => touch.onTapItem(row)}
                    style={StyleSheet.absoluteFill}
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
                </TapBox>
              );
            })}
            {detail === 'near' &&
              placed.map((row, i) => {
                const mid = middleOf(row.item, view);
                const chairs = chairPoints(row.item, view).map(({ seat, x, y }) => ({
                  seat,
                  ...steady({ x: x - mid.x, y: y - mid.y }),
                }));
                if (chairs.length === 0) return null;
                const box = aroundAll(chairs);

                return (
                  <TapBox key={`${row.id}.chairs`} place={places[i]!} s={view.s} box={box}>
                    {chairs.map((p) => (
                      <Pressable
                        key={p.seat}
                        onPress={() => touch.onTapChair(row, p.seat)}
                        style={{
                          position: 'absolute',
                          left: (p.x - TARGET / 2 - box.x) / view.s,
                          top: (p.y - TARGET / 2 - box.y) / view.s,
                          width: TARGET / view.s,
                          height: TARGET / view.s,
                        }}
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
                    ))}
                  </TapBox>
                );
              })}
            {chosenRow != null && handles.length > 0 && (
              <HandleTargets
                key={`${chosenRow.id}.handles`}
                place={places[chosenAt]!}
                at={handles}
                s={view.s}
              />
            )}
          </RoomLayer>
          {captionLast && roomCaption}
          {(ghost != null || resize != null) && (
            <DragTip
              live={live}
              at={dragged}
              words={(at) =>
                resize == null
                  ? t('seating.dragWhere', {
                      across: fieldText(t, locale, 'position', at[0], system),
                      down: fieldText(t, locale, 'position', at[1], system),
                    })
                  : t(resize.round ? 'seating.dragDiameter' : 'seating.dragWidth', {
                      size: sizeText(t, locale, resize.width, system),
                    })
              }
              area={tipArea(size, caption?.bar?.bottom ?? 0, footTops)}
            />
          )}
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );

  return SeatingPlanHoldView == null ? (
    surface
  ) : (
    <SeatingPlanHoldView style={StyleSheet.absoluteFill}>{surface}</SeatingPlanHoldView>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  caption: { position: 'absolute' },
  captionWords: { color: tokens.colorInkSecondary },
  captionOver: {
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXxs,
    borderRadius: tokens.spaceSm,
    overflow: 'hidden',
    backgroundColor: tokens.colorCard,
  },
});
