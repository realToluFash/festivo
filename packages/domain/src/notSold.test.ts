import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { NOT_SOLD, isNotSold, refusedMove } from './notSold.ts';

describe('a country Soirely is not sold in (sc-158854)', () => {
  it('is every countries.yaml row marked sold: false, and no other', () => {
    const table = readFileSync(
      join(import.meta.dirname, '../../../services/api/config/billing/countries.yaml'),
      'utf8',
    );
    const notSold = Array.from(
      table.matchAll(/^\s*([A-Z]{2}): \{[^}]*\bsold: false\b/gm),
      ([, country]) => country,
    );

    expect([...NOT_SOLD].sort()).toEqual(notSold.sort());
    expect(NOT_SOLD).toHaveLength(25);
  });

  it('is found in any case and with spaces around it, and Nigeria is sold', () => {
    expect([
      isNotSold('VE'),
      isNotSold(' cu '),
      isNotSold('NG'),
      isNotSold('GB'),
      isNotSold(null),
    ]).toEqual([true, true, false, false, false]);
  });

  it('refuses a move there, but never an organisation already there', () => {
    expect(refusedMove('GB', 'CU')).toBe(true);
    expect(refusedMove('CU', ' cu ')).toBe(false);
    expect(refusedMove('CU', 'GB')).toBe(false);
    expect(refusedMove('GB', 'NG')).toBe(false);
  });
});
