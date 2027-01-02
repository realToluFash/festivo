import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { guestOf, seatingName } from '@soirely/domain';

import { type Say, chairPlace, foundSaid, sectionOf, story } from './seatingRoomWords.ts';

export interface SeatNow {
  name: string;
  place: string;
  section: string | null;
  said: string;
  /** Whether there is a chair to show. */
  seated: boolean;
}

/** Where the plan has somebody, who may have lost their seat or left the guest list since they were read. */
export function seatNow(t: Say, plan: SeatingPlan, person: SeatingGuest): SeatNow {
  const guest = guestOf(plan, person.id);
  const name = seatingName(t, guest ?? person);
  const seat = guest?.seat;
  if (seat != null)
    return {
      name,
      place: chairPlace(t, plan, seat),
      section: sectionOf(t, plan, seat.id),
      said: foundSaid(t, plan, name, seat),
      seated: true,
    };
  const place = guest == null ? story(t, 'offGuestList') : t('seating.withoutSeat');

  return { name, place, section: null, said: `${name}, ${place}`, seated: false };
}
