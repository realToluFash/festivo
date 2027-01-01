import { describe, expect, it } from 'vitest';

import {
  type Row,
  atWholeControl,
  blankUnder,
  cutByFoot,
  cutByHead,
  inPage,
  isCut,
  isInSight,
  isPast,
  lastInSight,
  restAt,
  rowsIn,
  showing,
  whoIsCut,
  wholesOf,
} from './wholeRows.ts';

/** As screens 170 and 172 measure them: To, By with its sentence, Message title. */
const DRAWN: readonly Row[] = [
  { y: 0, high: 57, parts: [] },
  { y: 57, high: 93, parts: [] },
  { y: 150, high: 52, parts: [] },
];
const ROOM = 203;
const CHIP = { y: 74, high: 67 };
const rest = (y: number, foot: number | null = null, byHand = false) =>
  restAt(DRAWN, { y, room: ROOM, foot, byHand });

describe('where the views stand', () => {
  const places = new Map([
    ['by', { y: 57, high: 93 }],
    ['to', { y: 0, high: 57 }],
    ['to/line', { y: 10, high: 36 }],
    ['to/line/one', { y: 6.5, high: 23 }],
    ['to/line/one/who', { y: 1, high: 22 }],
    ['by/line', { y: 10, high: 43 }],
    ['by/line/email', { y: 0, high: 43 }],
    ['message', { y: 202, high: 120 }],
  ]);

  it('is told from the page’s top, through whatever holds them', () => {
    const spans = inPage(places);

    expect(spans.get('by/line/email')).toEqual({ y: 67, high: 43 });
  });

  it('says who it is to is cut by the head or by the foot, and not by a page pulled down', () => {
    const spans = inPage(places);
    const cut = (y: number, room: number) => whoIsCut(spans, y, room);

    expect([cut(17.5, 100), cut(18, 100), cut(-30, 40)]).toEqual([false, true, false]);
    expect([cut(0, 39), cut(0, 38), cut(0, 0)]).toEqual([false, true, false]);
    expect(whoIsCut(new Map(), 500, 10)).toBe(false);
  });

  it('has the rows down the page with the controls in each, and no message among them', () => {
    expect(rowsIn(inPage(places), new Set(['by/line/email']))).toEqual([
      { y: 0, high: 57, parts: [] },
      { y: 57, high: 93, parts: [{ y: 67, high: 43 }] },
    ]);
  });

  it('has who a row is to and when it is counted again among them where a page is left at words', () => {
    const spans = inPage(new Map([...places, ['to/recounts', { y: 46, high: 11 }]]));
    const parts = (atWords?: boolean) => rowsIn(spans, new Set(), atWords)[0]?.parts;

    expect(parts()).toEqual([]);
    expect(parts(true)).toEqual([
      { y: 17.5, high: 22 },
      { y: 46, high: 11 },
    ]);
  });
});

describe('what the head cuts', () => {
  it('is a row that is neither all in sight nor all out of it', () => {
    const cut = (y: number) => cutByHead(DRAWN, y, ROOM)?.y ?? null;

    expect([-20, 0, 1, 57, 150, 202, 400].map(cut)).toEqual(Array(7).fill(null));
    expect([2, 55, 59, 148, 152, 200].map(cut)).toEqual([0, 0, 57, 57, 150, 150]);
  });

  it('is a line of a row that is taller than the room, and nothing while more of a line is coming', () => {
    const tall: Row = {
      y: 0,
      high: 300,
      parts: [
        { y: 40, high: 50 },
        { y: 40, high: 50 },
        { y: 100, high: 50 },
      ],
    };
    const wholes = wholesOf([tall, { y: 300, high: 40, parts: [] }], 120);

    expect(wholes).toEqual([
      { y: 0, high: 100 },
      { y: 100, high: 200 },
      { y: 300, high: 40, parts: [] },
    ]);
    expect([30, 150, 181, 190].map((y) => cutByHead(wholes, y, 120)?.y ?? null)).toEqual([
      0,
      null,
      null,
      100,
    ]);
  });
});

describe('a control of a row that is taller than the page (WG-13)', () => {
  const wholes = wholesOf([{ y: 0, high: 300, parts: [CHIP, { y: 142, high: 100 }] }], 122);

  it('is cut while some of it is out of sight, by either edge, and a caret’s nudge is no cut', () => {
    const cut = (y: number) => isCut(CHIP, y, 122);

    expect([0, 17, 19, 74, 78, 79, 139, 142].map(cut)).toEqual([
      true,
      true,
      false,
      false,
      false,
      true,
      true,
      false,
    ]);
    expect(isCut(CHIP, 0, 74)).toBe(false);
  });

  it('has the page rest where all of it is seen, or its start where it is taller than the page', () => {
    const at = (y: number, room = 122) => atWholeControl(wholes, [CHIP], y, room);

    expect([at(0), at(10), at(19), at(142)]).toEqual([19, 19, 19, 142]);
    expect(at(0, 60)).toBe(0);
    expect(at(20, 60)).toBe(CHIP.y);
    expect(atWholeControl([{ y: 0, high: 100 }], [CHIP], 0, 122)).toBe(0);
  });

  it('is brought to the page’s top by focus, and not past it to the next line', () => {
    expect(showing(wholes, CHIP, 0, 122)).toBe(CHIP.y);
  });
});

describe('where the page comes to rest', () => {
  it('is a whole row at its top: back to one it cuts', () => {
    expect([0, 20, 57, 70, 149, 180, 202, 260].map((y) => rest(y))).toEqual([
      0, 0, 57, 57, 149, 150, 202, 260,
    ]);
  });

  it('is on past it where going back would put the end of what is typed under the keys', () => {
    expect(rest(70, 270)).toBe(150);
    expect(rest(70, 260)).toBe(57);
    expect(rest(70, 400)).toBe(57);
  });

  it('is where iOS moved it for the caret to show, while something is typed', () => {
    expect([154, 155].map((y) => rest(y, 350))).toEqual([154, 150]);
    expect([rest(154), rest(154, null, true)]).toEqual([150, 150]);
  });

  it('is at the nearer edge of what a hand let go of', () => {
    expect([20, 40, 90, 110].map((y) => rest(y, null, true))).toEqual([0, 57, 57, 150]);
  });

  it('can be the end of the page, which has the blank for it', () => {
    expect(blankUnder(DRAWN, 150, ROOM)).toBe(0);
    expect(blankUnder(DRAWN, ROOM + 57, ROOM)).toBe(0);
    expect(blankUnder(DRAWN, ROOM + 100, ROOM)).toBe(50);
    expect(blankUnder(DRAWN, ROOM + 160, ROOM)).toBe(42);
    expect(blankUnder(DRAWN, ROOM + 500, ROOM)).toBe(0);
  });
});

describe('a page that a screen reader scrolled', () => {
  it('goes on past the row it cuts, to keep the one it was scrolled for', () => {
    const at = (y: number, room: number) =>
      restAt(DRAWN, { y, room, foot: lastInSight(DRAWN, y, room), byHand: false });

    expect(restAt(DRAWN, { y: 35, room: 167, foot: null, byHand: false })).toBe(0);
    expect(at(35, 167)).toBe(57);
    expect(at(20, 167)).toBe(0);
    expect(lastInSight(DRAWN, 180, 20)).toBeNull();
  });
});

describe('a row that is brought into sight', () => {
  it('is there to stay once its top is, where it is taller than the room', () => {
    const tall = [{ y: 40, high: 300 }];
    const one = { y: 40, high: 300 };

    expect([0, 40, 90].map((y) => showing(tall, one, y, 120))).toEqual([40, null, 40]);
    expect([0, 40].map((y) => isInSight(one, y, 120))).toEqual([false, true]);
  });

  const show = (at: number, y: number, room = ROOM) =>
    showing(DRAWN, DRAWN[at] ?? { y: 0, high: 0 }, y, room);

  it('stays where it is whole, and comes down to its own top', () => {
    expect([show(1, 0), show(1, 57), show(0, 150), show(1, 202)]).toEqual([null, null, 0, 57]);
  });

  it('comes up from under the foot with a whole row at the head', () => {
    expect(show(2, 0, 180)).toBe(57);
    expect(show(2, 0, 100)).toBe(150);
  });
});

describe('what the foot cuts', () => {
  it('is the row that starts in sight and ends under it, but for the one at the top', () => {
    const cut = (y: number, room: number) => cutByFoot(DRAWN, y, room)?.y ?? null;

    expect([cut(0, 203), cut(0, 202), cut(0, 201), cut(0, 200)]).toEqual([null, null, null, 150]);
    expect([cut(0, 151), cut(0, 150), cut(0, 57), cut(0, 56)]).toEqual([150, null, null, null]);
    expect([cut(57, 60), cut(40, 60), cut(-20, 56)]).toEqual([null, 57, null]);
  });

  it('is a line of a row that is taller than the room', () => {
    const lines = wholesOf(
      [
        {
          y: 0,
          high: 158,
          parts: [
            { y: 2, high: 40 },
            { y: 100, high: 51 },
          ],
        },
      ],
      140,
    );

    expect(cutByFoot(lines, 0, 140)?.y).toBe(100);
  });

  it('knows the band is past once none of it is in sight', () => {
    const band = { y: 0, high: 158 };

    expect([0, 100, 156, 157, 300].map((y) => isPast(band, y))).toEqual([
      false,
      false,
      false,
      true,
      true,
    ]);
    expect(isPast(undefined, 300)).toBe(false);
  });
});
