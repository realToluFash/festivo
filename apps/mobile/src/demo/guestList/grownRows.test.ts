import { describe, expect, it } from 'vitest';

import { foldBrings, menuWidth, namesStandAbove, placeOf } from './grownRows.ts';
import { viewOf } from './guestListRules.ts';
import { GUESTS } from './guestListSample.ts';

describe('Group and Needs in a row at larger text (sc-190518)', () => {
  it('puts Necessidades over its value on the narrowest upright tablet and no other', () => {
    expect(namesStandAbove(304, 600)).toBe(true);
    expect(namesStandAbove(304, 688)).toBe(false);
    expect(namesStandAbove(139, 600)).toBe(false);
  });

  it('counts from half the row on', () => {
    expect(namesStandAbove(299, 600)).toBe(false);
    expect(namesStandAbove(300, 600)).toBe(true);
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

describe('the menu of filters (sc-190518)', () => {
  it('keeps its width below the accessibility sizes', () => {
    expect(menuWidth(1, 375)).toBe(288);
    expect(menuWidth(1.35, 834)).toBe(288);
  });

  it('takes twice that on an iPad at the largest text, and a phone from edge to edge', () => {
    expect(menuWidth(3.571, 1194)).toBe(576);
    expect(menuWidth(3.571, 834)).toBe(576);
    expect(menuWidth(3.571, 375)).toBe(351);
  });
});
