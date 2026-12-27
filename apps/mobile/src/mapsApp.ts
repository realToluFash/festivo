import type { EventVenue } from '@soirely/api-client';
import { googleMapsLink } from '@soirely/domain';
import { Linking } from 'react-native';

/** Google's own link, which the Google Maps app takes where installed and the browser otherwise (sc-141233). */
export function mapsLink(venue: EventVenue | null): string | null {
  const address = venue?.address;

  return address == null ? null : googleMapsLink(address);
}

export function openInMaps(venue: EventVenue | null): void {
  const link = mapsLink(venue);
  if (link == null) return;

  Linking.openURL(link).catch(() => {});
}
