import { describe, expect, it } from 'vitest';

import { ownChoiceOf } from './seatingRings.ts';

describe('ownChoiceOf', () => {
  it('tells one of a table’s chairs as that chair', () => {
    expect(ownChoiceOf({ kind: 'chair', id: 't1', seat: 2 }, null)).toEqual({
      kind: 'table',
      id: 't1',
      chair: 2,
    });
  });

  it('tells one of a row’s seats as that seat of the row', () => {
    expect(ownChoiceOf({ kind: 'row', id: 'r1', seat: 3 }, { id: 'r1', kind: 'row' })).toEqual({
      kind: 'row',
      id: 'r1',
      chair: 3,
    });
  });

  it('tells a row opened with no seat as the whole row', () => {
    expect(ownChoiceOf({ kind: 'row', id: 'r1' }, { id: 'r1', kind: 'row' })).toEqual({
      kind: 'row',
      id: 'r1',
      chair: null,
    });
  });

  it('tells a selection led by another item with no seat', () => {
    expect(ownChoiceOf({ kind: 'row', id: 'r1', seat: 3 }, { id: 't1', kind: 'table' })).toEqual({
      kind: 'table',
      id: 't1',
      chair: null,
    });
  });

  it('tells nothing when nothing is chosen', () => {
    expect(ownChoiceOf(null, null)).toBeNull();
  });
});
