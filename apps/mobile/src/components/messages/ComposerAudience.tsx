import type { ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { Text } from '../Text.tsx';

export function MiniTo({ toWord, children }: { toWord: string; children: ReactNode }) {
  return (
    <View style={styles.miniTo}>
      <View style={styles.miniToWord}>
        <Text size={13.5} weight="semibold" accessible={false} style={styles.secondary}>
          {toWord}
        </Text>
      </View>
      {children}
    </View>
  );
}

export function ToChip({
  text,
  toWord,
  onPress,
  ref,
  open = false,
  off = false,
}: {
  text: string;
  toWord: string;
  onPress?: () => void;
  ref?: Ref<ViewInstance> | undefined;
  open?: boolean;
  off?: boolean;
}) {
  const label = `${toWord}, ${text}`;
  const words = (
    <Text size={14} weight="semibold" accessible={false} style={styles.chipWords}>
      {text}
    </Text>
  );

  if (onPress == null)
    return (
      <View
        ref={ref}
        style={styles.toChip}
        accessible
        accessibilityLabel={label}
        testID="messages.to"
      >
        {words}
      </View>
    );

  return (
    <Pressable
      ref={ref}
      onPress={off ? undefined : onPress}
      disabled={off}
      style={({ pressed }) => [styles.toChip, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open, disabled: off }}
      testID="messages.to"
    >
      {words}
      <Glyph name="down" size={14} ink={tokens.colorAccentText} weight={2.6} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  miniTo: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  miniToWord: { flexShrink: 0, minHeight: tokens.sizeHit, justifyContent: 'center' },
  secondary: { color: tokens.colorInkSecondary },
  pressed: { opacity: tokens.opacityPressed },
  toChip: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 1,
    gap: tokens.spaceXs,
    paddingLeft: 14,
    paddingRight: tokens.spaceLg,
    borderRadius: 22,
    backgroundColor: tokens.colorAccentTint,
  },
  chipWords: {
    flexShrink: 1,
    paddingVertical: tokens.spaceSm,
    color: tokens.colorAccentText,
    fontVariant: ['tabular-nums'],
  },
});
