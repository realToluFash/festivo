import { ApiError, type OrganisationEvent } from '@soirely/api-client';
import {
  type HowServiceWentRead,
  type WentCard,
  type WentCells,
  type WentWords,
  courseCells,
  declinedTable,
  flagCells,
  formatEventWeekday,
  kitchenCells,
  noFlagsLine,
  nobodyWorked,
  ranOutCells,
  requestCells,
  requestTotal,
  sectionRows,
  sentBackCells,
  wentColumns,
  wentHeader,
} from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { lineOf, pairsOf, rowLabel, wentWords } from '../kit/howServiceWent.ts';
import { type LayoutKind, useLayout } from '../layout/useLayout.ts';
import { rereadOrganisations } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton } from './Buttons.tsx';
import { Glyph } from './Glyph.tsx';
import { useReadOut } from './ReadOut.tsx';
import { Text } from './Text.tsx';
import { useShownTitle } from './useShownTitle.ts';

type Seen = { kind: 'loading' } | { kind: 'failed' } | { kind: 'shown'; went: HowServiceWentRead };

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** How service went (sc-4029): each card a table on a tablet on its side, and a block to a row everywhere else. */
export function HowServiceWentScreen({ eventId, onBack }: { eventId: string; onBack: () => void }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { kind } = useLayout();
  const [event, setEvent] = useState<OrganisationEvent | null>(null);
  const [seen, setSeen] = useState<Seen>({ kind: 'loading' });
  const [tries, setTries] = useState(0);
  const locale = dateLocale();
  const words = event == null ? null : wentWords(t, event.timeZone, locale);
  const leave = useRef(onBack);

  useShownTitle(t('howServiceWent.title'));
  useReadOut(
    seen.kind === 'loading'
      ? t('howServiceWent.loading')
      : seen.kind === 'failed'
        ? t('howServiceWent.failed')
        : null,
    { answer: tries, interrupts: seen.kind === 'failed' },
  );

  useEffect(() => {
    leave.current = onBack;
  });

  useEffect(() => {
    let current = true;
    const named = api.event(eventId).then((one) => {
      if (current) setEvent(one);
    });

    Promise.all([api.howServiceWent(eventId), named]).then(
      ([went]) => current && setSeen({ kind: 'shown', went }),
      (error: unknown) => {
        if (!current) return;
        // A link opened before service has ended goes to Overview, where the row will be: Try again could not help.
        if (error instanceof ApiError && error.is('service_not_ended')) leave.current();
        else setSeen({ kind: 'failed' });
      },
    );

    return () => {
      current = false;
    };
  }, [eventId, tries]);

  return (
    <View style={[styles.page, { paddingTop: insets.top }]} testID="went">
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + tokens.spaceXl }]}
      >
        <View style={[styles.column, kind === 'tabletLandscape' && styles.columnWide]}>
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            style={styles.back}
            testID="went.back"
          >
            <Glyph name="back" size={18} ink={tokens.colorAccentText} />
            <Text size={15} weight="semibold" style={styles.accent}>
              {t('howServiceWent.back')}
            </Text>
          </Pressable>
          <View style={styles.header}>
            <Text size={30} weight="bold" accessibilityRole="header" wholeLines>
              {t('howServiceWent.title')}
            </Text>
            {event != null && (
              <Text size={15} weight="medium" style={styles.secondary}>
                {t('howServiceWent.eventLine', {
                  event: event.name,
                  day: formatEventWeekday(event.startsAt, event.timeZone, locale),
                })}
              </Text>
            )}
            {seen.kind === 'shown' && words != null && (
              <Text size={15} weight="medium" style={styles.number} testID="went.header">
                {wentHeader(seen.went, words)}
              </Text>
            )}
            {seen.kind === 'shown' && seen.went.staffErased && (
              <Text size={15} style={styles.secondary} testID="went.staffErased">
                {t('howServiceWent.staffErased')}
              </Text>
            )}
          </View>
          {seen.kind === 'loading' && <Loading line={t('howServiceWent.loading')} />}
          {seen.kind === 'failed' && (
            <View style={styles.card} testID="went.failed">
              <View accessibilityRole="alert" style={styles.line}>
                <Glyph name="alert" size={20} ink={tokens.colorBrokenText} />
                <Text size={16} weight="semibold" style={styles.grow}>
                  {t('howServiceWent.failed')}
                </Text>
              </View>
              <PrimaryButton
                label={t('howServiceWent.tryAgain')}
                onPress={() => {
                  void rereadOrganisations();
                  setSeen({ kind: 'loading' });
                  setTries((n) => n + 1);
                }}
                testID="went.retry"
              />
            </View>
          )}
          {seen.kind === 'shown' && words != null && (
            <Cards went={seen.went} words={words} kind={kind} />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function Loading({ line }: { line: string }) {
  return (
    <>
      <View style={styles.line} testID="went.loading">
        <Text size={15} weight="medium" style={styles.secondary}>
          {line}
        </Text>
      </View>
      {[0, 1, 2].map((at) => (
        <View key={at} style={styles.card} {...hidden}>
          <View style={[styles.bone, styles.boneTitle]} />
          <View style={styles.bone} />
          <View style={styles.bone} />
          <View style={[styles.bone, styles.boneShort]} />
        </View>
      ))}
    </>
  );
}

interface Shown {
  words: WentWords;
  kind: LayoutKind;
}

function Cards({ went, ...shown }: Shown & { went: HowServiceWentRead }) {
  const { words } = shown;
  const declined = declinedTable(went, words);

  return (
    <>
      <Card id="courses" words={words}>
        <Rows
          card="courses"
          rows={went.courses.map((course) => courseCells(course, words))}
          notFired={went.courses.map((course) => course.firedAt == null)}
          {...shown}
        />
      </Card>
      <Card id="sentBack" words={words}>
        <Rows card="sentBack" rows={went.sentBack.map(sentBackCells)} {...shown} />
      </Card>
      <Card id="kitchen" words={words}>
        {went.kitchen.map(({ course, items }) => (
          <View key={course.id} style={styles.group}>
            <Text size={17} weight="semibold" accessibilityRole="header">
              {course.name}
            </Text>
            <Rows card="kitchen" rows={items.map((item) => kitchenCells(item, words))} {...shown} />
          </View>
        ))}
      </Card>
      <Card id="ranOut" words={words}>
        <Rows card="ranOut" rows={went.ranOut.map((row) => ranOutCells(row, words))} {...shown} />
      </Card>
      <Card id="flags" words={words} noted={!went.guestsErased}>
        <Rows
          card="flags"
          rows={went.flags.map((flag) => flagCells(flag, words))}
          empty={noFlagsLine(went, words)}
          {...shown}
        />
      </Card>
      <Card id="sections" words={words} noted={!went.staffErased}>
        <Sections went={went} {...shown} />
      </Card>
      <Card id="requests" words={words}>
        <Rows
          card="requests"
          rows={went.requests.map((row) => requestCells(row, words))}
          total={requestTotal(went.requests, words)}
          {...shown}
        />
        {went.requests.length > 0 && (
          <View style={styles.group}>
            <Text size={17} weight="semibold" accessibilityRole="header">
              {words.say('card.declined')}
            </Text>
            <Rows card="declined" columns={declined.columns} rows={declined.rows} {...shown} />
          </View>
        )}
      </Card>
    </>
  );
}

function Card({
  id,
  words,
  noted = true,
  children,
}: {
  id: Exclude<WentCard, 'declined'>;
  words: WentWords;
  noted?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.card} testID={`went.${id}`}>
      <Text size={20} weight="bold" accessibilityRole="header" wholeLines>
        {words.say(`card.${id}`)}
      </Text>
      {children}
      {noted && (
        <Text size={14} style={[styles.secondary, styles.note]}>
          {words.say(`note.${id}`)}
        </Text>
      )}
    </View>
  );
}

function Empty({ line }: { line: string }) {
  return (
    <Text size={15} style={styles.secondary}>
      {line}
    </Text>
  );
}

interface Look {
  strong?: boolean;
  indent?: boolean;
  notFired?: boolean;
}

/** A card's rows, its total last, or the line it says with none. */
function Rows({
  card,
  rows,
  total,
  notFired = [],
  words,
  columns = wentColumns(card, words),
  empty = words.say(`empty.${card}`),
  kind,
}: Shown & {
  card: WentCard;
  columns?: readonly string[];
  empty?: string;
  rows: readonly WentCells[];
  total?: WentCells;
  notFired?: readonly boolean[];
}) {
  if (rows.length === 0) return <Empty line={empty} />;

  return (
    <RowSet
      columns={columns}
      rows={[
        ...rows.map((cells, at) => ({ cells, look: { notFired: notFired[at] === true } })),
        ...(total == null ? [] : [{ cells: total, look: { strong: true } }]),
      ]}
      none={words.say('none')}
      kind={kind}
    />
  );
}

function Sections({ went, words, kind }: Shown & { went: HowServiceWentRead }) {
  if (went.sections.length === 0) return <Empty line={words.say('empty.sections')} />;
  if (went.staffErased && kind === 'tabletLandscape')
    return (
      <Rows
        card="sections"
        rows={went.sections.map((section) => sectionRows(section, words).row)}
        words={words}
        kind={kind}
      />
    );

  return (
    <View style={styles.blocks}>
      {went.sections.map((section) => {
        const { id, row, people } = sectionRows(section, words);

        return (
          <View key={id} style={styles.group}>
            <RowSet
              columns={wentColumns('sections', words)}
              rows={[
                { cells: row, look: { strong: true } },
                ...people.map((cells) => ({ cells, look: { indent: true } })),
              ]}
              none={words.say('none')}
              kind={kind}
            />
            {nobodyWorked(went, section) && (
              <View style={styles.blockIndent}>
                <Empty line={words.say('empty.nobodyOnSection')} />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

function RowSet({
  columns,
  rows,
  none,
  kind,
}: {
  columns: readonly string[];
  rows: readonly { cells: WentCells; look: Look }[];
  none: string;
  kind: LayoutKind;
}) {
  if (kind !== 'tabletLandscape')
    return (
      <View style={styles.blocks}>
        {rows.map(({ cells, look }, at) => (
          <Block
            key={at}
            columns={columns}
            cells={cells}
            look={look}
            none={none}
            halves={kind === 'tabletPortrait'}
          />
        ))}
      </View>
    );

  return (
    <View style={styles.table}>
      <View accessibilityRole="header" style={[styles.tr, styles.thead]}>
        {columns.map((column, at) => (
          <View key={column} style={[styles.cell, at === 0 && styles.first]}>
            <Text size={13} weight="semibold" style={styles.label}>
              {column}
            </Text>
          </View>
        ))}
      </View>
      {rows.map(({ cells, look }, at) => (
        <TableRow key={at} columns={columns} cells={cells} look={look} none={none} />
      ))}
    </View>
  );
}

function TableRow({
  columns,
  cells,
  look,
  none,
}: {
  columns: readonly string[];
  cells: WentCells;
  look: Look;
  none: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={rowLabel(columns, cells)}
      style={[styles.tr, styles.trBody, look.strong === true && styles.strongRow]}
    >
      {cells.map((cell, at) => (
        <View
          key={columns[at] ?? at}
          style={[
            styles.cell,
            at === 0 && styles.first,
            at === 0 && look.indent === true && styles.indent,
          ]}
        >
          {at === 0 ? (
            <Text size={15} weight={look.indent === true ? 'regular' : 'semibold'}>
              {lineOf(cell, '\n')}
            </Text>
          ) : (
            <Figure
              value={lineOf(cell, '\n')}
              none={none}
              strong={look.strong === true}
              ring={at === 1 && look.notFired === true}
            />
          )}
        </View>
      ))}
    </View>
  );
}

/** Upright on a tablet the pairs stand in two columns; a figure too long for its heading's line drops under it. */
function Block({
  columns,
  cells,
  look,
  none,
  halves,
}: {
  columns: readonly string[];
  cells: WentCells;
  look: Look;
  none: string;
  halves: boolean;
}) {
  return (
    <View style={[styles.block, look.indent === true && styles.blockIndent]}>
      <Text size={16} weight="semibold" accessibilityRole="header">
        {lineOf(cells[0], '\n')}
      </Text>
      <View style={styles.pairs}>
        {pairsOf(columns, cells).map((pair, at) => (
          <View key={pair.label} style={[styles.pair, halves ? styles.pairHalf : styles.pairWhole]}>
            <Text size={14} style={[styles.label, styles.pairLabel]}>
              {pair.label}
            </Text>
            <Figure
              value={pair.value}
              none={none}
              strong={look.strong === true}
              ring={at === 0 && look.notFired === true}
              end
            />
          </View>
        ))}
      </View>
    </View>
  );
}

function Figure({
  value,
  none,
  strong,
  ring,
  end = false,
}: {
  value: string;
  none: string;
  strong: boolean;
  ring: boolean;
  end?: boolean;
}) {
  if (ring)
    return (
      <View style={[styles.mark, end && styles.markEnd]}>
        <View style={styles.ring} {...hidden} />
        <Text size={15} weight="semibold">
          {value}
        </Text>
      </View>
    );

  return (
    <Text
      size={15}
      weight={strong ? 'semibold' : 'regular'}
      style={[styles.number, value === none && styles.secondary, end && styles.valueEnd]}
    >
      {value}
    </Text>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorPage },
  body: { padding: tokens.spaceLg },
  column: { gap: tokens.spaceMd, width: '100%' },
  columnWide: { maxWidth: 1120, alignSelf: 'center' },
  back: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    alignSelf: 'flex-start',
  },
  accent: { color: tokens.colorAccentText },
  secondary: { color: tokens.colorInkSecondary },
  label: { color: tokens.colorInkSecondary },
  number: { fontVariant: ['tabular-nums'] },
  header: { gap: tokens.spaceXs },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 24 },
  grow: { flex: 1, minWidth: 0 },
  card: {
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    gap: tokens.spaceMd,
  },
  note: { paddingTop: tokens.spaceXs },
  group: { gap: tokens.spaceSm },
  blocks: { gap: tokens.spaceSm },
  block: {
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
    gap: tokens.spaceXs,
  },
  blockIndent: { marginLeft: tokens.spaceLg },
  pairs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spaceXl,
    rowGap: tokens.spaceXs,
  },
  pairWhole: { width: '100%' },
  pairHalf: { flexBasis: '45%', flexGrow: 1 },
  pair: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: tokens.spaceMd,
    minHeight: 24,
    alignItems: 'flex-start',
  },
  pairLabel: { flexShrink: 1 },
  valueEnd: { textAlign: 'right', marginLeft: 'auto' },
  table: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  tr: { flexDirection: 'row', alignItems: 'flex-start' },
  thead: {
    paddingVertical: tokens.spaceSm,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  trBody: {
    minHeight: tokens.sizeHit,
    paddingVertical: tokens.spaceSm,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  strongRow: { backgroundColor: tokens.colorInset },
  cell: { flex: 1, minWidth: 0, paddingHorizontal: tokens.spaceXs, gap: tokens.spaceXxs },
  first: { flex: 1.6 },
  indent: { paddingLeft: tokens.spaceLg },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  markEnd: { marginLeft: 'auto' },
  ring: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: tokens.colorInkSecondary,
  },
  bone: { height: 14, borderRadius: 7, backgroundColor: tokens.colorTrack },
  boneTitle: { width: '40%', height: 20 },
  boneShort: { width: '60%' },
});
