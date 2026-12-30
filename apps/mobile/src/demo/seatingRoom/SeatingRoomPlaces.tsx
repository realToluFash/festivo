import type { SeatingPlan } from '@soirely/api-client';
import { memo } from 'react';
import { type LayoutChangeEvent, StyleSheet, View, type ViewInstance } from 'react-native';
import type { Ref } from 'react';

import { SECTION_INK, SeatIcon, ShapeTile } from '../../components/seating/SeatingMarks.tsx';
import { unusableAt } from '../../kit/seatingActs.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import {
  kindWords,
  namesWords,
  placeName,
  placeOccupancySaid,
  sectionWords,
} from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import {
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { INK2, Pill, Rule, Slice, WideAction, shared } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { asideWords, shortLine, story, tied } from './seatingRoomWords.ts';

/** A table's mark, then its name beside “10 of 10”. A button that leaves less goes under them. */
const SAID_LEAST = 180;

export function sectionInk(plan: SeatingPlan, row: ListRow): string {
  const colour = plan.sections.find(({ id }) => id === row.item.one.sectionId)?.colour;

  return colour == null ? tokens.seatEdge : SECTION_INK[colour];
}

interface PlaceRowProps {
  plan: SeatingPlan;
  row: ListRow;
  held: number;
  picked: { name: string; people: number } | null;
  first: boolean;
  last: boolean;
  busy: boolean;
  onSeats: (placeId: string) => void;
  onSeatHere: (placeId: string) => void;
  onSeatJust: (placeId: string) => void;
  hold: (key: string) => Ref<ViewInstance>;
}

export const PlaceRow = memo(function PlaceRow({
  plan,
  row,
  held,
  picked,
  first,
  last,
  busy,
  onSeats,
  onSeatHere,
  onSeatJust,
  hold,
}: PlaceRowProps) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const scale = useTextScale();
  const { id, taken, seats, free } = row;
  const name = placeName(t, row);
  const line = `${sectionWords(t, plan, row)} · ${kindWords(t, row)}`;
  const unusable = unusableAt(row).length;
  const chairs = seats + unusable;
  const aside = asideWords(t, held, unusable);
  const names = namesWords(t, row);
  const room = picked == null || free === 0 ? 'none' : free >= picked.people ? 'fits' : 'short';
  const seatsPill = (
    <Pill
      ref={hold(`seats.${id}`)}
      label={t('seating.seats')}
      said={`${t('seating.seats')}, ${name}`}
      onPress={() => onSeats(id)}
      testID={`demo.seatingRoom.seats.${id}`}
    />
  );
  const under = room === 'fits' || (stacked && room !== 'short');

  return (
    <Slice
      ref={hold(`place.${id}`)}
      first={first}
      last={last}
      testID={`demo.seatingRoom.place.${id}`}
    >
      <View style={[styles.place, picked != null && room === 'none' && styles.full]}>
        <View style={styles.line}>
          <View
            style={[styles.said, !stacked && { minWidth: SAID_LEAST * scale }]}
            accessible
            accessibilityLabel={[
              placeOccupancySaid(t, name, { taken, seats: chairs }),
              line,
              aside,
              names,
            ]
              .filter((part) => part != null)
              .join('. ')}
          >
            {!stacked && <ShapeTile plan={plan} item={row.item} />}
            <View style={styles.words}>
              <View style={[styles.top, stacked && styles.topStacked]}>
                <Words size={17} weight="semibold" style={shared.shrink}>
                  {name}
                </Words>
                <PillWords size={14} weight="semibold" ink={INK2} figures>
                  {tied(t('seating.listCount', { taken, seats: chairs }))}
                </PillWords>
              </View>
              <Words size={13} line={1.35} ink={INK2}>
                {tied(line)}
              </Words>
              {aside != null && (
                <Words size={13} line={1.35} weight="semibold" ink={INK2} figures>
                  {tied(aside)}
                </Words>
              )}
              {names != null && (
                <Words size={13} line={1.35} ink={INK2}>
                  {tied(names)}
                </Words>
              )}
            </View>
          </View>
          {!under && !stacked && seatsPill}
        </View>
        {picked != null && room === 'short' && (
          <View style={[styles.short, stacked && styles.fromEdge]}>
            <Words size={13} line={1.4} weight="semibold" figures accessible>
              {tied(shortLine(t, name, free, picked.name, picked.people))}
            </Words>
            <Pill
              ref={hold(`act.${id}`)}
              label={t('seating.seatJust', { name: picked.name })}
              said={`${t('seating.seatJust', { name: picked.name })}, ${name}`}
              off={busy}
              onPress={() => onSeatJust(id)}
              testID={`demo.seatingRoom.seatJust.${id}`}
            />
            {stacked && seatsPill}
          </View>
        )}
        {under && (
          <View style={[styles.under, stacked && [styles.fromEdge, styles.underStacked]]}>
            {room === 'fits' && (
              <Pill
                ref={hold(`act.${id}`)}
                kind="filled"
                grows={!stacked}
                label={t('seating.seatHere')}
                said={`${t('seating.seatHere')}, ${name}`}
                off={busy}
                onPress={() => onSeatHere(id)}
                testID={`demo.seatingRoom.seatHere.${id}`}
              />
            )}
            {seatsPill}
          </View>
        )}
      </View>
      {!last && <Rule inset={16} end={16} />}
    </Slice>
  );
});

export function TabEmpty({ words, last }: { words: string; last: boolean }) {
  return (
    <Slice first last={last}>
      <Words size={15} line={1.45} ink={INK2} accessible style={styles.tabEmpty}>
        {words}
      </Words>
      {!last && <Rule inset={16} end={16} />}
    </Slice>
  );
}

/** The List's last row, as Add a section is the last of Sections. */
export function AddTableRow({
  off,
  onPress,
  ref,
}: {
  off: boolean;
  onPress: () => void;
  ref: Ref<ViewInstance>;
}) {
  const { t } = useSpeech();
  const mark = useMarkSize(20);
  const ink = off ? tokens.colorInkTertiary : tokens.colorAccent;

  return (
    <Slice last>
      <Pressable
        ref={ref}
        onPress={onPress}
        disabled={off}
        style={({ pressed }) => [styles.add, pressed && shared.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('seating.addTable')}
        accessibilityState={{ disabled: off }}
        testID="demo.seatingRoom.addTable"
      >
        <KitMark name="plus" size={mark} ink={ink} weight={2.4} />
        <Words size={17} weight="semibold" ink={ink} style={shared.shrink}>
          {t('seating.addTable')}
        </Words>
      </Pressable>
    </Slice>
  );
}

/** A plan with a room and no table in it. Somebody who may only look reads the heading alone. */
export function NoTables({
  onAdd,
  onFirst,
  ref,
}: {
  onAdd: (() => void) | null;
  onFirst: (event: LayoutChangeEvent) => void;
  ref: Ref<ViewInstance>;
}) {
  const { t } = useSpeech();
  const side = useMarkSize(48);
  const mark = useMarkSize(24);

  return (
    <View style={[shared.card, styles.noTables]} testID="demo.seatingRoom.noTables">
      <View style={[styles.disc, { width: side, height: side, borderRadius: side / 2 }]}>
        <SeatIcon shape="round" size={mark} ink={tokens.colorAccent} />
      </View>
      <Words
        size={17}
        weight="semibold"
        accessible
        accessibilityRole="header"
        style={shared.centred}
        onLayout={onAdd == null ? onFirst : undefined}
      >
        {story(t, 'noTables')}
      </Words>
      {onAdd != null && (
        <WideAction
          ref={ref}
          hugs
          glyph="plus"
          label={t('seating.addTable')}
          onPress={onAdd}
          onLayout={onFirst}
          testID="demo.seatingRoom.addTable"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  place: { minHeight: 72, justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 15 },
  full: { opacity: 0.55 },
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: 12,
    rowGap: 8,
  },
  said: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  words: { flex: 1, minWidth: 0, gap: 2 },
  top: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  topStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 0 },
  short: { alignItems: 'flex-start', gap: 8, paddingTop: 8, paddingLeft: 52 },
  under: { flexDirection: 'row', gap: 8, paddingTop: 8, paddingLeft: 52 },
  underStacked: { flexDirection: 'column', alignItems: 'stretch' },
  fromEdge: { paddingLeft: 0 },
  tabEmpty: { paddingVertical: 20, paddingHorizontal: 15 },
  add: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 15,
  },
  noTables: { alignItems: 'center', gap: 10, paddingVertical: 20, paddingHorizontal: 20 },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
});
