import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { BigButton } from './BigButton.tsx';
import { UNSURE_SEND_WORDS, type UnsureSend, unsureLine } from './UnsureSend.ts';

/** sc-203546: in place of the check's Send, Later… and Change it while the app cannot tell whether Soirely accepted the Send. */
export function UnsureSendPart({
  unsure,
  statusRef,
  onCheck,
}: {
  unsure: UnsureSend;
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
          {unsureLine(unsure)}
        </Text>
      </View>
      <View style={styles.actions}>
        <BigButton
          ref={statusRef}
          label={UNSURE_SEND_WORDS[unsure.language].check}
          onPress={onCheck}
          dim={unsure.lookIn != null}
          busy={unsure.lookIn != null}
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
