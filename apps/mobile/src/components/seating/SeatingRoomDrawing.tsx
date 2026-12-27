import type { ColleagueRing, SeatingPlan } from '@soirely/api-client';
import { chairStateOf, initialsOf, isRoundShape } from '@soirely/domain';
import { type ReactNode, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import {
  type Box,
  CARD_NAME_SIZE,
  clearStack,
  nameWidth,
  stackPlaces,
} from '../../kit/seatingCard.ts';
import type { Place } from '../../kit/seatingGrips.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { stackOn } from '../../kit/seatingPresence.ts';
import {
  type ProposedSeats,
  proposedChairWord,
  proposedSeatsAt,
} from '../../kit/seatingProposed.ts';
import { colleagueReach } from '../../kit/seatingRing.ts';
import {
  CHAIRS_FROM_SCALE,
  type Point,
  type RoomView,
  type Size,
  chairPoints,
  detailOf,
} from '../../kit/seatingRoom.ts';
import { BAR_HEIGHT, BAR_WIDTH, type ShapeLabel, roomWords } from '../../kit/seatingRoomWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';
import { presenceInk } from './SeatingMarks.tsx';
import {
  Handles,
  ItemShape,
  OnItem,
  RoomWalls,
  Upright,
  bodyBox,
  middleOf,
  steady,
} from './SeatingRoomLayers.tsx';
import {
  PILL_HEIGHT,
  PILL_WIDTH,
  type ShapeLook,
  type ShapePill,
  placeShape,
} from './SeatingShapes.tsx';

const LABEL_WIDTH = 160;
const LABEL_HEIGHT = 20;
const CHAIR_WORDS = 12;
export const NO_RING: readonly ColleagueRing[] = [];

export function chairWords(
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

/** Every item, its words and the walls, drawn at the view last settled on. A gesture moves the layers these stand on and gives this no new props, so it is not drawn again until the fingers lift (sc-190526). */
export const RoomDrawing = memo(function RoomDrawing({
  plan,
  rows,
  places,
  view,
  size,
  lit,
  chosen,
  handles,
  overlaps,
  rings,
  proposed,
  bands,
}: {
  plan: SeatingPlan;
  rows: readonly ListRow[];
  places: readonly SharedValue<Place>[];
  view: RoomView;
  size: Size;
  lit: readonly string[];
  chosen: string | null;
  handles: readonly Point[];
  overlaps: readonly string[];
  rings: Readonly<Record<string, readonly ColleagueRing[]>>;
  proposed: ProposedSeats;
  /** What stands over the room's top, which a colleague's initials keep clear of. */
  bands: readonly Box[];
}) {
  const { t } = useTranslation();
  const detail = detailOf(view.s);
  const chosenAt = rows.findIndex((row) => row.id === chosen);
  const chosenRow = rows[chosenAt];
  const chairs = view.s >= CHAIRS_FROM_SCALE;
  const markOf = (ring: ColleagueRing) => ({
    ink: presenceInk(ring.tone),
    initials: ring.initials,
  });
  const tabs: ShapeLabel[] = [];
  const pills: ShapePill[] = [];
  const looks = rows.map((row) => {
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
    placeShape({ plan, item: row.item, v: view, look, labels: tabs, pills });

    return look;
  });
  const { labels, bars } = roomWords(t, plan, rows, view, tabs, (item) => {
    const deep = stackOn(rings[item.one.id], chairs).length;

    return deep === 0
      ? null
      : colleagueReach(item, view, chosen === item.one.id || lit.includes(item.one.id), deep);
  });
  const chairLabels =
    detail === 'near'
      ? rows.flatMap((row) =>
          chairPoints(row.item, view).map((p) => ({
            ...p,
            words: chairWords(t, plan, row, p.seat, proposed).drawn,
          })),
        )
      : [];
  const wordBoxes = [...labels, ...chairLabels].map((one) => {
    const w = nameWidth(one.words);

    return { x: one.x - w / 2, y: one.y - LABEL_HEIGHT / 2, w, h: LABEL_HEIGHT };
  });
  const taken: Box[] = [...bands, ...wordBoxes];
  const canvas = { x: 0, y: 0, ...size };
  const pillsAt = pills.flatMap((one) => {
    const stacks = one.stack.map((pill) => pill.places);
    const placed = stackPlaces(
      stacks,
      clearStack(stacks, PILL_WIDTH, PILL_HEIGHT, taken, canvas),
      PILL_HEIGHT,
    );

    return one.stack.flatMap((pill, k) => {
      const at = placed[k];
      if (at == null) return [];
      taken.push({ ...at, w: PILL_WIDTH, h: PILL_HEIGHT });

      return [{ key: `${one.key}.${k}`, ink: pill.ink, words: pill.words, at }];
    });
  });
  const framed = chosenRow?.item.kind === 'table' && isRoundShape(chosenRow.item.one.shape);
  /** What stands on each item, those of one kind above all those of the kind before it. */
  const onEach = (
    kind: string,
    turns: boolean,
    stands: (row: ListRow, at: (p: Point) => Point) => ReactNode[],
  ) =>
    rows.map((row, i) => {
      const mid = middleOf(row.item, view);
      const shown = stands(row, (p) => steady({ x: p.x - mid.x, y: p.y - mid.y }));

      return shown.length === 0 ? null : (
        <OnItem
          key={`${row.id}.${kind}`}
          place={places[i]!}
          item={row.item}
          view={view}
          turns={turns}
        >
          {shown}
        </OnItem>
      );
    });
  const isOn = (row: ListRow, key: string) => key.startsWith(`${row.id}.`);
  const words = (one: ShapeLabel, { x, y }: Point) => (
    <View
      key={one.key}
      style={[
        styles.label,
        one.start === true
          ? { left: x, top: y - LABEL_HEIGHT / 2, alignItems: 'flex-start' }
          : { left: x - LABEL_WIDTH / 2, top: y - LABEL_HEIGHT / 2 },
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
  );
  /** Only the chosen item can be turned, so only its letters need keeping upright. */
  const upright = (row: ListRow, key: string, at: Point, draw: (at: Point) => ReactNode) =>
    row.id !== chosen ? (
      draw(at)
    ) : (
      <Upright key={key} place={places[chosenAt]!} item={row.item} at={at}>
        {draw({ x: 0, y: 0 })}
      </Upright>
    );
  const isTab = (one: ShapeLabel) => one.key.endsWith('.tab');

  return (
    <>
      {rows.map((row, i) => (
        <OnItem key={row.id} place={places[i]!} item={row.item} view={view} turns>
          <ItemShape
            plan={plan}
            item={row.item}
            s={view.s}
            box={bodyBox(row.item, view, size, looks[i]!)}
            look={looks[i]!}
          />
        </OnItem>
      ))}
      {onEach('bar', false, (row, at) =>
        bars
          .filter((bar) => isOn(row, bar.key))
          .map((bar) => {
            const { x, y } = at(bar);

            return (
              <View key={bar.key} style={[styles.bar, { left: x, top: y }]}>
                <View style={[styles.barFull, { width: BAR_WIDTH * bar.share }]} />
              </View>
            );
          }),
      )}
      <RoomWalls widthCm={plan.widthCm} lengthCm={plan.lengthCm} view={view} />
      {chosenRow != null && handles.length > 0 && (
        <OnItem
          key={`${chosenRow.id}.handles`}
          place={places[chosenAt]!}
          item={chosenRow.item}
          view={view}
          turns
        >
          <Handles at={handles} framed={framed} />
        </OnItem>
      )}
      {onEach('pill', false, (row, at) =>
        pillsAt
          .filter((one) => isOn(row, one.key))
          .map((one) => {
            const { x, y } = at(one.at);

            return (
              <View
                key={one.key}
                style={[styles.pill, { left: x, top: y, backgroundColor: one.ink }]}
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
            );
          }),
      )}
      {onEach('tab', true, (row, at) =>
        labels
          .filter((one) => isTab(one) && isOn(row, one.key))
          .map((one) => upright(row, one.key, at(one), (p) => words(one, p))),
      )}
      {onEach('name', false, (row, at) =>
        labels.filter((one) => !isTab(one) && isOn(row, one.key)).map((one) => words(one, at(one))),
      )}
      {detail === 'near' &&
        onEach('chairs', true, (row, at) =>
          chairPoints(row.item, view).map((p) => {
            const said = chairWords(t, plan, row, p.seat, proposed);

            return upright(row, String(p.seat), at(p), ({ x, y }) => (
              <View
                key={p.seat}
                style={[styles.label, { left: x - LABEL_WIDTH / 2, top: y - LABEL_HEIGHT / 2 }]}
              >
                <Text
                  size={CHAIR_WORDS}
                  weight="bold"
                  allowFontScaling={false}
                  numberOfLines={1}
                  accessible={false}
                  style={said.dark ? styles.chairOnDark : styles.chairWords}
                >
                  {said.drawn}
                </Text>
              </View>
            ));
          }),
        )}
    </>
  );
});

const styles = StyleSheet.create({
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
  bar: {
    position: 'absolute',
    width: BAR_WIDTH,
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    backgroundColor: tokens.colorNeutralFill,
  },
  barFull: {
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    backgroundColor: tokens.colorInkSecondary,
  },
});
