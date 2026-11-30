import type { TextStyle } from 'react-native';

import { grownField } from '../../components/grownField.ts';

export const BOX_HEIGHT = 52;

/** BoxField is 52 with a 1.5 border, 2 when lit, so a wrapping one takes its padding from those rather than the shared field's 48 and 1 (#4677). */
export function grownBox(lit: boolean, scale: number): TextStyle {
  return grownField(undefined, BOX_HEIGHT, lit ? 2 : 1.5, scale);
}
