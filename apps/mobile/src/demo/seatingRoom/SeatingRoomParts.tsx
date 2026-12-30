import { type ReactNode, type Ref, type RefObject, useEffect, useRef, useState } from 'react';
import {
  Platform,
  type LayoutChangeEvent,
  StyleSheet,
  Switch,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { type SeatIconName, SeatIcon } from '../../components/seating/SeatingMarks.tsx';
import { SETTLED_MS } from '../../kit/keyboard.ts';
import { tokens } from '../../theme/tokens.ts';
import { type KitGlyph, KitMark, LOOK, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { HintedField } from '../HintedField.tsx';
import {
  AtFirstLine,
  Mark,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, tileFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable, useWholeRow } from '../pressedRow.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';

export const INK2 = tokens.colorInkSecondary;
export const SELECTED = '#F7F5FE';
export const MARKED = {
  backgroundColor: SELECTED,
  boxShadow: `inset 3px 0 0 ${tokens.colorAccent}`,
} as const;

const PILL_INK = {
  filled: tokens.colorInkOnDark,
  ink: tokens.colorInkOnDark,
  outline: tokens.colorInk,
  tint: tokens.colorAccent,
} as const;

export function Pill({
  label,
  said = label,
  kind = 'outline',
  size = 14,
  grows = false,
  ranged = false,
  glyph,
  off = false,
  onPress,
  ref,
  testID,
}: {
  label: string;
  said?: string;
  kind?: Exclude<keyof typeof PILL_INK, 'ink'>;
  size?: number;
  /** Takes what its row leaves. */
  grows?: boolean;
  /** Its words start one line under another, where they take more than one. */
  ranged?: boolean;
  glyph?: KitGlyph | Extract<SeatIconName, 'fit'>;
  off?: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  const mark = useMarkSize(18);
  const ink = off ? tokens.colorInkTertiary : PILL_INK[kind];

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.pill,
        grows && styles.pillGrows,
        ranged && styles.pillRanged,
        off
          ? styles.pillOff
          : kind === 'filled'
            ? jewelled('violet', 10)
            : kind === 'tint'
              ? styles.pillTint
              : styles.pillOutline,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={said}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      {glyph === 'fit' ? (
        <SeatIcon name={glyph} size={mark} ink={ink} />
      ) : (
        glyph != null && <KitMark name={glyph} size={mark} ink={ink} weight={2.4} />
      )}
      <PillWords
        size={size}
        line={1.25}
        weight="semibold"
        ink={ink}
        style={ranged ? styles.shrink : styles.pillWords}
      >
        {label}
      </PillWords>
    </Pressable>
  );
}

export function WideAction({
  label,
  glyph,
  kind = 'filled',
  hugs = false,
  busy = false,
  most,
  onPress,
  onLayout,
  ref,
  testID,
}: {
  label: string;
  glyph?: KitGlyph;
  kind?: 'filled' | 'ink' | 'tint';
  hugs?: boolean;
  busy?: boolean;
  /** How many times its size the label may grow. */
  most?: number;
  onPress: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  const mark = useMarkSize(18);
  const ink = PILL_INK[kind];

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      onLayout={onLayout}
      disabled={busy}
      style={({ pressed }) => [
        styles.wide,
        hugs && styles.wideHugs,
        kind === 'tint' ? styles.pillTint : jewelled(kind === 'ink' ? 'slate' : 'violet', 18),
        (pressed || busy) && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy, busy }}
      testID={testID}
    >
      {glyph != null && <KitMark name={glyph} size={mark} ink={ink} weight={2.4} />}
      <PillWords
        size={16}
        line={1.25}
        weight="semibold"
        ink={ink}
        maxFontSizeMultiplier={most}
        style={styles.pillWords}
      >
        {label}
      </PillWords>
    </Pressable>
  );
}

/** A sheet's own verb, drawn 36 high with a 44 touch area. */
export function VerbPill({
  label,
  said,
  off,
  busy,
  onPress,
  testID,
}: {
  label: string;
  said: string;
  off: boolean;
  busy: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={off || busy}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [
        styles.verb,
        off ? styles.pillOff : jewelled('violet', 12),
        (pressed || busy) && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={said}
      accessibilityState={{ disabled: off || busy, busy }}
      testID={testID}
    >
      <PillWords
        size={15}
        line={1.25}
        weight="semibold"
        ink={off ? tokens.colorInkTertiary : tokens.colorInkOnDark}
      >
        {label}
      </PillWords>
    </Pressable>
  );
}

/** Part of a white card that runs over several rows of the list, so a plan of 1,000 guests draws only the rows in sight. */
export function Slice({
  first = false,
  last = false,
  marked = false,
  children,
  ref,
  testID,
}: {
  first?: boolean;
  last?: boolean;
  marked?: boolean;
  children: ReactNode;
  ref?: Ref<ViewInstance> | undefined;
  testID?: string;
}) {
  return (
    <View
      ref={useWholeRow(ref)}
      collapsable={false}
      style={[styles.slice, first && styles.sliceFirst, last && styles.sliceLast]}
      testID={testID}
    >
      {marked ? <View style={MARKED}>{children}</View> : children}
    </View>
  );
}

export function Rule({ inset = 0, end = 0 }: { inset?: number; end?: number }) {
  return <View style={[styles.rule, { marginLeft: inset, marginRight: end }]} />;
}

export function InfoLine({ words, testID }: { words: string; testID: string }) {
  const mark = useMarkSize(15);

  return (
    <View style={styles.info} testID={testID}>
      <AtFirstLine on words={13} line={1.4} mark={mark}>
        <Mark name="info" size={mark} ink={INK2} weight={2.2} />
      </AtFirstLine>
      <Words size={13} line={1.4} ink={INK2} figures accessible style={styles.shrink}>
        {words}
      </Words>
    </View>
  );
}

/** In a sheet, whose own fields and choices stay where they were while the connection is gone. */
export function OfflineLine() {
  const { t } = useSpeech();
  const mark = useMarkSize(16);
  const words = t('seating.changesNeedConnection');
  useReadOut(words);

  return (
    <View
      style={[styles.offline, jewelled('topaz', 12)]}
      accessible
      accessibilityLabel={words}
      testID="demo.seatingRoom.sheetOffline"
    >
      <AtFirstLine on words={14} line={1.35} mark={mark}>
        <Mark name="wifiOff" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
      </AtFirstLine>
      <Words
        size={14}
        line={1.35}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        style={styles.shrink}
      >
        {words}
      </Words>
    </View>
  );
}

export function TickDisc({ size = 22 }: { size?: number }) {
  const side = useMarkSize(size);

  return (
    <View
      style={[styles.disc, { width: side, height: side, borderRadius: side / 2 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Glyph name="tick" size={Math.round(side * 0.6)} ink={tokens.colorInkOnDark} weight={3.2} />
    </View>
  );
}

export function SectionDot({ ink }: { ink: string }) {
  return <View style={[styles.dot, { backgroundColor: ink }]} />;
}

export function SwitchLine({
  label,
  size = 14,
  on,
  off = false,
  aside = false,
  words,
  onChange,
  testID,
}: {
  label: string;
  words?: ReactNode;
  size?: number;
  on: boolean;
  off?: boolean;
  aside?: boolean;
  onChange: (on: boolean) => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={() => onChange(!on)}
      disabled={off}
      style={({ pressed }) => [
        styles.switchLine,
        aside && styles.switchAside,
        (pressed || off) && styles.pressed,
      ]}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on, disabled: off }}
      testID={testID}
    >
      {words ?? (
        <Words size={size} line={1.35} style={aside ? styles.shrink : styles.grow}>
          {label}
        </Words>
      )}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {/* Android's keyboard stops on a switch that is on offer, though its row is the one that is pressed. */}
        <Switch
          value={on}
          {...(Platform.OS === 'android' ? { thumbColor: tokens.colorCard, disabled: true } : {})}
          trackColor={{ true: tokens.colorAccent, false: tokens.colorBorder }}
        />
      </View>
    </Pressable>
  );
}

const SEARCH_MOST = 1.8;

export function SearchField({
  value,
  opens = false,
  fieldRef,
  onChange,
  onFocus,
}: {
  value: string;
  /** With the keyboard up. */
  opens?: boolean;
  fieldRef?: RefObject<TextInputInstance | null>;
  onChange: (typed: string) => void;
  onFocus: () => void;
}) {
  const { t } = useSpeech();
  const [focused, setFocused] = useState(false);
  const box = useRef<ViewInstance>(null);
  const own = useRef<TextInputInstance>(null);
  const field = fieldRef ?? own;
  const watch = useFocusedFieldWatch(box);
  const size = 16 * Math.min(useTextScale(), SEARCH_MOST);
  const lit = focused || value !== '';

  useEffect(() => {
    if (!opens) return undefined;
    const wait = setTimeout(() => field.current?.focus(), SETTLED_MS);

    return () => clearTimeout(wait);
  }, [field, opens]);

  return (
    <View
      ref={box}
      {...watch}
      style={[styles.search, lit && styles.searchLit]}
      accessibilityRole="search"
    >
      <Glyph name="search" size={18} ink={INK2} weight={2.2} />
      <HintedField
        ref={field}
        value={value}
        onChangeText={onChange}
        onFocus={() => {
          setFocused(true);
          onFocus();
        }}
        onBlur={() => setFocused(false)}
        hint={t('seating.searchByName')}
        size={size}
        ink={INK2}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        allowFontScaling={false}
        style={[styles.searchInput, { fontSize: size }]}
        accessibilityLabel={t('seating.searchByName')}
        testID="demo.seatingRoom.search"
      />
      {value !== '' && (
        <Pressable
          onPress={() => onChange('')}
          style={({ pressed }) => [styles.searchClear, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('eventMessages.clearSearch')}
          testID="demo.seatingRoom.search.clear"
        >
          <Glyph name="x" size={16} ink={INK2} weight={2.4} />
        </Pressable>
      )}
    </View>
  );
}

const LETTER_WIDE = 7.2;
const PAGE_SIDES = 32;
const SEGMENT_SIDES = [14, 8, 4] as const;

/** In letters, the longest stretch of `words` with nowhere to turn a line. */
export function longestOf(words: string): number {
  return Math.max(...words.split(/[ -]/u).map((word) => word.length));
}

/** Side by side while each one's longest word fits whole, then one under another. */
function useSegments(items: readonly (readonly [string, string])[]) {
  const scale = useTextScale();
  const stacked = useStacked();
  const { width } = useWindowDimensions();
  const letters = items.reduce((sum, [, words]) => sum + longestOf(words), 0);
  const room = width - PAGE_SIDES - 8 - 2 * (items.length - 1);
  const side = SEGMENT_SIDES.find(
    (one) => letters * LETTER_WIDE * scale + 2 * one * items.length <= room,
  );

  return {
    stacked: stacked || side == null,
    fits: (words: string) => ({
      minWidth: longestOf(words) * LETTER_WIDE * scale + 2 * (side ?? 0),
      paddingHorizontal: side ?? SEGMENT_SIDES[0],
    }),
  };
}

export function Segments<Key extends string>({
  items,
  chosen,
  onChoose,
  testID,
}: {
  items: readonly (readonly [key: Key, words: string])[];
  chosen: Key;
  onChoose: (key: Key) => void;
  testID: string;
}) {
  const { stacked, fits } = useSegments(items);

  return (
    <View
      style={[styles.segments, stacked && styles.segmentsStacked]}
      accessibilityRole="tablist"
      testID={testID}
    >
      {items.map(([key, words]) => {
        const on = key === chosen;

        return (
          <Pressable
            key={key}
            onPress={() => onChoose(key)}
            style={[
              styles.segment,
              stacked ? styles.segmentStacked : fits(words),
              on && styles.segmentOn,
            ]}
            accessibilityRole="tab"
            accessibilityLabel={words}
            accessibilityState={{ selected: on }}
            testID={`${testID}.${key}`}
          >
            <PillWords
              size={14}
              line={1.25}
              weight="semibold"
              ink={on ? tokens.colorInk : INK2}
              figures
              style={styles.centred}
            >
              {words}
            </PillWords>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The card's own mark and name, in the colour the event's page gives the venue. */
export function RoomHeading({ words, icon = 'fit' }: { words: string; icon?: 'fit' | 'cards' }) {
  const side = useMarkSize(28);
  const mark = useMarkSize(15);

  return (
    <View style={styles.heading}>
      <View style={[styles.headingTile, { width: side, height: side }, tileFill(BOARD.colorAbout)]}>
        {icon === 'fit' ? (
          <KitMark name="fit" size={mark} ink={tokens.colorInkOnDark} weight={2.1} />
        ) : (
          <SeatIcon name={icon} size={mark} ink={tokens.colorInkOnDark} />
        )}
      </View>
      <Words size={17} weight="bold" accessible accessibilityRole="header" style={styles.grow}>
        {words}
      </Words>
    </View>
  );
}

export const shared = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  centred: { textAlign: 'center' },
  card: {
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: LOOK.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
});

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  centred: { textAlign: 'center' },
  pill: {
    minHeight: 44,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 22,
  },
  pillGrows: { flexGrow: 1, flexShrink: 1 },
  pillRanged: { paddingLeft: 14 },
  pillOutline: {
    borderWidth: 1,
    borderColor: BOARD.colorLine,
    backgroundColor: tokens.colorCard,
  },
  pillTint: { backgroundColor: tokens.colorAccentTint },
  pillOff: { backgroundColor: tokens.colorNeutralFill },
  pillWords: { flexShrink: 1, textAlign: 'center' },
  wide: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 26,
  },
  wideHugs: { minHeight: 48, maxWidth: '100%', borderRadius: 24 },
  verb: {
    minHeight: 36,
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 18,
  },
  slice: {
    overflow: 'hidden',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: LOOK.hair,
    backgroundColor: tokens.colorCard,
  },
  sliceFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: LOOK.radiusCard,
    borderTopRightRadius: LOOK.radiusCard,
  },
  sliceLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: LOOK.radiusCard,
    borderBottomRightRadius: LOOK.radiusCard,
  },
  rule: { height: 1, backgroundColor: LOOK.hair },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  offline: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
  disc: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccent,
  },
  dot: { width: 12, height: 12, borderRadius: 4 },
  switchLine: {
    minHeight: 52,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
  },
  switchAside: { minHeight: 44, flexShrink: 1, gap: 10, paddingVertical: 0, paddingHorizontal: 0 },
  search: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 13,
    paddingRight: 5,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 12,
    backgroundColor: tokens.colorCard,
  },
  searchLit: {
    paddingLeft: 12,
    paddingRight: 4,
    borderWidth: 2,
    borderColor: tokens.colorAccent,
  },
  searchInput: {
    minHeight: 40,
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.colorInk,
  },
  searchClear: {
    width: 44,
    height: 44,
    marginVertical: -2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segments: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    gap: 2,
    padding: 4,
    borderRadius: 26,
    backgroundColor: tokens.colorNeutralFill,
  },
  segmentsStacked: { alignSelf: 'stretch', flexDirection: 'column' },
  segment: {
    minHeight: 44,
    flexShrink: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 22,
  },
  segmentStacked: { flexShrink: 0, paddingHorizontal: 14 },
  segmentOn: { backgroundColor: tokens.colorCard, boxShadow: BOARD.shadowChosen },
  heading: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headingTile: { alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
});
