import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { SecondaryButton } from './Buttons.tsx';
import { Glyph } from './Glyph.tsx';
import { Text } from './Text.tsx';

/** Under a request somebody else closed first, on Next: the refusal, how it was closed and why, and Close (sc-217523). */
export function NextRequestClosed({
  notice,
  done,
  outcome,
  reason,
  close,
  phone,
  noticeRef,
  onClose,
  testID,
}: {
  notice: string;
  done: boolean;
  outcome: string;
  reason: string | null;
  /** Close as it shows, and with the request's words as a screen reader hears it. */
  close: { label: string; name: string };
  phone: boolean;
  noticeRef: Ref<ViewInstance>;
  onClose: () => void;
  testID: string;
}) {
  return (
    <View style={styles.section}>
      <View
        ref={noticeRef}
        accessible
        accessibilityLabel={notice}
        style={styles.notice}
        testID={testID}
      >
        <Glyph name="warn" size={18} ink={tokens.colorAttentionText} />
        <Text size={15} weight="semibold" style={styles.grow}>
          {notice}
        </Text>
      </View>
      <View style={styles.outcome}>
        <Glyph name={done ? 'tick' : 'x'} size={16} ink={tokens.colorInk} />
        <Text size={15} weight="semibold">
          {outcome}
        </Text>
      </View>
      {reason != null && <Text size={15}>{reason}</Text>}
      <View style={styles.start}>
        <SecondaryButton
          label={close.label}
          tall={phone}
          onPress={onClose}
          accessibilityLabel={close.name}
          testID={`${testID}.close`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: tokens.spaceSm },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  grow: { flex: 1, minWidth: 0 },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  start: { alignItems: 'flex-start' },
});
