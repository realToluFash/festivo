import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { TextField } from '../components/Field.tsx';
import { FieldHint } from './FieldHint.tsx';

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
        <FieldHint size={size} ink={ink} words={hint} figures={figures} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, minWidth: 0, justifyContent: 'center' },
});
