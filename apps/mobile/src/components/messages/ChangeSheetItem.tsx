import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';

export function ChangeMessagePanel({ lines }: { lines: readonly string[] | null }) {
  if (lines == null) {
    return (
      <View
        style={[styles.prepared, styles.preparedShape]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    );
  }

  return (
    <View style={styles.prepared}>
      {lines.map((line, index) => (
        <Text key={`${index}:${line}`} size={16} weight="medium" style={styles.preparedLine}>
          {line}
        </Text>
      ))}
    </View>
  );
}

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
  prepared: {
    paddingVertical: 14,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  preparedShape: { height: 52 },
  preparedLine: { lineHeight: 16 * 1.5 },
  item: { gap: 7 },
  audience: {
    color: tokens.colorInkSecondary,
    lineHeight: 13.5 * 1.45,
    fontVariant: ['tabular-nums'],
  },
});
