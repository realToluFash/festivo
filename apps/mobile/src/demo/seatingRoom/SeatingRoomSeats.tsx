import type { SeatingChair, SeatingPlan } from '@soirely/api-client';
import { type ChairState, pickedParty, seatingName } from '@soirely/domain';
import { type ReactNode, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { SETTLED_MS } from '../../components/Screen.tsx';
import { unusableAt } from '../../kit/seatingActs.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { type ChairOffer, chairOffer } from '../../kit/seatingListOpen.ts';
import { kindWords, placeName, sectionWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  AtFirstLine,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import type { BodyHandle } from '../writeToGuests/WriteLayer.tsx';
import { useResultRoom } from './SeatingRoomBar.tsx';
import { chairsIn } from './seatingRoomChairs.ts';
import type { Act, Floor, Sheet as SheetOf } from './seatingRoomFlow.ts';
import {
  INK2,
  InfoLine,
  MARKED,
  Pill,
  Rule,
  SectionDot,
  longestOf,
  shared,
} from './SeatingRoomParts.tsx';
import { sectionInk } from './SeatingRoomPlaces.tsx';
import { Sheet } from './SeatingRoomSheet.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { asideWords, promptFor, spaceWords, story, tied } from './seatingRoomWords.ts';
import { SeatMark } from './SeatingSpaceMark.tsx';

const BOARD_HEIGHT = 700;
const NUMBER_WIDE = 58;
const LETTER_WIDE = 8;
const MARK_WIDE = 20;
const GAP = 12;
const SMALL_GAP = 8;
const NAME_LETTER_WIDE = 10;
const ACTS_OPEN_MS = 60;

type Chair = ReturnType<typeof chairsIn>[number];

export function SeatsSheet({
  floor,
  plan,
  row,
  held,
  sheet,
  covered,
  bar,
  act,
}: {
  floor: Floor;
  plan: SeatingPlan;
  row: ListRow;
  held: number;
  sheet: Extract<SheetOf, { kind: 'seats' }>;
  covered: boolean;
  bar: { shows: ReactNode; floats: boolean; tall: number } | null;
  act: (act: Act) => void;
}) {
  const { t } = useSpeech();
  const { marks, picked, swap, may, online, sending } = floor;
  const party = pickedParty(plan, picked);
  const body = useRef<BodyHandle>(null);
  const lit = useRef<ViewInstance>(null);
  const chairs = chairsIn(plan, row.item);
  const unusable = unusableAt(row).length;
  const aside = asideWords(t, held, unusable);
  const isLit = ({ seat, guest }: Chair) =>
    marks.some((one) => one.id === row.id && one.seat === seat) ||
    (sheet.shown?.id === row.id && sheet.shown.seat === seat) ||
    (swap != null && guest?.id === swap.first);
  const firstLit = chairs.find(isLit)?.seat ?? unsavedAt(floor, row.id);
  const { chosen } = sheet;
  const widest = t('seating.seatN', { n: Math.max(...chairs.map(({ seat }) => seat)) });
  const shown = chosen ?? firstLit;
  const room = useResultRoom(bar?.floats === true ? bar.tall : null);

  useEffect(() => {
    if (firstLit == null) return undefined;
    const wait = setTimeout(() => body.current?.show(lit.current), SETTLED_MS);

    return () => clearTimeout(wait);
  }, [firstLit, room]);
  useEffect(() => {
    if (chosen == null) return undefined;
    const wait = setTimeout(() => body.current?.show(lit.current), ACTS_OPEN_MS);

    return () => clearTimeout(wait);
  }, [chosen]);

  return (
    <Sheet
      title={placeName(t, row)}
      back={t('seating.close')}
      height={BOARD_HEIGHT}
      close
      covered={covered}
      bar={bar}
      room={room}
      handle={body}
      onClose={() => act({ act: 'close' })}
      testID="demo.seatingRoom.chairs"
    >
      <View style={styles.line}>
        <AtFirstLine on words={15} mark={12}>
          <SectionDot ink={sectionInk(plan, row)} />
        </AtFirstLine>
        <Words size={15} ink={INK2} figures accessible style={shared.shrink}>
          {tied(
            [
              t('seating.tableLine', {
                section: sectionWords(t, plan, row),
                shape: kindWords(t, row),
                taken: row.taken,
                seats: row.seats + unusable,
              }),
              aside,
            ]
              .filter((part) => part != null)
              .join(' · '),
          )}
        </Words>
      </View>
      {party != null && (
        <InfoLine words={promptFor(t, party)} testID="demo.seatingRoom.chairs.prompt" />
      )}
      <View style={[shared.card, styles.card]}>
        {chairs.map((chair, index) => (
          <View key={chair.seat} collapsable={false}>
            {chair.seat === shown && (
              <View
                ref={lit}
                style={[StyleSheet.absoluteFill, { bottom: -room }]}
                pointerEvents="none"
                collapsable={false}
              />
            )}
            {index > 0 && <Rule inset={16} />}
            <ChairRow
              chair={chair}
              letters={widest.length}
              place={{ kind: row.item.kind, id: row.id, seat: chair.seat }}
              said={
                row.item.kind === 'seat'
                  ? placeName(t, row)
                  : t('seating.tableSeat', { table: placeName(t, row), seat: chair.seat })
              }
              lit={isLit(chair)}
              chosen={chosen === chair.seat}
              party={party}
              changes={may.manageSeating}
              off={!online || sending != null}
              act={act}
            />
          </View>
        ))}
      </View>
    </Sheet>
  );
}

/** The chair a save was for, when it was not saved. */
function unsavedAt({ failed }: Floor, placeId: string): number | null {
  if (failed?.save.kind !== 'seat') return null;
  const { placement } = failed.save;

  return placement.placeId === placeId ? placement.chair : null;
}

const STATE_WORD: Partial<Record<ChairState, string>> = {
  held: 'seating.held',
  unusable: 'seating.unusable',
};

interface RowProps {
  chair: Chair;
  /** How long the table's longest chair number is, so that every row's mark lines up. */
  letters: number;
  place: SeatingChair;
  /** The table and the chair, as a screen reader hears them after an action. */
  said: string;
  lit: boolean;
  chosen: boolean;
  party: ReturnType<typeof pickedParty>;
  changes: boolean;
  off: boolean;
  act: (act: Act) => void;
}

function ChairRow(props: RowProps) {
  const { chair, letters, lit, chosen, party, changes, off, act } = props;
  const { t } = useSpeech();
  const stacked = useStacked();
  const scale = useTextScale();
  const mark = useMarkSize(20);
  const { seat, state, guest, space } = chair;
  const name = state === 'taken' && guest != null ? seatingName(t, guest) : null;
  const heard = spaceWords(t, space, name ?? t(STATE_WORD[state] ?? 'seating.empty'));
  const words = name ?? heard;
  const number = Math.max(NUMBER_WIDE, letters * LETTER_WIDE) * scale;
  const gap = number > NUMBER_WIDE * scale ? SMALL_GAP : GAP;
  const offer = chairOffer({
    state,
    guestId: guest?.id ?? null,
    party,
    editable: changes && state !== 'held',
    chosen,
  });
  const label = t('seating.seatSaid', { seat, state: heard });
  const opens = offer.choosable && !off;

  return (
    <View style={(lit || chosen) && MARKED}>
      <View style={[styles.row, stacked && styles.rowStacked]}>
        <Pressable
          onPress={() => act({ act: 'chooseChair', seat })}
          disabled={!opens}
          accessible
          style={({ pressed }) => [
            styles.words,
            stacked
              ? styles.wordsStacked
              : {
                  columnGap: gap,
                  minWidth:
                    number + MARK_WIDE + 2 * gap + longestOf(words) * NAME_LETTER_WIDE * scale,
                },
            pressed && shared.pressed,
          ]}
          accessibilityRole={offer.choosable ? 'button' : undefined}
          accessibilityLabel={label}
          accessibilityState={offer.choosable ? { expanded: chosen, disabled: !opens } : {}}
          testID={`demo.seatingRoom.chair.${seat}`}
        >
          <View style={[styles.number, !stacked && { minWidth: number }]}>
            <PillWords size={15} weight="semibold" figures>
              {t('seating.seatN', { n: seat })}
            </PillWords>
            {stacked && <SeatMark state={state} space={space} side={mark} />}
          </View>
          {!stacked && <SeatMark state={state} space={space} side={mark} />}
          <Words
            size={17}
            weight={lit ? 'semibold' : 'regular'}
            ink={state === 'taken' ? tokens.colorInk : INK2}
            style={!stacked && shared.grow}
          >
            {words}
          </Words>
        </Pressable>
        {changes && <ChairPill {...props} pill={offer.pill} label={label} />}
      </View>
      {offer.acts.length > 0 && (
        <View style={styles.acts}>
          {guest != null && (
            <>
              <Pill
                label={t('seating.moveTo')}
                said={t('seating.moveWho', { name: words })}
                off={off}
                onPress={() => act({ act: 'move', guestId: guest.id })}
                testID="demo.seatingRoom.chair.move"
              />
              <Pill
                label={t('seating.unseat')}
                said={`${t('seating.unseat')}, ${words}`}
                off={off}
                onPress={() => act({ act: 'unseat', guestId: guest.id })}
                testID="demo.seatingRoom.chair.unseat"
              />
            </>
          )}
          <Pill
            label={t(state === 'unusable' ? 'seating.markUsable' : 'seating.markUnusable')}
            said={`${t(state === 'unusable' ? 'seating.markUsable' : 'seating.markUnusable')}, ${label}`}
            off={off}
            onPress={() => act({ act: 'mark', seat })}
            testID="demo.seatingRoom.chair.mark"
          />
        </View>
      )}
    </View>
  );
}

function ChairPill({
  chair: { seat, state, guest },
  place,
  said,
  party,
  off,
  act,
  pill,
  label,
}: RowProps & { pill: ChairOffer['pill']; label: string }) {
  const { t } = useSpeech();
  const here = pill === 'seat';
  if (here || (party == null && state === 'empty')) {
    const word = here ? t('seating.seatHere') : story(t, 'seatAGuest');

    return (
      <Pill
        kind="filled"
        label={word}
        said={`${word}, ${said}`}
        off={off}
        onPress={() => act(here ? { act: 'seatAt', chair: place } : { act: 'seatAGuest', seat })}
        testID={`demo.seatingRoom.chair.${seat}.seat`}
      />
    );
  }
  if (pill === 'swap' && guest != null)
    return (
      <Pill
        label={t('seating.swap')}
        said={`${t('seating.swap')}, ${label}`}
        off={off}
        onPress={() => act({ act: 'askSwap', otherId: guest.id })}
        testID={`demo.seatingRoom.chair.${seat}.swap`}
      />
    );

  return pill === 'beingMoved' ? (
    <PillWords size={13} weight="semibold" ink={INK2} accessible>
      {t('seating.beingMoved')}
    </PillWords>
  ) : null;
}

const ROW_ROOM = 6;
const STACKED_ROOM = 12;

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  card: { overflow: 'hidden' },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: 12,
    rowGap: 4,
    paddingVertical: ROW_ROOM,
    paddingHorizontal: 16,
  },
  rowStacked: {
    flexDirection: 'column',
    flexWrap: 'nowrap',
    alignItems: 'stretch',
    rowGap: 8,
    paddingVertical: STACKED_ROOM,
  },
  /** It takes the row's own room above and below, so that the row presses from edge to edge. */
  words: {
    flex: 1,
    minHeight: 48,
    marginVertical: -ROW_ROOM,
    paddingVertical: ROW_ROOM,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  wordsStacked: {
    flex: 0,
    marginVertical: -STACKED_ROOM,
    paddingVertical: STACKED_ROOM,
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 4,
  },
  number: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  acts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 2,
    paddingBottom: 12,
    paddingHorizontal: 16,
  },
});
