import type { SeatingGuest } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import { proposedChairWord, readyWords } from './autoSeat.ts';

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

describe('proposedChairWord', () => {
  it('names a proposed guest, and reads a companion with no name of their own as held (sc-3993)', () => {
    const guest = (fullName: string | null) => ({ fullName }) as SeatingGuest;

    expect(proposedChairWord(t, guest('Amaka Bello'))).toBe('Proposed: Amaka Bello');
    expect(proposedChairWord(t, guest(null))).toBe('Proposed: held for a companion');
    expect(proposedChairWord(t, guest(' '))).toBe('Proposed: held for a companion');
  });
});
