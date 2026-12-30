import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';

/** What a control of the page's own may grow to: twice its size. */
export const DOUBLED = 2;

/** Close keeps its face and takes a press over 44 points. */
export function CloseButton({ label, onPress }: { label: string; onPress: () => void }) {
  const big = useStacked();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.close, big && styles.closeBig, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="calendar.close"
    >
      <View style={[styles.face, big && styles.faceBig, jewelled('violet', 12)]}>
        <Words
          size={15}
          line={1.2}
          weight="semibold"
          ink={tokens.colorInkOnDark}
          maxFontSizeMultiplier={DOUBLED}
          numberOfLines={1}
        >
          {label}
        </Words>
      </View>
    </Pressable>
  );
}

/** Words that are pressed, in the accent. */
export function TextAction({
  label,
  onPress,
  ref,
  testID,
}: {
  label: string;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  return (
    <Pressable
      {...(ref != null && { ref })}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Words size={15} line={1.2} weight="semibold" ink={tokens.colorAccent}>
        {label}
      </Words>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  close: { minHeight: 44, marginVertical: -4, justifyContent: 'center', flexShrink: 0 },
  closeBig: { marginVertical: 0 },
  face: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 18,
  },
  faceBig: { minHeight: 52, paddingHorizontal: tokens.spaceXxl, borderRadius: 26 },
  action: { minHeight: 44, justifyContent: 'center' },
});
