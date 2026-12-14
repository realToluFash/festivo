import { describe, expect, it } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import { barFits } from './keyboard.ts';
import {
  dockedHeight,
  type EventFields,
  fieldInFocus,
  focusedBlock,
  focusedInView,
  keptInView,
  offsetAboveSend,
  offsetKeepingStatus,
} from './fieldsAboveSend.ts';

const MARGIN = tokens.spaceLg;
// The tile and the heading take 0 to 180, the refusal 196 to 240, then the two fields spaceLg apart, as `styles.fields` gaps them.
const REFUSAL = { contentY: 196, height: 44 };
const NAME = { contentY: 252, height: 84 };
const NUMBER = { contentY: 348, height: 84 };
const PLAIN: EventFields = { refusal: null, name: NAME, number: NUMBER, focus: 'name' };
const REFUSED: EventFields = { ...PLAIN, refusal: REFUSAL, name: NAME, number: NUMBER };

describe('what the keys leave above Send code on the event step (sc-97734)', () => {
  it('keeps Your name and the number row together whenever both fit', () => {
    expect(keptInView(PLAIN, 204, MARGIN)).toEqual({ contentY: 252, height: 180 });
    expect(keptInView({ ...PLAIN, focus: 'number' }, 204, MARGIN)).toEqual({
      contentY: 252,
      height: 180,
    });
  });

  it('keeps only the focused field when the two do not fit', () => {
    expect(keptInView(PLAIN, 203, MARGIN)).toEqual(NAME);
    expect(keptInView({ ...PLAIN, focus: 'number' }, 203, MARGIN)).toEqual(NUMBER);
  });

  it('counts a showing refusal in the group, then the refusal and the field, then the field', () => {
    expect(keptInView(REFUSED, 260, MARGIN)).toEqual({ contentY: 196, height: 236 });
    expect(keptInView(REFUSED, 259, MARGIN)).toEqual({ contentY: 196, height: 140 });
    expect(keptInView(REFUSED, 163, MARGIN)).toEqual(NAME);
  });

  it('falls straight to Mobile number, as the refusal and it span Your name too', () => {
    expect(keptInView({ ...REFUSED, focus: 'number' }, 259, MARGIN)).toEqual(NUMBER);
  });

  it('keeps a field taller than the room, whose top then shows, where no input reports the caret', () => {
    expect(keptInView(PLAIN, 100, MARGIN)).toEqual(NAME);
    expect(offsetAboveSend({ ...PLAIN, room: 100, offset: 0, margin: MARGIN })).toBe(240);
  });
});

describe('a number group taller than the room (sc-97734, stacked at the largest text)', () => {
  // Country code row 348-420, Mobile number input 432-500, its line to 520: one group, 348 to 520.
  const STACKED: EventFields = {
    ...PLAIN,
    focus: 'number',
    number: { contentY: 348, height: 172 },
    input: { contentY: 432, height: 68 },
  };

  it('keeps Mobile number with its line, not the Country code row above it', () => {
    expect(keptInView(STACKED, 120, MARGIN)).toEqual({ contentY: 432, height: 88 });
  });

  it('rests the input above the keys, its bottom a margin above Send code', () => {
    const y = offsetAboveSend({ ...STACKED, room: 120, offset: 0, margin: MARGIN });
    expect(y).not.toBeNull();
    expect(500 - (y ?? 0)).toBeLessThanOrEqual(120 - MARGIN);
    expect(432 - (y ?? 0)).toBeGreaterThanOrEqual(0);
  });

  it('keeps the input alone where even it and its line do not fit', () => {
    expect(keptInView(STACKED, 80, MARGIN)).toEqual({ contentY: 432, height: 68 });
  });

  it('keeps Your name taller than the room as its input and line, not its label', () => {
    const input = { contentY: 264, height: 52 };
    const name = { ...PLAIN, input };
    expect(keptInView(name, 100, MARGIN)).toEqual({ contentY: 264, height: 72 });
    expect(keptInView(name, 70, MARGIN)).toEqual(input);
  });
});

describe('where the scroll rests with the keys up (sc-97734)', () => {
  it('scrolls the tile and the heading under the top bar until the number row clears Send code', () => {
    expect(offsetAboveSend({ ...PLAIN, room: 300, offset: 0, margin: MARGIN })).toBe(144);
  });

  it('stays put when both already show, as on a tall screen', () => {
    expect(offsetAboveSend({ ...PLAIN, room: 520, offset: 0, margin: MARGIN })).toBeNull();
    expect(
      offsetAboveSend({ ...PLAIN, focus: 'number', room: 300, offset: 144, margin: MARGIN }),
    ).toBeNull();
  });

  it('rests Your name on Send code where only it fits, so the number row is wholly below', () => {
    expect(offsetAboveSend({ ...PLAIN, room: 200, offset: 0, margin: MARGIN })).toBe(148);
    expect(NUMBER.contentY).toBeGreaterThanOrEqual(148 + 200);
  });

  it('leaves Mobile number where it already shows when only it fits', () => {
    expect(
      offsetAboveSend({
        ...PLAIN,
        focus: 'number',
        room: 200,
        offset: NAME.contentY,
        margin: MARGIN,
      }),
    ).toBeNull();
    expect(
      offsetAboveSend({ ...PLAIN, focus: 'number', room: 200, offset: 0, margin: MARGIN }),
    ).toBe(244);
  });

  it('brings the refusal back with the fields after a refused Send code', () => {
    expect(offsetAboveSend({ ...REFUSED, room: 300, offset: 0, margin: MARGIN })).toBe(144);
    expect(offsetAboveSend({ ...REFUSED, room: 280, offset: 300, margin: MARGIN })).toBe(164);
  });

  it('never scrolls above the top, and leaves both alone wherever they already show', () => {
    expect(offsetAboveSend({ ...PLAIN, room: 600, offset: 300, margin: MARGIN })).toBe(0);
    expect(offsetAboveSend({ ...PLAIN, room: 440, offset: 40, margin: MARGIN })).toBeNull();
  });
});

describe("what the step's dock rule is given (sc-97734, AC bullet 3)", () => {
  // Send code, 60 tall, docked: the lift's room is the room to the keys less the bar. Undocked, it is the whole room.
  const SEND = 60;
  const docked = (room: number) => ({ room: room + SEND, bar: SEND, margin: MARGIN });
  const inline = (room: number) => ({ room, bar: SEND, margin: MARGIN });

  it('is the focused field block, label and line included, whatever the lift keeps', () => {
    expect(focusedBlock(PLAIN)).toBe(NAME);
    expect(focusedBlock({ ...PLAIN, focus: 'number' })).toBe(NUMBER);
    expect(focusedBlock(REFUSED)).toBe(NAME);
  });

  it('keeps Send code docked wherever that block fits above it, the two fields kept where the room left holds them', () => {
    expect(keptInView(PLAIN, 240, MARGIN).height).toBe(180);
    expect(barFits({ ...docked(240), field: focusedBlock(PLAIN).height })).toBe(true);
    expect(keptInView(PLAIN, 140, MARGIN)).toEqual(NAME);
    expect(barFits({ ...docked(140), field: focusedBlock(PLAIN).height })).toBe(true);
  });

  it('undocks Send code where the field block plus Send code exceed the room', () => {
    // The SE in Portuguese at the largest text: 100 above a docked Send code, the field block 84 plus its margins and the bar is 168.
    expect(keptInView(PLAIN, 100, MARGIN)).toEqual(NAME);
    expect(barFits({ ...docked(100), field: focusedBlock(PLAIN).height })).toBe(false);
  });

  it('docks Send code again from the undocked frame wherever the field fits under it, though the kept span does not', () => {
    // Rotated back to portrait, or the keys shrinking under an undocked bar: the frame reaches the keys. In a room of 204 to 263 the span fits and span plus Send code does not, yet Your name plus Send code does.
    for (const room of [204, 230, 263]) {
      const kept = keptInView(PLAIN, room, MARGIN);
      expect(kept.height).toBe(180);
      expect(barFits({ ...inline(room), field: kept.height })).toBe(false);
      expect(barFits({ ...inline(room), field: focusedBlock(PLAIN).height })).toBe(true);
    }
    expect(barFits({ ...inline(167), field: focusedBlock(PLAIN).height })).toBe(false);
  });
});

describe('what the dock is told on the event step (sc-97734)', () => {
  const fields = { refusal: null, name: NAME, number: NUMBER };

  it('is the name block with no field reporting focus and Your name the last one focused', () => {
    expect(dockedHeight(fields, null, 'name')).toBe(NAME.height);
  });

  it('is the number block with no field reporting focus and the number row the last one focused', () => {
    expect(dockedHeight(fields, null, 'number')).toBe(NUMBER.height);
  });

  it('follows the field that does report focus over the last one', () => {
    expect(fieldInFocus(fields, { contentY: NUMBER.contentY + 20, height: 40 }, 'name')).toBe(
      'number',
    );
    expect(fieldInFocus(fields, { contentY: NAME.contentY + 20, height: 40 }, 'number')).toBe(
      'name',
    );
    expect(
      dockedHeight(
        { ...fields, name: { ...NAME, height: 204 } },
        { contentY: NAME.contentY, height: 40 },
        'number',
      ),
    ).toBe(204);
  });
});

describe('"Signed out." stays in view with the focused field (sc-108230, ux #108226)', () => {
  // "Signed out." at 0, the heading under it, the door code's field at 140 to 224.
  const FIELD = { contentY: 140, height: 84 };
  const at = (offset: number, room: number) =>
    offsetKeepingStatus({ offset, status: 0, field: FIELD, room, margin: MARGIN });

  it('brings the status back down where the field shows with it', () => {
    expect(at(120, 300)).toBe(0);
    expect(at(0, 300)).toBe(0);
  });

  it('scrolls only as far as the field’s whole box where both do not fit', () => {
    expect(at(0, 200)).toBe(224 + MARGIN - 200);
    expect(at(140, 200)).toBe(224 + MARGIN - 200);
  });

  it('shows the field’s top where not even its box fits', () => {
    expect(at(0, 60)).toBe(140);
  });

  it('leaves a status lower down where it is, the field in view', () => {
    expect(
      offsetKeepingStatus({ offset: 40, status: 60, field: FIELD, room: 300, margin: MARGIN }),
    ).toBe(40);
  });
});

describe('after a sign-out, a number group taller than the room keeps Mobile number with its line (sc-116575)', () => {
  // "Signed out." at 0; Country code row 348-420, Mobile number input 432-500, its line to 520; 120pt of room (the lead's case on PR #4827).
  const STACKED: EventFields = {
    ...PLAIN,
    focus: 'number',
    number: { contentY: 348, height: 172 },
    input: { contentY: 432, height: 68 },
  };
  const room = 120;
  const rest = (offset: number) =>
    offsetKeepingStatus({
      offset,
      status: 0,
      field: focusedInView(STACKED, room, MARGIN),
      room,
      margin: MARGIN,
    });

  it('keeps the status with Mobile number and its line, not the Country code row', () => {
    expect(focusedInView(STACKED, room, MARGIN)).toEqual({ contentY: 432, height: 88 });
  });

  it('rests with Mobile number and its line between the top bar and the keys, from any offset', () => {
    for (const offset of [0, 200, 432]) {
      const y = rest(offset);
      expect(432 - y).toBeGreaterThanOrEqual(0);
      expect(520 - y).toBeLessThanOrEqual(room - MARGIN);
    }
  });

  it('keeps the whole focused block where it fits, as sc-108230 left it', () => {
    expect(focusedInView({ ...STACKED, focus: 'name' }, room, MARGIN)).toEqual(NAME);
    expect(focusedInView(STACKED, 240, MARGIN)).toEqual(STACKED.number);
  });
});

describe('a refused Mobile number at the largest text keeps its typed text and its line above the keys (sc-97734, pm 1 Dec)', () => {
  // QA on the iPhone SE in Portuguese: the box 261 pt tall with its label inside, 286 pt between the top bar and the keys' toolbar.
  const ROOM = 286;
  const box = { contentY: 400, height: 261 };
  const refused: EventFields = {
    ...PLAIN,
    focus: 'number',
    number: { contentY: 120, height: 679 },
    input: box,
    textTop: 190,
  };

  it('keeps the typed text and the line, the label scrolled up, where the box and the line do not fit', () => {
    expect(keptInView(refused, ROOM, MARGIN)).toEqual({ contentY: 590, height: 209 });
  });

  it('rests the line wholly above the keys and the typed text below the top bar', () => {
    const y = offsetAboveSend({ ...refused, room: ROOM, offset: 0, margin: MARGIN }) ?? 0;
    expect(799 - y).toBeLessThanOrEqual(ROOM - MARGIN);
    expect(590 - y).toBeGreaterThanOrEqual(MARGIN);
  });

  it('keeps the box with its line where both fit, its label in view', () => {
    expect(keptInView(refused, 440, MARGIN)).toEqual({ contentY: 400, height: 399 });
  });

  it('keeps the typed text alone where neither the line nor the whole box fits, as on its side', () => {
    expect(keptInView(refused, 200, MARGIN)).toEqual({ contentY: 590, height: 71 });
  });

  it('rests the typed text alone above the keys on its side, not the label', () => {
    const room = 200;
    const y = offsetAboveSend({ ...refused, room, offset: 0, margin: MARGIN }) ?? 0;
    expect(661 - y).toBeLessThanOrEqual(room - MARGIN);
    expect(590 - y).toBeGreaterThanOrEqual(MARGIN);
  });

  it('keeps the box alone where it fits but a line taller than the room never can, as in portrait', () => {
    const tallLine = { ...refused, number: { contentY: 120, height: 1090 } };
    expect(keptInView(tallLine, 320, MARGIN)).toEqual(box);
  });

  it('keeps the box as before while no line shows', () => {
    const typing = { ...refused, number: { contentY: 120, height: 541 } };
    expect(keptInView(typing, ROOM, MARGIN)).toEqual(box);
  });
});
