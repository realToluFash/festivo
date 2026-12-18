import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { CutLines } from './CopyCut.ts';

/** One line of helper copy with an info tip beside it; the tip opens in place under the line, so it reads and wraps at any text size. */
export function TipLine({
  cut,
  strong = false,
  testID,
}: {
  cut: CutLines;
  strong?: boolean;
  testID: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        <Text
          size={14}
          weight={strong ? 'semibold' : 'regular'}
          style={[styles.grow, !strong && styles.secondary]}
          testID={`${testID}.line`}
        >
          {cut.line}
        </Text>
        <Pressable
          onPress={() => setOpen((was) => !was)}
          accessibilityRole="button"
          accessibilityLabel={cut.label}
          accessibilityState={{ expanded: open }}
          style={({ pressed }) => [styles.tip, pressed && styles.pressed]}
          testID={`${testID}.tip`}
        >
          <Glyph name="info" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
        </Pressable>
      </View>
      {open && (
        <View style={styles.inset} testID={`${testID}.tipBody`}>
          {cut.tip.map((line) => (
            <Text key={line} size={14} style={styles.secondary}>
              {line}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.spaceXs },
  top: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  grow: { flex: 1 },
  secondary: { color: tokens.colorInkSecondary },
  tip: {
    width: 44,
    height: 44,
    marginVertical: -tokens.spaceMd,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  pressed: { backgroundColor: tokens.colorNeutralFill },
  inset: {
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
});
