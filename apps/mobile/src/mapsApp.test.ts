import type { EventVenue } from '@soirely/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rn = vi.hoisted(() => ({
  Linking: { openURL: vi.fn<(url: string) => Promise<void>>() },
}));

vi.mock('react-native', () => rn);

const { mapsLink, openInMaps } = await import('./mapsApp.ts');

function venue(placeId: string | null, at: [number, number] | null = null): EventVenue {
  return {
    name: 'Finca',
    address: {
      formatted: '12 Bode Thomas St, Lagos',
      line1: null,
      line2: null,
      city: null,
      region: null,
      postalCode: null,
      countryCode: null,
      latitude: at?.[0] ?? null,
      longitude: at?.[1] ?? null,
      placeId,
    },
  };
}

describe('mapsLink (sc-141233)', () => {
  it('hands nothing over without an address', () => {
    expect(mapsLink(null)).toBeNull();
    expect(mapsLink({ name: 'Finca', address: null })).toBeNull();
  });

  it('opens Google Maps by the saved words and the place ID, never by coordinates', () => {
    expect(mapsLink(venue('ChIJ1'))).toBe(
      'https://www.google.com/maps/search/?api=1&query=12+Bode+Thomas+St%2C+Lagos&query_place_id=ChIJ1',
    );
    expect(mapsLink(venue(null, [6.5, 3.35]))).toBe(
      'https://www.google.com/maps/search/?api=1&query=12+Bode+Thomas+St%2C+Lagos',
    );
  });
});

describe('openInMaps', () => {
  beforeEach(() => rn.Linking.openURL.mockReset());

  it("hands the phone Google's link, which the Google Maps app takes where it is installed", async () => {
    rn.Linking.openURL.mockResolvedValue();

    openInMaps(venue('ChIJ1'));

    expect(rn.Linking.openURL).toHaveBeenCalledTimes(1);
    expect(rn.Linking.openURL).toHaveBeenCalledWith(
      'https://www.google.com/maps/search/?api=1&query=12+Bode+Thomas+St%2C+Lagos&query_place_id=ChIJ1',
    );
  });

  it('opens nothing for a venue with no address', () => {
    openInMaps({ name: 'Finca', address: null });

    expect(rn.Linking.openURL).not.toHaveBeenCalled();
  });
});
