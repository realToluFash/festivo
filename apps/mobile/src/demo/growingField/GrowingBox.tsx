import { type ReactNode, useRef, useState } from 'react';
import { PixelRatio, Platform, StyleSheet, View, type ViewInstance } from 'react-native';

import { BOX_FIELD, BOX_FIELD_LIT } from '../../components/boxField.ts';
import { TextField, type TextFieldProps, useDrawnSize } from '../../components/Field.tsx';
import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { CONTROL_TEXT_SIZE } from '../../layout/textSize.ts';
import { weight } from '../../theme/fonts.ts';
import { tokens } from '../../theme/tokens.ts';
import { padForOneLine } from './growingFieldRules.ts';

/** BoxField growing from one line, padded in whole pixels so that it rests exactly as tall as the single-line field. */
export function GrowingBox({
  accessibilityLabel,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps & { accessibilityLabel: string }) {
  const [focused, setFocused] = useState(false);
  const own = [styles.field, focused && BOX_FIELD_LIT];
  const { scale } = useDrawnSize(own, rest.maxFontSizeMultiplier);
  const pad = padForOneLine(
    {
      minHeight: BOX_FIELD.minHeight,
      borderWidth: (focused ? BOX_FIELD_LIT : BOX_FIELD).borderWidth,
      paddingVertical: focused ? tokens.spaceSm - 1 : tokens.spaceSm,
      fontSize: CONTROL_TEXT_SIZE,
    },
    scale,
    PixelRatio.get(),
  );

  return (
    <TextField
      {...rest}
      accessibilityLabel={accessibilityLabel}
      grows
      scrollEnabled={false}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[own, Platform.OS === 'ios' && { paddingTop: pad, paddingBottom: pad }]}
    />
  );
}

/** Keeps the box alone above the keys as it is typed in. The label and help around it stay out, or the largest text would bring the help into sight in the box's place. */
export function BoxInSight({ children }: { children: ReactNode }) {
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);

  return (
    <View
      ref={box}
      {...watch}
      onFocus={(event) => {
        event.stopPropagation();
        watch.onFocus();
      }}
      onBlur={(event) => {
        event.stopPropagation();
        watch.onBlur();
      }}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { ...BOX_FIELD, ...weight('medium') },
});
