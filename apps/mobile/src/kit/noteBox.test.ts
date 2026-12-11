import { describe, expect, it } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import {
  keysUpScroll,
  NOTE_LINE,
  NOTE_SHORTEST,
  NOTE_TALLEST,
  noteBoxTallest,
  sheetRoomAboveKeys,
} from './noteBox.ts';

describe('noteBoxTallest (sc-138190)', () => {
  it('leaves the cap off while the sheet is not yet measured', () => {
    expect(noteBoxTallest(null)).toBeNull();
  });

  it("gives half an iPhone SE's sheet with the keys up", () => {
    expect(noteBoxTallest(390)).toBe(195);
  });

  it('keeps four lines on a sheet on its side', () => {
    expect(noteBoxTallest(120)).toBe(NOTE_SHORTEST);
  });

  it('stops at ten lines on a tall sheet', () => {
    expect(noteBoxTallest(1200)).toBe(NOTE_TALLEST);
  });
});

describe('sheetRoomAboveKeys (sc-138190)', () => {
  it('gives no room while the keys are down, so the box keeps its ten lines', () => {
    expect(sheetRoomAboveKeys(null, 20)).toBeNull();
  });

  it("is the room from the safe area's top to the keys, whatever the sheet's content measures", () => {
    expect(sheetRoomAboveKeys(407, 20)).toBe(387);
    expect(noteBoxTallest(sheetRoomAboveKeys(407, 20))).toBe(193.5);
  });
});

describe('keysUpScroll (sc-138190)', () => {
  it("brings Save changes above an iPhone SE's keys, upright, with the box's foot still in view", () => {
    expect(keysUpScroll({ frame: 392, boxFoot: 315, actionsFoot: 497 })).toBe(105);
  });

  it("keeps the box's last line in view on its side, where the buttons cannot fit with it", () => {
    expect(keysUpScroll({ frame: 120, boxFoot: 300, actionsFoot: 480 })).toBe(
      300 - NOTE_LINE - tokens.spaceSm,
    );
  });

  it('stays at the top when everything already fits', () => {
    expect(keysUpScroll({ frame: 700, boxFoot: 315, actionsFoot: 497 })).toBe(0);
  });
});
