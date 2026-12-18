import { describe, expect, it } from 'vitest';

import { titleUnderBar } from '../../components/messages/barTitlePlace.ts';
import { actionBesideBack, nameUnderBar } from './barAction.ts';

const narrow = { nav: 320, left: 110, right: 44 };

describe('More actions when a guest’s name wraps under the bar (sc-191337)', () => {
  it('keeps the bar’s end beside Back on a narrow phone', () => {
    expect(titleUnderBar({ ...narrow, title: 560 }, 20)).toBe(true);
    expect(actionBesideBack({ ...narrow, title: 560 }, 20, 14)).toBe(true);
  });

  it('goes under the name only when Back leaves it no room', () => {
    expect(actionBesideBack({ ...narrow, right: 162, title: 560 }, 20, 14)).toBe(true);
    expect(actionBesideBack({ ...narrow, right: 163, title: 560 }, 20, 14)).toBe(false);
  });

  it('stays beside a contact line under the name, as before', () => {
    expect(actionBesideBack({ ...narrow, title: 560 }, 20, 14, true)).toBe(false);
  });

  it('shows both sides in the demo: Mark as done with More actions fit a 360 dp bar, not a 280 pt one', () => {
    const crowded = { left: 110, right: 166, title: 560 };

    expect(actionBesideBack({ ...crowded, nav: 360 }, 16, 14)).toBe(true);
    expect(actionBesideBack({ ...crowded, nav: 280 }, 16, 14)).toBe(false);
  });

  it('waits for the bar to be measured', () => {
    expect(actionBesideBack({ nav: 0, left: 0, right: 0, title: 0 }, 20, 14)).toBe(false);
  });
});

describe('a name too wide to centre on a 375 pt phone with Messages and More actions (PR #7704)', () => {
  const phone = { nav: 375, left: 110, right: 44 };

  it('stays in the bar between Back and More actions while it fits there', () => {
    expect(nameUnderBar({ ...phone, title: 116 }, 20, true)).toBe(false);
    expect(nameUnderBar({ ...phone, title: 181 }, 20, true)).toBe(false);
  });

  it('goes under the bar once it would run into More actions, not only past the bar’s end', () => {
    expect(nameUnderBar({ ...phone, title: 182 }, 20, true)).toBe(true);
    expect(nameUnderBar({ ...phone, title: 200 }, 20, true)).toBe(true);
    expect(titleUnderBar({ ...phone, title: 200 }, 20)).toBe(false);
  });

  it('measures against the bar’s end when there is no action', () => {
    expect(nameUnderBar({ ...phone, title: 200 }, 20, false)).toBe(false);
    expect(nameUnderBar({ ...phone, title: 226 }, 20, false)).toBe(true);
  });

  it('waits for the bar to be measured', () => {
    expect(nameUnderBar({ nav: 0, left: 0, right: 44, title: 400 }, 20, true)).toBe(false);
  });
});
