import { describe, expect, it } from 'vitest';

import { SERVICE_BACK_BOARDS } from './ServiceBackBoards.ts';
import { serviceBackOf } from './serviceBack.ts';

describe('Service’s way back (sc-210803)', () => {
  it('names the event’s Overview in the language', () => {
    expect(serviceBackOf('overview', 'fr')).toBe('Aperçu');
    expect(serviceBackOf('overview', 'en')).toBe('Overview');
  });

  it('is the demo’s plain Back when it opened from nowhere', () => {
    expect(serviceBackOf(undefined, 'fr')).toBe(null);
    expect(serviceBackOf('elsewhere', 'fr')).toBe(null);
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
