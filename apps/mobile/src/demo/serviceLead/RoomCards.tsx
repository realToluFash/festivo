import {
  type FloorRead,
  type FloorTable,
  type RoomSection,
  type RoomSort,
  type RoomSortKey,
  type RoomWord,
  ariaSort,
  floorTables,
  hasOpenRequest,
  roomSections,
  roomWord,
  sortedRows,
} from '@soirely/domain';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import { KEY_FLAGGED, KEY_REQUEST, keyLine, keyWords } from '../../kit/roomKey.ts';
import { tokens } from '../../theme/tokens.ts';
import { StatePill } from '../kitchenStation/StationKit.tsx';
import {
  Mark,
  type StageGlyph,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Beside, Card, Hair, Heard, INK2, StageDisc, useLanding } from '../serviceNext/NextKit.tsx';
import { spoken } from '../serviceNext/nextWords.ts';
import { usePress } from '../serviceNext/PressZone.tsx';
import type { Speech } from '../writeToGuests/writeWords.ts';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { COUNTS, SAID_RED, TOPAZ } from './LeadKit.tsx';
import type { LeadActs } from './leadScreen.ts';

const PLAIN = { glyph: 'hourglass', colour: null } as const;
const LOOKS: Readonly<Record<RoomWord, { glyph: StageGlyph; colour: string | null }>> = {
  behind: { glyph: 'clock', colour: TOPAZ },
  waitingForChoice: COUNTS.choice,
  toServe: COUNTS.toServe,
  onATray: COUNTS.onTray,
  waitingOnTheKitchen: COUNTS.kitchen,
  notHereYet: { glyph: 'userX', colour: null },
  notFiredYet: PLAIN,
  served: COUNTS.served,
};

/** A table's state in words: Behind with how long, a choice waited for, or its stage, after an earlier course's name. */
function stateWord({ t }: Speech, table: FloorTable): string {
  const word = roomWord(table);
  const said =
    word === 'behind'
      ? `${t('service.room.behind')} · ${t('service.room.minutes', { count: table.wait ?? 0 })}`
      : word === 'waitingForChoice'
        ? t('service.room.waitingForChoice')
        : t(`service.floor.word.${word}`);

  return table.earlierCourse == null
    ? said
    : t('service.floor.earlier', { course: table.earlierCourse, word: said });
}

export function TableState({ table, size = 13 }: { table: FloorTable; size?: number }) {
  const speech = useSpeech();
  const look = LOOKS[roomWord(table)];

  return (
    <View style={styles.state}>
      <StageDisc {...look} words={size} />
      <Words size={size} line={1.3} weight="semibold" figures style={styles.stateWord}>
        {stateWord(speech, table)}
      </Words>
    </View>
  );
}

const tableName = (table: FloorTable) => table.name ?? '';

function Extras({ floor, table }: { floor: FloorRead; table: FloorTable }) {
  const { t } = useSpeech();
  const lines = [
    hasOpenRequest(floor, table.key) &&
      ({ glyph: 'message', word: t('service.room.request'), ink: tokens.colorInk } as const),
    table.flagged.length > 0 &&
      ({
        glyph: 'flag',
        word: t('service.floor.flagged', { count: table.flagged.length }),
        ink: SAID_RED,
      } as const),
  ].filter((one) => one !== false);
  const mark = useMarkSize(14);

  return lines.map(({ glyph, word, ink }) => (
    <View key={glyph} style={styles.extra}>
      <Beside words={13} mark={mark}>
        <Mark name={glyph} size={mark} ink={ink} weight={2.4} />
      </Beside>
      <Words size={13} line={1.3} weight="semibold" ink={ink} figures style={styles.shrink}>
        {word}
      </Words>
    </View>
  ));
}

function tableSaid(speech: Speech, floor: FloorRead, table: FloorTable): string {
  const { t } = speech;

  return spoken([
    tableName(table),
    t('service.floor.covers', { count: table.covers }),
    table.section?.name,
    stateWord(speech, table),
    hasOpenRequest(floor, table.key) && t('service.room.said.request'),
    table.flagged.length > 0 && t('service.floor.flaggedSaid', { count: table.flagged.length }),
  ]);
}

/** Each section and who is on it, over the plan and the list. */
export function SectionCards({ floor }: { floor: FloorRead }) {
  const { locale } = useSpeech();

  return (
    <View style={[styles.sections, useStacked() && styles.column]}>
      {roomSections(floor, locale).map((section) => (
        <SectionCard key={section.id} section={section} />
      ))}
    </View>
  );
}

function SectionCard({ section }: { section: RoomSection }) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const people =
    section.people.length === 0
      ? t('service.room.nobody')
      : section.people.map(({ name }) => name).join(', ');
  const tables = t('service.room.tables', { count: section.tables.length });
  const behind = t('service.room.behind');

  return (
    <Card style={[styles.sectionCard, !stacked && styles.grow]}>
      <Heard
        said={spoken([section.name, section.behind && behind, people, tables])}
        style={styles.sectionWords}
      >
        <View style={styles.sectionName}>
          <Words size={16} line={1.3} weight="bold">
            {section.name}
          </Words>
          {section.behind && <StatePill word={behind} glyph="clock" look="topaz" />}
        </View>
        <Words size={14} line={1.35} ink={INK2}>
          {people}
        </Words>
        <Words size={13} line={1.35} ink={INK2}>
          {tables}
        </Words>
      </Heard>
    </Card>
  );
}

interface RoomProps {
  floor: FloorRead;
  /** The table that is open beside or over it. */
  open: string | null;
  acts: LeadActs;
}

/** Every table in its section, as the room stands. */
export function PlanCard({ floor, open, acts }: RoomProps) {
  const { locale } = useSpeech();
  const stacked = useStacked();

  return (
    <Card style={styles.plan} testID="lead.plan">
      <View style={[styles.rooms, stacked && styles.column]}>
        {roomSections(floor, locale).map((section) => (
          <View key={section.id} style={[styles.room, !stacked && styles.grow]}>
            <Words size={13} line={1.3} weight="semibold" ink={INK2} accessible>
              {section.name}
            </Words>
            <View style={[styles.tables, stacked && styles.column]}>
              {inPairs(section.tables, stacked).map((row) => (
                <View key={row[0]?.key} style={styles.pair}>
                  {row.map((table) => (
                    <Tile key={table.key} {...{ floor, table, acts }} on={table.key === open} />
                  ))}
                  {!stacked && row.length === 1 && <View style={[styles.grow, styles.tileRoom]} />}
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>
      <Key floor={floor} />
    </Card>
  );
}

const inPairs = (tables: readonly FloorTable[], stacked: boolean): FloorTable[][] =>
  tables.flatMap((table, index) =>
    stacked ? [[table]] : index % 2 === 0 ? [[table, ...tables.slice(index + 1, index + 2)]] : [],
  );

function Tile({
  floor,
  table,
  on,
  acts,
}: {
  floor: FloorRead;
  table: FloorTable;
  on: boolean;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const press = usePress();
  const mark = useMarkSize(12);
  const ref = useLanding(`table.${table.key}`);

  return (
    <Pressable
      ref={ref}
      onPress={() => press(() => acts.table(table.key))}
      style={({ pressed }) => [styles.tile, on && styles.tileOn, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={tableSaid(speech, floor, table)}
      accessibilityState={{ selected: on }}
      testID={`lead.table.${table.key}`}
    >
      <View style={styles.tileHead}>
        <Words size={15} line={1.3} weight="bold" figures style={styles.shrink}>
          {tableName(table)}
        </Words>
        <View style={styles.covers}>
          <Mark name="person" size={mark} ink={INK2} weight={2.4} />
          <Words size={13} line={1.3} ink={INK2} figures>
            {String(table.covers)}
          </Words>
        </View>
      </View>
      <TableState table={table} />
      <Extras {...{ floor, table }} />
    </Pressable>
  );
}

function Key({ floor }: { floor: FloorRead }) {
  const { t, i18n } = useSpeech();
  const mark = useMarkSize(14);
  const line = (words: string) => (
    <Words size={13} line={1.3} ink={INK2} figures style={styles.shrink}>
      {words}
    </Words>
  );

  return (
    <View style={styles.key} testID="lead.key">
      <Words
        size={13}
        line={1.3}
        weight="semibold"
        ink={INK2}
        accessible
        accessibilityRole="header"
      >
        {t('service.room.key.title')}
      </Words>
      <View style={styles.keyLines}>
        {keyWords(floorTables(floor)).map((word) => (
          <View key={word} style={styles.keyLine} accessible>
            <StageDisc {...LOOKS[word]} size={16} words={13} />
            {line(keyLine(i18n.t, word, floor.room?.behindAfter))}
          </View>
        ))}
        <View style={styles.keyLine} accessible>
          <Beside words={13} mark={mark}>
            <Mark name="message" size={mark} ink={tokens.colorInk} weight={2.4} />
          </Beside>
          {line(t(KEY_REQUEST))}
        </View>
        <View style={styles.keyLine} accessible>
          <Beside words={13} mark={mark}>
            <Mark name="flag" size={mark} ink={SAID_RED} weight={2.4} />
          </Beside>
          {line(t(KEY_FLAGGED))}
        </View>
      </View>
    </View>
  );
}

const COLUMNS = [
  { key: 'table', grow: 95.7, sorts: true },
  { key: 'section', grow: 105.3, sorts: true },
  { key: 'covers', grow: 67, sorts: false },
  { key: 'state', grow: 191.5, sorts: false },
  { key: 'wait', grow: 105.3, sorts: true },
  { key: 'onIt', grow: 153.2, sorts: false },
] as const;

const cell = (index: number) => ({ flexGrow: COLUMNS[index]?.grow ?? 1 });

/** Every table as a row, in the order its column heads are pressed for. */
export function ListCard({ floor, open, sort, acts }: RoomProps & { sort: RoomSort }) {
  const speech = useSpeech();
  const stacked = useStacked();
  const rows = sortedRows(floorTables(floor), sort, speech.locale);

  return (
    <Card style={styles.list} testID="lead.list">
      <View style={[styles.head, stacked && styles.headStacked]}>
        {COLUMNS.map(({ key, sorts }, index) =>
          sorts ? (
            <View key={key} style={!stacked && [styles.cell, cell(index)]}>
              <SortPress {...{ sort, acts }} column={key} />
            </View>
          ) : (
            !stacked && (
              <View key={key} style={[styles.cell, cell(index)]}>
                <Words size={13} line={1.3} weight="semibold" ink={INK2}>
                  {speech.t(`service.room.column.${key}`)}
                </Words>
              </View>
            )
          ),
        )}
      </View>
      {rows.map((table) => (
        <Fragment key={table.key}>
          <Hair />
          <Row {...{ floor, table, stacked, acts }} on={table.key === open} />
        </Fragment>
      ))}
    </Card>
  );
}

function SortPress({
  column,
  sort,
  acts,
}: {
  column: RoomSortKey;
  sort: RoomSort;
  acts: LeadActs;
}) {
  const { t } = useSpeech();
  const press = usePress();
  const mark = useMarkSize(14);
  const way = ariaSort(sort, column);
  const word = t(`service.room.column.${column}`);

  return (
    <Pressable
      onPress={() => press(() => acts.sort(column))}
      style={({ pressed }) => [styles.sort, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={
        way === 'none' ? word : t(`service.room.said.sorted.${way}`, { column: word })
      }
      testID={`lead.sort.${column}`}
    >
      <Words size={13} line={1.3} weight="semibold" ink={tokens.colorAccent}>
        {word}
      </Words>
      {way !== 'none' && (
        <View style={way === 'ascending' && styles.turned}>
          <Mark name="down" size={mark} ink={tokens.colorAccent} weight={2.6} />
        </View>
      )}
    </Pressable>
  );
}

function Row({
  floor,
  table,
  on,
  stacked,
  acts,
}: {
  floor: FloorRead;
  table: FloorTable;
  on: boolean;
  stacked: boolean;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const press = usePress();
  const ref = useLanding(`table.${table.key}`);
  const people =
    table.people.length === 0
      ? t('service.room.nobody')
      : table.people.map(({ name }) => name).join(', ');
  const wait =
    table.wait == null
      ? t('service.room.nothingWaiting')
      : t('service.room.minutes', { count: table.wait });
  const line = (words: string, ink: string = INK2) => (
    <Words size={14} line={1.35} ink={ink} figures>
      {words}
    </Words>
  );
  const cells = [
    <Words key="table" size={15} line={1.3} weight="bold" ink={tokens.colorAccent} figures>
      {tableName(table)}
    </Words>,
    line(table.section?.name ?? t('service.room.noSection')),
    line(stacked ? t('service.floor.covers', { count: table.covers }) : String(table.covers)),
    <View key="state" style={styles.states}>
      <TableState table={table} size={14} />
      <Extras {...{ floor, table }} />
    </View>,
    line(wait, table.wait == null ? INK2 : tokens.colorInk),
    line(people),
  ];

  return (
    <Pressable
      ref={ref}
      onPress={() => press(() => acts.table(table.key))}
      style={({ pressed }) => [
        styles.row,
        stacked && styles.column,
        on && styles.rowOn,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={spoken([tableSaid(speech, floor, table), wait, people])}
      accessibilityState={{ selected: on }}
      testID={`lead.table.${table.key}`}
    >
      {cells.map((words, index) => (
        <View key={COLUMNS[index]?.key} style={!stacked && [styles.cell, cell(index)]}>
          {words}
        </View>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  column: { flexDirection: 'column' },
  pressed: { opacity: 0.6 },
  turned: { transform: [{ rotate: '180deg' }] },
  state: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  stateWord: { flexShrink: 1, minWidth: 0, paddingTop: 1 },
  extra: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  sections: { flexDirection: 'row', gap: 8 },
  sectionCard: { paddingTop: 12, paddingBottom: 12, paddingHorizontal: 14 },
  sectionWords: { gap: 3 },
  sectionName: {
    minHeight: 26,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: 6,
    columnGap: 8,
  },
  plan: { paddingBottom: 14 },
  rooms: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  room: { gap: 8, padding: 12, borderRadius: 16, backgroundColor: tokens.colorInset },
  tables: { gap: 8 },
  pair: { flexDirection: 'row', gap: 8 },
  tile: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 64,
    gap: 4,
    padding: 10,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 1px 2px rgba(20,22,28,0.04)',
  },
  tileRoom: { paddingHorizontal: 10 },
  tileOn: { backgroundColor: tokens.colorAccentTint },
  tileHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  covers: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  key: {
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: BOARD.colorHairline,
  },
  keyLines: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6, columnGap: 14 },
  keyLine: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  list: { paddingTop: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headStacked: { flexWrap: 'wrap', columnGap: 20 },
  cell: { flexShrink: 1, flexBasis: 0, minWidth: 0 },
  sort: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 12,
  },
  rowOn: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
    backgroundColor: tokens.colorAccentTint,
  },
  states: { gap: 3 },
});
