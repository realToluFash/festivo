import type { Ref } from 'react';
import { Pressable, StyleSheet, type ViewInstance } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';

/** The one filled button in the check: 48 tall, growing with its words. */
export function BigButton({
  label,
  onPress,
  why = null,
  dim = false,
  busy = false,
  ref,
  testID,
}: {
  label: string;
  onPress: () => void;
  why?: string | null | undefined;
  /** sc-134137: greyed while Soirely answers, with nothing more to say than the label. */
  dim?: boolean;
  busy?: boolean;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  const off = why != null || dim;

  return (
    <Pressable
      ref={ref}
      onPress={off ? undefined : onPress}
      disabled={off}
      style={({ pressed }) => [styles.big, off && styles.bigOff, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={why != null ? `${label}, ${why}` : label}
      accessibilityState={{ disabled: off, busy }}
      testID={testID}
    >
      <Text
        size={16}
        weight="semibold"
        accessible={false}
        style={off ? styles.offInk : styles.onAccent}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  onAccent: { color: tokens.colorInkOnDark, textAlign: 'center' },
  pressed: { opacity: tokens.opacityPressed },
  bigOff: { backgroundColor: tokens.colorInsetBorder },
  offInk: { color: tokens.colorInkSecondary, textAlign: 'center' },
  big: {
    minHeight: tokens.sizeHitPhonePrimary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorAccent,
  },
});
