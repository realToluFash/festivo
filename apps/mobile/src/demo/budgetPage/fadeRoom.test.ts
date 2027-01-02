import { expect, it } from 'vitest';

import { clearOf, intoSight } from './fadeRoom.ts';

it('moves a button only where the fade would cross it', () => {
  expect(clearOf({ top: 671, high: 48 }, 740)).toBe(0);
  expect(clearOf({ top: 730, high: 48 }, 740)).toBe(10);
  expect(clearOf({ top: 740, high: 48 }, 740)).toBe(0);
});

it('scrolls just enough to show a button whole', () => {
  expect(intoSight({ top: 700, high: 48 }, 740)).toBe(16);
  expect(intoSight({ top: 600, high: 48 }, 740)).toBe(0);
});
