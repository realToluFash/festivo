import { describe, expect, it } from 'vitest';

import {
  type TeamHereLike,
  type TeamPlaceLike,
  movedTo,
  teamCandidates,
  teamEmptied,
  teamModeOf,
  teamModes,
  teamMoveOf,
} from './team.ts';

const A = { id: 'A', name: 'Section A' };
const B = { id: 'B', name: 'Section B' };
const GRILL = { id: 'grill', name: 'Grill' };

const person = (
  name: string,
  stations: { id: string; name: string }[],
  works: TeamHereLike['works'],
): TeamHereLike => ({ id: name, name, you: false, stations, works, tray: null });

const BISI = person('Bisi', [A], ['section']);
const KEMI = person('Kemi', [B], ['section']);
const TUNDE = person('Tunde', [GRILL], ['kitchen']);
const FUNMI = person('Funmi', [], ['section', 'kitchen']);
const ADA = person('Ada', [], []);
const GRACE = person('Grace', [A, B], ['section', 'kitchen']);

const places: TeamPlaceLike[] = [
  { ...A, kind: 'section', people: [BISI, GRACE] },
  { ...B, kind: 'section', people: [KEMI, GRACE] },
  { ...GRILL, kind: 'kitchen', people: [TUNDE] },
];
const read = { places, here: [ADA, BISI, FUNMI, GRACE, KEMI, TUNDE] };

describe('Team (sc-36034)', () => {
  it('offers only those whose access works the place and who are not on it, those on no station first', () => {
    expect(teamCandidates(read, 'B').map((one) => one.name)).toEqual(['Funmi', 'Bisi']);
    expect(teamCandidates(read, 'grill').map((one) => one.name)).toEqual(['Funmi', 'Grace']);
    expect(teamCandidates(read, 'gone')).toEqual([]);
  });

  it('asks nothing of someone on no station, As well or Instead of someone on one, and Instead only of someone on two', () => {
    expect([teamModes(FUNMI), teamModeOf(FUNMI, 'instead')]).toEqual([[], null]);
    expect([teamModes(BISI), teamModeOf(BISI, 'asWell')]).toEqual([
      ['asWell', 'instead'],
      'asWell',
    ]);
    expect([teamModes(GRACE), teamModeOf(GRACE, 'asWell')]).toEqual([['instead'], 'instead']);
  });

  it('names the stations Instead leaves with nobody, and none for As well', () => {
    expect(teamEmptied(read, TUNDE, 'A', 'instead')).toEqual([GRILL]);
    expect(teamEmptied(read, TUNDE, 'A', 'asWell')).toEqual([]);
    expect(teamEmptied(read, GRACE, 'grill', 'instead')).toEqual([]);
    expect(teamEmptied(read, BISI, 'B', 'instead')).toEqual([]);
  });

  it('sends the person’s stations as seen, and leaves the question out for someone on no station', () => {
    expect(teamMoveOf(BISI, 'B', 'asWell')).toEqual({
      person: 'Bisi',
      station: 'B',
      instead: false,
      seen: ['A'],
    });
    expect(teamMoveOf(FUNMI, 'B', 'instead').instead).toBeNull();
    expect(teamMoveOf(GRACE, 'grill', 'asWell').instead).toBe(true);
  });

  it('tells the moved person the station added, and the one they kept as well', () => {
    expect(movedTo([A], [A, B])).toEqual({ to: B, asWellAs: A });
    expect(movedTo([A], [B])).toEqual({ to: B, asWellAs: null });
    expect(movedTo([A, B], [A])).toBeNull();
    expect(movedTo([A], [A])).toBeNull();
  });
});
