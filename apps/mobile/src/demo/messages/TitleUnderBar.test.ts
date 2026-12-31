import { describe, expect, it } from 'vitest';

import { titleUnderBar } from '../../components/messages/barTitlePlace.ts';

const bar = { nav: 390, left: 72, right: 120 };

describe('a long guest name on a phone (sc-3976, #188096)', () => {
  it('stays in the bar while one line beside Back holds it', () => {
    expect(titleUnderBar({ ...bar, title: 150 }, 16, 14)).toBe(false);
    expect(titleUnderBar({ ...bar, title: 272 }, 16, 14)).toBe(false);
  });

  it('goes under the bar once it would be cut', () => {
    expect(titleUnderBar({ ...bar, title: 273 }, 16, 14)).toBe(true);
  });

  it('waits for the bar to be measured', () => {
    expect(titleUnderBar({ nav: 0, left: 0, right: 0, title: 400 }, 16, 14)).toBe(false);
  });
});
