import { type ComponentProps, type ReactNode, type Ref, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { TitleCap } from '../../components/Text.tsx';
import { CappedWholeWords } from '../../components/Title.tsx';
import { titleWithInkRoom } from '../../components/titleWidth.ts';
import { atAccessibilitySizes, dotKept, titleSize } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import {
  Chevron,
  Mark,
  PillWords,
  type StageGlyph,
  Tile,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, JEWELS, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { WholeLine, Wording } from '../WholeLine.tsx';
import type { Action } from './guestPageRules.ts';
import type { Row } from './guestPageWords.ts';

const SECONDARY = tokens.colorInkSecondary;

/** The room around words grows with them, as far as a mark beside them does. */
export function useRoom(): (points: number) => number {
  const hundred = useMarkSize(100);

  return (points) => Math.round((points * hundred) / 100);
}

export const CARD_SIDE = 16;
export const MARK_COLUMN = 36;
/** The app's table of titles has no step for a card's heading, so it takes the one for its smallest. */
const HEADING_AS_TITLE = 20;

/** Called with what was pressed, for the focus to come back to. */
export type Press = (from: ViewInstance | null) => void;
/** The boards' blue notice; no scheme has it yet. */
export const SAPPHIRE = ['#1F45B8', '#2A62E8'] as const;

export function Card({
  children,
  doors = false,
  testID,
}: {
  children: ReactNode;
  doors?: boolean;
  testID?: string;
}) {
  const room = useRoom();
  const grown = {
    paddingTop: room(doors ? 4 : 13),
    paddingBottom: room(doors ? 5 : 7),
    paddingHorizontal: room(CARD_SIDE),
  };

  return (
    <View collapsable={false} style={[styles.card, grown]} testID={testID}>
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
  const room = useRoom();
  const { fontScale } = useWindowDimensions();
  const cap = atAccessibilitySizes(fontScale) ? titleSize(HEADING_AS_TITLE, fontScale) : null;

  return (
    <View style={[styles.heading, { marginBottom: room(6) }]}>
      <View style={[styles.headingName, { gap: room(8) }]}>
        <View style={styles.headingTile}>
          <Tile glyph={glyph} colour={BOARD.colorGuests} />
        </View>
        <TitleCap.Provider value={cap}>
          <FittedWords
            size={17}
            weight="bold"
            tracking={-0.01}
            accessible
            accessibilityRole="header"
            style={styles.shrink}
          >
            {title}
          </FittedWords>
        </TitleCap.Provider>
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

/** From the accessibility sizes on, a word wider than its line is drawn smaller and never broken. */
export function FittedWords(props: Omit<ComponentProps<typeof PillWords>, 'figures'>) {
  const { fontScale } = useWindowDimensions();
  if (!atAccessibilitySizes(fontScale)) return <PillWords {...props} />;
  const { children, ink = tokens.colorInk, tracking = 0, style, ...rest } = props;

  return (
    <CappedWholeWords
      accessible={false}
      breakAfterHyphens
      {...rest}
      style={[{ color: ink }, tracking !== 0 && { letterSpacing: props.size * tracking }, style]}
    >
      {titleWithInkRoom(children, Platform.OS)}
    </CappedWholeWords>
  );
}

export function Pair({
  label,
  value,
  whole = false,
  quiet = false,
  strong = false,
  children,
}: {
  label: string;
  value?: string;
  whole?: boolean;
  quiet?: boolean;
  /** The value the card is read for. */
  strong?: boolean;
  children?: ReactNode;
}) {
  return (
    <View style={styles.pair}>
      <FittedWords size={17} ink={quiet ? SECONDARY : tokens.colorInk} style={styles.label}>
        {label}
      </FittedWords>
      {children ??
        (value != null && value !== '' && (
          <PillWords
            size={17}
            ink={strong ? tokens.colorInk : SECONDARY}
            figures
            style={styles.value}
          >
            {whole ? wholeValue(value) : dotKept(value)}
          </PillWords>
        ))}
    </View>
  );
}

export function Help({ children }: { children: string }) {
  return (
    <Words size={13} line={1.4} ink={SECONDARY}>
      {dotKept(children)}
    </Words>
  );
}

const WHOLE = ['email', 'mobile'];

export function Facts({
  rows,
  testID,
  marked,
}: {
  rows: readonly Row[];
  testID: string;
  /** The row that focus goes to. */
  marked?: { key: string; ref: Ref<ViewInstance> | undefined };
}) {
  const room = useRoom();

  return rows.map((row, at) => (
    <View key={row.key}>
      {at > 0 && <Rule />}
      <View
        ref={row.key === marked?.key ? marked.ref : undefined}
        style={[styles.fact, { minHeight: room(48), paddingVertical: room(12) }]}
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
  const room = useRoom();
  const row = { minHeight: room(48), paddingVertical: room(12) };
  const disc = useMarkSize(28);
  const mark = useMarkSize(16);
  const drawn = (
    <>
      <View style={[styles.doorMark, { width: room(MARK_COLUMN) + 4 }]}>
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
      <View style={[styles.door, row]} accessible accessibilityLabel={words} testID={testID}>
        {drawn}
      </View>
    );

  return (
    <Pressable
      ref={own}
      onPress={() => onPress(own.current)}
      style={({ pressed }) => [styles.door, row, pressed && styles.pressed]}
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
  slate: { glyph: 'lock', ...jewelFill('slate'), ink: JEWELS.slate[0] },
  sapphire: {
    glyph: 'info',
    backgroundColor: SAPPHIRE[0],
    backgroundImage: `radial-gradient(ellipse 80% 130% at 0% 0%, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0) 60%), linear-gradient(120deg, ${SAPPHIRE[0]} 0%, ${SAPPHIRE[1]} 100%)`,
    boxShadow: '0 1px 2px rgba(31,69,184,0.2)',
    ink: SAPPHIRE[0],
  },
} as const;
export type NoticeLook = keyof typeof NOTICE;

/** Narrower than this a notice's sentence would stand a word or two to a line. */
const SAID_LEAST = 112;
const FIX_SIDE = 16;

export function NoticeCard({
  look,
  glyph = NOTICE[look].glyph,
  title,
  aloud = title,
  line,
  alike = false,
  fix = null,
  beside = false,
  place,
  children,
  testID,
}: {
  look: NoticeLook;
  glyph?: StageGlyph;
  title: string;
  /** The title as it is said, where a mark in it is for the eye alone. */
  aloud?: string | undefined;
  line?: string | undefined;
  /** Two sentences of one weight, where neither is a title. */
  alike?: boolean;
  fix?: { label: string; onPress: Press; off?: boolean; testID: string } | null;
  /** The button beside the words, or under them where a language leaves them too little room. */
  beside?: boolean;
  /** Its words, for a screen reader to be sent to. */
  place?: Ref<ViewInstance>;
  children?: ReactNode;
  testID: string;
}) {
  const { glyph: _usual, ink, ...fill } = NOTICE[look];
  const own = useRef<ViewInstance>(null);
  const tile = useMarkSize(36);
  const mark = useMarkSize(20);
  const stacked = useStacked();
  const across = beside && !stacked;
  const least = SAID_LEAST * useTextScale();
  const [wide, setWide] = useState(0);
  const button = fix != null && (
    <Pressable
      ref={own}
      onPress={() => fix.onPress(own.current)}
      disabled={fix.off === true}
      style={({ pressed }) => [
        styles.fix,
        across && styles.fixAcross,
        (pressed || fix.off === true) && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={fix.label}
      accessibilityState={{ disabled: fix.off === true }}
      testID={fix.testID}
    >
      {stacked ? (
        <WholeLine
          size={14}
          line={1.25}
          weight="semibold"
          ink={ink}
          room={wide - 2 * FIX_SIDE}
          accessible={false}
        >
          {fix.label}
        </WholeLine>
      ) : (
        <PillWords size={14} line={1.25} weight="semibold" ink={ink} style={styles.shrink}>
          {fix.label}
        </PillWords>
      )}
    </Pressable>
  );

  return (
    <View style={[styles.notice, fill]} testID={testID}>
      <View style={[styles.noticeTile, { width: tile, height: tile }, across && styles.tileAcross]}>
        <Mark name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={2.2} />
      </View>
      <View
        style={[styles.noticeWords, across && styles.across]}
        onLayout={({ nativeEvent }) => setWide(nativeEvent.layout.width)}
      >
        <View
          ref={place}
          accessible
          accessibilityLabel={said([aloud, line])}
          style={[
            styles.noticeSaid,
            { minHeight: tile },
            across && [styles.saidAcross, { minWidth: least }],
          ]}
        >
          <Wording
            size={15}
            line={1.4}
            weight={line == null || alike ? 'semibold' : 'bold'}
            ink={tokens.colorInkOnDark}
          >
            {title}
          </Wording>
          {line != null && (
            <Wording
              size={15}
              line={1.4}
              weight={alike ? 'semibold' : 'medium'}
              ink={tokens.colorInkOnDark}
            >
              {line}
            </Wording>
          )}
        </View>
        {button}
        {children}
      </View>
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
  },
  headingName: { flexShrink: 1, flexDirection: 'row', alignItems: 'center' },
  headingTile: { marginLeft: tokens.spaceXxs },
  rule: { height: 1, backgroundColor: BOARD.colorHairline },
  pair: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
    rowGap: 1,
  },
  label: { maxWidth: '100%' },
  value: { flexGrow: 1, maxWidth: '100%', textAlign: 'right' },
  fact: { justifyContent: 'center' },
  door: { flexDirection: 'row', alignItems: 'center' },
  doorMark: { marginLeft: -4 },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  discQuiet: { backgroundColor: tokens.colorNeutralFill },
  doorEnd: { marginLeft: 12 },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 18,
  },
  noticeTile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: BOARD.colorCoverPill,
  },
  noticeWords: { flex: 1, minWidth: 0, gap: 10 },
  across: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12 },
  saidAcross: { flex: 1 },
  // On the middle of a button 44 high.
  tileAcross: { marginTop: 4 },
  fixAcross: { alignSelf: 'center' },
  noticeSaid: { gap: 2, justifyContent: 'center' },
  fix: {
    alignSelf: 'flex-start',
    minHeight: 44,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: FIX_SIDE,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
});
