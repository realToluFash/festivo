import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { notReleased, notReleasedLine, refusedMove } from './notReleased.ts';

const t = ((key: string) => key) as unknown as TFunction;

describe('a country Soirely is not released in', () => {
  it('is Nigeria, in any case and with spaces around it', () => {
    expect([notReleased('NG'), notReleased(' ng '), notReleased('GB'), notReleased(null)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(notReleasedLine('NG', t)).toBe('forms.countryNotReleased');
    expect(notReleasedLine('FR', t)).toBeNull();
  });

  it('is refused as a move, never to an organisation already there', () => {
    expect(refusedMove('GB', 'NG', t)).toBe('forms.countryNotReleased');
    expect(refusedMove('NG', 'NG', t)).toBeNull();
    expect(refusedMove('NG', 'GB', t)).toBeNull();
  });
});
