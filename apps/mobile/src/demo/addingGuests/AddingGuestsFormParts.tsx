import type { ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { useSendingWords } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import {
  Mark,
  PillWords,
  type StageGlyph,
  Tile,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { Card, QUIET } from './AddingGuestsParts.tsx';

export function FormCard({
  glyph,
  title,
  children,
}: {
  glyph: StageGlyph;
  title: string;
  children: ReactNode;
}) {
  const phone = useShellLayout() === 'phone';

  return (
    <PlainCard>
      <FormHeading glyph={glyph} title={title} />
      <View style={[styles.fields, !phone && styles.fieldsPad]}>{children}</View>
    </PlainCard>
  );
}

/** `rows` for a card whose last line has room of its own under it. */
export function PlainCard({ rows = false, children }: { rows?: boolean; children: ReactNode }) {
  return <Card style={[styles.card, rows && styles.cardOfRows]}>{children}</Card>;
}

export function FormHeading({
  glyph,
  title,
  end,
}: {
  glyph: StageGlyph;
  title: string;
  end?: ReactNode;
}) {
  const stacked = useStacked();

  return (
    <View style={[styles.heading, stacked && styles.wraps]}>
      <Tile glyph={glyph} colour={BOARD.colorGuests} />
      <View style={[styles.headingWords, styles.wraps]}>
        <Words
          size={17}
          weight="bold"
          accessible
          accessibilityRole="header"
          style={styles.headingTitle}
        >
          {title}
        </Words>
        {end}
      </View>
    </View>
  );
}

/** The bar's Add and Done: 36 to look at, and 44 each way to touch. */
export function BarVerb({
  label,
  busyLabel,
  off = false,
  onPress,
  testID,
}: {
  label: string;
  /** While its save is on its way. */
  busyLabel?: string | undefined;
  off?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const busy = busyLabel != null;
  const waits = off || busy;
  const words = busyLabel ?? label;
  useSendingWords(busyLabel);

  return (
    <Pressable
      onPress={onPress}
      disabled={waits}
      style={({ pressed }) => [styles.verbArea, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={words}
      accessibilityState={{ disabled: waits, busy }}
      testID={testID}
    >
      <View style={[styles.verb, waits ? styles.verbOff : jewelled('violet', 14)]}>
        <PillWords
          size={15}
          line={1.2}
          weight="semibold"
          ink={waits ? tokens.colorInkSecondary : tokens.colorInkOnDark}
        >
          {words}
        </PillWords>
      </View>
    </Pressable>
  );
}

export function Choice({
  label,
  shown,
  chosen,
  onPress,
  ref,
  testID,
}: {
  label: string;
  shown: string;
  chosen: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const chevron = useMarkSize(18);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${shown}`}
      testID={testID}
    >
      <Words
        size={17}
        line={1.2}
        ink={chosen ? tokens.colorInk : tokens.colorInkSecondary}
        style={styles.grow}
      >
        {shown}
      </Words>
      <Mark name="down" size={chevron} ink={tokens.colorInkSecondary} weight={2.2} />
    </Pressable>
  );
}

export function Chip({
  words,
  on,
  allergy,
  onPress,
  testID,
}: {
  words: string;
  on: boolean;
  allergy: boolean;
  onPress: () => void;
  testID: string;
}) {
  const mark = useMarkSize(16);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        on && [styles.chipOn, jewelFill(allergy ? 'ruby' : 'violet')],
        pressed && styles.pressed,
      ]}
      accessibilityRole="checkbox"
      accessibilityLabel={words}
      accessibilityState={{ checked: on }}
      testID={testID}
    >
      {on && <KitMark name="tick" size={mark} ink={tokens.colorInkOnDark} weight={2.8} />}
      <PillWords
        size={15}
        line={1.2}
        weight={on ? 'semibold' : 'regular'}
        ink={on ? tokens.colorInkOnDark : tokens.colorInk}
        style={styles.chipWords}
      >
        {words}
      </PillWords>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  card: { paddingTop: 13, paddingHorizontal: 15, paddingBottom: 17 },
  cardOfRows: { paddingBottom: 5 },
  heading: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 4,
    paddingLeft: 3,
  },
  wraps: { flexWrap: 'wrap' },
  headingWords: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 10,
  },
  headingTitle: { flexGrow: 1, flexShrink: 1 },
  fields: { gap: 20, paddingTop: 15 },
  fieldsPad: { gap: 18 },
  verbArea: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  verb: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 18,
  },
  verbOff: { backgroundColor: tokens.colorNeutralFill },
  choice: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 13,
    paddingRight: 11,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
  },
  chip: {
    minHeight: 36,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: QUIET,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
  },
  chipOn: { paddingHorizontal: 12, paddingVertical: 7, borderWidth: 0 },
  chipWords: { flexShrink: 1 },
});
