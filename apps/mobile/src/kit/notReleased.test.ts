import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { notReleasedLine, refusedMove } from './notReleased.ts';

const t = ((key: string) => key) as unknown as TFunction;

describe('a country Soirely is not sold in (sc-158854)', () => {
  it('says why a country not sold is refused, and nothing for one that is', () => {
    expect(notReleasedLine('VE', t)).toBe('forms.countryNotReleased');
    expect(notReleasedLine('NG', t)).toBeNull();
    expect(notReleasedLine('FR', t)).toBeNull();
  });

  it('is refused as a move, never to an organisation already there', () => {
    expect(refusedMove('GB', 'CU', t)).toBe('forms.countryNotReleased');
    expect(refusedMove('CU', 'CU', t)).toBeNull();
    expect(refusedMove('CU', 'GB', t)).toBeNull();
  });
});
