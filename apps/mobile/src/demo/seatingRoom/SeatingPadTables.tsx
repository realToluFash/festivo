import type { SeatingPlan } from '@soirely/api-client';
import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
  type ListViewToken,
} from 'react-native';

import { ShapeTile } from '../../components/seating/SeatingMarks.tsx';
import type { ListRow } from '../../kit/seatingList.ts';
import { kindWords, placeName, sectionWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { AtFirstLine, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import type { Pad, Step } from './seatingPad.ts';
import { ChairsStrip, Swatch } from './SeatingPadPopover.tsx';
import { placeSaid } from './seatingPadSaid.ts';
import { PadFacts, PadWords, usePadGrown } from './SeatingPadWords.tsx';
import { chairsIn } from './seatingRoomChairs.ts';
import { NO_SECTION, placesShown } from './seatingRoomFilter.ts';
import { heldChairs } from './seatingRoomItems.ts';
import { INK2, SELECTED, shared } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { asideWords, story, tied } from './seatingRoomWords.ts';

const GAP = 16;

export interface PlacesProps {
  pad: Pad;
  plan: SeatingPlan;
  top: number;
  sides: number;
  /** Room at the end for what stands over the foot of the page. */
  under: number;
  /** Each place's own box, for its popover to stand beside. */
  hold: (placeId: string) => (box: ViewInstance | null) => void;
  act: (step: Step) => void;
}

function rowsOfCards(rows: readonly ListRow[], columns: number): ListRow[][] {
  return Array.from({ length: Math.ceil(rows.length / columns) }, (_, index) =>
    rows.slice(index * columns, (index + 1) * columns),
  );
}

/** Every table, row and seat as a card, in the order the room reads. */
export function SeatingPadTables({
  pad,
  plan,
  columns,
  top,
  sides,
  under,
  hold,
  act,
}: PlacesProps & { columns: number }) {
  const { shows, chosen, floor } = pad;
  const list = useRef<FlatList<ListRow[]>>(null);
  const first = useRef(0);
  const shown = useMemo(() => placesShown(plan, shows), [plan, shows]);
  const lines = useMemo(() => rowsOfCards(shown, columns), [shown, columns]);
  const held = useMemo(() => heldChairs(plan), [plan]);
  const was = useRef(columns);
  const onSeen = useCallback(({ viewableItems }: { viewableItems: readonly ListViewToken[] }) => {
    first.current = viewableItems[0]?.index ?? 0;
  }, []);

  useEffect(() => {
    if (was.current === columns) return;
    const place = first.current * was.current;
    was.current = columns;
    if (place > 0)
      list.current?.scrollToIndex({
        index: Math.floor(place / columns),
        viewOffset: top,
        animated: false,
      });
  }, [columns, top]);

  return (
    <FlatList
      ref={list}
      data={lines}
      keyExtractor={(line) => line[0]?.id ?? ''}
      style={styles.fill}
      contentContainerStyle={{ paddingTop: top, paddingHorizontal: sides, paddingBottom: under }}
      ItemSeparatorComponent={Between}
      ListEmptyComponent={<NothingShown pad={pad} />}
      onViewableItemsChanged={onSeen}
      onScrollToIndexFailed={() => undefined}
      renderItem={({ item: line }) => (
        <View style={styles.line}>
          {line.map((row) => (
            <View key={row.id} style={styles.cell}>
              <Card
                plan={plan}
                row={row}
                held={held.get(row.id) ?? 0}
                chosen={row.id === chosen}
                seats={floor.picked != null}
                hold={hold}
                act={act}
              />
            </View>
          ))}
          {[...Array(columns - line.length).keys()].map((gap) => (
            <View key={`gap.${gap}`} style={styles.cell} />
          ))}
        </View>
      )}
      testID="demo.seatingPad.tables"
    />
  );
}

function Between() {
  return <View style={{ height: GAP }} />;
}

/** What the filter leaves out, said in the words the phone's tabs have for it. */
export function NothingShown({ pad: { shows } }: { pad: Pad }) {
  const { t } = useSpeech();

  return (
    <Words size={15} line={1.45} ink={INK2} accessible style={[shared.centred, styles.nothing]}>
      {t(shows.show === 'space' ? 'seating.everyFull' : 'seating.nothingFull')}
    </Words>
  );
}

const Card = memo(function Card({
  plan,
  row,
  held,
  chosen,
  seats,
  hold,
  act,
}: {
  plan: SeatingPlan;
  row: ListRow;
  held: number;
  chosen: boolean;
  /** A guest is picked, so a press seats them. */
  seats: boolean;
  hold: PlacesProps['hold'];
  act: (step: Step) => void;
}) {
  const { t } = useSpeech();
  const grown = usePadGrown();
  const tile = useMarkSize(40);
  const { item, id, free, taken } = row;
  const chairs = chairsIn(plan, item);
  const section = plan.sections.find((one) => one.id === (item.one.sectionId ?? NO_SECTION));
  const aside = asideWords(t, held, chairs.filter(({ state }) => state === 'unusable').length);
  const said = placeSaid(t, plan, row);
  const name = placeName(t, row);
  const count = t('seating.listCount', { taken, seats: chairs.length });
  const rest = free > 0 ? story(t, 'freeOf', { count: free }) : t('seating.listFull');
  const where = sectionWords(t, plan, row);

  return (
    <Pressable
      ref={hold(id)}
      onPress={() => act({ pad: 'tapPlace', placeId: id })}
      style={({ pressed }) => [
        shared.card,
        styles.card,
        chosen && styles.cardChosen,
        pressed && shared.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={[seats ? t('seating.seatHere') : null, said, aside]
        .filter((part) => part != null)
        .join(', ')}
      accessibilityState={{ selected: chosen }}
      testID={`demo.seatingPad.card.${id}`}
    >
      {grown ? (
        <View style={styles.stacked}>
          <PadWords size={17} line={1.3} weight="semibold">
            {name}
          </PadWords>
          <PadWords size={14} line={1.3} weight="semibold" ink={INK2} figures>
            {tied(count)}
          </PadWords>
          <PadWords size={13} line={1.3} ink={INK2} figures>
            {rest}
          </PadWords>
          <View style={[styles.section, styles.sectionStacked]}>
            <AtFirstLine on words={13} mark={10}>
              <Swatch colour={section?.colour ?? null} side={10} />
            </AtFirstLine>
            <PadFacts size={13} line={1.3} ink={INK2} style={shared.grow}>
              {`${where} · ${kindWords(t, row)}`}
            </PadFacts>
          </View>
          {aside != null && (
            <PadWords size={13} line={1.3} weight="semibold" ink={INK2} figures>
              {aside}
            </PadWords>
          )}
        </View>
      ) : (
        <View style={styles.head}>
          <ShapeTile plan={plan} item={item} side={tile} />
          <View style={styles.names}>
            <Words size={17} line={1.3} weight="semibold">
              {name}
            </Words>
            <View style={styles.section}>
              <Swatch colour={section?.colour ?? null} side={10} />
              <Words size={13} line={1.3} ink={INK2} style={shared.shrink}>
                {where}
              </Words>
            </View>
          </View>
          <View style={styles.counts}>
            <Words size={17} line={1.3} weight="semibold" figures>
              {count}
            </Words>
            <Words size={13} line={1.3} ink={INK2} figures>
              {rest}
            </Words>
            {aside != null && (
              <Words
                size={13}
                line={1.3}
                weight="semibold"
                ink={INK2}
                figures
                style={styles.asideWords}
              >
                {aside}
              </Words>
            )}
          </View>
        </View>
      )}
      <ChairsStrip chairs={chairs} side={16} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  line: { flexDirection: 'row', gap: GAP },
  nothing: { paddingTop: 48 },
  cell: { flex: 1, minWidth: 0 },
  card: { flexGrow: 1, gap: 6, paddingVertical: 14, paddingHorizontal: 16 },
  cardChosen: {
    paddingVertical: 13,
    paddingHorizontal: 15,
    borderWidth: 2,
    borderColor: tokens.colorAccent,
    backgroundColor: SELECTED,
    boxShadow: LOOK.raised,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stacked: { gap: 2 },
  names: { flex: 1, minWidth: 0, gap: 2 },
  section: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionStacked: { alignItems: 'flex-start' },
  counts: { alignItems: 'flex-end', gap: 2 },
  asideWords: { textAlign: 'right' },
});
