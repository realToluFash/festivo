import type { Ref } from 'react';
import { StyleSheet, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { Mark, type StageGlyph, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { useLanding } from './NextKit.tsx';
import { usePress } from './PressZone.tsx';

const OFF_INK = '#9898A6';

export type StepState = 'on' | 'waits' | 'off';

/** What a page or a question is for. One that is sent keeps its words and its colour, fainter; one that is off is grey. */
export function StepPress({
  label,
  says = label,
  kind = 'main',
  state = 'on',
  wide = true,
  glyph,
  lands = '',
  onPress,
  testID,
}: {
  label: string;
  says?: string;
  kind?: 'main' | 'second';
  state?: StepState;
  wide?: boolean;
  glyph?: StageGlyph;
  lands?: string;
  onPress: () => void;
  testID: string;
}) {
  const press = usePress();
  const ref = useLanding(lands);
  const mark = useMarkSize(18);
  const main = kind === 'main';
  const ink = state === 'off' ? OFF_INK : main ? tokens.colorInkOnDark : tokens.colorAccent;

  return (
    <Pressable
      ref={ref as Ref<ViewInstance>}
      onPress={() => press(onPress)}
      disabled={state !== 'on'}
      style={({ pressed }) => [
        styles.step,
        wide && styles.wide,
        state === 'off' ? styles.off : main ? jewelled('violet', 24) : styles.second,
        state === 'waits' && styles.waits,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={says}
      accessibilityState={{ disabled: state !== 'on', busy: state === 'waits' }}
      testID={testID}
    >
      {glyph != null && <Mark name={glyph} size={mark} ink={ink} weight={2.3} />}
      <Wording size={16} line={1.2} weight="semibold" ink={ink} centred style={styles.shrink}>
        {label}
      </Wording>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  step: {
    minHeight: 48,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 24,
  },
  wide: { alignSelf: 'stretch', paddingHorizontal: 12 },
  second: { backgroundColor: tokens.colorAccentTint },
  off: { backgroundColor: tokens.colorNeutralFill },
  waits: { opacity: 0.55 },
});
