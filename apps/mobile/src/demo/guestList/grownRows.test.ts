import { describe, expect, it } from 'vitest';

import { foldBrings, namesStandAbove, placeOf } from './grownRows.ts';
import { viewOf } from './guestListRules.ts';
import { GUESTS } from './guestListSample.ts';

describe('Group and Needs in a row at larger text (sc-190518)', () => {
  it('keeps them beside their values until the longer one takes half the row', () => {
    expect(namesStandAbove(139, 624)).toBe(false);
    expect(namesStandAbove(295, 624)).toBe(false);
    expect(namesStandAbove(296, 624)).toBe(true);
  });

  it('does not decide before the row is measured', () => {
    expect(namesStandAbove(304, 0)).toBe(false);
  });
});

describe('a fold opened low on the screen (sc-190518)', () => {
  const sight = { top: 160, bottom: 814 };

  it('goes on by what the companion has out of sight', () => {
    expect(foldBrings({ top: 700, bottom: 850 }, sight)).toBe(36);
  });

  it('stays where it is when the companion is whole', () => {
    expect(foldBrings({ top: 300, bottom: 450 }, sight)).toBe(0);
  });

  it('never takes the companion’s own first line away', () => {
    expect(foldBrings({ top: 400, bottom: 1200 }, sight)).toBe(240);
  });
});

describe('the table and the rows, one given up for the other (sc-190518)', () => {
  const view = viewOf(GUESTS, 'all', '');
  const fortieth = view.rows[40]?.guest.id ?? '';

  it('opens as the page asked until a list has been scrolled', () => {
    expect(placeOf(7, false).opens(view)).toEqual({ startAt: 7, startAtEnd: false });
    expect(placeOf(null, true).opens(view)).toEqual({ startAt: null, startAtEnd: true });
  });

  it('opens on the guest who stood at the top of the other', () => {
    const place = placeOf(null, true);
    place.leaves(fortieth);

    expect(place.opens(view)).toEqual({ startAt: 40, startAtEnd: false });
  });

  it('opens at its head when the other was back at its own', () => {
    const place = placeOf(7, false);
    place.leaves(fortieth);
    place.leaves(null);

    expect(place.opens(view)).toEqual({ startAt: null, startAtEnd: false });
  });
});
