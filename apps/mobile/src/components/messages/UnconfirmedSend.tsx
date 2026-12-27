import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { Text } from '../Text.tsx';
import { BigButton } from './BigButton.tsx';

/** sc-203546: in place of the check's Send, Later… and Change it while the app cannot tell whether Soirely accepted the Send. */
export function UnconfirmedSend({
  line,
  label,
  looking,
  statusRef,
  onCheck,
}: {
  line: string;
  label: string;
  looking: boolean;
  statusRef?: Ref<ViewInstance> | undefined;
  onCheck: () => void;
}) {
  return (
    <View style={styles.part}>
      <View style={styles.row} testID="messages.check.unsure">
        <View style={styles.mark}>
          <Glyph name="clock" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
        </View>
        <Text size={14} weight="semibold" style={styles.line}>
          {line}
        </Text>
      </View>
      <View style={styles.actions}>
        <BigButton
          ref={statusRef}
          label={label}
          onPress={onCheck}
          dim={looking}
          busy={looking}
          testID="messages.check.status"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  part: { gap: tokens.spaceMd },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  mark: { paddingTop: tokens.spaceHair },
  line: { flex: 1, minWidth: 0, lineHeight: 14 * 1.45 },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});
