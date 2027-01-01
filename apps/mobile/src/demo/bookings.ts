/** What the organisation has booked: Calendar, Events and Today each show the same one, so its day, hours and venue are kept once. */
export interface Booking {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  city: string | null;
}

export const IRETI: Booking = {
  id: 'evt-ireti-2',
  name: 'Ireti at 40',
  startsAt: '2026-10-30T19:00:00Z',
  endsAt: '2026-10-31T01:00:00Z',
  venue: 'Calloway House',
  city: 'London',
};

export const WEDDING: Booking = {
  id: 'evt-wed-4',
  name: 'Adaeze & Tunde’s wedding',
  startsAt: '2026-11-05T17:00:00Z',
  endsAt: '2026-11-07T15:00:00Z',
  venue: 'The Ashcombe Rooms',
  city: 'London',
};

export const PARTY: Booking = {
  id: 'evt-party-2',
  name: 'Ire Events end-of-year party',
  startsAt: '2026-11-28T18:30:00Z',
  endsAt: '2026-11-28T23:30:00Z',
  venue: 'Villa Lucia',
  city: 'London',
};

export const ENGAGEMENT: Booking = {
  id: 'evt-draft-4',
  name: 'Bisi & Kola’s engagement',
  startsAt: '2027-01-09T16:00:00Z',
  endsAt: '2027-01-09T22:00:00Z',
  venue: null,
  city: null,
};

export const SIMI: Booking = {
  id: 'evt-past-simi',
  name: 'Baby shower for Simi',
  startsAt: '2026-09-05T13:00:00Z',
  endsAt: '2026-09-05T17:00:00Z',
  venue: 'The Glasshouse at Linden Park',
  city: 'London',
};

export const GALA: Booking = {
  id: 'evt-past-gala',
  name: 'Halden Bank autumn gala',
  startsAt: '2026-09-18T18:00:00Z',
  endsAt: '2026-09-18T22:30:00Z',
  venue: 'Marlowe Hall',
  city: 'London',
};

export const REUNION: Booking = {
  id: 'evt-past-reunion',
  name: 'Okonkwo family reunion',
  startsAt: '2026-09-25T15:00:00Z',
  endsAt: '2026-09-27T14:00:00Z',
  venue: 'Calloway House',
  city: 'London',
};

export const MATEO: Booking = {
  id: 'evt-past-mateo',
  name: 'Lucia & Mateo’s engagement',
  startsAt: '2026-09-26T17:00:00Z',
  endsAt: '2026-09-26T22:00:00Z',
  venue: 'Villa Lucia',
  city: 'London',
};

export const NGOZI: Booking = {
  id: 'evt-past-ngozi',
  name: 'Ngozi & Emeka’s wedding',
  startsAt: '2026-10-10T13:00:00Z',
  endsAt: '2026-10-10T22:30:00Z',
  venue: 'The Ashcombe Rooms',
  city: 'London',
};

/** As one line, or null where no venue is set. */
export function placeOf({ venue, city }: Pick<Booking, 'venue' | 'city'>): string | null {
  return venue == null ? null : [venue, city].filter((part) => part != null).join(', ');
}
