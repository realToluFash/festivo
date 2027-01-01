import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { Initials } from '../../components/Initials.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  AtFirstLine,
  Mark,
  type StageGlyph,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, JEWELS, tileFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Beside, INK2, KITCHEN_BLUE, StageDisc, VIOLET } from '../serviceNext/NextKit.tsx';
import { usePress } from '../serviceNext/PressZone.tsx';
import type { CountKey } from '../../kit/runOutWords.ts';

export const TOPAZ = JEWELS.topaz[0];
export const RUBY = JEWELS.ruby[0];
export const GREEN = BOARD.colorReady;
/** Red words in running text, where the fill's red is too dark beside them. */
export const SAID_RED = '#A3241A';

export const COUNTS: Readonly<
  Record<CountKey, { glyph: StageGlyph; colour: string; strip: string }>
> = {
  choice: { glyph: 'missed', colour: TOPAZ, strip: '#C2500C' },
  onTray: { glyph: 'inbox', colour: KITCHEN_BLUE, strip: '#2A62E8' },
  kitchen: { glyph: 'flame', colour: KITCHEN_BLUE, strip: '#2A62E8' },
  toServe: { glyph: 'arrowUp', colour: VIOLET, strip: '#5A3DF0' },
  served: { glyph: 'tick', colour: GREEN, strip: '#0A7F5E' },
};

/** A line of its own with its mark at the first line. */
export function MarkLine({
  glyph,
  ink,
  children,
}: {
  glyph: StageGlyph;
  ink: string;
  children: string;
}) {
  const mark = useMarkSize(14);

  return (
    <View style={styles.markLine}>
      <AtFirstLine on words={14} line={1.35} mark={mark}>
        <Mark name={glyph} size={mark} ink={ink} weight={2.6} />
      </AtFirstLine>
      <Words size={14} line={1.35} weight="semibold" ink={ink} figures style={styles.grow}>
        {children}
      </Words>
    </View>
  );
}

export function CountPill({ count, colour = TOPAZ }: { count: number; colour?: string }) {
  return (
    <View style={[styles.count, tileFill(colour)]} importantForAccessibility="no-hide-descendants">
      <Words size={13} line={1.2} weight="bold" ink={tokens.colorInkOnDark} figures>
        {String(count)}
      </Words>
    </View>
  );
}

export function PersonDisc({
  name,
  size = 28,
  words,
  inset = 0,
}: {
  name: string;
  size?: number;
  words: number;
  inset?: number;
}) {
  const side = useMarkSize(size);

  return (
    <Beside words={words} mark={side} inset={inset}>
      <View
        style={[styles.person, { width: side, height: side, borderRadius: side / 2 }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Initials name={name} size={size > 30 ? 13 : 12} weight="bold" />
      </View>
    </Beside>
  );
}

/** A mark as wide as the discs beside it, with its words at its own first line. */
export function DiscRow({
  disc,
  gap = 10,
  style,
  children,
}: {
  disc: ReactNode;
  gap?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <View style={[styles.discRow, { gap }, style]}>
      {disc}
      <View style={styles.grow}>{children}</View>
    </View>
  );
}

export const CountDisc = ({ of, words }: { of: CountKey; words?: number }) => (
  <StageDisc glyph={COUNTS[of].glyph} colour={COUNTS[of].colour} words={words} />
);

/** How many there are of each, as shares of one bar. */
export function Meter({ parts }: { parts: readonly { key: CountKey; count: number }[] }) {
  return (
    <View
      style={styles.meter}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="lead.meter"
    >
      {parts
        .filter(({ count }) => count > 0)
        .map(({ key, count }) => (
          <View
            key={key}
            style={[
              styles.share,
              { flexGrow: count, flexShrink: count },
              key === 'kitchen' ? styles.hatched : { backgroundColor: COUNTS[key].strip },
            ]}
          />
        ))}
    </View>
  );
}

/** One of several to choose, or a table to tick. */
export function OptionRow({
  kind = 'radio',
  name,
  line,
  on,
  off = false,
  locked = false,
  still = false,
  onPress,
  testID,
}: {
  kind?: 'radio' | 'tick';
  name: string;
  line?: string;
  on: boolean;
  off?: boolean;
  /** Its line has a lock: it was settled before. */
  locked?: boolean;
  /** As it is, and not to be changed while an answer is awaited. */
  still?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const press = usePress();
  const side = useMarkSize(22);
  const tick = useMarkSize(14);
  const dot = useMarkSize(10);
  const lock = useMarkSize(13);
  const round = kind === 'radio';
  const box = { width: side, height: side, borderRadius: round ? side / 2 : 7 };

  return (
    <Pressable
      onPress={() => press(onPress)}
      disabled={off || still}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
      accessibilityRole={round ? 'radio' : 'checkbox'}
      accessibilityLabel={line == null ? name : `${name}. ${line}`}
      accessibilityState={{ checked: on, disabled: off || still }}
      testID={testID}
    >
      <AtFirstLine on words={17} line={1.3} mark={side}>
        <View
          style={[
            styles.box,
            box,
            on && (round ? styles.boxOn : styles.boxTicked),
            off && (on ? styles.boxDone : styles.boxOff),
          ]}
        >
          {on &&
            (round ? (
              <View style={[styles.dot, { width: dot, height: dot, borderRadius: dot / 2 }]} />
            ) : (
              <Mark name="tick" size={tick} ink={off ? INK2 : tokens.colorInkOnDark} weight={3.2} />
            ))}
        </View>
      </AtFirstLine>
      <View style={styles.optionWords}>
        <Words
          size={17}
          line={1.3}
          weight={on && !off ? 'semibold' : 'regular'}
          ink={off ? INK2 : tokens.colorInk}
        >
          {name}
        </Words>
        {line != null && (
          <View style={styles.optionLine}>
            {locked && (
              <Beside words={13} line={1.35} mark={lock}>
                <Mark name="lock" size={lock} ink={INK2} weight={2.2} />
              </Beside>
            )}
            <Words size={13} line={1.35} ink={INK2} figures style={styles.shrink}>
              {line}
            </Words>
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  markLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  count: {
    minWidth: 26,
    minHeight: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 13,
  },
  person: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorNeutralFill,
  },
  discRow: { flexDirection: 'row', alignItems: 'flex-start' },
  meter: { flexDirection: 'row', gap: 2, marginTop: 2, marginBottom: 8 },
  share: { flexBasis: 0, minWidth: 6, height: 10, borderRadius: 5 },
  hatched: {
    backgroundColor: '#A9C0F6',
    backgroundImage:
      'repeating-linear-gradient(135deg, #2A62E8 0px, #2A62E8 2px, rgba(42,98,232,0.3) 2px, rgba(42,98,232,0.3) 4.5px)',
  },
  option: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 10,
  },
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
  },
  boxOn: { borderColor: tokens.colorAccent },
  boxTicked: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccent },
  boxDone: { borderColor: BOARD.colorLine, backgroundColor: BOARD.colorLine },
  boxOff: { backgroundColor: tokens.colorNeutralFill },
  dot: { backgroundColor: tokens.colorAccent },
  optionWords: { flex: 1, minWidth: 0, gap: 1 },
  optionLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});

export { useStacked };
