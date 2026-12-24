import { describe, expect, it } from 'vitest';

import { SEAT_LABEL, seatLabelWidth, selectsHold } from './seatingValueRoom.ts';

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

describe('a chair’s label never splits its word (sc-207371)', () => {
  it('waits for every width', () => {
    expect(seatLabelWidth({ room: 0, label: 100, word: 70 })).toBeNull();
    expect(seatLabelWidth({ room: 600, label: 0, word: 70 })).toBeNull();
    expect(seatLabelWidth({ room: 600, label: 100, word: 0 })).toBeNull();
  });

  it('keeps today’s width for a label that fits it', () => {
    expect(seatLabelWidth({ room: 600, label: 48, word: 30 })).toBe(SEAT_LABEL);
  });

  it('takes the whole label where the row has room', () => {
    expect(seatLabelWidth({ room: 600, label: 104.2, word: 77 })).toBe(106);
  });

  it('takes the widest word where the label would crowd the name, so only the number wraps', () => {
    expect(seatLabelWidth({ room: 320, label: 104.2, word: 77 })).toBe(78);
  });
});
