import { describe, expect, it } from 'vitest';

import { SEAT_LABEL, chairLayout, chairNameLeft, selectsHold } from './seatingValueRoom.ts';

const PANEL_ROW = 259;

describe('Section and Shape share a row while neither value splits a word (sc-207371)', () => {
  it('keeps them side by side until measured, and while the widest word fits a half', () => {
    expect(selectsHold(0, 90)).toBe(true);
    expect(selectsHold(PANEL_ROW, 0)).toBe(true);
    expect(selectsHold(PANEL_ROW, 52)).toBe(true);
  });

  it('puts one above the other once a word is wider than a half holds', () => {
    expect(selectsHold(PANEL_ROW, 73)).toBe(true);
    expect(selectsHold(PANEL_ROW, 74)).toBe(false);
    expect(selectsHold(PANEL_ROW, 78)).toBe(false);
  });
});

describe('a chair’s label and the words beside it never split (sc-207371)', () => {
  const none = { room: 600, label: 104, word: 80, name: 100, action: 0 };

  it('waits for every width but the action’s, which a row may not have', () => {
    for (const key of ['room', 'label', 'word', 'name'] as const)
      expect(chairLayout({ ...none, [key]: 0 }), key).toBeNull();
    expect(chairLayout(none)).not.toBeNull();
  });

  it('keeps today’s width for a label that fits it, its action at the end of the row', () => {
    expect(chairLayout({ room: 660, label: 48, word: 30, name: 60, action: 96 })).toEqual({
      label: SEAT_LABEL,
      under: false,
    });
  });

  it('gives the label one line where the row has room', () => {
    expect(chairLayout(none)).toEqual({ label: 105, under: false });
    expect(chairLayout({ ...none, action: 160 })).toEqual({ label: 105, under: false });
  });

  it('leaves room for the inset of a chosen chair, which only a row with no action can have', () => {
    expect(chairLayout({ ...none, room: 286 })).toEqual({ label: 105, under: false });
    expect(chairLayout({ ...none, room: 285 })).toEqual({ label: 81, under: false });
    expect(chairLayout({ ...none, room: 278, action: 178 })).toEqual({ label: 105, under: true });
  });

  it('puts only the number under the word where that keeps the action beside the name', () => {
    expect(chairLayout({ ...none, room: 430, action: 160 })).toEqual({ label: 81, under: false });
  });

  it('puts the action under the name where the row cannot hold all three', () => {
    expect(chairLayout({ ...none, room: 384, action: 178 })).toEqual({ label: 105, under: true });
    expect(chairLayout({ ...none, room: 270, action: 178 })).toEqual({ label: 81, under: true });
  });

  it('starts the access needs under the name, further in as the label widens', () => {
    const today = chairNameLeft({ label: SEAT_LABEL, under: false });
    expect(chairNameLeft(null)).toBe(today);
    expect(chairNameLeft({ label: SEAT_LABEL + 41, under: true })).toBe(today + 41);
  });
});
