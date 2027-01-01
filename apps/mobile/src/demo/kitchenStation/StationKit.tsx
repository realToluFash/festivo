import type { Ref } from 'react';
import { type StyleProp, StyleSheet, View, type ViewInstance, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { heardOnly } from '../../components/heardOnly.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { hiddenBehind } from '../layerHooks.ts';
import {
  AtFirstLine,
  Mark,
  PillWords,
  type StageGlyph,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import {
  BOARD,
  JEWELS,
  type Jewel,
  jewelFill,
  tileFill,
} from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Beside, Card, INK2, KITCHEN_BLUE, VIOLET, useLanding } from '../serviceNext/NextKit.tsx';
import { usePress } from '../serviceNext/PressZone.tsx';
import { Wording } from '../WholeLine.tsx';
import { ButtonRow } from './NamedCard.tsx';

const HEADING = '#0B5F73';
const SECTION = {
  here: { glyph: 'inbox', colour: VIOLET },
  left: { glyph: 'menu', colour: KITCHEN_BLUE },
  heading: { glyph: 'arrow', colour: HEADING },
} as const;
export const useIPad = () => useShellLayout() !== 'phone';

export function SectionHead({
  section,
  title,
  count = null,
  said = '',
}: {
  section: keyof typeof SECTION;
  title: string;
  count?: string | null;
  /** The count as it is heard. */
  said?: string;
}) {
  const { glyph, colour } = SECTION[section];
  const side = useMarkSize(28);
  const mark = useMarkSize(16);
  const size = useIPad() ? 22 : 20;
  const landing = useLanding(`section.${section}`);
  const stacked = useStacked();
  const counted = count != null && (
    <View
      style={[styles.count, tileFill(colour)]}
      {...(stacked ? hiddenBehind(true) : { ...heardOnly(), accessibilityLabel: said })}
    >
      <Words
        size={15}
        line={1.2}
        weight="bold"
        figures
        ink={tokens.colorInkOnDark}
        importantForAccessibility="no"
      >
        {count}
      </Words>
    </View>
  );

  return (
    <View style={[styles.section, stacked && styles.sectionStacked]}>
      <View style={styles.marks}>
        <View style={[styles.tile, { width: side, height: side }, tileFill(colour)]}>
          <Mark name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={2.2} />
        </View>
        {stacked && counted}
      </View>
      <Words
        ref={landing}
        size={size}
        line={1.25}
        weight="bold"
        accessible
        accessibilityRole="header"
        {...(stacked && count != null && { accessibilityLabel: `${title}, ${said}` })}
        style={!stacked && styles.grow}
      >
        {title}
      </Words>
      {!stacked && counted}
    </View>
  );
}

export function Chip({
  word,
  glyph,
  jewel,
  tall = 24,
}: {
  word: string;
  glyph: StageGlyph;
  jewel: Jewel;
  tall?: number;
}) {
  const mark = useMarkSize(13);

  return (
    <View
      style={[styles.chip, { minHeight: tall, borderRadius: tall / 2 }, jewelFill(jewel)]}
      importantForAccessibility="no-hide-descendants"
    >
      <Beside words={12} mark={mark}>
        <Mark name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={2.6} />
      </Beside>
      <PillWords
        size={12}
        line={1.3}
        weight="bold"
        ink={tokens.colorInkOnDark}
        style={styles.shrink}
      >
        {word}
      </PillWords>
    </View>
  );
}

export function StatePill({
  word,
  glyph,
  look = 'quiet',
}: {
  word: string;
  /** Without one it is a green dot. */
  glyph?: StageGlyph;
  look?: 'quiet' | 'topaz' | 'ruby';
}) {
  const mark = useMarkSize(14);
  const dot = useMarkSize(8);
  const quiet = look === 'quiet';
  const ink = quiet ? tokens.colorInk : tokens.colorInkOnDark;

  return (
    <View style={[styles.pill, quiet ? styles.pillQuiet : jewelFill(look)]}>
      <Beside words={13} line={1.25} mark={glyph == null ? dot : mark}>
        {glyph == null ? (
          <View style={[styles.dot, { width: dot, height: dot, borderRadius: dot / 2 }]} />
        ) : (
          <Mark name={glyph} size={mark} ink={ink} weight={2.4} />
        )}
      </Beside>
      <PillWords size={13} line={1.25} weight="semibold" figures ink={ink} style={styles.shrink}>
        {word}
      </PillWords>
    </View>
  );
}

/** A second thing to do, in the accent's tint. */
export function TintPress({
  label,
  says = label,
  glyph,
  tall = 44,
  wide = false,
  off = null,
  busy = false,
  most,
  lands = '',
  onPress,
  testID,
}: {
  label: string;
  says?: string;
  glyph?: StageGlyph;
  tall?: number;
  wide?: boolean;
  /** It keeps its place this faint, and does not answer. */
  off?: number | null;
  busy?: boolean;
  /** How many times their size its words grow at most, in the page's own bar. */
  most?: number;
  lands?: string;
  onPress: () => void;
  testID: string;
}) {
  const press = usePress();
  const mark = useMarkSize(tall < 44 ? 16 : 18);
  const ref = useLanding(lands);

  return (
    <Pressable
      ref={ref as Ref<ViewInstance>}
      onPress={() => press(onPress)}
      disabled={off != null}
      hitSlop={{ top: (44 - tall) / 2, bottom: (44 - tall) / 2 }}
      style={({ pressed }) => [
        styles.tint,
        { minHeight: tall, borderRadius: tall / 2, paddingHorizontal: tall < 44 ? 14 : 20 },
        wide && styles.tintWide,
        pressed && styles.pressed,
        off != null && { opacity: off },
      ]}
      accessibilityRole="button"
      accessibilityLabel={says}
      accessibilityState={{ disabled: off != null, busy }}
      testID={testID}
    >
      {glyph != null && <Mark name={glyph} size={mark} ink={tokens.colorAccent} weight={2.3} />}
      <PillWords
        size={15}
        line={1.2}
        weight="semibold"
        ink={tokens.colorAccent}
        {...(most == null ? {} : { maxFontSizeMultiplier: most })}
        style={[styles.shrink, styles.centred]}
      >
        {label}
      </PillWords>
    </Pressable>
  );
}

/** A word longer than this, in letters, takes more than its share of a switch. */
const LONG = 8;

interface Option<Key extends string> {
  key: Key;
  word: string;
  says: string;
  glyph: StageGlyph;
  ink?: string;
}

export function Switch<Key extends string>({
  options,
  chosen,
  off = false,
  onChoose,
  style,
  testID,
}: {
  options: readonly Option<Key>[];
  chosen: Key | null;
  off?: boolean;
  onChoose: (key: Key) => void;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const press = usePress();
  const stacked = useStacked();
  const many = !stacked && options.length > 2;
  const mark = useMarkSize(many ? 12 : 16);

  return (
    <View
      style={[styles.track, stacked && styles.trackStacked, off && styles.faint, style]}
      accessibilityRole="radiogroup"
      testID={testID}
    >
      {options.map(({ key, word, says: aloud, glyph, ink = tokens.colorAccent }) => {
        const on = key === chosen;

        const choice = (
          <Pressable
            key={key}
            onPress={() => press(() => onChoose(key))}
            disabled={off}
            style={({ pressed }) => [
              styles.choice,
              stacked ? styles.choiceStacked : styles.choiceShares,
              many && styles.choiceOfMany,
              many && word.length > LONG && styles.choiceWider,
              on && styles.choiceOn,
              pressed && styles.pressed,
            ]}
            accessibilityRole="radio"
            accessibilityLabel={aloud}
            accessibilityState={{ checked: on, disabled: off }}
            testID={`${testID}.${key}`}
          >
            {on && <Mark name={glyph} size={mark} ink={ink} weight={2.6} />}
            <Words
              size={15}
              line={1.2}
              weight={on ? 'bold' : 'semibold'}
              ink={on ? tokens.colorInk : INK2}
              figures
              style={[styles.shrink, styles.centred]}
            >
              {word}
            </Words>
          </Pressable>
        );

        return stacked ? (
          <ButtonRow key={key} name={key}>
            {choice}
          </ButtonRow>
        ) : (
          choice
        );
      })}
    </View>
  );
}

/** A list with nothing in it says so in its own place. */
export function EmptyLine({ glyph, words }: { glyph: StageGlyph; words: string }) {
  const side = useMarkSize(28);
  const mark = useMarkSize(15);

  return (
    <Card style={styles.empty}>
      <Beside words={15} line={1.35} mark={side}>
        <View style={[styles.emptyDisc, { width: side, height: side, borderRadius: side / 2 }]}>
          <Mark name={glyph} size={mark} ink={INK2} weight={2.4} />
        </View>
      </Beside>
      <Wording size={15} line={1.35} weight="semibold" accessible style={styles.grow}>
        {words}
      </Wording>
    </Card>
  );
}

const [GOLD, LILAC, ROSE, BLUE] = ['#E3A72F', '#8B6CD6', '#D96C8A', BOARD.colorGuests] as const;
const HALVES = [
  [11, GOLD, 44, 28, -18],
  [8, ROSE, 236, 70, 200],
  [7, BLUE, 20, 62, -70],
  [8, LILAC, 66, 128, 150],
] as const;
const ON_PLATE = [
  [11, GOLD, 124, 67, -20],
  [5, BLUE, 117, 84, 160],
] as const;
const STRIPS = [
  [24, LILAC, 214, 22, 24],
  [22, GOLD, 222, 118, -40],
  [20, ROSE, 36, 104, 62],
] as const;

type Half = readonly [r: number, fill: string, x: number, y: number, turn: number];
type Strip = readonly [wide: number, fill: string, x: number, y: number, turn: number];

const half = ([r, fill, x, y, turn]: Half) => (
  <Path
    key={x}
    d={`M${-r} ${r / 2}A${r} ${r} 0 0 1 ${r} ${r / 2}Z`}
    fill={fill}
    transform={`translate(${x} ${y}) rotate(${turn})`}
  />
);
const strip = ([wide, fill, x, y, turn]: Strip) => (
  <G key={x} transform={`translate(${x} ${y}) rotate(${turn})`}>
    <Rect x={-wide / 2} y={-4} width={wide} height={8} rx={4} fill={fill} />
  </G>
);

/** One card for the whole page, before anything has been fired. */
export function NothingFired({ title, line }: { title: string; line: string }) {
  const accent = tokens.colorAccent;

  return (
    <View style={styles.nothing} testID="station.nothing">
      <Svg
        width={166}
        height={89}
        viewBox="0 0 260 140"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Circle cx={130} cy={72} r={60} fill={tokens.colorAccentTint} />
        {HALVES.map(half)}
        {STRIPS.map(strip)}
        <Circle cx={130} cy={76} r={36} fill="rgba(90,61,240,0.16)" />
        <Circle cx={130} cy={72} r={36} fill={tokens.colorCard} />
        <Circle
          cx={130}
          cy={72}
          r={26}
          fill="none"
          stroke={BOARD.colorNextBorder}
          strokeWidth={2}
        />
        {ON_PLATE.map(half)}
        {strip([16, ROSE, 140, 80, 40])}
        {[71, 75.5, 80].map((x) => (
          <Rect key={x} x={x} y={38} width={3} height={16} rx={1.5} fill={accent} />
        ))}
        <Rect x={71} y={50} width={12} height={9} rx={4.5} fill={accent} />
        <Rect x={75} y={54} width={4} height={52} rx={2} fill={accent} />
        <Path d="M189 38c-7 5 -8 14 -8 24v6h8Z" fill={accent} />
        <Rect x={183} y={68} width={6} height={38} rx={3} fill={accent} />
      </Svg>
      <Wording size={20} line={1.25} weight="bold" centred accessible style={styles.nothingTitle}>
        {title}
      </Wording>
      <Wording size={15} line={1.45} ink={INK2} centred accessible style={styles.nothingLine}>
        {line}
      </Wording>
    </View>
  );
}

export function MarkedLine({
  glyph,
  words,
  ink = tokens.colorInk,
  weight = 'medium',
}: {
  glyph: StageGlyph;
  words: string;
  ink?: string;
  weight?: 'medium' | 'semibold';
}) {
  const mark = useMarkSize(14);

  return (
    <View style={styles.marked}>
      <AtFirstLine on words={14} line={1.4} mark={mark}>
        <Mark name={glyph} size={mark} ink={ink} weight={2.4} />
      </AtFirstLine>
      <Words size={14} line={1.4} weight={weight} ink={ink} figures accessible style={styles.grow}>
        {words}
      </Words>
    </View>
  );
}

export const PLUM = JEWELS.plum[0];

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  centred: { textAlign: 'center' },
  pressed: { opacity: 0.6 },
  faint: { opacity: 0.45 },
  section: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
  },
  sectionStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 6 },
  marks: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tile: { flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  count: {
    minWidth: 34,
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
    paddingHorizontal: 11,
    borderRadius: 14,
  },
  chip: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    paddingLeft: 7,
    paddingRight: 9,
  },
  pill: {
    maxWidth: '100%',
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingLeft: 8,
    paddingRight: 10,
    borderRadius: 13,
  },
  pillQuiet: { backgroundColor: tokens.colorNeutralFill },
  dot: { marginHorizontal: 1, backgroundColor: BOARD.colorDone },
  tint: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 6,
    backgroundColor: tokens.colorAccentTint,
  },
  tintWide: { alignSelf: 'stretch' },
  track: {
    flexDirection: 'row',
    gap: 2,
    padding: 2,
    borderRadius: 14,
    backgroundColor: tokens.colorNeutralFill,
  },
  trackStacked: { flexDirection: 'column' },
  choice: {
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 12,
  },
  choiceShares: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  choiceOfMany: { gap: 3, paddingHorizontal: 2 },
  choiceWider: { flexGrow: 1.25 },
  choiceStacked: { paddingHorizontal: 12 },
  choiceOn: { backgroundColor: tokens.colorCard, boxShadow: '0 1px 3px rgba(13,13,18,0.14)' },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingBottom: 14,
  },
  emptyDisc: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorNeutralFill,
  },
  nothing: {
    alignItems: 'center',
    paddingTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  nothingTitle: { marginTop: 12, maxWidth: 311 },
  nothingLine: { marginTop: 6, maxWidth: 300 },
  marked: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
});
