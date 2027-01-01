import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';

import { codeProps, fieldName } from '../kit/fields.ts';
import { inputFaced } from '../kit/fonts.ts';
import { CODE_LENGTH, readCode } from '../state/code.ts';
import { LOOK } from './look.ts';
import { Words } from './Parts.tsx';

export const REFUSED_CODE = '306914';

/** The app's own code boxes wear its green, so the guest's six are drawn here over one field. */
export function CodeEntry({
  value,
  wrong,
  onChange,
  onFull,
}: {
  value: string;
  wrong: boolean;
  onChange: (code: string) => void;
  onFull: (code: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [putBack, setPutBack] = useState<string>();
  const refused = useRef('');
  const field = useRef<TextInputInstance>(null);

  // The field keeps its own text unless it holds too much: handed back on each key, Android drops
  // and swaps digits typed fast.
  useEffect(() => {
    if (value === '') field.current?.clear();
  }, [value]);

  return (
    <View>
      <View
        style={styles.boxes}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {Array.from({ length: CODE_LENGTH }, (_, index) => (
          <View
            key={index}
            style={[
              styles.box,
              wrong && styles.wrong,
              !wrong && focused && index === Math.min(value.length, CODE_LENGTH - 1) && styles.at,
            ]}
          >
            <Words size={26} weight="semibold" line={1.2} most={1.2}>
              {value[index] ?? ''}
            </Words>
          </View>
        ))}
      </View>
      <TextInput
        {...codeProps(Platform.OS, Platform.OS === 'ios' && Platform.isPad)}
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        {...fieldName(Platform.OS, 'Code, 6 digits', {})}
        accessibilityHint={wrong ? 'That code didn’t work.' : undefined}
        ref={field}
        {...(Platform.OS === 'web' ? { value } : { value: putBack, defaultValue: value })}
        // Room for a pasted code’s spaces and dashes, which are dropped.
        maxLength={CODE_LENGTH * 3}
        autoFocus
        caretHidden
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChangeText={(text) => {
          if (wrong) refused.current = value;
          const { code, over } = readCode(text, refused.current);
          if (!over) refused.current = '';
          setPutBack(over ? code : undefined);
          if (code === value) return;
          onChange(code);
          if (code.length === CODE_LENGTH) onFull(code);
        }}
        style={inputFaced(styles.input)}
        testID="guest.code"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  boxes: { flexDirection: 'row', gap: 8, maxWidth: 400 },
  box: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: LOOK.field,
    borderRadius: 14,
    backgroundColor: LOOK.card,
  },
  at: { borderColor: LOOK.accent },
  wrong: { borderColor: LOOK.bad },
  input: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    maxWidth: 400,
    color: 'transparent',
    // Android paints the digits whatever the colour, and iOS takes no touch under 0.01.
    opacity: 0.02,
    fontSize: 26,
  },
});
