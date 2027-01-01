import { describe, expect, it } from 'vitest';

import {
  type WentWords,
  courseCells,
  declinedCells,
  declinedTable,
  flagCells,
  noFlagsLine,
  nobodyWorked,
  ranOutCells,
  requestCells,
  requestTotal,
  sectionRows,
  serviceEndedLine,
  waitMinutes,
  wentColumns,
} from './howServiceWent.ts';

const words: WentWords = {
  say: (key, values) =>
    values == null ? key : `${key}(${Object.values(values).map(String).join(',')})`,
  locale: 'en-GB',
  timeZone: 'Africa/Lagos',
  item: (name) => name ?? 'chef',
  place: (place) => place.name ?? place.seats.join('-'),
  flag: (kind, code) => `${kind}:${code}`,
};

const course = {
  id: 'c1',
  name: 'Mains',
  firedAt: '2026-11-28T20:10:00+01:00',
  firstServedAt: null,
  lastServedAt: null,
  served: 0,
  due: 103,
  medianWait: null,
  longestWait: null,
  tablesBehind: 0,
};

describe('how service went', () => {
  it('rounds a wait to the nearest minute, half a minute up', () => {
    expect([0, 29.9, 30, 89, 90, 1060].map(waitMinutes)).toEqual([0, 0, 1, 1, 2, 18]);
  });

  it('says None for a course nobody was served and Not fired for one never sent', () => {
    expect(courseCells(course, words)).toEqual([
      'Mains',
      '20:10',
      'none',
      'none',
      'servedOf(0,103)',
      'none',
      'none',
      '0',
    ]);
    expect(courseCells({ ...course, firedAt: null }, words)).toEqual([
      'Mains',
      'notFired',
      'none',
      'none',
      'none',
      'none',
      'none',
      'none',
    ]);
  });

  it('gives every card a cell for each of its columns', () => {
    expect(courseCells(course, words)).toHaveLength(wentColumns('courses', words).length);
    expect(
      sectionRows(
        {
          id: null,
          name: null,
          tables: 1,
          served: 8,
          medianWait: 1100,
          trays: 6,
          done: 1,
          declined: 0,
          people: [{ name: 'Grace Udo', tables: 1, served: 8, trays: 6, done: 1, declined: 0 }],
        },
        words,
      ),
    ).toEqual({
      id: 'none',
      row: ['noSection', '1', '8', 'minutes(18)', '6', '1', '0'],
      people: [['Grace Udo', '1', '8', '', '6', '1', '0']],
    });
  });

  it('keeps each thing guests got instead on a line of its own', () => {
    const row = {
      item: 'Chicken',
      course: 'Mains',
      station: 'Grill',
      at: '2026-11-28T20:31:00+01:00',
      by: 'Tayo',
      availableAt: null,
      availableBy: null,
      instead: [
        { with: 'Fish', count: 6 },
        { with: null, count: 3 },
      ],
      chosen: 4,
    };

    expect(ranOutCells(row, words)).toEqual([
      'Chicken',
      'Mains',
      'Grill',
      'mark(20:31,Tayo)',
      'notAgain',
      ['insteadItem(Fish,6)', 'withoutItem(Chicken,3)'],
      '4',
    ]);
  });

  it('says None, not zero, for a flag no menu is checked against', () => {
    const flag = { kind: 'allergen', code: 'peanuts', guests: 4, served: 4 } as const;

    expect(flagCells({ ...flag, ruledOut: 0 }, words)[3]).toBe('0');
    expect(flagCells({ ...flag, code: 'other', ruledOut: null }, words)[3]).toBe('none');
  });

  it('adds the requests up, and quotes why one was declined', () => {
    const rows = [
      { kind: 'table', done: 8, declined: 1, open: 1 },
      { kind: 'other', done: 3, declined: 1, open: 0 },
    ] as const;

    expect(requestCells(rows[0], words)).toEqual(['kind.table', '8', '1', '1', '10']);
    expect(requestTotal(rows, words)).toEqual(['allRequests', '11', '2', '1', '14']);
    expect(
      declinedCells(
        { reason: 'None left', kind: 'table', table: null, at: course.firedAt, by: null },
        words,
      ),
    ).toEqual(['quoted(None left)', 'kind.table', 'none', '20:10', 'none']);
  });

  it('drops Declined by, heading and cell, once staff names are erased (sc-207713)', () => {
    const declined = [
      {
        reason: 'None left',
        kind: 'table' as const,
        table: { kind: 'table', name: 'Table 7', seats: [] },
        at: '2026-11-28T20:48:00+01:00',
        by: null,
      },
    ];
    const kept = declinedTable({ staffErased: false, declined }, words);
    const erased = declinedTable({ staffErased: true, declined }, words);

    expect(erased.columns).toEqual(kept.columns.slice(0, -1));
    expect(erased.rows).toEqual([kept.rows[0]?.slice(0, -1)]);
    expect(erased.rows[0]?.join()).toContain('None left');
  });

  it('says guest details were erased only once they were, else that no flagged guest was due', () => {
    expect(noFlagsLine({ guestsErased: true }, words)).toBe('guestsErased');
    expect(noFlagsLine({ guestsErased: false }, words)).toBe('empty.flags');
  });

  it('says nobody worked a section only where nothing was done and nobody was erased', () => {
    const none = { tables: 3, served: 0, trays: 0, done: 0, declined: 0 };
    const section = { id: 's1', name: 'Terrace', ...none, medianWait: null, people: [] };

    expect(nobodyWorked({ staffErased: false }, section)).toBe(true);
    expect(nobodyWorked({ staffErased: true }, section)).toBe(false);
    expect(nobodyWorked({ staffErased: false }, { ...section, served: 4 })).toBe(false);
  });

  it('says the time on the day service ended and the day after that, in the event’s zone', () => {
    const ended = { at: '2026-11-28T23:30:00+01:00', fired: 3, courses: 4 };

    expect(serviceEndedLine(ended, new Date('2026-11-28T22:45:00Z'), words)).toBe(
      'endedAt(3,4,23:30)',
    );
    expect(serviceEndedLine(ended, new Date('2026-11-28T23:15:00Z'), words)).toMatch(
      /^endedOn\(3,4,Saturday/u,
    );
  });
});
