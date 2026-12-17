import { describe, expect, it } from 'vitest';

import {
  NOT_AVAILABLE_STATES,
  continueFrom,
  detailsFocus,
  detailsStart,
  dockHolds,
  notAvailable,
  notAvailableStateOf,
  offsetToPick,
  backFromReady,
  openingOf,
  refusedChange,
} from './rules.ts';

describe('a country Soirely is not available in', () => {
  it('is every not-sold row, in any case and with spaces around it (sc-158854)', () => {
    for (const code of ['CU', ' cu ', 'IQ', 've', 'AQ', 'BQ', 'RU', 'SY'])
      expect(notAvailable(code)).toBe(true);
  });

  it('is never Nigeria, GB, an EU country, the US, Ukraine, a country with no row or none at all', () => {
    for (const code of ['NG', 'GB', 'PT', 'FR', 'US', 'UA', 'KE', '', null, undefined])
      expect(notAvailable(code)).toBe(false);
  });
});

describe('step 2 of the walk', () => {
  const walk = openingOf('country-not-available').walk;

  it('stays on Continue while a refused country is chosen, and moves on with another country', () => {
    expect(continueFrom(walk)).toBe('stay');
    expect(continueFrom({ ...walk, country: 'GB' })).toBe('onward');
  });

  it('puts the line in the dock in place of the box, which comes back with another country', () => {
    expect(dockHolds(walk)).toBe('line');
    expect(dockHolds({ ...walk, country: 'BR' })).toBe('box');
    expect(dockHolds({ ...walk, country: null })).toBe('nothing');
  });

  it('opens every state on step 2 with Cuba chosen', () => {
    for (const state of NOT_AVAILABLE_STATES) {
      const opening = openingOf(state);
      expect(opening.walk.step).toBe(2);
      expect(opening.walk.country).toBe('CU');
    }
  });

  it('opens on Cuba from a device set to Cuba as plain text, not an alert', () => {
    const device = openingOf('country-not-available-device');
    expect(device.walk.device.country).toBe('CU');
    expect(device.announce).toBe(false);
    expect(device.focus).toBe('question');
  });

  it('puts focus on Search countries after Continue and after an older app’s Create is refused', () => {
    expect(openingOf('country-not-available-continue').focus).toBe('search');
    expect(openingOf('country-not-available-refused').focus).toBe('search');
    expect(openingOf('country-not-available-refused').toPick).toBe(true);
  });

  it('brings Cuba into view once the search is cleared, as the walk does after step 1', () => {
    const search = openingOf('country-not-available-search');
    expect(search.walk.query).toBe('cub');
    expect(search.toPick).toBe(true);
  });

  it('reads only its own state names from the link', () => {
    expect(notAvailableStateOf('country-not-available-device')).toBe(
      'country-not-available-device',
    );
    expect(notAvailableStateOf('country')).toBeNull();
    expect(notAvailableStateOf(undefined)).toBeNull();
  });
});

describe('Back from step 3', () => {
  it('opens the refused country’s step 2 again, the country kept and the question first', () => {
    const ready = { ...openingOf('country-not-available').walk, country: 'PT', step: 3 as const };
    const again = backFromReady(ready);

    expect(again.walk.step).toBe(2);
    expect(again.walk.country).toBe('PT');
    expect(again.focus).toBe('question');
    expect(again.announce).toBe(false);
  });
});

describe('A few details', () => {
  it('focuses the name before the country before the number', () => {
    expect(detailsFocus({ nameBlank: true, country: 'CU' })).toBe('name');
    expect(detailsFocus({ nameBlank: false, country: 'CU', numberWrong: true })).toBe('country');
    expect(detailsFocus({ nameBlank: false, country: 'GB', numberWrong: true })).toBe('number');
    expect(detailsFocus({ nameBlank: false, country: 'GB' })).toBeNull();
  });

  it('opens on Cuba chosen as an alert, or from the device as plain text', () => {
    expect(detailsStart(undefined, 'CU')).toEqual({ code: 'CU', announce: true });
    expect(detailsStart('CU', undefined)).toEqual({ code: 'CU', announce: false });
    expect(detailsStart('NG', undefined)).toEqual({ code: null, announce: false });
    expect(detailsStart('GB', undefined)).toEqual({ code: null, announce: false });
  });
});

describe('General', () => {
  it('refuses a change to Cuba, keeps an organisation already there, and lets Nigeria through', () => {
    expect(refusedChange('GB', 'CU')).toBe(true);
    expect(refusedChange('CU', 'CU')).toBe(false);
    expect(refusedChange('CU', 'GB')).toBe(false);
    expect(refusedChange('GB', 'NG')).toBe(false);
  });
});

describe('the list after a cleared search (sc-186095)', () => {
  const heights = { header: 140, heading: 34, row: 61, list: 420 };

  it('stops with All countries on a row edge, so no country under it is cut', () => {
    for (const index of [10, 37, 38, 39, 120]) {
      const offset = offsetToPick(heights, index);
      const firstRow = heights.header + heights.heading;
      expect((offset + heights.heading - firstRow) % heights.row).toBe(0);
    }
  });

  it('keeps the picked row whole and near the middle', () => {
    const index = 38;
    const offset = offsetToPick(heights, index);
    const top = heights.header + heights.heading + index * heights.row;
    expect(top).toBeGreaterThanOrEqual(offset + heights.heading);
    expect(top + heights.row).toBeLessThanOrEqual(offset + heights.list);
    expect(Math.abs(top + heights.row / 2 - (offset + heights.list / 2))).toBeLessThanOrEqual(
      heights.row / 2,
    );
  });

  it('does not scroll for a row already in view at the top', () => {
    expect(offsetToPick(heights, 0)).toBe(0);
  });
});
