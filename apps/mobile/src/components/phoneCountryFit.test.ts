import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import { COUNTRY_CHROME, countryBoxBeside, countryOverNumber } from './phoneCountryFit.ts';

describe('the country over the number once its name does not fit beside it (sc-7579, #104845)', () => {
  it('gives the country its basis and a third of the room left beside the number', () => {
    expect(countryBoxBeside(328)).toBe(140);
    expect(countryBoxBeside(358)).toBe(150);
    expect(countryBoxBeside(300)).toBe(300);
  });

  it('keeps the country beside the number while its name fits on one line', () => {
    expect(countryOverNumber(false, 140 - COUNTRY_CHROME, 328)).toBe(false);
    expect(countryOverNumber(false, 80, 328)).toBe(false);
  });

  it('renders the width used to decide whether the country label fits', () => {
    const row = readFileSync(join('src', 'components', 'PhoneCountryRow.tsx'), 'utf8');
    expect(row).toContain('width: countryBoxBeside(rowWidth)');
    expect(row).toContain('style={over ? styles.whole : countryStyle}');
    expect(countryBoxBeside(372)).toBeCloseTo(154.67);
  });

  it('puts it over the number as soon as its name would break, as "+44 Royaume-Uni" did', () => {
    expect(countryOverNumber(false, 140 - COUNTRY_CHROME + 0.5, 328)).toBe(true);
    expect(countryOverNumber(false, 121, 328)).toBe(true);
  });

  it('stays beside until both are measured, and is always over at the accessibility sizes', () => {
    expect(countryOverNumber(false, null, 328)).toBe(false);
    expect(countryOverNumber(false, 200, null)).toBe(false);
    expect(countryOverNumber(true, 10, 600)).toBe(true);
  });
});

describe("the rule's chrome is ListPicker's field, read from the same constants (PR #4367)", () => {
  const text = readFileSync(join('src', 'components', 'ListPicker.tsx'), 'utf8');
  const field = /\n {2}field: \{([^}]*)\}/u.exec(text)?.[1] ?? '';

  it("has the field's border, padding and gap read from COUNTRY_FIELD", () => {
    expect(field).toContain('borderWidth: COUNTRY_FIELD.borderWidth');
    expect(field).toContain('paddingHorizontal: COUNTRY_FIELD.paddingHorizontal');
    expect(field).toContain('gap: COUNTRY_FIELD.gap');
  });

  it("has the chevron's width read from COUNTRY_FIELD", () => {
    expect(text).toMatch(/function Chevron\(\) \{[\s\S]*?<Svg\s+width=\{COUNTRY_FIELD\.chevron\}/u);
  });

  it('adds them up around the name', () => {
    expect(COUNTRY_CHROME).toBe(2 + tokens.spaceLg * 2 + tokens.spaceSm + 14);
  });
});
