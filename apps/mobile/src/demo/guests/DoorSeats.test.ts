import { describe, expect, it } from 'vitest';

import { NO_SEAT, seatLineOf, seatWords, seatingOf } from './DoorSeats.ts';

describe('the seat line at the door (sc-60684)', () => {
  it('words each kind of seat as sc-4022 does, dropping a missing section', () => {
    expect(seatWords({ kind: 'table', table: 'Table 4', chair: null, section: 'Main hall' })).toBe(
      'Table 4 · Main hall',
    );
    expect(seatWords({ kind: 'row', row: 'C', n: 4, section: 'Balcony' })).toBe(
      'Row C, seat 4 · Balcony',
    );
    expect(seatWords({ kind: 'single', seat: 'Seat 12', section: 'By the bar' })).toBe(
      'Seat 12 · By the bar',
    );
    expect(seatWords({ kind: 'table', table: 'Table 4', chair: null, section: null })).toBe(
      'Table 4',
    );
  });

  it('adds the saved chair to a table, with and without a section (sc-202680)', () => {
    expect(seatWords({ kind: 'table', table: 'Table 4', chair: 7, section: 'Main hall' })).toBe(
      'Table 4, seat 7 · Main hall',
    );
    expect(seatWords({ kind: 'table', table: 'Table 4', chair: 7, section: null })).toBe(
      'Table 4, seat 7',
    );
    expect(seatLineOf('kwame', 'seated')).toBe('Table 7, seat 4');
    expect(seatLineOf('marta', 'seated')).toBe('Table 6 · Garden side');
  });

  it('keeps the downloaded chair offline, and the saved one online (sc-202680)', () => {
    expect(seatLineOf('ines', 'seated', true)).toBe('Table 4, seat 3 · Garden side');
    expect(seatLineOf('ines', 'seated')).toBe('Table 4, seat 7 · Garden side');
    expect(seatLineOf('ines.0', 'seated', true)).toBe('Table 4, seat 8 · Garden side');
    expect(seatLineOf('folasade.0', 'seated', true)).toBe(NO_SEAT);
    expect(seatLineOf('ines', 'none', true)).toBeNull();
  });

  it('gives each person their own line, No seat yet for the unseated', () => {
    expect(seatLineOf('ines', 'seated')).toBe('Table 4, seat 7 · Garden side');
    expect(seatLineOf('ines.0', 'seated')).toBe('Table 4, seat 8 · Garden side');
    expect(seatLineOf('folasade', 'seated')).toBe('Row C, seat 14 · Upper balcony east');
    expect(seatLineOf('folasade.0', 'seated')).toBe(NO_SEAT);
    expect(seatLineOf('camille', 'seated')).toBe(NO_SEAT);
    expect(seatLineOf('walkin-Dr Kofi Asante', 'seated')).toBe(NO_SEAT);
  });

  it('shows no line at all on an event with nobody seated', () => {
    expect(seatingOf('none')).toBe('none');
    expect(seatingOf(undefined)).toBe('seated');
    expect(seatLineOf('ines', 'none')).toBeNull();
    expect(seatLineOf('camille', 'none')).toBeNull();
  });
});
