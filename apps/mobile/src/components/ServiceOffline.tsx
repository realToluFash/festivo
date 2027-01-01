import { StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { Glyph } from './Glyph.tsx';
import { Text } from './Text.tsx';

const CHIP_ICON = 13;
const CHIP_GAP = 5;
const CHIP_PADDING = 10;
const CHIP_BORDER = 1;

export const KEPT_STEP_CHIP_LEAD = CHIP_ICON + CHIP_GAP + 2 * (CHIP_PADDING + CHIP_BORDER);

export function KeptStepChip({ word }: { word: string }) {
  return (
    <View style={styles.chip} testID="service.keptStep">
      <Glyph name="arrowUp" size={CHIP_ICON} ink={tokens.colorInk} />
      <Text size={13} weight="semibold" wholeLines={1.25} style={styles.word}>
        {word}
      </Text>
    </View>
  );
}

export function ServiceOfflineNotice({ line }: { line: string }) {
  return (
    <View accessibilityRole="alert" style={styles.notice} testID="service.offlineNotice">
      <Glyph name="wifiOff" ink={tokens.colorInk} />
      <Text size={15} weight="semibold" wholeLines={1.4} style={styles.line}>
        {line}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 26,
    paddingHorizontal: CHIP_PADDING,
    borderRadius: tokens.radiusPill,
    borderWidth: CHIP_BORDER,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: CHIP_GAP,
  },
  word: { flexShrink: 1 },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
  },
  line: { flex: 1, minWidth: 0 },
});
