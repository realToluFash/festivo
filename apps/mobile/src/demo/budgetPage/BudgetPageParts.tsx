import { type ReactNode, type Ref } from 'react';
import { type StyleProp, StyleSheet, View, type ViewInstance, type ViewStyle } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { CeilingState } from '../budget/BudgetModel.ts';
import { CeilingMark, RingMark, UndoMark } from '../budget/BudgetParts.tsx';
import { KitMark, type KitGlyph, LOOK, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import {
  AtFirstLine,
  Chevron,
  Hairline,
  JewelDisc,
  Mark,
  PillWords,
  type StageGlyph,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, JEWELS, type Jewel } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable, useWholeRow } from '../pressedRow.tsx';
import { WideButton } from '../writeToGuests/WriteParts.tsx';
import type { Row } from './budgetPageLines.ts';

const INK2 = tokens.colorInkSecondary;
const SIDE = 16;

export function Card({
  children,
  foot = 6,
  flush = false,
  style,
  testID,
}: {
  children: ReactNode;
  foot?: number;
  /** Its first row reaches the card's top edge. */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View style={[styles.card, style]} testID={testID}>
      <View style={[styles.cardBody, { paddingBottom: foot }, flush && styles.flush]}>
        {children}
      </View>
    </View>
  );
}

/** What a closed panel's focus falls back to, so a browser can hold it too. */
export function Heading({
  children,
  size = 17,
  ref,
  testID,
}: {
  children: string;
  size?: number;
  ref?: Ref<ViewInstance>;
  testID?: string;
}) {
  return (
    <View
      ref={ref}
      accessible
      accessibilityRole="header"
      accessibilityLabel={children}
      tabIndex={-1}
      style={styles.heading}
      testID={testID}
    >
      <Words size={size} weight="bold" line={1.3} tracking={-0.01}>
        {children}
      </Words>
    </View>
  );
}

function ValueMark({ row }: { row: Row & { kind?: string } }) {
  if (row.kind !== 'notPriced' && row.kind !== 'nothingYet') return null;

  return <RingMark side={16} ink={INK2} dashed={row.kind === 'notPriced'} />;
}

/** A title and its figure. The figure keeps its words whole, and goes under a title that leaves it no room. */
function Pair({ row, strong }: { row: Row & { kind?: string }; strong: boolean }) {
  const stacked = useStacked();
  const counted = row.kind == null || row.kind === 'priced';

  return (
    <View style={[styles.pair, stacked && styles.pairStacked]}>
      <Words
        size={17}
        line={1.3}
        weight={strong ? 'semibold' : 'regular'}
        style={!stacked && styles.pairTitle}
      >
        {row.title}
      </Words>
      {row.value !== '' && (
        <View style={[styles.value, stacked && styles.valueStacked]}>
          <ValueMark row={row} />
          <Words
            size={counted ? 17 : 15}
            line={1.3}
            weight={strong || !counted ? 'semibold' : 'medium'}
            ink={counted ? tokens.colorInk : INK2}
            figures
            style={styles.shrink}
          >
            {row.value}
          </Words>
        </View>
      )}
    </View>
  );
}

export function MoneyRow({
  row,
  strong = false,
  first = false,
  tag,
  said,
  onPress,
  ref,
  children,
  testID,
}: {
  row: Row & { kind?: string };
  strong?: boolean;
  first?: boolean;
  tag?: ReactNode;
  said?: string | undefined;
  onPress?: ((from: ViewInstance | null) => void) | undefined;
  ref?: Ref<ViewInstance>;
  /** What is pressed under the row, which comes into sight with it. */
  children?: ReactNode;
  testID?: string;
}) {
  const whole = useWholeRow();
  const spoken = said ?? [row.title, row.value, row.line, row.more].filter(Boolean).join(', ');
  const words = (
    <>
      <View style={styles.rowWords}>
        <Pair row={row} strong={strong} />
        {row.line != null && (
          <Words size={13} line={1.4} ink={INK2} figures>
            {row.line}
          </Words>
        )}
        {row.more != null && (
          <Words size={13} line={1.4} ink={INK2} figures>
            {row.more}
          </Words>
        )}
        {tag}
      </View>
      {onPress != null && <Chevron />}
    </>
  );

  return (
    <View ref={whole} style={styles.side}>
      {!first && <Hairline />}
      {onPress == null ? (
        <View style={styles.row} accessible accessibilityLabel={spoken} testID={testID}>
          {words}
        </View>
      ) : (
        <Pressable
          ref={ref}
          onPress={(event) => onPress(event.currentTarget as unknown as ViewInstance)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={spoken}
          testID={testID}
        >
          {words}
        </Pressable>
      )}
      {children}
    </View>
  );
}

export function Tag({
  word,
  mark,
  quiet = false,
}: {
  word: string;
  mark: ReactNode;
  quiet?: boolean;
}) {
  return (
    <View style={[styles.tag, quiet && styles.tagQuiet]}>
      {mark}
      <PillWords
        size={13}
        line={1.25}
        weight="semibold"
        ink={quiet ? INK2 : BOARD.colorReplyMaybeInk}
        style={styles.shrink}
      >
        {word}
      </PillWords>
    </View>
  );
}

export function LateTag({ word }: { word: string }) {
  const mark = useMarkSize(14);

  return (
    <View style={styles.underRow}>
      <Tag
        word={word}
        mark={<Mark name="warn" size={mark} ink={BOARD.colorReplyMaybeInk} weight={2.4} />}
      />
    </View>
  );
}

export function CeilingTag({ state, word }: { state: CeilingState; word: string }) {
  const quiet = state === 'within';
  const mark = useMarkSize(14);

  return (
    <Tag
      word={word}
      quiet={quiet}
      mark={<CeilingMark state={state} side={mark} ink={quiet ? INK2 : BOARD.colorReplyMaybeInk} />}
    />
  );
}

export function SmallPill({
  label,
  spoken,
  kind,
  glyph,
  onPress,
  ref,
  testID,
}: {
  label: string;
  spoken: string;
  kind: 'tint' | 'plain';
  glyph?: KitGlyph;
  onPress: (from: ViewInstance | null) => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const ink = kind === 'tint' ? tokens.colorAccent : tokens.colorInk;
  const mark = useMarkSize(17);

  return (
    <Pressable
      ref={ref}
      onPress={(event) => onPress(event.currentTarget as unknown as ViewInstance)}
      style={({ pressed }) => [
        styles.pill,
        kind === 'tint' ? styles.pillTint : styles.pillPlain,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      testID={testID}
    >
      {glyph === 'undo' ? (
        <UndoMark ink={ink} />
      ) : (
        glyph != null && <KitMark name={glyph} size={mark} ink={ink} weight={2.3} />
      )}
      <PillWords size={15} line={1.25} weight="semibold" ink={ink} style={styles.pillWords}>
        {label}
      </PillWords>
    </Pressable>
  );
}

export function MarkedRow({
  vendor,
  lines,
  undo,
  undoSaid,
  onUndo,
  undoRef,
  ends,
  parted = false,
  testID,
}: {
  vendor: string;
  lines: readonly string[];
  undo: string;
  undoSaid: string;
  onUndo: (() => void) | null;
  undoRef?: Ref<ViewInstance>;
  ends: { top: boolean; bottom: boolean };
  /** The row over it is marked too, and a line parts them. */
  parted?: boolean;
  testID: string;
}) {
  const stacked = useStacked();

  return (
    <View
      style={[styles.marked, ends.top && styles.markedTop, ends.bottom && styles.markedBottom]}
      testID={testID}
    >
      {parted && <Hairline />}
      <View style={[styles.markedRow, stacked && styles.markedStacked]}>
        <View
          style={styles.markedWords}
          accessible
          accessibilityLabel={[vendor, ...lines].join(', ')}
        >
          <JewelDisc jewel="violet" glyph="tick" />
          <View style={styles.grow}>
            <Words size={17} line={1.3} weight="semibold">
              {vendor}
            </Words>
            {lines.map((line) => (
              <Words key={line} size={13} line={1.4} ink={INK2} figures>
                {line}
              </Words>
            ))}
          </View>
        </View>
        {onUndo != null && (
          <SmallPill
            {...(undoRef != null && { ref: undoRef })}
            label={undo}
            spoken={undoSaid}
            kind="tint"
            glyph="undo"
            onPress={onUndo}
            testID={`${testID}.undo`}
          />
        )}
      </View>
    </View>
  );
}

export function SavedBand({
  words,
  failed,
  retry,
  onRetry,
  testID,
}: {
  words: string;
  failed: boolean;
  retry: string;
  /** Only a refresh that failed has one: with no connection there is nothing to try. */
  onRetry: (() => void) | null;
  testID: string;
}) {
  const mark = useMarkSize(17);
  const stacked = useStacked();
  useReadOut(words);

  return (
    <View
      style={[styles.band, jewelled('topaz', 0), stacked && styles.bandStacked]}
      testID={testID}
    >
      <View style={styles.bandWords}>
        <AtFirstLine on words={14} line={1.35} mark={mark}>
          <Mark
            name={failed ? 'warn' : 'wifiOff'}
            size={mark}
            ink={tokens.colorInkOnDark}
            weight={2.2}
          />
        </AtFirstLine>
        <Words
          size={14}
          line={1.35}
          weight="semibold"
          ink={tokens.colorInkOnDark}
          figures
          accessible
          style={styles.grow}
        >
          {words}
        </Words>
      </View>
      {onRetry != null && (
        <Pressable
          onPress={onRetry}
          style={({ pressed }) => [styles.retryRoom, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={retry}
          testID={`${testID}.retry`}
        >
          <View style={styles.retry}>
            <PillWords size={14} line={1.25} weight="semibold" ink={JEWELS.topaz[0]}>
              {retry}
            </PillWords>
          </View>
        </Pressable>
      )}
    </View>
  );
}

export function Note({
  words,
  glyph = 'info',
  spoken = false,
  testID,
}: {
  words: string;
  glyph?: StageGlyph;
  spoken?: boolean;
  testID?: string;
}) {
  const mark = useMarkSize(17);
  useReadOut(spoken ? words : null);

  return (
    <View style={styles.note} testID={testID}>
      <AtFirstLine on words={15} line={1.4} mark={mark}>
        <Mark name={glyph} size={mark} ink={INK2} weight={2} />
      </AtFirstLine>
      <Words size={15} line={1.4} ink={INK2} accessible style={styles.shrink}>
        {words}
      </Words>
    </View>
  );
}

export function JewelNote({
  jewel,
  glyph,
  words,
  alert = false,
  testID,
}: {
  jewel: Jewel;
  glyph: StageGlyph;
  words: string;
  alert?: boolean;
  testID: string;
}) {
  const mark = useMarkSize(18);
  useReadOut(alert ? words : null, { interrupts: true });

  return (
    <View
      style={[styles.jewelNote, jewelled(jewel, 18)]}
      accessibilityRole={alert ? 'alert' : undefined}
      testID={testID}
    >
      <View style={styles.jewelTile}>
        <Mark name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={2.2} />
      </View>
      <Words
        size={15}
        line={1.4}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        accessible
        style={styles.grow}
      >
        {words}
      </Words>
    </View>
  );
}

/** A page or a panel with nothing of its own to show yet. */
export function Standing({
  glyph,
  wrong = false,
  title,
  line,
  action,
  spoken = false,
  testID,
}: {
  glyph: KitGlyph;
  wrong?: boolean;
  title?: string;
  line?: string;
  action?: { label: string; onPress: () => void } | undefined;
  spoken?: boolean;
  testID: string;
}) {
  const mark = useMarkSize(28);
  useReadOut(spoken ? [title, line].filter(Boolean).join(' ') : null);

  return (
    <View style={styles.standing} testID={testID}>
      <View style={[styles.disc, wrong ? jewelled('ruby', 18) : styles.discTint]}>
        <KitMark
          name={glyph}
          size={mark}
          ink={wrong ? tokens.colorInkOnDark : tokens.colorAccent}
          weight={2}
        />
      </View>
      {title != null && (
        <Words
          size={20}
          line={1.3}
          weight="bold"
          tracking={-0.01}
          accessible
          accessibilityRole="header"
          style={styles.centre}
        >
          {title}
        </Words>
      )}
      {line != null && (
        <Words size={15} line={1.45} ink={INK2} accessible style={[styles.centre, styles.narrow]}>
          {line}
        </Words>
      )}
      {action != null && (
        <View style={styles.standingAction}>
          <WideButton
            label={action.label}
            kind="main"
            hugs
            onPress={action.onPress}
            testID={`${testID}.action`}
          />
        </View>
      )}
    </View>
  );
}

const WIDTHS = ['64%', '46%', '58%', '40%', '52%'] as const;

/** Rows still to come, which a screen reader passes over. */
export function Blocks({ rows, lead = false }: { rows: number; lead?: boolean }) {
  return (
    <View
      style={[styles.card, styles.blocks]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.block, lead ? styles.blockLead : styles.blockTitle]} />
      {WIDTHS.slice(0, rows).map((width) => (
        <View key={width} style={styles.blockRow}>
          <View style={[styles.block, { width: lead ? '86%' : width }]} />
          {!lead && <View style={[styles.block, styles.blockEnd]} />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  side: { paddingHorizontal: SIDE },
  card: {
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: LOOK.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  cardBody: { paddingTop: 14 },
  flush: { paddingTop: 0 },
  heading: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: tokens.radiusField },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: 10,
  },
  rowWords: { flex: 1, minWidth: 0, gap: 2 },
  pair: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: tokens.spaceLg,
  },
  pairStacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start' },
  pairTitle: { maxWidth: '100%' },
  value: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 'auto',
  },
  valueStacked: { marginLeft: 0 },
  underRow: { alignItems: 'flex-start', marginTop: tokens.spaceXs },
  tag: {
    minHeight: 24,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: 12,
    backgroundColor: BOARD.colorReplyMaybeFill,
  },
  tagQuiet: { backgroundColor: tokens.colorNeutralFill },
  pill: {
    minHeight: 44,
    maxWidth: '100%',
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 22,
  },
  pillTint: { backgroundColor: tokens.colorAccentTint },
  pillPlain: {
    borderWidth: 1.5,
    borderColor: BOARD.colorLine,
    backgroundColor: tokens.colorCard,
  },
  pillWords: { flexShrink: 1, textAlign: 'center' },
  marked: { paddingHorizontal: SIDE, backgroundColor: tokens.colorRowSelected },
  markedTop: {
    borderTopLeftRadius: LOOK.radiusCard - 1,
    borderTopRightRadius: LOOK.radiusCard - 1,
  },
  markedBottom: {
    borderBottomLeftRadius: LOOK.radiusCard - 1,
    borderBottomRightRadius: LOOK.radiusCard - 1,
  },
  markedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: 12,
  },
  markedStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  markedWords: { flex: 1, minWidth: 0, flexDirection: 'row', gap: tokens.spaceLg },
  band: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 6,
    borderRadius: 14,
  },
  bandStacked: { flexDirection: 'column', alignItems: 'flex-start', paddingRight: 14 },
  bandWords: { flex: 1, minWidth: 0, flexDirection: 'row', gap: tokens.spaceMd },
  retryRoom: { minHeight: 44, justifyContent: 'center' },
  retry: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
  },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, paddingHorizontal: 4 },
  jewelNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    padding: 14,
    borderRadius: LOOK.radiusCard,
  },
  jewelTile: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: BOARD.colorCoverPill,
  },
  standing: { alignItems: 'center', gap: 10, paddingVertical: 32, paddingHorizontal: 16 },
  standingAction: { marginTop: 6 },
  disc: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    borderRadius: 32,
  },
  discTint: { backgroundColor: tokens.colorAccentTint },
  centre: { textAlign: 'center' },
  narrow: { maxWidth: 300 },
  blocks: { gap: 16, padding: 16 },
  blockRow: { flexDirection: 'row', justifyContent: 'space-between' },
  block: { height: 12, borderRadius: 6, backgroundColor: tokens.colorNeutralFill },
  blockLead: { width: '74%', height: 28, borderRadius: 9 },
  blockTitle: { width: '38%', height: 16, borderRadius: 7 },
  blockEnd: { width: '22%' },
});
