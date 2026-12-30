import { type ReactNode, type Ref, useState } from 'react';
import {
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import type { WeightName } from '../../theme/fonts.ts';
import { tokens } from '../../theme/tokens.ts';
import { jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { Hairline, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';

export const RAISED = '0 1px 2px rgba(13,13,18,0.05)';

/** The widest of some words as they are drawn, or null until they are measured; `measure` is laid out unseen beside them. */
export function useWidest(
  words: readonly string[],
  size: number,
  weight: WeightName,
): { widest: number | null; measure: ReactNode } {
  const { fontScale } = useWindowDimensions();
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  const keyOf = (word: string) => `${fontScale}|${size}|${word}`;
  const known = words.map((word) => widths[keyOf(word)]).filter((width) => width != null);

  return {
    widest: known.length < words.length ? null : Math.ceil(Math.max(0, ...known)),
    measure: (
      <MeasuredWords
        key={`${fontScale}|${size}|${weight}`}
        words={words}
        size={size}
        weight={weight}
        onWidth={(word, width) =>
          setWidths((was) => (was[keyOf(word)] === width ? was : { ...was, [keyOf(word)]: width }))
        }
      />
    ),
  };
}

/** An action in words alone, 44 points tall. */
export function TextAction({
  label,
  says = label,
  size = 15,
  onPress,
  ref,
  testID,
}: {
  label: string;
  says?: string;
  size?: number;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={says}
      testID={testID}
    >
      <Wording size={size} line={1.25} weight="semibold" ink={tokens.colorAccent} figures>
        {label}
      </Wording>
    </Pressable>
  );
}

export function FilledPill({
  label,
  glyph,
  onPress,
  ref,
  testID,
}: {
  label: string;
  glyph?: GlyphName;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const mark = useMarkSize(17);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.filled, jewelled('violet', 18), pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      {glyph != null && <Glyph name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={2.6} />}
      <Words
        size={15}
        line={1.2}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        style={styles.shrink}
      >
        {label}
      </Words>
    </Pressable>
  );
}

/** White, over an event's own colours. */
export function WhitePill({
  label,
  says = label,
  tall = false,
  glyph,
  onPress,
  ref,
  testID,
}: {
  label: string;
  says?: string;
  tall?: boolean;
  glyph?: GlyphName;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const mark = useMarkSize(18);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.white, tall && styles.whiteTall, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={says}
      testID={testID}
    >
      {glyph != null && <Glyph name={glyph} size={mark} ink={tokens.colorInk} weight={2.6} />}
      <Words size={tall ? 16 : 15} line={1.2} weight="semibold" style={styles.shrink}>
        {label}
      </Words>
    </Pressable>
  );
}

export function WhiteCard({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View style={[styles.card, style]} testID={testID}>
      {children}
    </View>
  );
}

export function RowsCard<T extends { id: string }>({
  items,
  children,
  testID,
}: {
  items: readonly T[];
  children: (item: T) => ReactNode;
  testID?: string;
}) {
  return (
    <WhiteCard style={styles.rows} {...(testID != null && { testID })}>
      {items.map((item, index) => (
        <View key={item.id}>
          {index > 0 && <Hairline />}
          {children(item)}
        </View>
      ))}
    </WhiteCard>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  action: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  filled: {
    minHeight: tokens.sizeHit,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: 18,
    borderRadius: 22,
  },
  white: {
    minHeight: tokens.sizeHit,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  whiteTall: { minHeight: tokens.sizeHitPhonePrimary, paddingHorizontal: 22, borderRadius: 24 },
  card: { borderRadius: 20, backgroundColor: tokens.colorCard, boxShadow: RAISED },
  rows: { paddingVertical: tokens.spaceHair, paddingHorizontal: tokens.spaceXl },
});
