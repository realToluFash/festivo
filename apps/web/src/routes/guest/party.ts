import type { CompanionChoice, GuestPage, PageNeeds, PlaceChoice } from '@soirely/api-client';

/** One place on Who's coming with you? (sc-3779): a named companion, or a place nobody has named yet, `name` null (sc-48740). */
export interface PartyPerson {
  id: string;
  name: string | null;
  byGuest: boolean;
  coming: boolean;
}

/** The host decides how many places, the guest decides who fills them; every place is a row, and nothing is saved until Send my answer. */
export interface Party {
  places: number;
  people: readonly PartyPerson[];
  tried: boolean;
  renaming: string | null;
  draft: string;
  /** Invited as a household (sc-5223): the named guest has a toggle of their own, and Who's coming? replaces the three answers. */
  household: boolean;
  /** The named guest's own toggle, read only for a household. */
  own: boolean;
}

/** Named companions first, then each place nobody has named, as the API lists them. */
export function partyOf(page: GuestPage): Party {
  const party = listed(page);

  return party.household && page.guest.reply?.answer === 'notComing' ? nobodyIn(party) : party;
}

function listed(page: GuestPage): Party {
  return {
    places: page.guest.places,
    people: [
      ...page.guest.companions.map((one) => ({
        id: one.id,
        name: one.fullName,
        byGuest: one.namedByGuest,
        coming: one.coming,
      })),
      ...page.guest.unnamed.map((one) => ({
        id: one.id,
        name: null,
        byGuest: false,
        coming: one.coming,
      })),
    ],
    tried: false,
    renaming: null,
    draft: '',
    household: page.guest.household,
    own: !page.guest.household || page.guest.coming,
  };
}

/** A household on Not coming: every row reads Not coming, whatever the toggles were (sc-5223). */
function nobodyIn(party: Party): Party {
  return { ...party, own: false, people: party.people.map((one) => ({ ...one, coming: false })) };
}

export function hasStep(party: Party): boolean {
  return party.places > 0;
}

/** 0 for "Your guest" (one place in all), else the place's position, named first; fixed for the visit, so naming or declining one renumbers none of the others. A household counts the named guest as its first (sc-5223). */
export function placeOf(party: Party, id: string): number {
  if (party.household) return party.people.findIndex((one) => one.id === id) + 2;

  return party.places === 1 ? 0 : party.people.findIndex((one) => one.id === id) + 1;
}

export interface PlaceWords {
  yourGuest: string;
  yourGuestN: (n: number) => string;
}

export function labelOf(party: Party, one: PartyPerson, words: PlaceWords): string {
  if (one.name != null) return one.name;
  const place = placeOf(party, one.id);

  return place === 0 ? words.yourGuest : words.yourGuestN(place);
}

export function toggled(party: Party, id: string): Party {
  return {
    ...party,
    people: party.people.map((one) => (one.id === id ? { ...one, coming: !one.coming } : one)),
  };
}

export function renaming(party: Party, id: string): Party {
  const one = party.people.find((each) => each.id === id);

  return one == null ? party : { ...party, renaming: id, draft: one.name ?? '', tried: false };
}

/** A blank name is refused for a named companion; for an unnamed place it leaves the place unnamed (sc-48740). */
export function renamed(party: Party): Party {
  const name = party.draft.trim();
  const one = party.people.find((each) => each.id === party.renaming);

  if (one == null) return party;
  if (name === '' && one.name != null) return { ...party, tried: true };

  return {
    ...party,
    people: party.people.map((each) =>
      each === one && name !== '' && each.name !== name ? { ...each, name, byGuest: true } : each,
    ),
    renaming: null,
    draft: '',
    tried: false,
  };
}

/** What Send my answer sends with Coming: each named place with its name, and each place left unnamed Coming or Not coming, every one by its id with its needs when given. */
export function choices(
  party: Party,
  needsOf: (id: string) => PageNeeds | undefined,
): { companions: CompanionChoice[]; unnamed: PlaceChoice[] } {
  const companions: CompanionChoice[] = [];
  const unnamed: PlaceChoice[] = [];

  for (const one of party.people) {
    const needs = one.coming ? needsOf(one.id) : undefined;
    const given = needs == null ? {} : { needs };

    if (one.name == null) unnamed.push({ id: one.id, coming: one.coming, ...given });
    else companions.push({ id: one.id, fullName: one.name, coming: one.coming, ...given });
  }

  return { companions, unnamed };
}

export function comingWith(party: Party): PartyPerson[] {
  return party.people.filter((one) => one.coming);
}

/** sc-5223: Who's coming? replaces the three answers only for a household with places. */
export function asksWho(party: Party): boolean {
  return party.household && party.places > 0;
}

/** Derived, never stored: Coming when any row is Coming, the named guest's own toggle included. */
export function householdReply(party: Party): 'coming' | 'notComing' {
  return party.own || comingWith(party).length > 0 ? 'coming' : 'notComing';
}

export function householdCount(party: Party): { coming: number; people: number } {
  return {
    coming: (party.own ? 1 : 0) + comingWith(party).length,
    people: party.people.length + 1,
  };
}

/** Each person by their own toggle, the named guest first, as Check and send and the returning page list them. */
export function householdNames(
  party: Party,
  you: string,
  words: PlaceWords,
): { coming: string[]; notComing: string[] } {
  const rows = [
    { name: you, coming: party.own },
    ...party.people.map((one) => ({ name: labelOf(party, one, words), coming: one.coming })),
  ];

  return {
    coming: rows.filter((one) => one.coming).map((one) => one.name),
    notComing: rows.filter((one) => !one.coming).map((one) => one.name),
  };
}

export function ownToggled(party: Party): Party {
  return { ...party, own: !party.own };
}

/** Whether the named guest takes a kitchen card and a meal: always, unless a household's named guest isn't coming (sc-5223). */
export function holderComing(party: Party): boolean {
  return !party.household || party.own;
}
