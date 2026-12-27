import { describe, expect, it } from 'vitest';

import { servingPlaceWords } from './servingPlaceName.ts';

describe('servingPlaceWords', () => {
  it('names a table by its name', () => {
    expect(servingPlaceWords({ kind: 'table', name: 'Table 4', seats: [] })).toEqual({
      kind: 'name',
      name: 'Table 4',
    });
  });

  it('names a row as a row', () => {
    expect(servingPlaceWords({ kind: 'row', name: 'C', seats: [] })).toEqual({
      kind: 'row',
      label: 'C',
    });
  });

  it('names a lone seat by its own name', () => {
    expect(servingPlaceWords({ kind: 'block', name: null, seats: ['Seat 11'] })).toEqual({
      kind: 'name',
      name: 'Seat 11',
    });
  });

  it('reads a lone seat named by a number alone as a seat', () => {
    expect(servingPlaceWords({ kind: 'block', name: null, seats: ['11'] })).toEqual({
      kind: 'seat',
      seat: '11',
    });
  });

  it('reads a block of seats named by numbers alone by its numbers', () => {
    expect(servingPlaceWords({ kind: 'block', name: null, seats: ['1', '2', '10'] })).toEqual({
      kind: 'numbered',
      first: '1',
      last: '10',
    });
  });

  it('reads a block of numbered seats by its numbers', () => {
    const seats = Array.from({ length: 10 }, (_, i) => `Seat ${i + 1}`);

    expect(servingPlaceWords({ kind: 'block', name: null, seats })).toEqual({
      kind: 'numbered',
      first: '1',
      last: '10',
    });
  });

  it('reads a block of named seats by its first and last names', () => {
    expect(
      servingPlaceWords({ kind: 'block', name: null, seats: ['Seat 1', 'Window', 'Garden steps'] }),
    ).toEqual({
      kind: 'span',
      first: 'Seat 1',
      last: 'Garden steps',
    });
  });

  it('keeps names apart when their stems differ', () => {
    expect(servingPlaceWords({ name: null, seats: ['Bar 1', 'Seat 2'] })).toEqual({
      kind: 'span',
      first: 'Bar 1',
      last: 'Seat 2',
    });
  });
});
