import type { SeatingPlan } from '@soirely/api-client';
import { seatingName } from '@soirely/domain';
import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { ShapeTile } from '../../components/seating/SeatingMarks.tsx';
import type { ListRow } from '../../kit/seatingList.ts';
import { listSeatedWords } from '../../kit/seatingListOpen.ts';
import { placeName, sectionWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { AtFirstLine, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import type { Step } from './seatingPad.ts';
import { hidden } from './SeatingPadDrawing.tsx';
import { Swatch } from './SeatingPadPopover.tsx';
import { type ChairHere, STATE_WORD, placeSaid } from './seatingPadSaid.ts';
import { NothingShown, type PlacesProps } from './SeatingPadTables.tsx';
import { BesideFirstLine, PadWords, usePadGrown } from './SeatingPadWords.tsx';
import { chairsIn } from './seatingRoomChairs.ts';
import { placesShown } from './seatingRoomFilter.ts';
import { heldChairs } from './seatingRoomItems.ts';
import { INK2, MARKED, SELECTED, shared } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { asideWords, spaceWords, tied } from './seatingRoomWords.ts';
import { SeatMark } from './SeatingSpaceMark.tsx';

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
  const grown = usePadGrown();
  const [labels, setLabels] = useState(0);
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
      removeClippedSubviews={false}
      ref={list}
      onContentSizeChange={toEnd}
      onScrollBeginDrag={() => {
        keepsEnd.current = false;
      }}
      data={items}
      keyExtractor={(item) =>
        item.kind === 'place' ? item.row.id : `${item.row.id}.${item.chair.seat}`
      }
      style={[styles.fill, grown && labels === 0 && styles.waits]}
      contentContainerStyle={{ paddingTop: top, paddingHorizontal: sides }}
      initialNumToRender={ROWS_FIRST}
      ListHeaderComponent={grown ? <LabelRoom onRoom={setLabels} /> : <Headings cells={cells} />}
      ListFooterComponent={<View style={{ height: under }} />}
      ListEmptyComponent={<NothingShown plan={plan} shows={shows} />}
      renderItem={({ item, index }) => {
        const last = index === items.length - 1;
        if (item.kind === 'seat')
          return (
            <SeatLine chair={item.chair} cells={cells} ends={item.last} last={last} grown={grown} />
          );
        const { row, open } = item;

        return (
          <PlaceLine
            plan={plan}
            row={row}
            held={held.get(row.id) ?? 0}
            open={open}
            chosen={row.id === chosen}
            presses={floor.picked != null ? 'seats' : manageSeating ? 'chooses' : 'opens'}
            first={grown && index === 0}
            last={last}
            cells={cells}
            labels={grown ? labels : null}
            hold={hold}
            act={act}
          />
        );
      }}
      testID="demo.seatingPad.list"
    />
  );
}

const [SECTION, SEATS, SEATED] = [
  'seating.section',
  'seating.seats',
  'seating.listSeated',
] as const;

/** As wide as the longest of the three labels, so that every row's values start at one line. */
function LabelRoom({ onRoom }: { onRoom: (wide: number) => void }) {
  const { t } = useSpeech();

  return (
    <View
      style={styles.labelRoom}
      onLayout={({ nativeEvent }) => onRoom(Math.ceil(nativeEvent.layout.width))}
      {...hidden}
    >
      {[SECTION, SEATS, SEATED].map((word) => (
        <Words key={word} size={13} line={1.25} weight="semibold">
          {t(word)}
        </Words>
      ))}
    </View>
  );
}

/** A column of the List beside the heading it had, for text too large to stand in columns. */
function Labelled({
  word,
  room,
  size,
  children,
}: {
  word: string;
  room: number;
  /** The value's own size. */
  size: number;
  children: ReactNode;
}) {
  const { t } = useSpeech();

  return (
    <View style={styles.labelled}>
      <View style={{ width: room }}>
        <BesideFirstLine size={size}>
          <Words size={13} line={1.25} weight="semibold" ink={INK2}>
            {t(word)}
          </Words>
        </BesideFirstLine>
      </View>
      <View style={shared.grow}>{children}</View>
    </View>
  );
}

function Headings({ cells }: { cells: readonly ViewStyle[] }) {
  const { t } = useSpeech();
  const words = ['seating.name', SECTION, SEATS, SEATED];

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
  first,
  last,
  cells,
  labels,
  hold,
  act,
}: {
  plan: SeatingPlan;
  row: ListRow;
  held: number;
  open: boolean;
  chosen: boolean;
  presses: 'seats' | 'chooses' | 'opens';
  first: boolean;
  last: boolean;
  cells: readonly ViewStyle[];
  /** How wide the labels are, where the text is too large for columns. */
  labels: number | null;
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
  const grown = labels != null;
  const where = sectionWords(t, plan, row);
  const count = t('seating.listCount', { taken, seats: chairs.length });
  const seated = row.seated.length > 0 ? tokens.colorInk : INK2;

  return (
    <View
      ref={hold(id)}
      collapsable={false}
      style={[
        styles.slice,
        styles.place,
        lit && styles.lit,
        chosen && MARKED,
        first && styles.first,
        last && styles.last,
      ]}
    >
      <Pressable
        onPress={opens}
        style={({ pressed }) => [
          styles.arrow,
          grown && styles.arrowGrown,
          pressed && shared.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${t('seating.seats')}, ${name}`}
        accessibilityState={{ expanded: open }}
        testID={`demo.seatingPad.list.open.${id}`}
      >
        <AtFirstLine on={grown} words={17} mark={arrow}>
          <KitMark name={open ? 'down' : 'chevron'} size={arrow} ink={INK2} weight={2.2} />
        </AtFirstLine>
      </Pressable>
      <Pressable
        onPress={presses === 'opens' ? opens : () => act({ pad: 'tapPlace', placeId: id })}
        style={({ pressed }) => [
          styles.press,
          grown && styles.pressGrown,
          pressed && shared.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={presses === 'seats' ? `${t('seating.seatHere')}, ${said}` : said}
        accessibilityState={presses === 'opens' ? { expanded: open } : { selected: chosen }}
        testID={`demo.seatingPad.list.${id}`}
      >
        {labels != null ? (
          <>
            <View style={{ width: arrow }} />
            <AtFirstLine on words={17} mark={tile}>
              <ShapeTile plan={plan} item={item} side={tile} />
            </AtFirstLine>
            <View style={styles.values}>
              <PadWords size={17} line={1.3} weight="semibold">
                {name}
              </PadWords>
              <Labelled word={SECTION} room={labels} size={15}>
                <View style={styles.sectionGrown}>
                  <AtFirstLine on words={15} mark={12}>
                    <Swatch colour={section?.colour ?? null} side={12} />
                  </AtFirstLine>
                  <PadWords size={15} line={1.3} style={shared.grow}>
                    {where}
                  </PadWords>
                </View>
              </Labelled>
              <Labelled word={SEATS} room={labels} size={17}>
                <PadWords size={17} line={1.3} figures>
                  {tied(count)}
                </PadWords>
                {aside != null && (
                  <PadWords size={13} line={1.3} ink={INK2} figures>
                    {aside}
                  </PadWords>
                )}
              </Labelled>
              <Labelled word={SEATED} room={labels} size={15}>
                <PadWords size={15} line={1.3} ink={seated}>
                  {names}
                </PadWords>
              </Labelled>
            </View>
          </>
        ) : (
          <>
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
                {where}
              </Words>
            </View>
            <View style={[styles.cell, cells[2]]}>
              <Words size={17} line={1.3} figures>
                {count}
              </Words>
              {aside != null && (
                <Words size={13} line={1.3} ink={INK2} figures>
                  {aside}
                </Words>
              )}
            </View>
            <View style={[styles.cell, cells[3]]}>
              <Words size={15} line={1.35} ink={seated} numberOfLines={1}>
                {names}
              </Words>
            </View>
          </>
        )}
      </Pressable>
    </View>
  );
});

const SeatLine = memo(function SeatLine({
  chair,
  cells,
  ends,
  last,
  grown,
}: {
  chair: ChairHere;
  cells: readonly ViewStyle[];
  /** The last of its table, so the next one starts under a line. */
  ends: boolean;
  last: boolean;
  grown: boolean;
}) {
  const { t } = useSpeech();
  const mark = useMarkSize(18);
  const inset = NAMES_AT + useMarkSize(18) + useMarkSize(32);
  const { seat, state, guest, space } = chair;
  const word = spaceWords(t, space, t(STATE_WORD[state]));
  const name = state === 'taken' && guest != null ? seatingName(t, guest) : null;
  const number = t('seating.seatN', { n: seat });
  const heard = [number, word, name].filter((part) => part != null).join(', ');
  const look = [styles.slice, styles.seat, ends && styles.seatEnds, last && styles.last];
  if (grown)
    return (
      <View
        style={[look, styles.seatGrown, { paddingLeft: inset }]}
        accessible
        accessibilityLabel={heard}
      >
        <View style={styles.seatNumber}>
          <Words size={15} line={1.3} weight="semibold" figures>
            {tied(number)}
          </Words>
          <SeatMark state={state} space={space} side={mark} />
        </View>
        <PadWords
          size={17}
          line={1.3}
          ink={name == null ? INK2 : tokens.colorInk}
          style={styles.seatWho}
        >
          {name ?? word}
        </PadWords>
      </View>
    );

  return (
    <View style={look} accessible accessibilityLabel={heard}>
      <View style={[styles.cell, styles.seatName, cells[0]]}>
        <Words size={15} line={1.35} figures>
          {number}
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
        <SeatMark state={state} space={space} side={mark} />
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
const ROW_TOP = 12;
const GAP = 12;
/** What stands before a name but its arrow and its tile: the row's side and two gaps. */
const NAMES_AT = 16 + 2 * GAP;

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
  first: { borderTopWidth: 1, borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  last: { borderBottomLeftRadius: 18, borderBottomRightRadius: 18 },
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
  arrowGrown: { justifyContent: 'flex-start', paddingTop: ROW_TOP },
  pressGrown: {
    alignItems: 'flex-start',
    gap: GAP,
    paddingTop: ROW_TOP,
    paddingBottom: 14,
    paddingHorizontal: 16,
  },
  waits: { opacity: 0 },
  labelRoom: { position: 'absolute', left: 0, top: 0, opacity: 0 },
  labelled: { flexDirection: 'row', gap: GAP },
  values: { flex: 1, minWidth: 0, gap: 4 },
  sectionGrown: { flexDirection: 'row', gap: 8 },
  nameCell: { flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'center', gap: 10 },
  sectionCell: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'center',
    gap: 8,
  },
  seat: { minHeight: 44, borderBottomColor: tokens.colorInset, backgroundColor: tokens.colorInset },
  seatGrown: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingVertical: 8,
    paddingRight: 16,
  },
  seatNumber: { flexDirection: 'row', alignItems: 'center', gap: GAP },
  seatWho: { alignSelf: 'stretch' },
  seatEnds: { borderBottomColor: LOOK.hair },
  seatName: { paddingLeft: 76 },
  word: { paddingRight: 0 },
});
