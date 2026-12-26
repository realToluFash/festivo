import { tokens } from '../theme/tokens.ts';

/** BoxField's box, as tall and as round as the date and time boxes beside it. */
export const BOX_FIELD = {
  minHeight: 52,
  paddingLeft: 14.5,
  paddingRight: 10.5,
  borderWidth: 1.5,
  borderRadius: tokens.radiusInset,
} as const;

/** Focused or wrong: the border thickens inward, so the padding gives up what it gains. */
export const BOX_FIELD_LIT = {
  paddingLeft: tokens.spacePillEnd,
  paddingRight: tokens.spaceMd,
  borderWidth: 2,
} as const;
