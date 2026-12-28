import { describe, expect, it } from 'vitest';

import {
  TITLE_ROW_SIDE,
  backRoomIsLaid,
  backRoomStands,
  backScale,
  backWordSize,
  backWidth,
  buttonWidth,
  headerForm,
  pillBack,
  pillTextSize,
  pillWidth,
  titleOnItsRow,
  titleSlot,
} from './focusedHeader.ts';

const at = (scale: number, ...widths: number[]) => widths.map((width) => width * scale);

describe('the header takes the first form that holds every word whole', () => {
  it('keeps one row at the default size, as main', () => {
    const lefts = at(1, 55.4).map(buttonWidth);
    const verb = buttonWidth(39.1);

    expect(headerForm({ width: 402, lefts, verb, words: at(1, 47.9), space: 3.2 }).form).toBe(
      'row',
    );
  });

  it('lets the title take a second line between the sides before it leaves the row', () => {
    const lefts = [buttonWidth(63.6)];
    const verb = buttonWidth(90.7);
    const words = at(1, 68.3, 14.3, 33.6, 20.4, 47.3);

    expect(titleSlot(402, lefts[0] ?? 0, verb)).toBeCloseTo(175.7, 1);
    expect(headerForm({ width: 402, lefts, verb, words, space: 3.2 }).form).toBe('row');
  });

  it('puts the title under Cancel and the verb when its widest word has no room between them', () => {
    const s = 2.14;
    const lefts = at(s, 55.4).map(buttonWidth);
    const verb = buttonWidth(39.1 * s);

    expect(
      headerForm({ width: 402, lefts, verb, words: at(s, 63.9, 79.1), space: 3.2 * s }).form,
    ).toBe('under');
  });

  it('puts French Nom under Annuler and Enregistrer at the ninth step', () => {
    const s = 2.14;

    expect(
      headerForm({
        width: 402,
        lefts: [buttonWidth(63.6 * s)],
        verb: buttonWidth(90.7 * s),
        words: at(s, 38.7),
        space: 3.2 * s,
      }).form,
    ).toBe('under');
  });

  it('stacks three rows when Cancel and the verb cannot share one', () => {
    const s = 3.12;
    const words = at(s, 68.3, 14.3, 33.6, 20.4, 47.3);

    expect(
      headerForm({
        width: 402,
        lefts: [buttonWidth(63.6 * s)],
        verb: buttonWidth(90.7 * s),
        words,
        space: 3.2 * s,
      }).form,
    ).toBe('stacked');
  });

  it('stacks French Nom on a 360 Android phone at 200 percent', () => {
    expect(
      headerForm({
        width: 360,
        lefts: [buttonWidth(63.6 * 2)],
        verb: buttonWidth(90.7 * 2),
        words: at(2, 38.7),
        space: 6.4,
      }).form,
    ).toBe('stacked');
  });

  it('shortens a back label to Back before the title leaves the row', () => {
    const s = 2.14;
    const lefts = [backWidth(159 * s, s), backWidth(38.7 * s, s)];

    expect(
      headerForm({ width: 402, lefts, verb: 0, words: at(s, 41.9, 39.4), space: 3.2 * s }),
    ).toEqual({ form: 'row', at: 1 });
  });

  it('shortens a back label to Back before the title takes a second line, as main', () => {
    const lefts = [backWidth(159, 1), backWidth(38.7, 1)];

    expect(
      headerForm({ width: 402, lefts, verb: 0, words: at(1, 60, 60, 60), space: 3.2 }),
    ).toEqual({ form: 'row', at: 1 });
  });

  it('keeps a back label whole at the default size while the title fits beside it', () => {
    const lefts = [backWidth(159, 1), backWidth(38.7, 1)];

    expect(
      headerForm({ width: 402, lefts, verb: 0, words: at(1, 41.9, 39.4), space: 3.2 }),
    ).toEqual({
      form: 'row',
      at: 0,
    });
  });
});

describe('the title on its own row', () => {
  it('keeps its full size when its widest word fits the row', () => {
    expect(titleOnItsRow(3.12, 213, 402)).toBeCloseTo(53.04, 2);
  });

  it('steps down to fit its widest word, never below 17', () => {
    expect(titleOnItsRow(3.12, 400, 402)).toBe(48);
    expect(titleOnItsRow(3.12, 4000, 402)).toBe(17);
  });
});

describe('the Back pill', () => {
  it('draws its word in full when the pill fits its room', () => {
    expect(pillTextSize(3.12, 259.6, 362)).toBeCloseTo(46.8, 1);
  });

  it('steps its word down to fit beside the bell, never below 15', () => {
    expect(pillTextSize(3.12, 278.2, 318)).toBe(40);
    expect(pillTextSize(3.12, 2780, 318)).toBe(15);
  });
});

describe('a back’s word', () => {
  it('grows with the text past twice its size', () => {
    expect(backScale(3.12, null)).toBe(3.12);
    expect(backScale(1, null)).toBe(1);
  });

  it('grows no larger than a title drawn above it', () => {
    expect(backScale(3.12, 30)).toBe(2);
  });
});

describe('a back’s size and room', () => {
  const back = pillBack(3.12);

  it('keeps its full size when it fits, and a point of slack keeps it there', () => {
    expect(backWordSize(back, 259.6, 362)).toBeCloseTo(46.8, 1);
    expect(backWordSize(back, 259.6, 344.8)).toBeCloseTo(46.8, 1);
    expect(backWordSize(back, 259.6, 343.7)).toBeLessThan(46.8);
    expect(backRoomIsLaid(back, 259.6, back.full, 362)).toBe(true);
  });

  it('steps down only when squeezed narrower than its words', () => {
    expect(backWordSize(back, 278.2, 318)).toBe(40);
    expect(backRoomIsLaid(back, 278.2, 40, 315.8)).toBe(false);
    expect(backRoomIsLaid(back, 278.2, 40, 300)).toBe(true);
  });

  it('sizes the French Settings label to the room before the bell at AX5', () => {
    const accountBack = pillBack(43 / 15);
    const word = 153.5;
    const room = 229.6;
    const size = backWordSize(accountBack, word, room);

    expect(size).toBe(41);
    expect(pillWidth(accountBack, word, size)).toBeLessThanOrEqual(room);
    expect(pillWidth(accountBack, word, size + 1)).toBeGreaterThan(room);
  });

  it('stops at 15 for a word wider than the window', () => {
    expect(backWordSize(back, 2780, 318)).toBe(15);
  });

  it('keeps a room laid at full once the word is measured, so a word wider than it still steps down (sc-74113)', () => {
    expect(backRoomStands(back, { size: back.full, word: null }, 278.2)).toBe(true);
    expect(backRoomStands(back, { size: back.full, word: 259.6 }, 278.2)).toBe(true);
  });

  it('drops a room laid stepped down for another width, so a stale width never holds the pill small (sc-74113)', () => {
    expect(backRoomStands(back, { size: 15, word: 2780 }, 259.6)).toBe(false);
    expect(backRoomStands(back, { size: 40, word: 278.2 }, 278.2)).toBe(true);
  });
});

describe('Record a reply on a 375 dp Android phone at 200%', () => {
  const bar = { width: 375, lefts: [132], verb: 103.333, words: [115.667, 17, 80], space: 8 };

  it('leaves the row when the widest word is as wide as the room, which Android breaks', () => {
    expect(titleSlot(375, 132, 103.333)).toBeCloseTo(115.667, 3);
    expect(headerForm({ ...bar, pixelRatio: 3 }).form).toBe('under');
  });

  it('keeps the row for a word clear of the room by more than a pixel', () => {
    expect(headerForm({ ...bar, words: [115, 17, 80], pixelRatio: 3 }).form).toBe('row');
  });

  it('keeps the row for the same widths with no pixel ratio, as on an iPhone', () => {
    expect(headerForm({ ...bar, words: [115.666, 17, 80] }).form).toBe('row');
  });

  it('steps a title down on its own row when its widest word is as wide as that row', () => {
    const row = 375 - 2 * TITLE_ROW_SIDE;

    expect(titleOnItsRow(2, row, 375)).toBe(34);
    expect(titleOnItsRow(2, row, 375, 3)).toBe(33);
  });
});
