import { StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { Glyph } from './Glyph.tsx';
import { Text } from './Text.tsx';

/** Plan's tile in the Settings list, one copy for the app and its demo (sc-3948). */
export function PlanTile({ side }: { side: number }) {
  return (
    <View
      style={[styles.tile, { width: side, height: side, borderRadius: Math.round(side * 0.3) }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Glyph
        name="wallet"
        size={Math.round(side * 0.52)}
        ink={tokens.colorInkOnDark}
        weight={2.1}
      />
    </View>
  );
}

export interface PlanRowWords {
  key: 'liveEvents' | 'seats' | 'peoplePerEvent';
  label: string;
  figure: string;
  source: string;
}

/** Label, figure and how it is counted, read as one; no bar and no Full. */
export function PlanRow({ row }: { row: PlanRowWords }) {
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${row.label}. ${row.figure}. ${row.source}`}
      testID={`plan.${row.key}`}
    >
      <Text size={13} weight="semibold" accessible={false} style={styles.secondary}>
        {row.label}
      </Text>
      <Text size={17} weight="semibold" accessible={false}>
        {row.figure}
      </Text>
      <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
        {row.source}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.optionAmber },
  row: { paddingVertical: tokens.spaceLg, gap: tokens.spaceXxs },
  secondary: { color: tokens.colorInkSecondary },
});
