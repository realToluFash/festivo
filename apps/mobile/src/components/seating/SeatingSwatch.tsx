import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';

/** A section's colour as a circle, dashed where there is no section. */
export function SeatingSwatch({ ink, side }: { ink: string | null; side: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { width: side, height: side, borderRadius: side / 2 },
        ink == null ? styles.none : { backgroundColor: ink },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  none: { borderWidth: 2, borderStyle: 'dashed', borderColor: tokens.colorFieldBorder },
});
