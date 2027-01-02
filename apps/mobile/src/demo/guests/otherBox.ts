import { atAccessibilitySizes } from '../../layout/textSize.ts';

const EDGE = 3;
const BORDER = { resting: 1, focused: 2 };

/** At accessibility sizes the line's own leading is space enough inside the box. The field's usual padding made the two-line Access label too tall for the sight under Add guest's three-row header, and the label was cut (sc-190502). Null keeps the field's own padding. */
export function otherBoxPadding(
  fontScale: number,
  focused: boolean,
): { paddingVertical: number } | null {
  if (!atAccessibilitySizes(fontScale)) return null;

  return { paddingVertical: EDGE - (focused ? BORDER.focused : BORDER.resting) };
}
