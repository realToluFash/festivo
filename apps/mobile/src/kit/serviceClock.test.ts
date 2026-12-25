import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { serviceClock } from './serviceClock.ts';

const TIMES = [
  ['00:05', new Date(2026, 11, 25, 0, 5)],
  ['09:05', new Date(2026, 11, 25, 9, 5)],
  ['17:05', new Date(2026, 11, 25, 17, 5)],
] as const;

function dropTheZeroAsHermesDoes() {
  const RealFormat = Intl.DateTimeFormat;
  function HermesFormat(locale?: string | string[], options?: Intl.DateTimeFormatOptions) {
    const parts = (moment?: Date | number) =>
      new RealFormat(locale, options)
        .formatToParts(moment)
        .map((part) =>
          part.type === 'hour' ? { ...part, value: String(Number(part.value)) } : part,
        );

    return {
      formatToParts: parts,
      format: (moment?: Date | number) =>
        parts(moment)
          .map((part) => part.value)
          .join(''),
    };
  }
  vi.stubGlobal('Intl', { ...Intl, DateTimeFormat: HermesFormat });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the clock on Floor and Service (sc-207089)', () => {
  it.each(['en-GB', 'en-US', 'es', 'fr', 'pt'])(
    'writes two-digit hours in %s where the engine drops the zero, as Hermes does',
    (locale) => {
      dropTheZeroAsHermesDoes();

      for (const [shown, at] of TIMES) {
        expect(serviceClock(at, locale)).toBe(shown);
        expect(serviceClock(at.toISOString(), locale)).toBe(shown);
      }
    },
  );

  it.each(['FloorScreen', 'ServiceTab'])('is the only clock %s formats with', (screen) => {
    const source = readFileSync(new URL(`../components/${screen}.tsx`, import.meta.url), 'utf8');

    expect(source).not.toMatch(/DateTimeFormat|toLocaleTimeString/u);
    expect(source).toMatch(/serviceClock\(/u);
  });
});
