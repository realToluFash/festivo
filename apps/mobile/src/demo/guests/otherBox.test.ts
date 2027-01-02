import { expect, it } from 'vitest';

import { FIELD_BOX, FIELD_BOX_LIT } from '../../components/fieldBox.ts';
import { tokens } from '../../theme/tokens.ts';
import { otherBoxPadding } from './otherBox.ts';

// Measured on the demo reviewer's capture of Add guest, iPad on its side at the largest text size (sc-190502).
const LARGEST = { fontScale: 3.57, sight: 209.5, labelLine: 61, inputLine: 70 };
const fieldTall = (padding: number, border: number) =>
  2 * LARGEST.labelLine + tokens.spaceSm + LARGEST.inputLine + 2 * (padding + border);

it('fits the two-line Access label and its box above the keys at the largest text size', () => {
  const padding = otherBoxPadding(LARGEST.fontScale, true)?.paddingVertical ?? NaN;

  expect(fieldTall(FIELD_BOX_LIT.paddingVertical, FIELD_BOX_LIT.borderWidth)).toBeGreaterThan(
    LARGEST.sight,
  );
  expect(fieldTall(padding, FIELD_BOX_LIT.borderWidth)).toBeLessThan(LARGEST.sight);
});

it('moves nothing as focus comes and goes', () => {
  const resting = otherBoxPadding(LARGEST.fontScale, false)?.paddingVertical ?? NaN;
  const focused = otherBoxPadding(LARGEST.fontScale, true)?.paddingVertical ?? NaN;

  expect(resting + FIELD_BOX.borderWidth).toBe(focused + FIELD_BOX_LIT.borderWidth);
});

it('leaves the field its own padding below the accessibility sizes', () => {
  expect(otherBoxPadding(1.35, true)).toBeNull();
});
