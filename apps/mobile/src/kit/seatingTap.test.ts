import { describe, expect, it } from 'vitest';

import { building, seatingOpening, tapOutcome } from './seatingTap.ts';

const on = { editable: true, arrangeTab: true, floorPlan: true, picking: false };

describe('building the room by finger', () => {
  it('is Arrange on the Floor plan with nobody picked, for someone with seating.manage', () => {
    expect(building(on)).toBe(true);
  });

  it('is never possible without seating.manage, on Tables or List, in Seat, or with a guest picked', () => {
    expect(building({ ...on, editable: false })).toBe(false);
    expect(building({ ...on, floorPlan: false })).toBe(false);
    expect(building({ ...on, arrangeTab: false })).toBe(false);
    expect(building({ ...on, picking: true })).toBe(false);
  });
});

describe('a tap on a table or a chair', () => {
  const tap = { builds: false, picking: true, editable: true, taken: false };

  it('seats the picked guest, on the Floor plan and on Tables alike', () => {
    expect(tapOutcome(tap)).toBe('seat');
  });

  it('offers the swap on a chair someone sits in', () => {
    expect(tapOutcome({ ...tap, taken: true })).toBe('swap');
  });

  it('opens the sheet with nobody picked', () => {
    expect(tapOutcome({ ...tap, picking: false })).toBe('sheet');
  });

  it('opens the sheet, read only, without seating.manage', () => {
    expect(tapOutcome({ ...tap, editable: false })).toBe('sheet');
  });

  it('chooses the item while building', () => {
    expect(tapOutcome({ ...tap, builds: true, picking: false })).toBe('choose');
  });
});

describe('Seating opened from a guest’s Seat card', () => {
  it('Change picks the seated guest with the tray folded and no sheet open', () => {
    expect(seatingOpening({ guestId: 'g1', seated: true }, true)).toEqual({
      picked: 'g1',
      sheet: null,
      trayOpen: false,
    });
  });

  it('Seat picks the guest with no seat with the tray open', () => {
    expect(seatingOpening({ guestId: 'g2', seated: false }, true)).toEqual({
      picked: 'g2',
      sheet: null,
      trayOpen: true,
    });
  });

  it('picks nobody and opens nothing without seating.manage', () => {
    const nothing = { picked: null, sheet: null, trayOpen: false };

    expect(seatingOpening({ guestId: 'g1', seated: true }, false)).toEqual(nothing);
    expect(seatingOpening({ guestId: 'g2', seated: false }, false)).toEqual(nothing);
  });

  it('opens as usual when nothing was asked for', () => {
    expect(seatingOpening(null, true)).toEqual({ picked: null, sheet: null, trayOpen: false });
  });
});
