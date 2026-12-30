import { useState } from 'react';

import { TextField, type TextFieldProps } from '../components/Field.tsx';
import { tokens } from '../theme/tokens.ts';

/** The app's text field in the box the drawings give it. A box of its own hides the app's focus edge, so this draws it, with a point less inside so that the words stay where they were. */
export function DrawnField({
  across = 13,
  up = 8,
  wrong = false,
  accessibilityLabel,
  onFocus,
  onBlur,
  style,
  ...rest
}: TextFieldProps & { across?: number; up?: number; accessibilityLabel: string }) {
  const [used, setUsed] = useState(false);
  const edge = used || wrong ? 2 : 1;

  return (
    <TextField
      {...rest}
      wrong={wrong}
      accessibilityLabel={accessibilityLabel}
      onFocus={(event) => {
        setUsed(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setUsed(false);
        onBlur?.(event);
      }}
      style={[
        {
          minHeight: 48,
          borderWidth: edge,
          borderColor: wrong
            ? tokens.colorBroken
            : used
              ? tokens.colorAccent
              : tokens.colorFieldBorder,
          borderRadius: tokens.radiusField,
          paddingHorizontal: across + 1 - edge,
          paddingVertical: up + 1 - edge,
          backgroundColor: tokens.colorCard,
          fontSize: 17,
        },
        style,
      ]}
    />
  );
}
