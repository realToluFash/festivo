import { describe, expect, it } from 'vitest';

import { SWATCHES } from '../coverChoice/coverChoiceRules.ts';
import { leastContrast, washFor } from './homeWash.ts';
import { birthday, engagement, openEvening, party, wedding } from './todayHomeSample.ts';

const OWN = [wedding, birthday, party, engagement, openEvening].map((event) => event());

const COLOURS: [string, readonly [string, string]][] = [
  ...OWN.map((event): [string, readonly [string, string]] => [
    event.name,
    event.now ?? event.colours,
  ]),
  ...SWATCHES.map(({ label, hex }): [string, readonly [string, string]] => [label, [hex, hex]]),
];

describe('the live panel’s wash (sc-203809)', () => {
  it.each(COLOURS)('has white read on %s, wherever it stands', (_name, colours) => {
    expect(leastContrast(colours, washFor(colours))).toBeGreaterThanOrEqual(4.5);
  });

  it('is the drawn wash where that is enough', () => {
    expect(washFor(['#8A1C7C', '#A31C55'])).toEqual({ top: 0.18, foot: 0.34 });
  });

  it('deepens for a colour the drawn wash leaves too light', () => {
    const { top } = washFor(['#0A7F5E', '#35B98A']);

    expect(leastContrast(['#0A7F5E', '#35B98A'], { top: 0.18, foot: 0.34 })).toBeLessThan(3);
    expect(top).toBeGreaterThan(0.4);
  });

  it('is written down for each colour an event may have', () => {
    const lowest = COLOURS.map(([name, colours]) => {
      const { top, foot } = washFor(colours);

      return `${name}: ${top.toFixed(2)} to ${foot.toFixed(2)}, ${leastContrast(colours, { top, foot }).toFixed(2)}`;
    });

    expect(lowest).toMatchInlineSnapshot(`
      [
        "Adaeze & Tunde’s wedding: 0.21 to 0.37, 4.53",
        "Ireti at 40: 0.55 to 0.71, 4.57",
        "Ire Events end-of-year party: 0.25 to 0.41, 4.51",
        "Bisi & Kola’s engagement: 0.57 to 0.73, 4.54",
        "Ire Events open evening: 0.18 to 0.34, 5.52",
        "Violet: 0.18 to 0.34, 4.78",
        "Cobalt: 0.18 to 0.34, 5.16",
        "Forest: 0.18 to 0.34, 4.62",
        "Berry: 0.18 to 0.34, 5.26",
        "Terracotta: 0.18 to 0.34, 4.74",
        "Charcoal: 0.18 to 0.34, 6.71",
      ]
    `);
  });
});
