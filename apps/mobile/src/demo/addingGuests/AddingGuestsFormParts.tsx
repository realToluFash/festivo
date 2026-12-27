import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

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
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Card, QUIET } from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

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

export function PlainCard({ children }: { children: ReactNode }) {
  return <Card style={styles.card}>{children}</Card>;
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
  return (
    <View style={styles.heading}>
      <Tile glyph={glyph} colour={BOARD.colorGuests} />
      <Words
        size={17}
        weight="bold"
        accessible
        accessibilityRole="header"
        style={styles.headingWords}
      >
        {title}
      </Words>
      {end}
    </View>
  );
}

export function AddVerb({ onPress }: { onPress: () => void }) {
  const { t } = useSpeech();

  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.verb, jewelled('violet', 14), pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('account.add')}
      testID="demo.addingGuests.form.add"
    >
      <PillWords size={16} line={1.2} weight="semibold" ink={tokens.colorInkOnDark}>
        {t('account.add')}
      </PillWords>
    </Pressable>
  );
}

export function Choice({
  label,
  shown,
  onPress,
  testID,
}: {
  label: string;
  shown: string;
  onPress: () => void;
  testID: string;
}) {
  const chevron = useMarkSize(18);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${shown}`}
      testID={testID}
    >
      <Words size={17} line={1.2} ink={tokens.colorInkSecondary} style={styles.grow}>
        {shown}
      </Words>
      <Mark name="down" size={chevron} ink={tokens.colorInkSecondary} weight={2.2} />
    </Pressable>
  );
}

export function Chip({
  words,
  on,
  onPress,
  testID,
}: {
  words: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  const mark = useMarkSize(15);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityLabel={words}
      accessibilityState={{ checked: on }}
      testID={testID}
    >
      {on && <KitMark name="tick" size={mark} ink={tokens.colorAccent} weight={2.8} />}
      <PillWords
        size={15}
        line={1.2}
        weight={on ? 'semibold' : 'regular'}
        ink={on ? tokens.colorAccent : tokens.colorInk}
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
  heading: {
    minHeight: 28,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 4,
    paddingLeft: 3,
  },
  headingWords: { flexGrow: 1, flexShrink: 1 },
  fields: { gap: 20, paddingTop: 15 },
  fieldsPad: { gap: 18 },
  verb: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 18,
  },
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
  chipOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  chipWords: { flexShrink: 1 },
});
