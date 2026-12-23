import { describe, expect, it } from 'vitest';

import { TARGET } from './seatingRoom.ts';
import {
  adding,
  afterPick,
  building,
  chairTarget,
  seatingOpening,
  tapOutcome,
} from './seatingTap.ts';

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

describe('the floating add bar', () => {
  const shown = { manages: true, floorPlan: true, picking: false };

  it('shows on the Floor plan with nobody picked, whichever tab is chosen', () => {
    expect(adding(shown)).toBe(true);
  });

  it('hides without seating.manage, on Tables or List, and with a guest picked', () => {
    expect(adding({ ...shown, manages: false })).toBe(false);
    expect(adding({ ...shown, floorPlan: false })).toBe(false);
    expect(adding({ ...shown, picking: true })).toBe(false);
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

  it('chooses the item while building', () => {
    expect(tapOutcome({ ...tap, builds: true, picking: false })).toBe('choose');
  });
});

describe('Seating opened from a guest’s Seat card', () => {
  it('Change picks the seated guest with the tray folded and no sheet open', () => {
    expect(seatingOpening({ guestId: 'g1', seated: true }, true)).toEqual({
      picked: 'g1',
      panel: 'seat',
      sheet: null,
      trayOpen: false,
    });
  });

  it('Seat picks the guest with no seat with the tray open', () => {
    expect(seatingOpening({ guestId: 'g2', seated: false }, true)).toEqual({
      picked: 'g2',
      panel: 'seat',
      sheet: null,
      trayOpen: true,
    });
  });

  it('picks nobody and opens nothing without seating.manage', () => {
    const nothing = { picked: null, panel: 'seat', sheet: null, trayOpen: false };

    expect(seatingOpening({ guestId: 'g1', seated: true }, false)).toEqual(nothing);
    expect(seatingOpening({ guestId: 'g2', seated: false }, false)).toEqual(nothing);
  });

  it('opens as usual when nothing was asked for', () => {
    expect(seatingOpening(null, true)).toEqual({
      picked: null,
      panel: 'arrange',
      sheet: null,
      trayOpen: false,
    });
  });
});

describe('Seating opened from a guest’s Seat card on a tablet (sc-145124)', () => {
  const opened = [
    ['Change', { guestId: 'g1', seated: true }],
    ['Seat', { guestId: 'g2', seated: false }],
  ] as const;

  it.each(opened)('%s shows the panel on Seat', (_, opens) => {
    expect(seatingOpening(opens, true).panel).toBe('seat');
  });

  it.each(opened)(
    '%s leaves the panel on Seat once the guest is seated or moved, and after Cancel',
    (_, opens) => {
      expect(afterPick(seatingOpening(opens, true), null)).toEqual({ picked: null, panel: 'seat' });
    },
  );

  it('turns the panel to Seat for a guest picked while it was on Arrange', () => {
    expect(afterPick({ picked: null, panel: 'arrange' }, 'g1')).toEqual({
      picked: 'g1',
      panel: 'seat',
    });
  });

  it('keeps Arrange, once the planner tapped it, when the pick ends', () => {
    expect(afterPick({ picked: 'g1', panel: 'arrange' }, null)).toEqual({
      picked: null,
      panel: 'arrange',
    });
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

describe('the picked guest’s own chair on a Tables card (sc-145124)', () => {
  const chairs = [
    { seat: 1, x: 100, y: 20 },
    { seat: 2, x: 130, y: 30 },
    { seat: 3, x: 100, y: 110 },
  ];

  it('sits on the chair, short of the next chair', () => {
    expect(chairTarget(chairs, 1, 10)).toEqual({ x: 100, y: 20, side: Math.hypot(30, 10) });
  });

  it('is never smaller than the chair drawn, nor past TARGET', () => {
    expect(chairTarget(chairs, 1, 20)?.side).toBe(40);
    expect(
      chairTarget(
        [
          { seat: 1, x: 0, y: 0 },
          { seat: 2, x: 0, y: 90 },
        ],
        1,
        10,
      )?.side,
    ).toBe(TARGET);
  });

  it('is none for a chair the card does not have', () => {
    expect(chairTarget(chairs, 9, 10)).toBeNull();
  });
});
