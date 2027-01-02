import { type ReactNode, type RefObject, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  Platform,
  type StyleProp,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { type Anchor, AnchoredMenu } from '../../components/SummaryOverlays.tsx';
import { titleWithInkRoom } from '../../components/titleWidth.ts';
import { tokens } from '../../theme/tokens.ts';
import { HintedField } from '../HintedField.tsx';
import {
  AtFirstLine,
  BarWords,
  Mark,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { WholeLine } from '../WholeLine.tsx';
import { menuWidth } from './grownRows.ts';
import { FittedWords, NameWords } from './WholeNames.tsx';
import {
  type Choice,
  type Companion,
  type Counts,
  type Guest,
  type MenuLine,
  REPLIES,
  type Standing,
  type Totals,
  type View as Shown,
  allergicCompanions,
  clearsOf,
  initialsOf,
  standingOf,
  stateOf,
} from './guestListRules.ts';
import { useListWords } from './GuestListSpeech.tsx';

export const LOOK = {
  selected: tokens.colorRowSelected,
  tableHead: '#FAFAFC',
  fieldBorder: tokens.colorFieldBorder,
  held: '#454B6B',
  sun: '#E3A72F',
  rose: '#D96C8A',
  sky: '#3B7DD8',
  lilac: '#8B6CD6',
  softGreen: 'rgba(30,154,100,0.16)',
  softAmber: BOARD.colorReplyMaybeFill,
} as const;

const SECONDARY = tokens.colorInkSecondary;

/** Drawn over a RowPress: seen, never pressed and never read out, since the press says it all. */
export const OVER_PRESS = {
  pointerEvents: 'none',
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** A row whose press lies under what it draws, so a fold in the row is a button beside it and not one inside it. */
export function RowPress({
  opener,
  said,
  selected,
  onPress,
  style,
  testID,
  children,
}: {
  opener: RefObject<ViewInstance | null> | undefined;
  said: string;
  selected?: boolean;
  onPress: () => void;
  style: StyleProp<ViewStyle>;
  testID: string;
  children: ReactNode;
}) {
  const [pressed, setPressed] = useState(false);

  return (
    <View style={[style, pressed && styles.pressed]}>
      <Pressable
        ref={opener}
        onPress={onPress}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={said}
        accessibilityState={selected == null ? {} : { selected }}
        testID={testID}
      />
      {children}
    </View>
  );
}

export function Avatar({
  name,
  size = 36,
  letters = Math.round(size * 0.36),
}: {
  name: string;
  size?: number;
  letters?: number;
}) {
  return (
    <View
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Words
        size={letters}
        line={1}
        weight="bold"
        ink={tokens.colorInkOnDark}
        maxFontSizeMultiplier={1}
      >
        {initialsOf(name)}
      </Words>
    </View>
  );
}

export function ReplyMark({ standing, size = 16 }: { standing: Standing; size?: number }) {
  const side = useMarkSize(size);
  const grey = BOARD.colorReplyGrey;
  const ring = { cx: 8, cy: 8, r: 7.25, strokeWidth: 1.5, fill: 'none' };

  return (
    <Svg width={side} height={side} viewBox="0 0 16 16">
      {standing === 'coming' && (
        <>
          <Circle cx={8} cy={8} r={8} fill={BOARD.colorDone} />
          <Path
            d="M4.6 8.3l2.3 2.3 4.5-4.9"
            stroke={tokens.colorInkOnDark}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </>
      )}
      {standing === 'maybe' && (
        <>
          <Circle {...ring} stroke={BOARD.colorReplyMaybe} fill={BOARD.colorReplyMaybeFill} />
          <G transform="translate(3.2 3.2) scale(0.4)">
            <Path
              d="M8.6 8.5a3.6 3.6 0 0 1 7 1.2c0 2.4-3.6 3.2-3.6 5.3M12 19.5h.01"
              stroke={BOARD.colorReplyMaybeInk}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </G>
        </>
      )}
      {standing === 'noReply' && <Circle {...ring} stroke={grey} />}
      {standing === 'notYetInvited' && <Circle {...ring} stroke={grey} strokeDasharray="2.4 2.2" />}
      {standing === 'notComing' && (
        <>
          <Circle cx={8} cy={8} r={8} fill={grey} />
          <Path
            d="M4.8 8h6.4"
            stroke={tokens.colorInkOnDark}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </>
      )}
      {standing === 'held' && (
        <>
          <Circle {...ring} stroke={LOOK.held} />
          <Path d="M8 0.75a7.25 7.25 0 0 0 0 14.5Z" fill={LOOK.held} />
        </>
      )}
    </Svg>
  );
}

export function StatusWord({ standing, size = 13 }: { standing: Standing; size?: number }) {
  const { STANDING } = useListWords();
  return (
    <View style={styles.status}>
      <ReplyMark standing={standing} size={size + 3} />
      <Words size={size} line={1.25} weight="semibold" style={styles.shrink}>
        {STANDING[standing]}
      </Words>
    </View>
  );
}

export function GroupChip({ word }: { word: string }) {
  return (
    <View style={[styles.chip, styles.chipGroup]}>
      <Words size={12} line={1.25} weight="semibold" ink={SECONDARY}>
        {titleWithInkRoom(word, Platform.OS)}
      </Words>
    </View>
  );
}

export function AllergyChip({ word, large = false }: { word: string; large?: boolean }) {
  const mark = useMarkSize(large ? 14 : 12);

  return (
    <View style={[styles.chip, styles.chipAllergy, large && styles.chipLarge]}>
      <Mark name="failed" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
      <FittedWords size={large ? 14 : 12} ink={tokens.colorInkOnDark}>
        {word}
      </FittedWords>
    </View>
  );
}

export function NeedTag({ word }: { word: string }) {
  return (
    <View style={styles.need}>
      <FittedWords size={12} ink={SECONDARY}>
        {word}
      </FittedWords>
    </View>
  );
}

export function Fold({
  guest,
  open,
  readsNeeds,
  onPress,
  testID,
}: {
  guest: Guest;
  open: boolean;
  readsNeeds: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { foldWords, foldSaid } = useListWords();
  const words = foldWords(guest, readsNeeds);
  const filled = words.includes('·');
  const ink = filled ? tokens.colorInkOnDark : tokens.colorInk;
  const mark = useMarkSize(13);
  const chevron = useMarkSize(14);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.foldTarget, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={foldSaid(guest, readsNeeds)}
      accessibilityState={{ expanded: open }}
      testID={testID}
    >
      <View style={[styles.fold, filled ? styles.foldFilled : styles.foldPlain]}>
        {filled && <Mark name="failed" size={mark} ink={ink} weight={2.4} />}
        <Words size={12} line={1.25} weight="semibold" ink={ink} figures style={styles.shrink}>
          {words}
        </Words>
        <Glyph name={open ? 'up' : 'down'} size={chevron} ink={ink} weight={2.4} />
      </View>
    </Pressable>
  );
}

export function hasFilledFold(guest: Guest, readsNeeds: boolean): boolean {
  return readsNeeds && allergicCompanions(guest) > 0;
}

/** A companion's lines: the name, what they are allergic to, and Held with the app's line while their guest has not accepted. */
export function CompanionLines({
  guest,
  companion,
  readsNeeds,
  marked,
  says,
}: {
  guest: Guest;
  companion: Companion;
  readsNeeds: boolean;
  marked: boolean;
  /** A table says the standing in its own column. */
  says: boolean;
}) {
  const { companionName, WORDS, allergyWords } = useListWords();
  const standing = standingOf(guest, companion);
  const held = standing === 'held';
  const apart = standing !== stateOf(guest);

  return (
    <View style={styles.companion}>
      <NameWords size={15} weight={marked ? 'semibold' : 'regular'}>
        {companionName(guest, companion)}
      </NameWords>
      {((says && apart) || (readsNeeds && companion.allergies.length > 0)) && (
        <View style={styles.chips}>
          {says && apart && <StatusWord standing={standing} />}
          {readsNeeds &&
            allergyWords(companion.allergies).map((allergy) => (
              <AllergyChip key={allergy} word={allergy} />
            ))}
        </View>
      )}
      {held && (
        <Words size={13} line={1.35} ink={SECONDARY}>
          {WORDS.heldLine}
        </Words>
      )}
    </View>
  );
}

const SHARE = StyleSheet.create({
  coming: { backgroundColor: BOARD.colorDone },
  maybe: {
    borderWidth: 1.5,
    borderColor: BOARD.colorReplyMaybe,
    backgroundColor: BOARD.colorReplyMaybeFill,
  },
  noReply: {
    borderWidth: 1.5,
    borderColor: BOARD.colorReplyGrey,
    backgroundColor: tokens.colorCard,
  },
  notComing: { backgroundColor: BOARD.colorReplyGrey },
});

export function Summary({
  totals,
  counts,
  size,
  barAtMost,
  expanded,
  onPress,
}: {
  totals: Totals;
  counts: Counts;
  size: number;
  barAtMost?: number;
  expanded: boolean;
  onPress: () => void;
}) {
  const { notYetWords, totalsSaid, barSaid, totalsWords } = useListWords();
  const notYet = notYetWords(totals);
  const phone = useShellLayout() === 'phone';
  const onOwnLine = useStacked() && phone;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.summary, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={
        counts.invited > 0 ? `${totalsSaid(totals)} ${barSaid(counts)}` : totalsSaid(totals)
      }
      accessibilityState={{ expanded }}
      testID="demo.guestList.summary"
    >
      <View style={styles.totals}>
        <Words size={size} weight="semibold" testID="demo.guestList.totals">
          {totalsWords(totals)}
          {notYet != null && !onOwnLine && (
            <Words size={size} ink={SECONDARY}>
              {'\u00a0·\u00a0'}
            </Words>
          )}
        </Words>
        {notYet != null && (
          <Words size={size} ink={SECONDARY} figures testID="demo.guestList.notYet">
            {notYet}
          </Words>
        )}
      </View>
      {counts.invited > 0 && (
        <View style={[styles.bar, barAtMost != null && { maxWidth: barAtMost }]}>
          {REPLIES.filter((reply) => counts[reply] > 0).map((reply) => (
            <View key={reply} style={[styles.share, { flexGrow: counts[reply] }, SHARE[reply]]} />
          ))}
        </View>
      )}
    </Pressable>
  );
}

export function SearchField({
  value,
  onChange,
  field,
  onFocused,
  fits,
}: {
  value: string;
  onChange: (typed: string) => void;
  field?: RefObject<TextInputInstance | null>;
  onFocused?: (focused: boolean) => void;
  /** In an iPad's rows at larger text: the width it needs beside the filter, and its words then grow as all others do. */
  fits?: number;
}) {
  const { WORDS } = useListWords();
  const [focused, setFocused] = useState(false);
  const turns = (on: boolean) => {
    setFocused(on);
    onFocused?.(on);
  };
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);
  const grown = useTextScale();
  const scale = fits == null ? Math.min(grown, 1.6) : grown;

  return (
    <View
      ref={box}
      {...watch}
      style={[
        styles.search,
        focused && styles.searchFocused,
        fits != null && { minWidth: fits, minHeight: 17 * scale * 1.3 + 12 },
      ]}
      accessibilityRole="search"
      testID="demo.guestList.search"
    >
      <Glyph name="search" size={20} ink={SECONDARY} weight={2.2} />
      <HintedField
        ref={field}
        value={value}
        onChangeText={onChange}
        onFocus={() => turns(true)}
        onBlur={() => turns(false)}
        hint={WORDS.find}
        size={17 * scale}
        ink={SECONDARY}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        allowFontScaling={false}
        style={[styles.searchInput, { fontSize: 17 * scale }]}
        accessibilityLabel={WORDS.find}
        testID="demo.guestList.search.field"
      />
      {value !== '' && (
        <Pressable
          onPress={() => onChange('')}
          hitSlop={8}
          style={({ pressed }) => [styles.searchClear, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={WORDS.clearSearch}
          testID="demo.guestList.search.clear"
        >
          <Glyph name="x" size={14} ink={SECONDARY} weight={2.6} />
        </Pressable>
      )}
    </View>
  );
}

export function PlusButton({
  size,
  onPress,
  focusable = true,
  testID,
}: {
  size: number;
  onPress: () => void;
  focusable?: boolean | undefined;
  testID: string;
}) {
  const { WORDS } = useListWords();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.plus,
        { width: size, height: size, borderRadius: size / 2 },
        pressed && styles.pressed,
      ]}
      accessible={focusable}
      focusable={focusable}
      accessibilityRole="button"
      accessibilityLabel={WORDS.add}
      testID={testID}
    >
      <Glyph name="plus" size={22} ink={tokens.colorInkOnDark} weight={2.6} />
    </Pressable>
  );
}

export function FilterPill({
  words,
  said,
  open,
  onPress,
  focusable = true,
  opener,
  grows = false,
  testID,
}: {
  words: string;
  said: string;
  open: boolean;
  onPress: () => void;
  focusable?: boolean | undefined;
  opener: RefObject<ViewInstance | null>;
  /** Its words take a second line before they leave the screen. */
  grows?: boolean;
  testID: string;
}) {
  const { WORDS } = useListWords();
  const chevron = useMarkSize(18);

  return (
    <Pressable
      ref={opener}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        grows && styles.pillGrown,
        open && styles.pillOpen,
        pressed && styles.pressed,
      ]}
      accessible={focusable}
      focusable={focusable}
      accessibilityRole="button"
      accessibilityLabel={`${WORDS.show}: ${said}`}
      accessibilityState={{ expanded: open }}
      testID={testID}
    >
      <FittedWords size={15}>{words.replace(' · ', '\u00A0·\u00A0')}</FittedWords>
      <Glyph name="down" size={chevron} ink={tokens.colorInk} weight={2.2} />
    </Pressable>
  );
}

const MENU_BELOW = 6;
const MENU_FADE = 40;

/** Opens with the chosen filter in sight, where the lines are too many for the room at the largest text. */
export function FilterMenu({
  at,
  opener,
  lines,
  chosen,
  align,
  onChoose,
  onClose,
}: {
  at: Anchor | null;
  opener: RefObject<ViewInstance | null>;
  lines: readonly MenuLine[];
  chosen: Choice;
  align: 'start' | 'end';
  onChoose: (choice: Choice) => void;
  onClose: () => void;
}) {
  const { CHOICE, figure } = useListWords();
  const chosenLine = useRef<ViewInstance>(null);
  const stacked = useStacked();
  const frame = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const width = menuWidth(useTextScale(), frame.width);
  const [bringTo, setBringTo] = useState<{ y: number } | null>(null);
  const [scrolled, setScrolled] = useState(0);
  const foot = frame.height - Math.max(insets.bottom, tokens.spaceLg) - MENU_FADE;
  const bring = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    const bottom = (at?.y ?? 0) + MENU_BELOW + layout.y + layout.height;
    setBringTo({ y: bottom > foot ? layout.y - MENU_FADE : 0 });
  };

  return (
    <AnchoredMenu
      at={at}
      opener={opener as RefObject<ScreenReaderTarget | null>}
      first={chosenLine as RefObject<ScreenReaderTarget | null>}
      onClose={onClose}
      width={width}
      align={align}
      below={MENU_BELOW}
      bringTo={bringTo}
      onOffset={setScrolled}
      testID="demo.guestList.menu"
    >
      {lines.map((line, index) => {
        const on = line.choice === chosen;
        const weight = on ? 'semibold' : 'regular';

        return (
          <View key={line.choice} onLayout={on ? bring : undefined}>
            <Pressable
              ref={on ? chosenLine : undefined}
              onPress={() => {
                onClose();
                onChoose(line.choice);
              }}
              style={({ pressed }) => [
                styles.menuLine,
                stacked && styles.menuLineStacked,
                pressed && styles.pressed,
              ]}
              accessibilityRole="menuitem"
              accessibilityLabel={`${CHOICE[line.choice]}, ${figure(line.count)}`}
              accessibilityState={{ selected: on }}
              testID={`demo.guestList.menu.${line.choice}`}
            >
              <View style={styles.menuTick}>
                {on && (
                  <AtFirstLine on={stacked} words={17} line={1.25} mark={18}>
                    <Glyph name="tick" size={18} ink={tokens.colorAccent} weight={2.6} />
                  </AtFirstLine>
                )}
              </View>
              <View style={[styles.menuWords, stacked && styles.menuWraps]}>
                {stacked ? (
                  <FittedWords size={17} weight={weight}>
                    {CHOICE[line.choice]}
                  </FittedWords>
                ) : (
                  <Words size={17} weight={weight} style={styles.grow}>
                    {CHOICE[line.choice]}
                  </Words>
                )}
                <Words size={17} ink={SECONDARY} figures>
                  {figure(line.count)}
                </Words>
              </View>
            </Pressable>
            {line.ruled && index < lines.length - 1 && <View style={styles.menuRule} />}
          </View>
        );
      })}
      {scrolled > 0 && <View style={[styles.menuFade, { top: scrolled }]} pointerEvents="none" />}
    </AnchoredMenu>
  );
}

export function ShownCount({ shown, guests }: { shown: number; guests: number }) {
  const { shownWords } = useListWords();
  return (
    <Words size={15} ink={SECONDARY} figures accessible testID="demo.guestList.shown">
      {shownWords(shown, guests)}
    </Words>
  );
}

export function ClearFilter({ onPress }: { onPress: () => void }) {
  const { WORDS } = useListWords();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={WORDS.clearFilter}
      testID="demo.guestList.clearFilter"
    >
      <Words size={15} weight="semibold" ink={tokens.colorAccent}>
        {WORDS.clearFilter}
      </Words>
    </Pressable>
  );
}

/** An iPad's count, with Clear filter after it. */
export function CountLine({
  view,
  guests,
  wraps = false,
  onChoice,
}: {
  view: Shown;
  guests: number;
  wraps?: boolean;
  onChoice: (choice: Choice) => void;
}) {
  return (
    <View style={[styles.countLine, wraps && styles.countWraps]}>
      <ShownCount shown={view.shown} guests={guests} />
      {clearsOf(view).filter && <ClearFilter onPress={() => onChoice('all')} />}
    </View>
  );
}

export function FilledButton({
  label,
  said = label,
  glyph,
  height = 48,
  grows = false,
  full,
  onPress,
  opener,
  testID,
}: {
  label: string;
  said?: string;
  glyph?: GlyphName;
  height?: number;
  /** Its ends stay round as its words grow. */
  grows?: boolean;
  full: boolean;
  onPress: () => void;
  opener?: RefObject<ViewInstance | null>;
  testID: string;
}) {
  const mark = useMarkSize(18);
  const words = Math.ceil(16 * 1.25 * useTextScale());
  const tall = grows ? Math.max(height, words + 20) : height;

  return (
    <Pressable
      ref={opener}
      onPress={onPress}
      style={({ pressed }) => [
        styles.filled,
        { minHeight: tall, borderRadius: tall / 2 },
        !full && styles.asWideAsWords,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={said}
      testID={testID}
    >
      {glyph != null && <Glyph name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={2.4} />}
      <FittedWords size={16} ink={tokens.colorInkOnDark}>
        {label}
      </FittedWords>
    </Pressable>
  );
}

export function ReminderButton({
  count,
  full,
  onPress,
  opener,
}: {
  count: number;
  full: boolean;
  onPress: () => void;
  opener: RefObject<ViewInstance | null>;
}) {
  const { reminderWords, reminderSaid } = useListWords();
  return (
    <FilledButton
      label={reminderWords(count)}
      said={reminderSaid(count)}
      glyph="bell"
      grows
      full={full}
      onPress={onPress}
      opener={opener}
      testID="demo.guestList.reminder"
    />
  );
}

/** The app's sentence, the settled one under it, and Make live: on a phone the button is under them. */
export function DraftCard({
  inRow,
  onMakeLive,
  opener,
}: {
  inRow: boolean;
  onMakeLive: () => void;
  opener: RefObject<ViewInstance | null>;
}) {
  const { WORDS } = useListWords();
  return (
    <View style={[styles.draft, inRow && styles.draftRow]} testID="demo.guestList.draft">
      <View style={inRow ? styles.grow : undefined}>
        <Words size={14.5} line={1.35} weight="semibold">
          {WORDS.blocked}
        </Words>
        <Words size={14.5} line={1.35} ink={SECONDARY} style={styles.draftLine}>
          {WORDS.draftLine}
        </Words>
      </View>
      <FilledButton
        label={WORDS.makeLive}
        height={44}
        full={!inRow}
        onPress={onMakeLive}
        opener={opener}
        testID="demo.guestList.makeLive"
      />
    </View>
  );
}

/** The widths the drawn sentences take. They grow with the text, so that a line holds as many words. */
const EMPTY_TITLE = 320;
const EMPTY_MEASURE = 300;
const EMPTY_ACTIONS = 360;

/** At the accessibility sizes the action stands before the sentence, so it is reached without a scroll. */
export function NoMatch({
  view,
  onTyped,
  onChoice,
  onFirst,
}: {
  view: Shown;
  onTyped: (typed: string) => void;
  onChoice: (choice: Choice) => void;
  /** Its action, as it is laid out. */
  onFirst?: (event: LayoutChangeEvent) => void;
}) {
  const { WORDS, noMatchLine } = useListWords();
  const stacked = useStacked();
  const measure = { maxWidth: EMPTY_MEASURE * Math.max(1, useTextScale()) };
  const searched = clearsOf(view).card === 'search';
  const heading = (
    <Words size={17} weight="semibold" style={styles.centred} accessibilityRole="header">
      {WORDS.noMatch}
    </Words>
  );
  const sentence = (
    <Words
      size={15}
      line={1.45}
      ink={SECONDARY}
      style={[styles.centred, !stacked && measure]}
      testID="demo.guestList.noMatch.line"
    >
      {noMatchLine(view)}
    </Words>
  );
  const action = (
    <View style={styles.noMatchAction} onLayout={onFirst} testID="demo.guestList.noMatch.first">
      <FilledButton
        label={searched ? WORDS.clearTyped : WORDS.clearFilter}
        grows
        full={false}
        onPress={() => (searched ? onTyped('') : onChoice('all'))}
        testID="demo.guestList.noMatch.clear"
      />
    </View>
  );

  return stacked ? (
    <View style={[styles.noMatch, styles.noMatchStacked]} testID="demo.guestList.noMatch">
      {heading}
      {action}
      {sentence}
    </View>
  ) : (
    <View style={styles.noMatch} testID="demo.guestList.noMatch">
      <View style={styles.noMatchDisc}>
        <Glyph name="search" size={26} ink={tokens.colorAccent} weight={2.2} />
      </View>
      <View style={styles.noMatchWords}>
        {heading}
        {sentence}
      </View>
      {action}
    </View>
  );
}

const PIECES: readonly (readonly [number, number, 'arc' | 'bar', number, number, string])[] = [
  [44, 28, 'arc', 11, -18, LOOK.sun],
  [214, 22, 'bar', 24, 24, LOOK.lilac],
  [236, 70, 'arc', 8, 200, LOOK.rose],
  [36, 104, 'bar', 20, 62, LOOK.rose],
  [20, 62, 'arc', 7, -70, LOOK.sky],
  [66, 128, 'arc', 8, 150, LOOK.lilac],
  [228, 126, 'bar', 18, -40, LOOK.sun],
];

const FACES: readonly (readonly [number, number, number, string])[] = [
  [92, 78, 24, LOOK.sun],
  [170, 80, 22, LOOK.rose],
  [130, 70, 30, tokens.colorAccent],
];

function Face({ cx, cy, r, fill }: { cx: number; cy: number; r: number; fill: string }) {
  const white = tokens.colorInkOnDark;
  const half = r / 2;

  return (
    <>
      <Circle cx={cx} cy={cy} r={r} fill={fill} stroke={white} strokeWidth={3} />
      <Circle cx={cx} cy={cy - r * 0.27} r={r * 0.29} fill={white} />
      <Path d={`M${cx - half} ${cy + r * 0.653}a${half} ${r * 0.425} 0 0 1 ${r} 0Z`} fill={white} />
    </>
  );
}

/** The boards' picture for an empty guest list: three guests arrived, and a place kept for the next. */
function GuestsPicture({ width }: { width: number }) {
  const [last, ...behind] = [...FACES].reverse();

  return (
    <Svg
      width={width}
      height={Math.round((width * 140) / 260)}
      viewBox="0 0 260 140"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Circle cx={130} cy={72} r={60} fill={tokens.colorAccentTint} />
      {PIECES.map(([x, y, kind, size, turn, fill]) =>
        kind === 'arc' ? (
          <Path
            key={`${x}.${y}`}
            d={`M${-size} ${size / 2}A${size} ${size} 0 0 1 ${size} ${size / 2}Z`}
            fill={fill}
            transform={`translate(${x} ${y}) rotate(${turn})`}
          />
        ) : (
          <Rect
            key={`${x}.${y}`}
            x={-size / 2}
            y={-4}
            width={size}
            height={8}
            rx={4}
            fill={fill}
            transform={`translate(${x} ${y}) rotate(${turn})`}
          />
        ),
      )}
      {behind.reverse().map(([cx, cy, r, fill]) => (
        <Face key={cx} cx={cx} cy={cy} r={r} fill={fill} />
      ))}
      <Circle
        cx={206}
        cy={94}
        r={15}
        fill={tokens.colorInkOnDark}
        stroke={LOOK.lilac}
        strokeWidth={2}
        strokeDasharray="4 4"
      />
      <Path
        d="M206 88v12M200 94h12"
        fill="none"
        stroke={LOOK.lilac}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      {last != null && <Face cx={last[0]} cy={last[1]} r={last[2]} fill={last[3]} />}
    </Svg>
  );
}

function Ghost({ bar, end, faded }: { bar: number; end: string; faded: boolean }) {
  return (
    <View style={[styles.ghost, faded && styles.ghostFaded]}>
      <View style={styles.ghostDisc} />
      <View style={[styles.ghostBar, { width: bar }]} />
      <View style={styles.grow} />
      <View style={[styles.ghostEnd, { backgroundColor: end }]} />
    </View>
  );
}

/** No guests yet, as Adding guests draws it. A member who cannot add is told only that nobody is here. */
export function EmptyCard({
  wide,
  compact = false,
  adds,
  contactsNote,
  onWay,
  onFirst,
}: {
  wide: boolean;
  /** Under a notice, the draft line or Open check-in on a phone, so that Add guest is above the tab bar as the page opens. */
  compact?: boolean;
  adds: boolean;
  /** What is said of From contacts on the empty list, where it is not the phone’s own picker. */
  contactsNote?: string | undefined;
  onWay: (way: 'add' | 'contacts' | 'paste') => void;
  /** Add guest as it is laid out, or the whole message for a member who cannot add. */
  onFirst?: (event: LayoutChangeEvent) => void;
}) {
  const { WORDS } = useListWords();
  const mark = useMarkSize(18);
  const small = useMarkSize(14);
  const scale = Math.max(1, useTextScale());
  const measure = { maxWidth: EMPTY_MEASURE * scale };
  const largest = useStacked();
  const stacked = largest || (!wide && scale > 1);
  const way = [styles.way, stacked ? styles.wayStacked : styles.wayBeside];

  return (
    <View style={[styles.empty, wide && styles.emptyWide]} testID="demo.guestList.empty">
      <View style={styles.emptyCard}>
        <GuestsPicture width={wide ? 195 : compact ? 97 : 166} />
        <View
          style={styles.emptyWords}
          onLayout={adds ? undefined : onFirst}
          testID="demo.guestList.empty.words"
        >
          <Words
            size={20}
            line={1.25}
            weight="bold"
            tracking={-0.01}
            style={[styles.centred, styles.emptyTitle, { maxWidth: EMPTY_TITLE * scale }]}
            accessibilityRole="header"
          >
            {WORDS.emptyTitle}
          </Words>
          {largest ? (
            <WholeLine
              size={15}
              line={1.45}
              ink={SECONDARY}
              centred
              style={[styles.emptyLine, styles.emptyLineWhole]}
            >
              {WORDS.emptyLine}
            </WholeLine>
          ) : (
            <Words
              size={15}
              line={1.45}
              ink={SECONDARY}
              style={[styles.centred, styles.emptyLine, measure]}
            >
              {WORDS.emptyLine}
            </Words>
          )}
        </View>
        {adds && (
          <View
            style={[
              styles.emptyActions,
              wide && [styles.emptyActionsWide, { width: EMPTY_ACTIONS * scale }],
            ]}
          >
            <View onLayout={onFirst} testID="demo.guestList.empty.first">
              <FilledButton
                label={WORDS.add}
                glyph="plus"
                height={52}
                full
                onPress={() => onWay('add')}
                testID="demo.guestList.empty.add"
              />
            </View>
            <View style={[styles.ways, stacked && styles.waysStacked]}>
              <Pressable
                onPress={() => onWay('contacts')}
                style={({ pressed }) => [way, styles.wayTint, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={WORDS.fromContacts}
                testID="demo.guestList.empty.contacts"
              >
                <View style={styles.wayChip}>
                  <Glyph name="users" size={mark} ink={tokens.colorAccent} weight={2.2} />
                </View>
                <FittedWords size={15} ink={tokens.colorAccent}>
                  {WORDS.fromContacts}
                </FittedWords>
              </Pressable>
              <Pressable
                onPress={() => onWay('paste')}
                style={({ pressed }) => [way, styles.wayPaste, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={WORDS.paste}
                testID="demo.guestList.empty.paste"
              >
                <Glyph name="clipboard" size={mark} ink={tokens.colorInk} weight={2.2} />
                <Words size={15} line={1.25} weight="semibold">
                  {WORDS.paste}
                </Words>
              </Pressable>
            </View>
            <View style={[styles.emptyNote, measure]} testID="demo.guestList.empty.note">
              <View style={styles.emptyNoteMark}>
                <Glyph name="lock" size={small} ink={SECONDARY} weight={2.2} />
              </View>
              <Words size={13} line={1.4} ink={SECONDARY} style={styles.shrink}>
                {contactsNote ?? WORDS.emptyNote}
              </Words>
            </View>
          </View>
        )}
      </View>
      <Words size={14} line={1.4} ink={SECONDARY} style={styles.emptyCaption}>
        {WORDS.emptyCaption}
      </Words>
      <View
        style={styles.ghosts}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Ghost bar={120} end={LOOK.softGreen} faded={false} />
        <Ghost bar={84} end={LOOK.softAmber} faded />
      </View>
    </View>
  );
}

export function RoundControl({
  label,
  size = 44,
  onPress,
  focusable = true,
  testID,
  children,
}: {
  label: string;
  size?: number;
  onPress: () => void;
  focusable?: boolean | undefined;
  testID: string;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        { width: size, height: size, borderRadius: size / 2 },
        pressed && styles.pressed,
      ]}
      accessible={focusable}
      focusable={focusable}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      {children}
    </Pressable>
  );
}

/** The way back over a guest's page on an iPad on its side, where the page has the list's room. */
export function ToGuests({ onPress }: { onPress: () => void }) {
  const { WORDS } = useListWords();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.toGuests, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={WORDS.backToGuests}
      testID="demo.guestList.back"
    >
      <Glyph name="back" size={20} ink={tokens.colorInk} weight={2.4} />
      <BarWords size={15} weight="semibold">
        {WORDS.title}
      </BarWords>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  toGuests: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingLeft: tokens.spaceMd,
    paddingRight: tokens.spaceXl,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  centred: { textAlign: 'center' },
  avatar: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    ...jewelFill('violet'),
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1, minWidth: 0 },
  chip: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    borderRadius: 11,
    flexShrink: 1,
  },
  chipGroup: { paddingHorizontal: 8, backgroundColor: tokens.colorNeutralFill },
  chipAllergy: { paddingLeft: 6, paddingRight: 8, ...jewelFill('ruby') },
  chipLarge: { minHeight: 28, paddingLeft: 9, paddingRight: 11, borderRadius: 14, gap: 5 },
  need: {
    minHeight: 22,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 11,
    backgroundColor: tokens.colorNeutralFill,
    maxWidth: '100%',
  },
  foldTarget: { justifyContent: 'center', flexShrink: 1, maxWidth: '100%' },
  fold: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    borderRadius: 14,
  },
  foldPlain: { paddingLeft: 10, paddingRight: 8, backgroundColor: tokens.colorNeutralFill },
  foldFilled: { paddingLeft: 9, paddingRight: 8, gap: 5, ...jewelFill('ruby') },
  companion: { gap: 3, paddingVertical: 9, minHeight: 44, justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  summary: { alignSelf: 'stretch', gap: 6 },
  totals: { flexDirection: 'row', flexWrap: 'wrap' },
  bar: { height: 8, flexDirection: 'row', gap: 2 },
  share: { minWidth: 8, flexBasis: 0, borderRadius: 4 },
  search: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 10,
    borderWidth: 1.5,
    borderColor: LOOK.fieldBorder,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
  },
  searchFocused: {
    borderWidth: 2,
    borderColor: tokens.colorAccent,
    paddingLeft: 13.5,
    paddingRight: 9.5,
  },
  searchInput: {
    minHeight: 44,
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.colorInk,
  },
  searchClear: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: tokens.colorNeutralFill,
  },
  plus: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    ...jewelFill('violet'),
    boxShadow: '0 4px 12px rgba(61,34,196,0.28)',
  },
  pill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingLeft: 16,
    paddingRight: 12,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    flexShrink: 1,
  },
  pillGrown: { borderRadius: 40 },
  pillOpen: { backgroundColor: tokens.colorAccentTint },
  menuLine: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  menuLineStacked: { alignItems: 'flex-start' },
  menuTick: { width: 18, alignItems: 'center' },
  menuWords: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  menuWraps: { flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 0 },
  menuRule: { height: 1, backgroundColor: tokens.colorBorder },
  menuFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: MENU_FADE,
    backgroundImage: 'linear-gradient(0deg, rgba(255,255,255,0) 0px, #FFFFFF 32px)',
  },
  countLine: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  countWraps: { flexWrap: 'wrap', columnGap: 16, rowGap: 2 },
  clear: { minHeight: 44, justifyContent: 'center' },
  filled: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 22,
    ...jewelFill('violet'),
  },
  asWideAsWords: { alignSelf: 'flex-start' },
  draft: {
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
  },
  draftRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  draftLine: { marginTop: 2 },
  noMatch: { alignItems: 'center', gap: 16, paddingVertical: 48, paddingHorizontal: 16 },
  noMatchStacked: { paddingTop: 24, paddingBottom: 16, paddingHorizontal: 0 },
  noMatchWords: { alignItems: 'center', gap: 6 },
  noMatchDisc: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 32,
    backgroundColor: tokens.colorAccentTint,
  },
  noMatchAction: { maxWidth: '100%' },
  empty: { alignSelf: 'stretch', paddingTop: 12, paddingBottom: 24 },
  emptyWide: { alignSelf: 'center', width: 600, maxWidth: '100%' },
  emptyCard: {
    alignItems: 'center',
    paddingTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  emptyWords: { alignSelf: 'stretch', alignItems: 'center' },
  emptyTitle: { marginTop: 12 },
  emptyLine: { marginTop: 6 },
  emptyLineWhole: { alignSelf: 'stretch' },
  emptyActions: { alignSelf: 'stretch', marginTop: 18, alignItems: 'stretch' },
  emptyActionsWide: { alignSelf: 'center', maxWidth: '100%' },
  ways: { flexDirection: 'row', alignItems: 'stretch', gap: 10, marginTop: 10 },
  waysStacked: { flexDirection: 'column' },
  wayBeside: { flex: 1, minWidth: 0 },
  wayStacked: { justifyContent: 'center' },
  way: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  wayTint: { gap: 10, backgroundColor: tokens.colorAccentTint },
  wayPaste: { gap: 8, justifyContent: 'center', backgroundColor: tokens.colorNeutralFill },
  wayChip: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
  },
  emptyNote: {
    flexDirection: 'row',
    alignSelf: 'center',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 14,
  },
  emptyNoteMark: { marginTop: 2 },
  emptyCaption: { marginTop: 20, paddingHorizontal: 4 },
  ghosts: { gap: 8, marginTop: 10 },
  ghost: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorControlBorder,
    borderRadius: 16,
  },
  ghostFaded: { opacity: 0.6 },
  ghostDisc: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: tokens.colorNeutralFill,
  },
  ghostBar: { height: 8, borderRadius: 4, backgroundColor: tokens.colorNeutralFill },
  ghostEnd: { width: 60, height: 24, borderRadius: 12 },
  round: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorCard,
  },
});
