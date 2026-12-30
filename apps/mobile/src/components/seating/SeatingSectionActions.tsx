import { StyleSheet, View } from 'react-native';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { tokens } from '../../theme/tokens.ts';
import { Pill } from '../SettingsParts.tsx';

export function SeatingSectionActions({
  cancelLabel,
  addLabel,
  disabled,
  onCancel,
  onAdd,
  addTestID,
}: {
  cancelLabel: string;
  addLabel: string;
  disabled: boolean;
  onCancel: () => void;
  onAdd: () => void;
  addTestID: string;
}) {
  const { fontScale } = useWindowDimensions();

  return (
    <View style={[styles.pair, fontScale > 1 && styles.pairWraps]}>
      <Pill
        label={cancelLabel}
        kind="secondary"
        full={false}
        height={tokens.sizeHit}
        grows
        sides={tokens.spaceXl}
        onPress={onCancel}
        testID="seating.section.cancel"
      />
      <Pill
        label={addLabel}
        kind={disabled ? 'off' : 'primary'}
        full={false}
        height={tokens.sizeHit}
        grows
        sides={tokens.spaceXl}
        onPress={onAdd}
        testID={addTestID}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: tokens.spaceMd },
  pairWraps: { flexWrap: 'wrap' },
});
