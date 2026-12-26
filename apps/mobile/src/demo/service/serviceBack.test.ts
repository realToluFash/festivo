import { describe, expect, it } from 'vitest';

import { SERVICE_BACK_BOARDS } from './ServiceBackBoards.ts';
import { serviceBackOf, serviceBackSize } from './serviceBack.ts';

describe('Service’s way back (sc-210803)', () => {
  it('names the event’s Overview in the language', () => {
    expect(serviceBackOf('overview', 'fr')).toBe('Aperçu');
    expect(serviceBackOf('overview', 'en')).toBe('Overview');
  });

  it('is the demo’s plain Back when it opened from nowhere', () => {
    expect(serviceBackOf(undefined, 'fr')).toBe(null);
    expect(serviceBackOf('elsewhere', 'fr')).toBe(null);
  });

  it('draws at the size Android draws it at, on its curve, at a named Android size and on an Android phone', () => {
    expect(serviceBackSize('android200', 'ios', 1)).toBe(27);
    expect(serviceBackSize('device', 'android', 2)).toBe(27);
    expect(serviceBackSize('device', 'android', 1)).toBe(15);
  });

  it('grows by the whole scale on an iPhone', () => {
    expect(serviceBackSize('device', 'ios', 2)).toBe(30);
    expect(serviceBackSize('default', 'android', 2)).toBe(15);
  });

  it('has a French board at the default size, at Android’s largest and at the phone’s own', () => {
    const french = SERVICE_BACK_BOARDS.map(({ href }) => new URLSearchParams(href.split('?')[1]));

    expect(french.map((q) => q.get('size'))).toEqual(['default', 'android200', null]);
    for (const q of french)
      expect(serviceBackOf(q.get('from') ?? undefined, q.get('lang') === 'fr' ? 'fr' : 'en')).toBe(
        'Aperçu',
      );
  });
});
