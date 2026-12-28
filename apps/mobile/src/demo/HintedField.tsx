import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { TextField } from '../components/Field.tsx';
import { Text } from '../components/Text.tsx';

/** A field that draws its own hint. iOS hands a field on from an earlier page with the room its hint had there, and at another text size that room cuts it. The field keeps its hint, unseen, for a screen reader. */
export function HintedField({
  hint,
  size,
  ink,
  figures = false,
  value,
  accessibilityLabel,
  ...rest
}: Omit<ComponentProps<typeof TextField>, 'placeholder' | 'placeholderTextColor'> & {
  hint: string;
  accessibilityLabel: string;
  /** As it is drawn, the reader's text size included. */
  size: number;
  ink: string;
  figures?: boolean;
}) {
  return (
    <View style={styles.field}>
      <TextField
        {...rest}
        value={value}
        placeholder={hint}
        placeholderTextColor="transparent"
        accessibilityLabel={accessibilityLabel}
      />
      {value === '' && hint !== '' && (
        <View
          style={styles.hint}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text
            size={size}
            allowFontScaling={false}
            accessible={false}
            numberOfLines={1}
            style={[{ color: ink }, figures && styles.figures]}
          >
            {hint}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, minWidth: 0, justifyContent: 'center' },
  hint: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
  figures: { fontVariant: ['tabular-nums'] },
});
