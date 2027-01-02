import { atAccessibilitySizes } from '../../layout/textSize.ts';

const EDGE = 3;
const BORDER = { resting: 1, focused: 2 };

/** More than about 3pt here cuts Add guest's two-line Access label on an iPad on its side at the largest text size (sc-190502). Null keeps the field's own padding. */
export function otherBoxPadding(
  fontScale: number,
  focused: boolean,
): { paddingVertical: number } | null {
  if (!atAccessibilitySizes(fontScale)) return null;

  return { paddingVertical: EDGE - (focused ? BORDER.focused : BORDER.resting) };
}
