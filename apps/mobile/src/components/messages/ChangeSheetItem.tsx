import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';

export function ChangeSheetItem({
  heading,
  audience,
  children,
}: {
  heading: string;
  audience: string;
  children: ReactNode;
}) {
  return (
    <View accessible style={styles.item}>
      <Text size={14} weight="semibold" accessibilityRole="header">
        {heading}
      </Text>
      {children}
      <Text size={13.5} weight="medium" style={styles.audience}>
        {audience}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { gap: 7 },
  audience: {
    color: tokens.colorInkSecondary,
    lineHeight: 13.5 * 1.45,
    fontVariant: ['tabular-nums'],
  },
});
