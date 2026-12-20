import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { DeliveryMark, MessageGlyph } from '../MessageMarks.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import type { ComponentProps, Ref } from 'react';

export function WhatsAppTapLine({
  line,
  ref,
}: {
  line: string;
  ref?: Ref<TextHandle> | undefined;
}) {
  return (
    <View style={styles.system}>
      <View style={styles.mark}>
        <MessageGlyph name="wa" size={15} ink={tokens.colorInkSecondary} weight={2.1} />
      </View>
      <Text ref={ref} size={13.5} weight="medium" wholeLines={1.45} style={styles.line}>
        {line}
      </Text>
    </View>
  );
}

export function WhatsAppTapMessage({
  lines,
  receipt,
  language,
}: {
  lines: readonly string[];
  receipt?: { mark: ComponentProps<typeof DeliveryMark>['mark']; word: string } | undefined;
  language?: string | undefined;
}) {
  return (
    <View style={lines.length === 0 ? styles.under : styles.right}>
      {lines.length > 0 && (
        <View style={styles.card}>
          <View style={styles.mark}>
            <MessageGlyph name="wa" size={16} ink={tokens.colorInkSecondary} />
          </View>
          <View style={styles.words}>
            {lines.map((line, index) => (
              <Text
                key={index}
                size={14}
                weight="medium"
                wholeLines={1.45}
                style={styles.secondary}
                accessibilityLanguage={language}
              >
                {line}
              </Text>
            ))}
          </View>
        </View>
      )}
      {receipt != null && (
        <View style={styles.receipt}>
          <DeliveryMark mark={receipt.mark} />
          <Text size={13} style={styles.secondary}>
            {receipt.word}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  mark: { paddingTop: tokens.spaceHair },
  system: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceHair,
  },
  line: { flex: 1, minWidth: 0, color: tokens.colorInkSecondary },
  right: { alignItems: 'flex-end', gap: 5 },
  under: { paddingLeft: 15 + tokens.spaceSm },
  card: {
    maxWidth: '86%',
    flexDirection: 'row',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  words: { flex: 1, minWidth: 0, gap: 3 },
  receipt: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
