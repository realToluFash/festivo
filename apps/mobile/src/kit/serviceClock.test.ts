import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let serviceClock: typeof import('./serviceClock.ts').serviceClock;

const TIMES = [
  ['00:05', new Date(2026, 11, 25, 0, 5)],
  ['09:05', new Date(2026, 11, 25, 9, 5)],
  ['17:05', new Date(2026, 11, 25, 17, 5)],
] as const;

function dropTheZeroAsHermesDoes(deviceZone?: () => string) {
  const RealFormat = Intl.DateTimeFormat;
  function HermesFormat(locale?: string | string[], options?: Intl.DateTimeFormatOptions) {
    const real = new RealFormat(locale, {
      ...options,
      timeZone: options?.timeZone ?? deviceZone?.(),
    });
    const parts = (moment?: Date | number) =>
      real
        .formatToParts(moment)
        .map((part) =>
          part.type === 'hour' ? { ...part, value: String(Number(part.value)) } : part,
        );

    return {
      resolvedOptions: () => real.resolvedOptions(),
      formatToParts: parts,
      format: (moment?: Date | number) =>
        parts(moment)
          .map((part) => part.value)
          .join(''),
    };
  }
  vi.stubGlobal('Intl', { ...Intl, DateTimeFormat: HermesFormat });
}

beforeEach(async () => {
  vi.resetModules();
  ({ serviceClock } = await import('./serviceClock.ts'));
});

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

  it('follows the phone into another time zone mid-service', () => {
    let zone = 'Europe/London';
    dropTheZeroAsHermesDoes(() => zone);
    const at = '2026-12-25T08:05:00Z';

    expect(serviceClock(at, 'es')).toBe('08:05');
    zone = 'Africa/Lagos';
    expect(serviceClock(at, 'es')).toBe('09:05');
  });

  it.each(['FloorScreen', 'FloorWayIn', 'ServiceTab'])(
    'is the only clock %s formats with',
    (screen) => {
      const source = readFileSync(new URL(`../components/${screen}.tsx`, import.meta.url), 'utf8');

      expect(source).not.toMatch(/DateTimeFormat|toLocaleTimeString|stationTime/u);
      expect(source).toMatch(/serviceClock\(/u);
    },
  );
});
