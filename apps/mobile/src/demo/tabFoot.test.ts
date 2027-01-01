import { expect, it } from 'vitest';

import { FOOT_FADE } from './guestList/footFade.ts';
import { overFade, tabFoot } from './tabFoot.ts';

it('floats the uplift’s tab bar 20 up over a home indicator, and 12 without one (sc-190505)', () => {
  expect(tabFoot(34)).toBe(20);
  expect(tabFoot(0)).toBe(12);
});

it.each([0, 34])(
  'ends a page over the fade, whatever the foot’s inset: %s (sc-190505)',
  (inset) => {
    expect(overFade(tabFoot(inset) + 64 + 16)).toBeGreaterThanOrEqual(FOOT_FADE);
    expect(overFade(300)).toBe(300);
  },
);
