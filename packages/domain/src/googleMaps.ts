/** Where Open in maps leads (sc-141233): Google Maps by the saved words, and by the place where the address was picked from Google. */
export function googleMapsLink(address: { formatted: string; placeId?: string | null }): string {
  const link = new URL('https://www.google.com/maps/search/');
  link.searchParams.set('api', '1');
  link.searchParams.set('query', address.formatted);
  if (address.placeId != null) link.searchParams.set('query_place_id', address.placeId);

  return link.toString();
}
