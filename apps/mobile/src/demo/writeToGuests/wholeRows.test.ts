import { describe, expect, it } from 'vitest';

import {
  type Row,
  blankUnder,
  cutByHead,
  inPage,
  restAt,
  rowsIn,
  showing,
  whoStarts,
  wholesOf,
} from './wholeRows.ts';

/** As screens 170 and 172 measure them: To, By with its sentence, Message title. */
const DRAWN: readonly Row[] = [
  { y: 0, high: 57, parts: [] },
  { y: 57, high: 93, parts: [] },
  { y: 150, high: 52, parts: [] },
];
const ROOM = 203;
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
    expect(whoStarts(spans)).toBe(17.5);
    expect(whoStarts(new Map())).toBe(Infinity);
  });

  it('has the rows down the page with the controls in each, and no message among them', () => {
    expect(rowsIn(inPage(places), new Set(['by/line/email']))).toEqual([
      { y: 0, high: 57, parts: [] },
      { y: 57, high: 93, parts: [{ y: 67, high: 43 }] },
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

describe('a row that is brought into sight', () => {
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
