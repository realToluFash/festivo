import { describe, expect, it } from 'vitest';

import { usualPaper } from './seatingPrint.ts';

describe('usualPaper', () => {
  it('is Letter where CLDR says so and A4 elsewhere', () => {
    expect(usualPaper('en-US')).toBe('letter');
    expect(usualPaper('es-MX')).toBe('letter');
    expect(usualPaper('fr-FR')).toBe('a4');
    expect(usualPaper('pt-BR')).toBe('a4');
  });

  it('falls back to A4 for a tag it cannot read', () => {
    expect(usualPaper('not a locale')).toBe('a4');
  });
});
