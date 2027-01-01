import { describe, expect, it } from 'vitest';

import { type Spot, type Stand, anchorOf, buttonsOf, held, nameRow } from './holding.ts';
import { pressGuard } from './pressGuard.ts';

const spots = (all: Record<string, readonly [top: number, tall: number]>) =>
  new Map<string, Spot>(Object.entries(all).map(([key, [top, tall]]) => [key, { top, tall }]));
const stand = (
  offset: number,
  all: Record<string, readonly [number, number]>,
  drops: Record<string, number> = {},
): Stand => ({ offset, tall: 600, spots: spots(all), drops });
const none = { first: null, worked: null, rows: [] };

describe('what keeps its place', () => {
  const was = stand(300, { tray: [100, 250], a: [400, 200], b: [612, 200], far: [1000, 200] });

  it('is the tray being dished while any of it is in view, and then the dish worked on', () => {
    expect(anchorOf(was, was.spots, { first: 'tray', worked: 'b' })).toBe('tray');
    expect(anchorOf({ ...was, offset: 350 }, was.spots, { first: 'tray', worked: 'b' })).toBe('b');
  });

  it('is the highest thing in view otherwise, whole if one is', () => {
    expect(anchorOf(was, was.spots, none)).toBe('a');
    expect(anchorOf(was, was.spots, { first: null, worked: 'far' })).toBe('a');
    expect(anchorOf({ ...was, offset: 450 }, was.spots, none)).toBe('b');
    expect(anchorOf(was, spots({ b: [212, 200] }), { first: 'tray', worked: 'a' })).toBe('b');
  });
});

describe('a change over the dish worked on', () => {
  const was = stand(500, { tray: [0, 400], jollof: [450, 190], curry: [652, 190] });

  it('goes by without moving it', () => {
    const now = {
      spots: spots({ tray: [0, 400], jollof: [450, 271], curry: [733, 190] }),
      content: 2000,
    };

    expect(held(was, now, { first: 'tray', worked: 'curry', rows: [] })).toEqual({
      offset: 581,
      drops: {},
      moved: ['tray', 'jollof'],
    });
  });

  it('keeps to the half pixel', () => {
    const now = { spots: spots({ jollof: [450, 270.5], curry: [732.5, 190] }), content: 2000 };
    const { offset } = held(was, now, { first: null, worked: 'curry', rows: [] });

    expect(732.5 - offset).toBe(652 - 500);
  });

  it('moves the dish and not the tray while the tray is in view', () => {
    const seen = { ...was, offset: 300 };
    const now = {
      spots: spots({ tray: [0, 400], jollof: [620, 190], curry: [822, 190] }),
      content: 2000,
    };

    expect(held(seen, now, { first: 'tray', worked: 'curry', rows: [] })).toEqual({
      offset: 300,
      drops: {},
      moved: ['jollof', 'curry'],
    });
  });

  it('stops at the list’s ends', () => {
    const now = { spots: spots({ curry: [100, 190] }), content: 2000 };
    const short = { spots: spots({ curry: [900, 190] }), content: 1100 };

    expect(held(was, now, { first: null, worked: 'curry', rows: [] }).offset).toBe(0);
    expect(held(was, short, { first: null, worked: 'curry', rows: [] }).offset).toBe(500);
  });
});

describe('two dishes beside each other', () => {
  const rows = [
    ['jollof', 'curry'],
    ['plantain', 'suya'],
  ];
  const keeps = { first: 'tray', worked: 'plantain', rows };
  const was = stand(500, {
    jollof: [450, 190],
    curry: [450, 190],
    plantain: [652, 300],
    suya: [652, 120],
  });
  const grown = {
    spots: spots({
      jollof: [450, 271],
      curry: [450, 190],
      plantain: [733, 300],
      suya: [733, 120],
    }),
    content: 2000,
  };

  it('the shorter keeps its place as the other grows over the dish worked on', () => {
    expect(held(was, grown, keeps)).toEqual({
      offset: 581,
      drops: { curry: 81 },
      moved: ['jollof'],
    });
  });

  it('it goes back to the row’s head as they are level again', () => {
    const after: Stand = { offset: 581, tall: 600, spots: grown.spots, drops: { curry: 81 } };

    expect(held(after, { spots: was.spots, content: 2000 }, keeps)).toEqual({
      offset: 500,
      drops: {},
      moved: ['jollof'],
    });
  });

  it('it stays at the head where the one worked on is what grows', () => {
    expect(held(was, grown, { ...keeps, worked: 'jollof' })).toEqual({
      offset: 500,
      drops: {},
      moved: ['plantain', 'suya'],
    });
  });
});

describe('the name row at the list’s edge', () => {
  const card = {
    full: 70,
    small: 48,
    rows: [
      { key: 'switch', top: 76, tall: 48 },
      { key: 'runOut', top: 134, tall: 44 },
    ],
  };

  it('has its count while that leaves the last buttons whole', () => {
    expect(nameRow(card, 0)).toEqual({ most: 86, counts: true, covered: [] });
    expect(nameRow(card, 64)).toEqual({ most: 86, counts: true, covered: ['switch'] });
  });

  it('gives the count up first, and then goes up with its card', () => {
    expect(nameRow(card, 65)).toMatchObject({ counts: false });
    expect(nameRow(card, 86)).toMatchObject({ counts: false });
    expect(Math.min(120, nameRow(card, 120).most) + card.small).toBe(134);
  });

  it('never lies on part of a button that can be pressed, wherever the list stands', () => {
    for (let past = 1; past < 200; past += 0.5) {
      const { most, counts, covered } = nameRow(card, past);
      const end = Math.min(past, most) + (counts ? card.full : card.small);
      for (const row of card.rows)
        if (!covered.includes(row.key)) expect(row.top).toBeGreaterThanOrEqual(end);
    }
  });
});

describe('a row whose buttons stand one over the other', () => {
  const row = (top: number, tall: number, within: string | null = null) => ({ top, tall, within });

  it('is each of its buttons, where they are in the card', () => {
    expect(
      buttonsOf({
        'times.5': row(24, 44, 'times'),
        runOut: row(260, 44),
        'times.10': row(68, 44, 'times'),
        times: row(60, 190),
        switch: row(0, 50),
      }),
    ).toEqual([
      { key: 'switch', top: 0, tall: 50 },
      { key: 'times.5', top: 84, tall: 44 },
      { key: 'times.10', top: 128, tall: 44 },
      { key: 'runOut', top: 260, tall: 44 },
    ]);
  });
});

describe('a press after a change', () => {
  const at = (...acts: readonly [time: number, act: 'shut' | 'down' | 'up'][]) => {
    let now = 0;
    const guard = pressGuard(() => now);
    for (const [time, act] of acts) {
      now = time;
      guard[act]();
    }

    return (time: number) => {
      now = time;

      return guard.allows();
    };
  };

  it('does nothing at 499 ms and acts at 500', () => {
    expect(at([1000, 'shut'], [1499, 'down'], [1560, 'up'])(1560)).toBe(false);
    expect(at([1000, 'shut'], [1500, 'down'], [1560, 'up'])(1560)).toBe(true);
  });

  it('does nothing where it was begun before the change, however late it is let go', () => {
    expect(at([900, 'down'], [1000, 'shut'], [1900, 'up'])(1900)).toBe(false);
  });

  it('counts from the latest change', () => {
    expect(at([1000, 'shut'], [1400, 'shut'])(1500)).toBe(false);
    expect(at([1000, 'shut'], [1400, 'shut'])(1900)).toBe(true);
  });

  it('by a key waits no longer for an early tap', () => {
    expect(at([1000, 'shut'], [1100, 'down'], [1150, 'up'])(1700)).toBe(true);
  });
});
