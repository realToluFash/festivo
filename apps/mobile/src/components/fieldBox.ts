import { CONTROL_TEXT_SIZE } from '../layout/textSize.ts';
import { tokens } from '../theme/tokens.ts';

/** TextField's box: the single-line field every wrapping one is drawn by. */
export const FIELD_BOX = {
  minHeight: tokens.sizeHitPhonePrimary,
  paddingHorizontal: tokens.spaceLg,
  paddingVertical: tokens.spaceSm,
  borderWidth: 1,
  borderColor: tokens.colorFieldBorder,
  borderRadius: tokens.radiusField,
  backgroundColor: tokens.colorCard,
  color: tokens.colorInk,
  fontSize: CONTROL_TEXT_SIZE,
} as const;

/** Focused: the border drawn 2pt, with 1pt less padding so nothing moves. */
export const FIELD_BOX_LIT = {
  paddingHorizontal: tokens.spaceLg - 1,
  paddingVertical: tokens.spaceSm - 1,
  borderWidth: 2,
  borderColor: tokens.colorAccent,
} as const;
