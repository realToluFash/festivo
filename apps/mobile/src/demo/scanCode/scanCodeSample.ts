import type { Arrival, CheckIn, CheckInGuest, CheckInSeat } from '@soirely/api-client';

import { sampleEvent } from '../events/EventsSample.ts';
import { ASKED, named } from '../guestList/guestListSample.ts';

function theWedding() {
  const event = sampleEvent('evt-wed-4');
  if (event == null) throw new Error('The wedding is not in the events’ sample.');

  return event;
}

export const WEDDING = theWedding();
export const ME = 'Kelechi Obi';
export const ANOTHER = 'Ifeoma Nwosu';

/** A time on the wedding's first day, in London's own offset. */
export const at = (clock: string) => `2026-11-05T${clock}:00+00:00`;

const table = (number: number): CheckInSeat => ({
  kind: 'table',
  name: `Table ${number}`,
  section: 'Main hall',
});

function guestOf(
  name: string,
  seat: CheckInSeat | null,
  {
    most = Infinity,
    arrival = null,
    repliedAt = null,
  }: { most?: number; arrival?: Arrival | null; repliedAt?: string | null } = {},
): CheckInGuest {
  const guest = named(name);
  if (guest == null) throw new Error(`${name} is not on the guest list.`);

  return {
    id: guest.id,
    fullName: guest.name,
    reply: guest.reply,
    repliedAt,
    code: codeOf(name),
    walkIn: false,
    arrival,
    seat,
    companions: guest.companions.slice(0, most).map((one, nth) => ({
      id: one.id,
      fullName: one.name,
      // Jamal's second place is the boards' one still held.
      state: nth === 0 ? 'coming' : 'held',
      arrival: null,
      seat: nth === 0 ? seat : null,
    })),
  };
}

export const codeOf = (name: string) => `code of ${name}`;
export const NOBODYS = 'a code of another event';

export const GUESTS = {
  musa: 'Alhaji Musa Bello',
  adebayo: 'Adebayo Ogunlesi',
  jamal: 'Jamal Idris',
  anjali: 'Anjali Mehta',
  camille: 'Camille Dubois',
  zainab: 'Zainab Bello',
  ngozi: 'Ngozi Eze',
} as const;
export type Known = keyof typeof GUESTS;

/** The door's own list. `whole` has the longer party's third place, which only the close-up draws. */
export function doorList(attended: number, whole = false): CheckIn {
  return {
    state: 'open',
    opensAt: at('16:00'),
    timeZone: WEDDING.timeZone,
    seated: true,
    count: { attended, expected: ASKED.coming },
    guests: [
      guestOf(GUESTS.musa, table(1)),
      guestOf(GUESTS.adebayo, table(12), { arrival: { at: at('18:42'), by: ME } }),
      guestOf(GUESTS.jamal, table(4), whole ? {} : { most: 1 }),
      guestOf(GUESTS.anjali, table(5)),
      guestOf(GUESTS.camille, null, { repliedAt: '2026-10-12T09:00:00+01:00' }),
      guestOf(GUESTS.zainab, table(1)),
      guestOf(GUESTS.ngozi, table(1)),
    ],
  };
}

export function idOf(who: Known): string {
  const guest = named(GUESTS[who]);
  if (guest == null) throw new Error(`${GUESTS[who]} is not on the guest list.`);

  return guest.id;
}
