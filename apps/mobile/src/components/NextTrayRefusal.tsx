import { StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { Text } from './Text.tsx';

export function NextTrayRefusal({ line, following }: { line: string; following: string }) {
  return (
    <View accessibilityRole="alert" style={styles.card} testID="next.trayRefusal">
      <Text size={16} weight="semibold">
        {line}
      </Text>
      <Text size={14} style={styles.following}>
        {following}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
    gap: tokens.spaceXxs,
  },
  following: { color: tokens.colorInkSecondary },
});
