import type { Seating, SeatingGuest, SeatingPlan } from '@soirely/api-client';

import type { Translate } from './eventWords.ts';

/** Who a pick in Seat takes: a guest without a seat, and their companions still without one. */
export interface WaitingParty {
  lead: SeatingGuest;
  companions: SeatingGuest[];
}

export function waitingParties(guests: readonly SeatingGuest[]): WaitingParty[] {
  const byId = new Map(guests.map((guest) => [guest.id, guest]));
  const unseated = guests.filter((guest) => guest.seat == null);
  const parties: WaitingParty[] = [];
  const companionsBySeatedLead = new Map<string, WaitingParty>();

  const ordered = [...unseated].sort(
    (a, b) => Number(a.fullName == null) - Number(b.fullName == null) || a.position - b.position,
  );
  const ledInStead = new Set<string>();

  for (const guest of [...unseated].sort((a, b) => a.position - b.position)) {
    if (guest.leadId == null) {
      parties.push({
        lead: guest,
        companions: unseated.filter((one) => one.leadId === guest.id),
      });
    } else if (!byId.has(guest.leadId)) {
      if (ledInStead.has(guest.leadId)) continue;
      ledInStead.add(guest.leadId);
      const [lead, ...companions] = ordered.filter((one) => one.leadId === guest.leadId);
      parties.push({ lead: lead ?? guest, companions });
    } else {
      const lead = byId.get(guest.leadId);

      if (lead?.seat == null) continue;
      if (guest.fullName != null) {
        parties.push({ lead: guest, companions: [] });
      } else if (lead.reply === 'coming' && guest.reply === 'coming') {
        const party = companionsBySeatedLead.get(lead.id);

        if (party == null) {
          companionsBySeatedLead.set(lead.id, {
            lead: { ...guest, household: lead.fullName },
            companions: [],
          });
        } else {
          party.companions.push(guest);
        }
      }
    }
  }

  return [...companionsBySeatedLead.values(), ...parties];
}

/** A guest's name in Seat: an unnamed place of a household coming without its named guest reads as theirs (sc-5223). */
export function seatingName(t: Translate, guest: SeatingGuest): string {
  if (guest.fullName != null) return guest.fullName;
  return guest.household == null ? '' : t('guestList.guestOf', { host: guest.household });
}

export interface SeatingAccessRequest {
  id: string;
  name: string;
  request: string;
}

export function keepAccessRequests(seating: Seating, previous: Seating | null): Seating {
  if (seating.plan == null || previous?.plan == null) return seating;
  const requests = new Map(
    previous.plan.guests.flatMap((guest) =>
      guest.accessRequest ? [[guest.id, guest.accessRequest] as const] : [],
    ),
  );
  if (requests.size === 0) return seating;

  const guests = seating.plan.guests.map((guest) => {
    const accessRequest = requests.get(guest.id);
    return accessRequest == null ? guest : { ...guest, accessRequest };
  });
  return { ...seating, plan: { ...seating.plan, guests } };
}

/** A plan heard live never says what its guests wrote, so one with a guest the screen did not have is read again. */
export function bringsNewGuests(seating: Seating, previous: Seating | null): boolean {
  const known = new Set(previous?.plan?.guests.map((guest) => guest.id));

  return seating.plan?.guests.some((guest) => !known.has(guest.id)) ?? false;
}

export function withoutAccessRequests(plan: SeatingPlan | null): SeatingPlan | null {
  if (plan == null || !plan.guests.some((guest) => guest.accessRequest != null)) return plan;

  return { ...plan, guests: plan.guests.map(({ accessRequest: _request, ...guest }) => guest) };
}

export function seatingAccessRequests(
  t: Translate,
  plan: SeatingPlan,
  guests: readonly SeatingGuest[],
): SeatingAccessRequest[] {
  return guests.flatMap((guest) => {
    if (!guest.accessRequest) return [];
    const host = guest.household ?? guestOf(plan, guest.leadId)?.fullName;
    const name =
      guest.fullName ?? (host == null ? t('seating.held') : t('guestList.guestOf', { host }));
    return [{ id: guest.id, name, request: guest.accessRequest }];
  });
}

/** A row's title in Without a seat, on the web and in the app: its lead, and how many come with them. */
export function partyTitle(t: Translate, party: WaitingParty): string {
  const name = seatingName(t, party.lead);

  return party.companions.length === 0
    ? name
    : t('seating.partyTitle', { name, count: party.companions.length });
}

export function peopleInParty(party: WaitingParty): number {
  return 1 + party.companions.length;
}

export function peopleInParties(parties: readonly WaitingParty[]): number {
  return parties.reduce((count, party) => count + peopleInParty(party), 0);
}

/** Without a seat with the other replies off: the tray's count, and the guest list's Unseated (sc-4025). */
export function unseatedComing(guests: readonly SeatingGuest[]): SeatingGuest[] {
  return waitingParties(guests)
    .filter((party) => party.lead.reply === 'coming')
    .flatMap((party) => [party.lead, ...party.companions]);
}

function plain(text: string): string {
  return text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase();
}

export interface TrayFilter {
  unsure: boolean;
  search: string;
  groups: string[];
}

/** `null` is No group. */
export function groupOf(party: WaitingParty): string | null {
  return party.lead.groupName;
}

export function shownParties(parties: readonly WaitingParty[], filter: TrayFilter): WaitingParty[] {
  const q = plain(filter.search.trim());

  return parties.filter(
    (party) =>
      (filter.unsure || party.lead.reply === 'coming') &&
      (filter.groups.length === 0 || filter.groups.includes(groupOf(party) ?? '')) &&
      (q === '' ||
        [party.lead, ...party.companions].some((one) =>
          [one.fullName, one.household].some((name) => plain(name ?? '').includes(q)),
        )),
  );
}

export function guestOf(plan: SeatingPlan, id: string | null): SeatingGuest | null {
  return id == null ? null : (plan.guests.find((guest) => guest.id === id) ?? null);
}

/** A pick takes a guest's party only while they are without a seat: picking a seated guest moves just them. */
export function pickedParty(plan: SeatingPlan, id: string | null): WaitingParty | null {
  const guest = guestOf(plan, id);

  if (guest == null) return null;
  if (guest.seat != null) return { lead: guest, companions: [] };

  return (
    waitingParties(plan.guests).find((party) => party.lead.id === id) ?? {
      lead: guest,
      companions: [],
    }
  );
}

export function seatedAt(plan: SeatingPlan, placeId: string, seat: number): SeatingGuest | null {
  return (
    plan.guests.find((guest) => guest.seat?.id === placeId && guest.seat.seat === seat) ?? null
  );
}

export type ChairState = 'taken' | 'held' | 'empty' | 'unusable';

/** A chair's state: Held is a companion with no name yet in it. */
export function chairStateOf(
  plan: SeatingPlan,
  placeId: string,
  seat: number,
  unusable: boolean,
): { state: ChairState; guest: SeatingGuest | null } {
  const guest = seatedAt(plan, placeId, seat);

  if (guest != null) return { state: guest.fullName == null ? 'held' : 'taken', guest };
  return { state: unusable ? 'unusable' : 'empty', guest: null };
}

export function takenAt(plan: SeatingPlan, placeId: string): number {
  return plan.guests.filter((guest) => guest.seat?.id === placeId).length;
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0]?.toLocaleUpperCase() ?? '')
    .join('');
}

/** The chairs at a table or row nobody sits in and that can be used: its "{n} free" while a guest is picked (sc-5030). */
export function freeAt(
  plan: SeatingPlan,
  place: { id: string; seats: number; unusableSeats: readonly number[] },
): number {
  const taken = new Set(
    plan.guests.flatMap((guest) => (guest.seat?.id === place.id ? [guest.seat.seat] : [])),
  );

  return Array.from({ length: place.seats }, (_, index) => index + 1).filter(
    (seat) => !taken.has(seat) && !place.unusableSeats.includes(seat),
  ).length;
}

/** Who sharing the tables shows a table to, and who it does not yet: Coming guests in a chair and those without one (sc-4022). A proposed seat is not a chair yet. */
export function sharedCounts(plan: Pick<SeatingPlan, 'guests'>): {
  seated: number;
  unseated: number;
} {
  const coming = plan.guests.filter((guest) => guest.reply === 'coming');
  const seated = coming.filter((guest) => guest.seat != null).length;

  return { seated, unseated: coming.length - seated };
}
