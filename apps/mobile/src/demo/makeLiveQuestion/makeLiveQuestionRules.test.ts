import { describe, expect, it } from 'vitest';

import {
  CLOSED,
  type Seen,
  brokenWhereNeeded,
  follows,
  footOf,
  isFound,
  isWhole,
  opensAt,
  reduceAsk,
  roomIn,
  searchOf,
  showsWhole,
  tried,
  widthOf,
  widthsFor,
} from './makeLiveQuestionRules.ts';
import { BREAKS, CONFIRM_LINE } from './makeLiveQuestionWords.ts';

describe('the question’s turns', () => {
  it.each([
    ['made', { at: 'closed' }],
    ['blocked', { at: 'closed' }],
    ['failed', { at: 'failed', turn: 2 }],
    ['renamed', { at: 'asking', turn: 2 }],
    ['madeByOther', { at: 'changed', turn: 2 }],
  ] as const)('answers %s, and a press has to begin anew where it stays', (outcome, after) => {
    const making = reduceAsk(opensAt('asking'), { do: 'confirm' });

    expect(reduceAsk(making, { do: 'answered', outcome })).toEqual(after);
  });

  it('goes back from everything but Making live, which nothing but its answer ends', () => {
    for (const at of ['asking', 'failed', 'changed'] as const)
      expect(reduceAsk(opensAt(at), { do: 'keep' })).toEqual(CLOSED);
    const making = opensAt('making');
    for (const act of ['keep', 'confirm', 'open'] as const)
      expect(reduceAsk(making, { do: act })).toBe(making);
  });

  it('asks nothing of a message that is only read', () => {
    const changed = opensAt('changed');

    expect(reduceAsk(changed, { do: 'confirm' })).toBe(changed);
  });
});

describe('the question’s size', () => {
  const found = (widths: readonly number[], needs: number) => {
    let search = searchOf(widths);
    let looks = 0;
    while (!isFound(search)) {
      search = tried(search, widthOf(search) >= needs);
      looks += 1;
    }

    return { width: widthOf(search), looks };
  };

  it('is 320 wide where all of it fits, and wider only as far as it needs', () => {
    const side = widthsFor({ across: 1194, word: 200, phone: false, larger: false });

    expect(found(side, 0).width).toBe(320);
    expect(found(side, 890).width).toBe(920);
    expect(
      found(widthsFor({ across: 834, word: 200, phone: false, larger: false }), 570).width,
    ).toBe(600);
    expect(found(side, 9999).width).toBe(1154);
    expect(found(side, 890).looks).toBeLessThan(8);
  });

  it('starts from its widest word, and never comes nearer than 20 to the window’s sides', () => {
    expect(widthsFor({ across: 834, word: 481, phone: false, larger: false })[0]).toBe(560);
    expect(widthsFor({ across: 375, word: 480, phone: false, larger: false })).toEqual([335]);
    expect(widthsFor({ across: 320, word: 100, phone: false, larger: false })).toEqual([280]);
    expect(widthsFor({ across: 393, word: 100, phone: true, larger: true })).toEqual([353]);
  });

  it('starts from 400 for larger text on a tablet, and grows from there', () => {
    const side = widthsFor({ across: 1194, word: 200, phone: false, larger: true });
    const upright = widthsFor({ across: 834, word: 200, phone: false, larger: true });

    expect(found(side, 0).width).toBe(400);
    expect(found(side, 890).width).toBe(920);
    expect(found(upright, 570).width).toBe(600);
    expect(widthsFor({ across: 400, word: 200, phone: false, larger: true })).toEqual([360]);
  });

  it('stays as wide as it is where a new name still fits there', () => {
    const widths = widthsFor({ across: 834, word: 200, phone: false, larger: false });

    expect(widthOf(tried(searchOf(widths, 600), true))).toBe(600);
    expect(widthOf(tried(searchOf(widths, 600), false))).toBeGreaterThan(600);
    expect(widthOf(searchOf(widths, 335))).toBe(320);
  });

  it('stands in the middle, and otherwise ends 20 from the foot', () => {
    const phone = { across: 360, down: 640, top: 36, foot: 20 };

    expect(roomIn(phone)).toBe(584);
    expect(footOf(300, phone)).toBe(170);
    expect(footOf(686, phone)).toBe(20);
    expect(footOf(584, phone)).toBe(20);
    expect(footOf(574, phone)).toBe(30);
  });
});

describe('a button that takes a press', () => {
  const button = { y: 550, high: 60 };
  const seen = (offset: number): Seen => ({ offset, room: 584, content: 686 });

  it('is whole, clear of the faded edge', () => {
    expect(follows(seen(0))).toBe(true);
    expect(isWhole(button, seen(0))).toBe(false);
    expect(isWhole({ y: 480, high: 60 }, seen(0))).toBe(false);
    expect(isWhole({ y: 470, high: 60 }, seen(0))).toBe(true);
    expect(isWhole(button, seen(102))).toBe(true);
    expect(isWhole({ y: 90, high: 60 }, seen(102))).toBe(false);
  });

  it('is not whole before the question has been laid out', () => {
    expect(isWhole({ y: 0, high: 0 }, seen(0))).toBe(false);
    expect(isWhole(button, { offset: 0, room: 0, content: 0 })).toBe(false);
  });

  it('is shown at the question’s end, or by itself where the end has no room for it', () => {
    expect(showsWhole(button, seen(0))).toBe(102);
    expect(showsWhole({ y: 300, high: 80 }, { offset: 0, room: 150, content: 600 })).toBe(280);
  });

  it('has no faded edge over the blank a question ends on', () => {
    expect(follows(seen(86))).toBe(false);
    expect(follows(seen(84))).toBe(true);
  });
});

describe('a word wider than its line', () => {
  const at = (width: number) => (word: string) => word.length > width;

  it('breaks where the linguist settled it, the hyphen at the line’s end and the apostrophe kept', () => {
    expect(brokenWhereNeeded(CONFIRM_LINE.fr, BREAKS.fr, at(10))).toBe(
      'Les invités pourront voir l’évé-\nnement avec leur lien personnel. L’organi-\nsateur envoie les invitations à part. L’évé-\nnement ne peut pas redevenir un brouillon.',
    );
    expect(brokenWhereNeeded(CONFIRM_LINE.es, BREAKS.es, at(11))).toContain(
      'las invitacio-\nnes por',
    );
  });

  it('is kept whole wherever it fits', () => {
    for (const language of ['en', 'es', 'fr', 'pt'] as const)
      expect(brokenWhereNeeded(CONFIRM_LINE[language], BREAKS[language], at(14))).toBe(
        CONFIRM_LINE[language],
      );
  });

  it('is left to the platform where nobody has settled a break', () => {
    expect(brokenWhereNeeded(CONFIRM_LINE.pt, BREAKS.pt, at(3))).toBe(CONFIRM_LINE.pt);
  });
});
