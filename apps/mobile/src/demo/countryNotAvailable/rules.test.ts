import { describe, expect, it } from 'vitest';

import {
  NOT_AVAILABLE_STATES,
  continueFrom,
  detailsFocus,
  detailsStart,
  dockHolds,
  notAvailable,
  notAvailableLine,
  notAvailableStateOf,
  backFromReady,
  openingOf,
  refusedChange,
} from './rules.ts';

describe('a country Soirely is not available in', () => {
  it('is Nigeria, in any case and with spaces around it', () => {
    expect(notAvailable('NG')).toBe(true);
    expect(notAvailable(' ng ')).toBe(true);
    expect(notAvailableLine('NG')).toBe('Soirely isn’t available in Nigeria.');
  });

  it('is never GB, an EU country, the US, a country with no row or none at all', () => {
    for (const code of ['GB', 'PT', 'FR', 'US', 'AQ', '', null, undefined])
      expect(notAvailableLine(code)).toBeNull();
  });
});

describe('step 2 of the walk', () => {
  const walk = openingOf('country-not-available').walk;

  it('stays on Continue while Nigeria is chosen, and moves on with another country', () => {
    expect(continueFrom(walk)).toBe('stay');
    expect(continueFrom({ ...walk, country: 'GB' })).toBe('onward');
  });

  it('puts the line in the dock in place of the box, which comes back with another country', () => {
    expect(dockHolds(walk)).toBe('line');
    expect(dockHolds({ ...walk, country: 'BR' })).toBe('box');
    expect(dockHolds({ ...walk, country: null })).toBe('nothing');
  });

  it('opens every state on step 2 with Nigeria chosen', () => {
    for (const state of NOT_AVAILABLE_STATES) {
      const opening = openingOf(state);
      expect(opening.walk.step).toBe(2);
      expect(opening.walk.country).toBe('NG');
    }
  });

  it('opens on Nigeria from a Nigerian device as plain text, not an alert', () => {
    const device = openingOf('country-not-available-device');
    expect(device.walk.device.country).toBe('NG');
    expect(device.announce).toBe(false);
    expect(device.focus).toBe('question');
  });

  it('puts focus on Search countries after Continue and after an older app’s Create is refused', () => {
    expect(openingOf('country-not-available-continue').focus).toBe('search');
    expect(openingOf('country-not-available-refused').focus).toBe('search');
    expect(openingOf('country-not-available-refused').toPick).toBe(true);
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
  it('opens Nigeria’s step 2 again, the country kept and the question first', () => {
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
    expect(detailsFocus({ nameBlank: true, country: 'NG' })).toBe('name');
    expect(detailsFocus({ nameBlank: false, country: 'NG', numberWrong: true })).toBe('country');
    expect(detailsFocus({ nameBlank: false, country: 'GB', numberWrong: true })).toBe('number');
    expect(detailsFocus({ nameBlank: false, country: 'GB' })).toBeNull();
  });

  it('opens on Nigeria chosen as an alert, or from the device as plain text', () => {
    expect(detailsStart(undefined, 'NG')).toEqual({ code: 'NG', announce: true });
    expect(detailsStart('NG', undefined)).toEqual({ code: 'NG', announce: false });
    expect(detailsStart('GB', undefined)).toEqual({ code: null, announce: false });
  });
});

describe('General', () => {
  it('refuses a change to Nigeria and keeps an organisation already there', () => {
    expect(refusedChange('GB', 'NG')).toBe('Soirely isn’t available in Nigeria.');
    expect(refusedChange('NG', 'NG')).toBeNull();
    expect(refusedChange('NG', 'GB')).toBeNull();
  });
});
