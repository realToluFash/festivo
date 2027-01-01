import { Pressable, StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { Text } from '../Text.tsx';

export function MessageSheetHead({
  title,
  close,
  onClose,
  busy = false,
  titleTestID,
}: {
  title: string;
  close: string;
  onClose: () => void;
  busy?: boolean;
  titleTestID?: string;
}) {
  return (
    <View style={styles.head}>
      <Text
        size={22}
        weight="bold"
        accessibilityRole="header"
        style={styles.title}
        testID={titleTestID}
      >
        {title}
      </Text>
      <Pressable
        onPress={onClose}
        disabled={busy}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={close}
        testID="messages.close"
      >
        <Glyph name="x" size={18} ink={tokens.colorInk} weight={2.4} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
  },
  title: { flex: 1, minWidth: 0, letterSpacing: 22 * -0.015, lineHeight: 22 * 1.2 },
  close: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  pressed: { opacity: tokens.opacityPressed },
});
