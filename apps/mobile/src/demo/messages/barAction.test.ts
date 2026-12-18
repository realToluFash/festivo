import { describe, expect, it } from 'vitest';

import { titleUnderBar } from '../../components/messages/barTitlePlace.ts';
import { actionBesideBack } from './barAction.ts';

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

  it('waits for the bar to be measured', () => {
    expect(actionBesideBack({ nav: 0, left: 0, right: 0, title: 0 }, 20, 14)).toBe(false);
  });
});
