import type { SeatingPlan } from '@soirely/api-client';
import { seatingName } from '@soirely/domain';
import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { ChairMark, ShapeTile } from '../../components/seating/SeatingMarks.tsx';
import type { ListRow } from '../../kit/seatingList.ts';
import { listSeatedWords } from '../../kit/seatingListOpen.ts';
import { placeName, sectionWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import type { Step } from './seatingPad.ts';
import { hidden } from './SeatingPadDrawing.tsx';
import { Swatch } from './SeatingPadPopover.tsx';
import { type ChairHere, STATE_WORD, placeSaid } from './seatingPadSaid.ts';
import { NothingShown, type PlacesProps } from './SeatingPadTables.tsx';
import { chairsIn } from './seatingRoomChairs.ts';
import { placesShown } from './seatingRoomFilter.ts';
import { heldChairs } from './seatingRoomItems.ts';
import { INK2, MARKED, SELECTED, shared } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { asideWords } from './seatingRoomWords.ts';

/** Name, Section, Seats and Seated's shares of the List's width. */
export type Shares = readonly [number, number, number, number];

type Item =
  | { kind: 'place'; row: ListRow; open: boolean }
  | { kind: 'seat'; row: ListRow; chair: ChairHere; last: boolean };

function itemsOf(plan: SeatingPlan, rows: readonly ListRow[], openRows: readonly string[]): Item[] {
  return rows.flatMap((row): Item[] => {
    const open = openRows.includes(row.id);
    const chairs = open ? chairsIn(plan, row.item) : [];

    return [
      { kind: 'place', row, open },
      ...chairs.map((chair, index): Item => ({
        kind: 'seat',
        row,
        chair,
        last: index === chairs.length - 1,
      })),
    ];
  });
}

/** Every place on a line of its own, and each opened to its seats under the same four columns. */
export function SeatingPadList({
  pad,
  plan,
  shares,
  top,
  sides,
  under,
  startsAtEnd,
  hold,
  act,
}: PlacesProps & { shares: Shares; startsAtEnd: boolean }) {
  const { shows, chosen, openRows, floor } = pad;
  const { manageSeating } = floor.may;
  const list = useRef<FlatList<Item>>(null);
  const keepsEnd = useRef(startsAtEnd);
  const toEnd = useCallback(() => {
    if (keepsEnd.current) list.current?.scrollToEnd({ animated: false });
  }, []);
  const items = useMemo(
    () => itemsOf(plan, placesShown(plan, shows), openRows),
    [plan, shows, openRows],
  );
  const held = useMemo(() => heldChairs(plan), [plan]);
  const cells = useMemo(() => shares.map((share): ViewStyle => ({ width: `${share}%` })), [shares]);

  useEffect(() => {
    const wait = setTimeout(toEnd, LAID_OUT_MS);

    return () => clearTimeout(wait);
  }, [toEnd]);

  return (
    <FlatList
      ref={list}
      onContentSizeChange={toEnd}
      onScrollBeginDrag={() => {
        keepsEnd.current = false;
      }}
      data={items}
      keyExtractor={(item) =>
        item.kind === 'place' ? item.row.id : `${item.row.id}.${item.chair.seat}`
      }
      style={styles.fill}
      contentContainerStyle={{ paddingTop: top, paddingHorizontal: sides }}
      initialNumToRender={ROWS_FIRST}
      ListHeaderComponent={<Headings cells={cells} />}
      ListFooterComponent={<View style={{ height: under }} />}
      ListEmptyComponent={<NothingShown pad={pad} />}
      renderItem={({ item, index }) => {
        const last = index === items.length - 1;
        if (item.kind === 'seat')
          return <SeatLine chair={item.chair} cells={cells} ends={item.last} last={last} />;
        const { row, open } = item;

        return (
          <PlaceLine
            plan={plan}
            row={row}
            held={held.get(row.id) ?? 0}
            open={open}
            chosen={row.id === chosen}
            presses={floor.picked != null ? 'seats' : manageSeating ? 'chooses' : 'opens'}
            last={last}
            cells={cells}
            hold={hold}
            act={act}
          />
        );
      }}
      testID="demo.seatingPad.list"
    />
  );
}

function Headings({ cells }: { cells: readonly ViewStyle[] }) {
  const { t } = useSpeech();
  const words = ['seating.name', 'seating.section', 'seating.seats', 'seating.listSeated'];

  return (
    <View style={[styles.slice, styles.headings]}>
      {words.map((word, index) => (
        <View key={word} style={[styles.cell, index === 0 && styles.cellFirst, cells[index]]}>
          <Words size={13} line={1.2} weight="semibold" ink={INK2}>
            {t(word)}
          </Words>
        </View>
      ))}
    </View>
  );
}

const PlaceLine = memo(function PlaceLine({
  plan,
  row,
  held,
  open,
  chosen,
  presses,
  last,
  cells,
  hold,
  act,
}: {
  plan: SeatingPlan;
  row: ListRow;
  held: number;
  open: boolean;
  chosen: boolean;
  presses: 'seats' | 'chooses' | 'opens';
  last: boolean;
  cells: readonly ViewStyle[];
  hold: PlacesProps['hold'];
  act: (step: Step) => void;
}) {
  const { t, language } = useSpeech();
  const arrow = useMarkSize(18);
  const tile = useMarkSize(32);
  const { item, id, taken } = row;
  const name = placeName(t, row);
  const section = plan.sections.find((one) => one.id === item.one.sectionId);
  const chairs = chairsIn(plan, item);
  const aside = asideWords(t, held, chairs.filter(({ state }) => state === 'unusable').length);
  const names = listSeatedWords(t, language, row);
  const lit = open || chosen;
  const said = [placeSaid(t, plan, row), aside, names].filter((part) => part != null).join(', ');
  const opens = () => act({ pad: 'openRow', placeId: id });

  return (
    <View
      ref={hold(id)}
      collapsable={false}
      style={[styles.slice, styles.place, lit && styles.lit, chosen && MARKED, last && styles.last]}
    >
      <Pressable
        onPress={opens}
        style={({ pressed }) => [styles.arrow, pressed && shared.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${t('seating.seats')}, ${name}`}
        accessibilityState={{ expanded: open }}
        testID={`demo.seatingPad.list.open.${id}`}
      >
        <KitMark name={open ? 'down' : 'chevron'} size={arrow} ink={INK2} weight={2.2} />
      </Pressable>
      <Pressable
        onPress={presses === 'opens' ? opens : () => act({ pad: 'tapPlace', placeId: id })}
        style={({ pressed }) => [styles.press, pressed && shared.pressed]}
        accessibilityRole="button"
        accessibilityLabel={presses === 'seats' ? `${t('seating.seatHere')}, ${said}` : said}
        accessibilityState={presses === 'opens' ? { expanded: open } : { selected: chosen }}
        testID={`demo.seatingPad.list.${id}`}
      >
        <View style={[styles.cell, styles.cellFirst, styles.nameCell, cells[0]]}>
          <View style={{ width: arrow }} />
          <ShapeTile plan={plan} item={item} side={tile} />
          <Words size={17} line={1.3} weight={lit ? 'semibold' : 'regular'} style={shared.grow}>
            {name}
          </Words>
        </View>
        <View style={[styles.cell, styles.sectionCell, cells[1]]}>
          <Swatch colour={section?.colour ?? null} side={12} />
          <Words size={15} line={1.35} style={shared.grow}>
            {sectionWords(t, plan, row)}
          </Words>
        </View>
        <View style={[styles.cell, cells[2]]}>
          <Words size={17} line={1.3} figures>
            {t('seating.listCount', { taken, seats: chairs.length })}
          </Words>
          {aside != null && (
            <Words size={13} line={1.3} ink={INK2} figures>
              {aside}
            </Words>
          )}
        </View>
        <View style={[styles.cell, cells[3]]}>
          <Words
            size={15}
            line={1.35}
            ink={row.seated.length > 0 ? tokens.colorInk : INK2}
            numberOfLines={1}
          >
            {names}
          </Words>
        </View>
      </Pressable>
    </View>
  );
});

const SeatLine = memo(function SeatLine({
  chair,
  cells,
  ends,
  last,
}: {
  chair: ChairHere;
  cells: readonly ViewStyle[];
  /** The last of its table, so the next one starts under a line. */
  ends: boolean;
  last: boolean;
}) {
  const { t } = useSpeech();
  const mark = useMarkSize(18);
  const { seat, state, guest } = chair;
  const word = t(STATE_WORD[state]);
  const name = state === 'taken' && guest != null ? seatingName(t, guest) : null;

  return (
    <View
      style={[styles.slice, styles.seat, ends && styles.seatEnds, last && styles.last]}
      accessible
      accessibilityLabel={[t('seating.seatN', { n: seat }), word, name]
        .filter((part) => part != null)
        .join(', ')}
    >
      <View style={[styles.cell, styles.seatName, cells[0]]}>
        <Words size={15} line={1.35} figures>
          {t('seating.seatN', { n: seat })}
        </Words>
      </View>
      <View style={cells[1]} {...hidden} />
      <View
        style={[
          styles.cell,
          styles.sectionCell,
          styles.word,
          name == null ? shared.grow : cells[2],
        ]}
      >
        <ChairMark state={state} side={mark} />
        <Words size={15} line={1.35} style={shared.grow}>
          {word}
        </Words>
      </View>
      {name != null && (
        <View style={[styles.cell, cells[3]]}>
          <Words size={15} line={1.35}>
            {name}
          </Words>
        </View>
      )}
    </View>
  );
});

const ROWS_FIRST = 24;
const LAID_OUT_MS = 120;
const ARROW = 44;

const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  slice: {
    flexDirection: 'row',
    alignItems: 'center',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: LOOK.hair,
    backgroundColor: tokens.colorCard,
  },
  headings: {
    minHeight: 44,
    borderTopWidth: 1,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    backgroundColor: '#FAFAFC',
  },
  last: { borderBottomLeftRadius: 18, borderBottomRightRadius: 18, overflow: 'hidden' },
  cell: { minWidth: 0, justifyContent: 'center', paddingHorizontal: 12 },
  cellFirst: { paddingLeft: 16 },
  place: { minHeight: 56 },
  lit: { backgroundColor: SELECTED },
  arrow: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    zIndex: 1,
    width: ARROW,
    justifyContent: 'center',
    paddingLeft: 16,
  },
  press: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  nameCell: { flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'center', gap: 10 },
  sectionCell: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'center',
    gap: 8,
  },
  seat: { minHeight: 44, borderBottomColor: tokens.colorInset, backgroundColor: tokens.colorInset },
  seatEnds: { borderBottomColor: LOOK.hair },
  seatName: { paddingLeft: 76 },
  word: { paddingRight: 0 },
});
