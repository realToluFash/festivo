import { useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton } from '../../components/Buttons.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Text } from '../../components/Text.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import {
  APP_STATES,
  CARD,
  COLS,
  EMPTY,
  FAILED_LINE,
  type HswState,
  LOADING_LINE,
  NONE,
  NOTE,
  NOT_BUILT,
  NOT_FIRED,
  STAFF_GONE,
  type Summary,
  TITLE,
  TRY_AGAIN,
  courseCells,
  declinedTable,
  eventLine,
  flagCells,
  flagsNote,
  headerLine,
  hswStateOf,
  kitchenCells,
  noFlagsLine,
  nobodyLine,
  personCells,
  ranOutCells,
  requestCells,
  requestTotal,
  sectionCells,
  sectionsNote,
  sentBackCells,
  summaryOf,
} from './HowServiceWentModel.ts';
import { pairsOf, personPairs, rowLabel } from './howServiceWentLayout.ts';

const RETRY_ANSWERS_IN = 1200;
const NOT_BUILT_PILL = 'AC, not yet built';

type Load = 'loading' | 'failed' | 'ready';

export function HowServiceWentRoute() {
  const params = useLocalSearchParams<{ state?: string }>();
  const raw = hswStateOf(params.state);
  const start = APP_STATES.includes(raw) ? raw : 'populated';

  return <HowServiceWent key={start} start={start} />;
}

function HowServiceWent({ start }: { start: HswState }) {
  const insets = useSafeAreaInsets();
  const table = useLayout().kind === 'tabletLandscape';
  const [load, setLoad] = useState<Load>(
    start === 'loading' ? 'loading' : start === 'failed' ? 'failed' : 'ready',
  );
  const [tries, setTries] = useState(0);
  const s = summaryOf(start === 'loading' || start === 'failed' ? 'populated' : start);

  useReadOut(load === 'loading' ? LOADING_LINE : load === 'failed' ? FAILED_LINE : null, {
    answer: tries,
    interrupts: load === 'failed',
  });

  useEffect(() => {
    if (tries === 0 || load !== 'loading') return undefined;
    const timer = setTimeout(() => setLoad('ready'), RETRY_ANSWERS_IN);

    return () => clearTimeout(timer);
  }, [tries, load]);

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + tokens.spaceXl }]}
      >
        <View style={[styles.column, table && styles.columnWide]}>
          <Pressable
            onPress={goBack}
            accessibilityRole="button"
            style={styles.back}
            testID="hsw.back"
          >
            <Glyph name="back" size={18} ink={tokens.colorAccentText} />
            <Text size={15} weight="semibold" style={styles.accent}>
              Overview
            </Text>
          </Pressable>
          <View style={styles.header}>
            <Text size={30} weight="bold" accessibilityRole="header" wholeLines>
              {TITLE}
            </Text>
            <Text size={15} weight="medium" style={styles.secondary}>
              {eventLine(s)}
            </Text>
            {load === 'ready' && (
              <Text size={15} weight="medium" style={styles.number}>
                {headerLine(s)}
              </Text>
            )}
            {load === 'ready' && s.staffErased && (
              <Text size={15} style={styles.secondary} testID="hsw.staffGone">
                {STAFF_GONE}
              </Text>
            )}
          </View>
          {load === 'loading' && <Loading />}
          {load === 'failed' && (
            <Failed
              onRetry={() => {
                setLoad('loading');
                setTries((n) => n + 1);
              }}
            />
          )}
          {load === 'ready' && <Cards s={s} table={table} />}
        </View>
      </ScrollView>
    </View>
  );
}

function Loading() {
  return (
    <>
      <View style={styles.line}>
        <Text size={15} weight="medium" style={styles.secondary}>
          {LOADING_LINE}
        </Text>
      </View>
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={styles.card}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View style={[styles.bone, styles.boneTitle]} />
          <View style={styles.bone} />
          <View style={styles.bone} />
          <View style={[styles.bone, styles.boneShort]} />
        </View>
      ))}
    </>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.card}>
      <View accessibilityRole="alert" style={styles.line}>
        <Glyph name="alert" size={20} ink={tokens.colorBrokenText} />
        <Text size={16} weight="semibold" style={styles.grow}>
          {FAILED_LINE}
        </Text>
      </View>
      <PrimaryButton label={TRY_AGAIN} onPress={onRetry} testID="hsw.retry" />
    </View>
  );
}

function Cards({ s, table }: { s: Summary; table: boolean }) {
  return (
    <>
      <Card title={CARD.courses} note={NOTE.courses}>
        <Rows table={table} cols={COLS.courses} rows={s.courses.map(courseCells)} />
      </Card>
      <Card title={CARD.sentBack} note={NOTE.sentBack}>
        {s.sentBack.length === 0 ? (
          <Empty words={EMPTY.sentBack} />
        ) : (
          <Rows table={table} cols={COLS.sentBack} rows={s.sentBack.map(sentBackCells)} />
        )}
      </Card>
      <Card title={CARD.kitchen} note={NOTE.kitchen}>
        {s.kitchen.map((k) => (
          <View key={k.course} style={styles.group}>
            <Text size={17} weight="semibold" accessibilityRole="header">
              {k.course}
            </Text>
            {k.items.length === 0 ? (
              <Empty words={EMPTY.kitchen} />
            ) : (
              <Rows table={table} cols={COLS.kitchen} rows={k.items.map(kitchenCells)} />
            )}
          </View>
        ))}
      </Card>
      <Card title={CARD.ranOut} note={NOTE.ranOut}>
        {s.ranOut.length === 0 ? (
          <Empty words={EMPTY.ranOut} />
        ) : (
          <Rows table={table} cols={COLS.ranOut} rows={s.ranOut.map(ranOutCells)} />
        )}
      </Card>
      <Card title={CARD.flags} note={flagsNote(s)}>
        {s.flags.length === 0 ? (
          <Empty words={noFlagsLine(s)} />
        ) : (
          <Rows table={table} cols={COLS.flags} rows={s.flags.map(flagCells)} />
        )}
      </Card>
      <Card title={CARD.sections} note={sectionsNote(s)}>
        {s.sections.length === 0 ? (
          <Empty words={EMPTY.sections} />
        ) : (
          <Sections s={s} table={table} />
        )}
      </Card>
      <Card title={CARD.requests} note={NOTE.requests}>
        {s.requests.length === 0 ? (
          <Empty words={EMPTY.requests} />
        ) : (
          <Requests s={s} table={table} />
        )}
      </Card>
    </>
  );
}

function Card({
  title,
  note,
  children,
}: {
  title: string;
  note: string | null;
  children: ReactNode;
}) {
  return (
    <View style={styles.card}>
      <Text size={20} weight="bold" accessibilityRole="header" wholeLines>
        {title}
      </Text>
      {children}
      {note != null && (
        <Text size={14} style={[styles.secondary, styles.note]}>
          {note}
        </Text>
      )}
    </View>
  );
}

function Empty({ words }: { words: string }) {
  return (
    <Text size={15} style={styles.secondary}>
      {words}
    </Text>
  );
}

interface RowOpts {
  strong?: boolean;
  indent?: boolean;
  pill?: boolean;
  person?: boolean;
}

function Rows({
  table,
  cols,
  rows,
  opts = [],
}: {
  table: boolean;
  cols: readonly string[];
  rows: readonly (readonly string[])[];
  opts?: readonly RowOpts[];
}) {
  if (!table)
    return (
      <View style={styles.blocks}>
        {rows.map((cells, i) => (
          <Block key={`${cells[0] ?? ''}-${i}`} cols={cols} cells={cells} opts={opts[i] ?? {}} />
        ))}
      </View>
    );

  return (
    <View style={styles.table}>
      <View accessibilityRole="header" style={[styles.tr, styles.thead]}>
        {cols.map((col, c) => (
          <View key={col} style={[styles.cell, c === 0 && styles.first]}>
            <Text size={13} weight="semibold" style={styles.label}>
              {col}
            </Text>
          </View>
        ))}
      </View>
      {rows.map((cells, i) => (
        <TableRow key={`${cells[0] ?? ''}-${i}`} cols={cols} cells={cells} opts={opts[i] ?? {}} />
      ))}
    </View>
  );
}

function TableRow({
  cols,
  cells,
  opts,
}: {
  cols: readonly string[];
  cells: readonly string[];
  opts: RowOpts;
}) {
  const label = rowLabel(cols, cells) + (opts.pill === true ? `, ${NOT_BUILT_PILL}` : '');

  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.tr, styles.trBody, opts.strong === true && styles.strongRow]}
    >
      {cells.map((cell, c) => (
        <View
          key={`${cols[c] ?? c}`}
          style={[
            styles.cell,
            c === 0 && styles.first,
            c === 0 && opts.indent === true && styles.indent,
          ]}
        >
          {c === 0 ? (
            <>
              <Text
                size={15}
                weight={opts.strong === true || opts.indent !== true ? 'semibold' : 'regular'}
              >
                {cell}
              </Text>
              {opts.pill === true && <Pill />}
            </>
          ) : (
            <Figure value={cell} strong={opts.strong === true} />
          )}
        </View>
      ))}
    </View>
  );
}

function Block({
  cols,
  cells,
  opts,
}: {
  cols: readonly string[];
  cells: readonly string[];
  opts: RowOpts;
}) {
  const halves = useLayout().kind === 'tabletPortrait';
  const pairs = opts.person === true ? personPairs(cells) : pairsOf(cols, cells);

  return (
    <View style={[styles.block, opts.indent === true && styles.blockIndent]}>
      <View style={styles.blockHead}>
        <Text size={16} weight="semibold" accessibilityRole="header" style={styles.grow}>
          {cells[0] ?? ''}
        </Text>
        {opts.pill === true && <Pill />}
      </View>
      <View style={styles.pairs}>
        {pairs.map((pair) => (
          <View key={pair.label} style={[styles.pair, halves ? styles.pairHalf : styles.pairWhole]}>
            <Text size={14} style={[styles.label, styles.pairLabel]}>
              {pair.label}
            </Text>
            <Figure value={pair.value} strong={opts.strong === true} end />
          </View>
        ))}
      </View>
    </View>
  );
}

function Figure({ value, strong, end = false }: { value: string; strong: boolean; end?: boolean }) {
  if (value === NOT_FIRED)
    return (
      <View style={[styles.mark, end && styles.markEnd]}>
        <View
          style={styles.ring}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
        <Text size={15} weight="semibold">
          {value}
        </Text>
      </View>
    );

  return (
    <Text
      size={15}
      weight={strong ? 'semibold' : 'regular'}
      style={[styles.number, value === NONE && styles.secondary, end && styles.valueEnd]}
    >
      {value}
    </Text>
  );
}

function Pill() {
  return (
    <View style={styles.pill}>
      <Text size={12.5} weight="semibold" style={styles.secondary}>
        {NOT_BUILT_PILL}
      </Text>
    </View>
  );
}

function Sections({ s, table }: { s: Summary; table: boolean }) {
  if (table && s.staffErased)
    return <Rows table cols={COLS.sections} rows={s.sections.map(sectionCells)} />;

  return (
    <View style={styles.blocks}>
      {s.sections.map((section) => {
        const nobody = nobodyLine(s, section);
        const rows = [sectionCells(section), ...section.people.map(personCells)];
        const opts: RowOpts[] = [
          { strong: true },
          ...section.people.map(() => ({ indent: true, person: true })),
        ];

        return (
          <View key={section.section} style={styles.group}>
            <Rows table={table} cols={COLS.sections} rows={rows} opts={opts} />
            {nobody != null && (
              <View style={styles.blockIndent}>
                <Empty words={nobody} />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

function Requests({ s, table }: { s: Summary; table: boolean }) {
  const declined = declinedTable(s);
  const rows = [...s.requests.map(requestCells), requestTotal(s.requests)];
  const opts: RowOpts[] = [
    ...s.requests.map((r) => ({ pill: NOT_BUILT.includes(r.kind) })),
    { strong: true },
  ];

  return (
    <>
      <Rows table={table} cols={COLS.requests} rows={rows} opts={opts} />
      <View style={styles.group}>
        <Text size={17} weight="semibold" accessibilityRole="header">
          {CARD.declined}
        </Text>
        {s.declined.length === 0 ? (
          <Empty words={EMPTY.declined} />
        ) : (
          <Rows table={table} cols={declined.cols} rows={declined.rows} />
        )}
      </View>
    </>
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
  blockHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  pair: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: tokens.spaceMd,
    minHeight: 24,
    alignItems: 'flex-start',
  },
  pairs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spaceXl,
    rowGap: tokens.spaceXs,
  },
  pairWhole: { width: '100%' },
  pairHalf: { flexBasis: '45%', flexGrow: 1 },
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
  pill: {
    alignSelf: 'flex-start',
    minHeight: 24,
    justifyContent: 'center',
    paddingHorizontal: 9,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkTertiary,
  },
  bone: { height: 14, borderRadius: 7, backgroundColor: tokens.colorTrack },
  boneTitle: { width: '40%', height: 20 },
  boneShort: { width: '60%' },
});
