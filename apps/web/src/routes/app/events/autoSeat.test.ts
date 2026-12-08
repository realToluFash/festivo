import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import { readyWords } from './autoSeat.ts';

const t = i18next.getFixedT('en');

describe('readyWords', () => {
  it.each([
    [{ guests: 0, tables: 0, leftOver: 1 }, 'Nobody could be placed. 1 guest is left over.'],
    [{ guests: 0, tables: 0, leftOver: 3 }, 'Nobody could be placed. 3 guests are left over.'],
    [{ guests: 0, tables: 0, leftOver: 0 }, 'Everyone who is coming has a seat.'],
    [
      { guests: 11, tables: 2, leftOver: 1 },
      'Proposal ready: 11 guests at 2 tables. 1 guest is left over.',
    ],
    [{ guests: 1, tables: 1, leftOver: 0 }, 'Proposal ready: 1 guest at 1 table.'],
  ])('reads %o as "%s"', (proposed, said) => {
    expect(readyWords(t, proposed)).toBe(said);
  });
});
