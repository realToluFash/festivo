import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { type WaitingParty, companionShown, formatTimeOfDay, guestOf } from '@soirely/domain';

import { LOCALE } from '../overviewStages/eventNamed.ts';
import type { Speech } from './seatingRoomWords.ts';

/** What Seating is still to be sent of each guest: when the door let them in, and a reply of Not coming. */
export interface DoorGuest extends SeatingGuest {
  arrivedAt?: string | null;
  notComing?: boolean;
}

const EVENT_ZONE = 'Europe/London';

export const doorOf = (guest: SeatingGuest): DoorGuest => guest;

export function isHere(guest: SeatingGuest): boolean {
  return doorOf(guest).arrivedAt != null;
}

export function mayBeSeated(guest: SeatingGuest): boolean {
  return doorOf(guest).notComing !== true || isHere(guest);
}

/** Without a seat never lists a guest who replied Not coming, arrived or not. */
export function listedGuests(plan: SeatingPlan): SeatingPlan['guests'] {
  return plan.guests.some((guest) => doorOf(guest).notComing === true)
    ? plan.guests.filter((guest) => doorOf(guest).notComing !== true)
    : plan.guests;
}

function byArrival(a: SeatingGuest, b: SeatingGuest): number {
  const [one, other] = [a, b].map((guest) => doorOf(guest).arrivedAt ?? '');

  return (
    one!.localeCompare(other!) ||
    (a.fullName ?? a.household ?? '').localeCompare(b.fullName ?? b.household ?? '') ||
    a.position - b.position
  );
}

/** Everyone the door has let in, in the order the open group keeps: whoever came since goes last. */
export function inOrder(plan: SeatingPlan, known: readonly string[]): string[] {
  const since = plan.guests.filter((guest) => isHere(guest) && !known.includes(guest.id));

  return since.length === 0
    ? [...known]
    : [...known, ...[...since].sort(byArrival).map(({ id }) => id)];
}

/** Nobody while no named guest has a chair: free seating must not read as a list of faults. */
export function hereNow(plan: SeatingPlan, order: readonly string[] | null): SeatingGuest[] {
  if (order == null) return [];
  if (plan.guests.every(({ seat, fullName }) => seat == null || fullName == null)) return [];

  return order.flatMap((id) => {
    const guest = guestOf(plan, id);

    return guest != null && guest.seat == null && isHere(guest) ? [guest] : [];
  });
}

const rootOf = ({ id, leadId }: SeatingGuest) => leadId ?? id;

/** A pick in Here now: the person pressed, and whoever of their party is here and unseated too. */
export function hereParty(plan: SeatingPlan, guestId: string): WaitingParty | null {
  const lead = guestOf(plan, guestId);
  if (lead == null) return null;

  return {
    lead,
    companions: plan.guests.filter(
      (guest) =>
        guest.id !== guestId &&
        rootOf(guest) === rootOf(lead) &&
        guest.seat == null &&
        isHere(guest),
    ),
  };
}

/** As Check-in names them: a second companion without a name is numbered. */
export function hereName({ t }: Speech, plan: SeatingPlan, guest: SeatingGuest): string {
  if (guest.fullName != null || guest.leadId == null) return guest.fullName ?? '';
  const companions = plan.guests.filter(({ leadId }) => leadId === guest.leadId);

  return companionShown(
    t,
    guest.household ?? guestOf(plan, guest.leadId)?.fullName ?? '',
    companions.map(({ fullName }) => fullName),
    companions.findIndex(({ id }) => id === guest.id),
  );
}

export function arrivedLine({ t, language }: Speech, guest: SeatingGuest): string {
  const { arrivedAt } = doorOf(guest);

  return arrivedAt == null
    ? ''
    : t('checkIn.arrivedAt', { time: formatTimeOfDay(arrivedAt, LOCALE[language], EVENT_ZONE) });
}
