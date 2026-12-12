import { describe, expect, it } from 'vitest';

import { googleMapsLink } from './googleMaps.ts';

describe('googleMapsLink (sc-141233)', () => {
  it('searches Google Maps by the saved address', () => {
    expect(googleMapsLink({ formatted: '12 Bode Thomas Street, Surulere', placeId: null })).toBe(
      'https://www.google.com/maps/search/?api=1&query=12+Bode+Thomas+Street%2C+Surulere',
    );
  });

  it('names the place an address was picked from', () => {
    expect(
      googleMapsLink({ formatted: 'Praça do Comércio, Lisboa', placeId: 'ChIJ-praca_1' }),
    ).toBe(
      'https://www.google.com/maps/search/?api=1&query=Pra%C3%A7a+do+Com%C3%A9rcio%2C+Lisboa&query_place_id=ChIJ-praca_1',
    );
  });
});
