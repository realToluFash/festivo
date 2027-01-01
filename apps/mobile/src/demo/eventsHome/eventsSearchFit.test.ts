import { describe, expect, it } from 'vitest';

import { HINT, searchFit } from './eventsSearchFit.ts';

const PHONE = 353;
const SMALL = 335;
const fit = (row: number, hint: number | null, filter: number | null, chosen = false) =>
  searchFit({ row, hint, filter, chosen, marks: { search: 18, filter: 18, down: 16 } });

describe('Events’ search and filter (sc-204075)', () => {
  it.each([
    ['All', PHONE, 104.2, 18.8, false, false],
    ['2 types', PHONE, 104.2, 50.7, true, false],
    ['1 type · 1 host', PHONE, 104.2, 89, true, true],
    ['2 types · This month · 3 hosts', PHONE, 104.2, 198.1, true, true],
    ['Todos beside Pesquisar eventos', SMALL, 134.3, 44.6, false, false],
    ['Tous beside Rechercher un événement', SMALL, 195.6, 35.4, false, true],
  ])('stand as drawn with %s', (_words, row, hint, filter, chosen, under) => {
    expect(fit(row, hint, filter, chosen)).toEqual({ under, size: HINT });
  });

  it('keeps the whole hint by stepping it down where a line of its own is too narrow', () => {
    const { under, size } = fit(SMALL, 600, 60);
    expect(under).toBe(true);
    expect((600 * size) / HINT).toBeCloseTo(SMALL - 56);
  });

  it('waits beside it until its words are measured', () => {
    expect(fit(PHONE, null, 214, true).under).toBe(false);
    expect(fit(PHONE, 195.6, null, true).under).toBe(false);
    expect(fit(0, 104, 214, true).under).toBe(false);
  });
});
