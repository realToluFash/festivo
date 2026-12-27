import { type ReactNode, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { tokens } from '../../theme/tokens.ts';
import { PillWords } from '../addingGuests/AddingGuestsParts.tsx';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import {
  Chevron,
  Mark,
  type StageGlyph,
  Tile,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, JEWELS, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import type { Action } from './guestPageRules.ts';
import type { Row } from './guestPageWords.ts';

const SECONDARY = tokens.colorInkSecondary;

/** Called with what was pressed, for the focus to come back to. */
export type Press = (from: ViewInstance | null) => void;
/** The boards' blue notice; no scheme has it yet. */
const SAPPHIRE = ['#1F45B8', '#2A62E8'] as const;

export function Card({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View style={styles.card} testID={testID}>
      {children}
    </View>
  );
}

export function Heading({
  glyph,
  title,
  end,
}: {
  glyph: StageGlyph;
  title: string;
  end?: ReactNode;
}) {
  return (
    <View style={styles.heading}>
      <View style={styles.headingName}>
        <View style={styles.headingTile}>
          <Tile glyph={glyph} colour={BOARD.colorGuests} />
        </View>
        <PillWords
          size={17}
          weight="bold"
          tracking={-0.01}
          accessible
          accessibilityRole="header"
          style={styles.shrink}
        >
          {title}
        </PillWords>
      </View>
      {end}
    </View>
  );
}

export function Rule({ inset = 0 }: { inset?: number }) {
  return <View style={[styles.rule, { marginLeft: inset }]} />;
}

export function said(parts: readonly (string | undefined | null)[]): string {
  return parts
    .filter((part) => part != null && part !== '')
    .map((part) => (/[.!?…]$/u.test(part ?? '') ? part : `${part}.`))
    .join(' ');
}

/** A number stays on one line, and an address too long for one breaks after its @. */
function wholeValue(value: string): string {
  return value.includes('@') ? value.replace('@', '@\u200b') : value.replaceAll(' ', '\u00a0');
}

export function Pair({
  label,
  value,
  whole = false,
  quiet = false,
  children,
}: {
  label: string;
  value?: string;
  whole?: boolean;
  quiet?: boolean;
  children?: ReactNode;
}) {
  return (
    <View style={styles.pair}>
      <PillWords size={17} ink={quiet ? SECONDARY : tokens.colorInk} style={styles.label}>
        {label}
      </PillWords>
      {children ??
        (value != null && value !== '' && (
          <PillWords size={17} ink={SECONDARY} figures style={styles.value}>
            {whole ? wholeValue(value) : value}
          </PillWords>
        ))}
    </View>
  );
}

export function Help({ children }: { children: string }) {
  return (
    <Words size={13} line={1.4} ink={SECONDARY} style={styles.help}>
      {children}
    </Words>
  );
}

const WHOLE = ['email', 'mobile'];

export function Facts({ rows, testID }: { rows: readonly Row[]; testID: string }) {
  return rows.map((row, at) => (
    <View key={row.key}>
      {at > 0 && <Rule />}
      <View
        style={styles.fact}
        accessible
        accessibilityLabel={said([row.label, row.value, row.help])}
        testID={`${testID}.${row.key}`}
      >
        <Pair label={row.label} value={row.value} whole={WHOLE.includes(row.key)} />
        {row.help != null && <Help>{row.help}</Help>}
      </View>
    </View>
  ));
}

export function Door({
  glyph,
  label,
  value,
  help,
  onPress,
  testID,
}: {
  glyph: StageGlyph;
  label: string;
  value: string;
  help: readonly string[];
  onPress: Press | null;
  testID: string;
}) {
  const own = useRef<ViewInstance>(null);
  const disc = useMarkSize(28);
  const mark = useMarkSize(16);
  const drawn = (
    <>
      <View style={styles.doorMark}>
        <View
          style={[
            styles.disc,
            onPress == null && styles.discQuiet,
            { width: disc, height: disc, borderRadius: disc / 2 },
          ]}
        >
          <Mark
            name={glyph}
            size={mark}
            ink={onPress == null ? SECONDARY : tokens.colorAccent}
            weight={2.2}
          />
        </View>
      </View>
      <View style={styles.grow}>
        <Pair label={label} value={value} />
        {help.map((line) => (
          <Help key={line}>{line}</Help>
        ))}
      </View>
      {onPress != null && (
        <View style={styles.doorEnd}>
          <Chevron />
        </View>
      )}
    </>
  );
  const words = said([label, value, ...help]);
  if (onPress == null)
    return (
      <View style={styles.door} accessible accessibilityLabel={words} testID={testID}>
        {drawn}
      </View>
    );

  return (
    <Pressable
      ref={own}
      onPress={() => onPress(own.current)}
      style={({ pressed }) => [styles.door, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={words}
      testID={testID}
    >
      {drawn}
    </Pressable>
  );
}

const NOTICE = {
  topaz: { glyph: 'failed', ...jewelFill('topaz'), ink: JEWELS.topaz[0] },
  ruby: { glyph: 'x', ...jewelFill('ruby'), ink: JEWELS.ruby[0] },
  emerald: { glyph: 'tick', ...jewelFill('emerald'), ink: JEWELS.emerald[0] },
  sapphire: {
    glyph: 'info',
    backgroundColor: SAPPHIRE[0],
    backgroundImage: `radial-gradient(ellipse 80% 130% at 0% 0%, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0) 60%), linear-gradient(120deg, ${SAPPHIRE[0]} 0%, ${SAPPHIRE[1]} 100%)`,
    boxShadow: '0 1px 2px rgba(31,69,184,0.2)',
    ink: SAPPHIRE[0],
  },
} as const;
export type NoticeLook = keyof typeof NOTICE;

export function NoticeCard({
  look,
  title,
  line,
  fix = null,
  beside = false,
  testID,
}: {
  look: NoticeLook;
  title: string;
  line?: string | undefined;
  fix?: { label: string; onPress: Press; testID: string } | null;
  beside?: boolean;
  testID: string;
}) {
  const { glyph, ink, ...fill } = NOTICE[look];
  const own = useRef<ViewInstance>(null);
  const tile = useMarkSize(36);
  const mark = useMarkSize(20);
  const stacked = useStacked();
  const across = beside && !stacked;
  const button = fix != null && (
    <Pressable
      ref={own}
      onPress={() => fix.onPress(own.current)}
      style={({ pressed }) => [styles.fix, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={fix.label}
      testID={fix.testID}
    >
      <PillWords size={15} line={1.25} weight="semibold" ink={ink} style={styles.shrink}>
        {fix.label}
      </PillWords>
    </Pressable>
  );
  const under = fix != null && !across;

  return (
    <View
      style={[styles.notice, fill, under || line != null ? styles.atTop : styles.atMiddle]}
      testID={testID}
    >
      <View style={[styles.noticeTile, { width: tile, height: tile }]}>
        <Mark name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={2.2} />
      </View>
      <View style={styles.noticeWords}>
        <View accessible accessibilityLabel={said([title, line])} style={styles.noticeSaid}>
          <Words
            size={15}
            line={1.4}
            weight={line == null ? 'semibold' : 'bold'}
            ink={tokens.colorInkOnDark}
          >
            {title}
          </Words>
          {line != null && (
            <Words size={15} line={1.4} weight="medium" ink={tokens.colorInkOnDark}>
              {line}
            </Words>
          )}
        </View>
        {under && button}
      </View>
      {!under && button}
    </View>
  );
}

const ICON: Readonly<Record<Exclude<Action, 'agree'>, StageGlyph | 'minusRound'>> = {
  edit: 'edit',
  markInvited: 'tick',
  record: 'inbox',
  reopenFirst: 'undo',
  reopenChange: 'undo',
  remind: 'bell',
  copy: 'copy',
  replace: 'refresh',
  unmark: 'minusRound',
};

export function ActionMark({ action, size, ink }: { action: Action; size: number; ink: string }) {
  if (action === 'agree') return <WhatsAppMark size={size} ink={ink} />;
  const name = ICON[action];
  if (name === 'minusRound') return <KitMark name={name} size={size} ink={ink} weight={2} />;

  return <Mark name={name} size={size} ink={ink} weight={2} />;
}

export function WhatsAppMark({ size, ink }: { size: number; ink: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={ink}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
      <Path d="M8.8 8.6c0.2 3.6 3 6.4 6.6 6.6" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  card: {
    paddingTop: 13,
    paddingBottom: 5,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  heading: {
    minHeight: 28,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
    rowGap: 4,
    marginBottom: 6,
  },
  headingName: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headingTile: { marginLeft: tokens.spaceXxs },
  rule: { height: 1, backgroundColor: BOARD.colorHairline },
  pair: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 16,
    rowGap: 2,
  },
  label: { maxWidth: '100%' },
  value: { flexGrow: 1, maxWidth: '100%', textAlign: 'right' },
  help: { marginTop: 3 },
  fact: { minHeight: 48, justifyContent: 'center', paddingVertical: 12 },
  door: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
  },
  doorMark: { width: 36, marginLeft: -4, marginRight: 4 },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  discQuiet: { backgroundColor: tokens.colorNeutralFill },
  doorEnd: { marginLeft: 12 },
  notice: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 18,
  },
  atTop: { alignItems: 'flex-start' },
  atMiddle: { alignItems: 'center' },
  noticeTile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: BOARD.colorCoverPill,
  },
  noticeWords: { flex: 1, minWidth: 0, gap: 10 },
  noticeSaid: { gap: 2 },
  fix: {
    alignSelf: 'flex-start',
    minHeight: 44,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
});
