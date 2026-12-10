import { describe, expect, it } from 'vitest';

import { building, panelTab, seatingOpening, tapOutcome } from './seatingTap.ts';
import { viewOf } from './seatingViewKept.ts';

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

  it('does nothing on the picked guest’s own chair: no swap, and they stay picked (sc-145124)', () => {
    expect(tapOutcome({ ...tap, taken: true, own: true })).toBe('none');
  });

  it('seats the picked guest on their own table, whose first free chair the API gives (sc-145124)', () => {
    expect(tapOutcome({ ...tap, own: false })).toBe('seat');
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

describe('Seating opened from a guest’s Seat card on a tablet (sc-145124)', () => {
  it('shows the panel on Seat while the guest is picked, whatever tab was chosen', () => {
    expect(panelTab('arrange', true)).toBe('seat');
    expect(panelTab('seat', true)).toBe('seat');
  });

  it('goes back to the chosen tab once the pick is cancelled', () => {
    expect(panelTab('arrange', false)).toBe('arrange');
  });

  it('opens on the view the device last used, else the Floor plan', () => {
    expect(viewOf('plan')).toBe('plan');
    expect(viewOf('tables')).toBe('tables');
    expect(viewOf('list')).toBe('list');
    expect(viewOf(null)).toBe('plan');
  });

  it('picks the guest with no sheet open, Change and Seat alike', () => {
    expect(seatingOpening({ guestId: 'g1', seated: true }, true)).toMatchObject({
      picked: 'g1',
      sheet: null,
    });
    expect(seatingOpening({ guestId: 'g2', seated: false }, true)).toMatchObject({
      picked: 'g2',
      sheet: null,
    });
  });
});
