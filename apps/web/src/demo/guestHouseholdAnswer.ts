import { type Answer, GUEST, type Lang, type Visit } from './guest.ts';
import {
  type Companion,
  type Party,
  comingWith,
  firstKitchen,
  labelOf,
  partyOf,
} from './guestCompanions.ts';
import { demoWords } from './demoWords.ts';
import { askStarts } from './guestAskStates.ts';
import { type GuestSeating, TABLE_4, TABLE_6 } from './guestTable.ts';
import type { DemoLink } from './settings.ts';

/** sc-5223: Who's coming? replaces the three answers only for a household with places. */
export function asksWho(party: Party): boolean {
  return party.household && party.places > 0;
}

/** Derived, never stored: Coming when any row is Coming, the named guest's own toggle included. */
export function householdReply(party: Party): 'coming' | 'notComing' {
  return party.own || comingWith(party).length > 0 ? 'coming' : 'notComing';
}

/** sc-171838: in the Chief case the named guest's own reply is greeted by their own row, Not coming; the hosts' recorded reply is not. */
export function greetsAs(party: Party, answer: Answer): Answer {
  return asksWho(party) && answer === 'coming' && !party.own ? 'notComing' : answer;
}

/** sc-171838: the door line says who the code lets in, so it follows the Chief case whoever recorded the reply. */
export function letsHousehold(visit: Pick<Visit, 'party' | 'recorded'>): boolean {
  return visit.recorded?.answer === 'coming' && greetsAs(visit.party, 'coming') === 'notComing';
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
  lang: Lang,
  guestName: string = GUEST,
): { coming: readonly string[]; notComing: readonly string[] } {
  const rows = [
    { name: guestName, coming: party.own },
    ...party.people.map((one) => ({ name: labelOf(party, one, lang), coming: one.coming })),
  ];

  return {
    coming: rows.filter((one) => one.coming).map((one) => one.name),
    notComing: rows.filter((one) => !one.coming).map((one) => one.name),
  };
}

export function ownToggled(party: Party): Party {
  return { ...party, own: !party.own };
}

/** The board's English; every word is a proposal for [en], and the demo's other languages show it as it is. */
const ENGLISH = {
  title: 'Who’s coming?',
  invited: '{{hosts}} have invited your household, up to {{count}} people.',
  holder: 'Invitation holder',
  count: '{{coming}} of {{people}} coming',
  next: 'Continue',
  notSure: 'I’m not sure yet',
  notSureLine: 'We’ll hold everyone’s places until you decide.',
  row: 'Who’s coming',
  coming: 'Coming: {{names}}',
  notComing: 'Not coming: {{names}}',
  nobody: 'Nobody from your household is coming',
  nobodyLine: 'Your reply will be Not coming.',
  changed:
    'Your answer wasn’t sent. {{hosts}} changed this invitation while you were answering. Reload it to see it as it is now.',
  reload: 'Reload the invitation',
  reloadFailed: 'The invitation didn’t load. Check your connection and try again.',
  change: 'Change who is coming',
};

export function householdWords() {
  const { filled, listed } = demoWords(ENGLISH, { locale: 'en-GB' });

  return {
    title: ENGLISH.title,
    invited: (hosts: string, places: number) =>
      filled(ENGLISH.invited, { hosts, count: places + 1 }),
    holder: ENGLISH.holder,
    count: ({ coming, people }: { coming: number; people: number }) =>
      filled(ENGLISH.count, { coming, people }),
    next: ENGLISH.next,
    notSure: ENGLISH.notSure,
    notSureLine: ENGLISH.notSureLine,
    row: ENGLISH.row,
    coming: (names: readonly string[]) => filled(ENGLISH.coming, { names: listed(names) }),
    notComing: (names: readonly string[]) => filled(ENGLISH.notComing, { names: listed(names) }),
    nobody: ENGLISH.nobody,
    nobodyLine: ENGLISH.nobodyLine,
    changed: (hosts: string) => filled(ENGLISH.changed, { hosts }),
    reload: ENGLISH.reload,
    reloadFailed: ENGLISH.reloadFailed,
    change: ENGLISH.change,
  };
}

const IFEOMA: Companion = {
  key: 'ifeoma',
  name: 'Ifeoma Okonkwo-Williams',
  by: 'invitation',
  coming: true,
};
const KAMSI: Companion = {
  key: 'kamsi',
  name: 'Kamsi Okonkwo-Williams',
  by: 'invitation',
  coming: true,
};

/** The named guest, two companions the hosts named and one place nobody has: Your guest 4. */
export const HOUSEHOLD: Party = { ...partyOf(3, [IFEOMA, KAMSI]), household: true };
/** The case the story is for: the named guest can't come, the other three are coming. */
export const CHIEF_CASE: Party = { ...HOUSEHOLD, own: false };
const NOBODY: Party = {
  ...CHIEF_CASE,
  people: HOUSEHOLD.people.map((one) => ({ ...one, coming: false })),
};

const CHECK = {
  kind: 'check',
  busy: false,
  failed: false,
  refused: false,
  from: 'answer',
} as const;
const ON = '2026-10-27';

/** The API's seating for the Chief case once the tables are shared (PR #6691): no seat of the named guest's, each Coming companion's seat, the unnamed place with no name. */
const CHIEF_SEATED: GuestSeating = {
  seat: null,
  elsewhere: [
    { name: IFEOMA.name, seat: TABLE_4, who: IFEOMA.key },
    { name: KAMSI.name, seat: TABLE_4, who: KAMSI.key },
    { name: null, seat: TABLE_6, who: 'place-3' },
  ],
};

function recorded(answer: Answer, party: Party): Partial<Visit> {
  return {
    recorded: { answer, on: ON },
    view: { kind: 'recorded', same: false },
    party,
    companionsComing: answer === 'coming' ? comingWith(party).length : 0,
  };
}

export const GUEST_HOUSEHOLD_STATES = {
  household: {
    name: 'Who’s coming?: the named guest, two named, Your guest 4, everyone Coming',
    starts: { party: HOUSEHOLD, want: 'whoHead' },
  },
  householdChief: {
    name: 'The named guest Not coming, the other three Coming',
    starts: { party: CHIEF_CASE, want: 'whoHead' },
  },
  householdNobody: {
    name: 'Every row on Not coming',
    starts: { party: NOBODY, want: 'whoHead' },
  },
  householdCheckChief: {
    name: 'Check and send for the named guest Not coming, three Coming',
    starts: {
      view: CHECK,
      party: CHIEF_CASE,
      kitchen: firstKitchen(CHIEF_CASE, {}, CHIEF_CASE.own),
      companionsComing: 3,
      want: 'checkHead',
    },
  },
  householdCheckNobody: {
    name: 'Check and send with nobody coming: the reply will be Not coming',
    starts: { view: CHECK, party: NOBODY, companionsComing: 0, want: 'checkHead' },
  },
  householdRefused: {
    name: 'The invitation changed while answering (422): Reload the invitation',
    starts: {
      view: CHECK,
      party: CHIEF_CASE,
      kitchen: { ...firstKitchen(CHIEF_CASE, {}, CHIEF_CASE.own), alert: 'changed', refuses: true },
      companionsComing: 3,
      want: 'reload',
    },
  },
  householdReloadFailed: {
    name: 'After the 422, Reload the invitation didn’t load: the line, and the button to press again',
    starts: {
      view: { ...CHECK, reloadFailed: true },
      party: CHIEF_CASE,
      kitchen: { ...firstKitchen(CHIEF_CASE, {}, CHIEF_CASE.own), alert: 'changed', refuses: true },
      companionsComing: 3,
      want: 'reload',
    },
  },
  householdRefusedNobody: {
    name: 'Nobody coming, and the invitation changed while answering (422): Reload the invitation',
    starts: {
      view: { ...CHECK, changed: true },
      party: NOBODY,
      companionsComing: 0,
      want: 'reload',
    },
  },
  householdNotSure: {
    name: 'Not sure yet sent: everyone else held, and sc-1363’s When should we ask you again?',
    starts: { ...askStarts('maybe_recorded'), party: HOUSEHOLD, companionsComing: 0 },
  },
  householdReturning: {
    name: 'Returning, Coming without the named guest: We’ll miss you, and Change my answer reopens the toggles',
    starts: recorded('coming', CHIEF_CASE),
  },
  householdChiefSeated: {
    name: 'Tables shared, Coming without the named guest: We’ll miss you, and where the household sits under the answer',
    starts: { ...recorded('coming', CHIEF_CASE), seating: CHIEF_SEATED },
  },
  householdChiefSeatedOnTheDay: {
    name: 'Tables shared, Coming without the named guest, on the day: where the household sits',
    starts: {
      ...recorded('coming', CHIEF_CASE),
      seating: CHIEF_SEATED,
      programme: 'days',
      day: 'onTheDay',
      now: '2026-11-05T09:00:00Z',
      replyBy: null,
    },
  },
  householdNotComing: {
    name: 'Returning, Not coming: nobody from the household',
    starts: recorded('notComing', NOBODY),
  },
  householdByHost: {
    name: 'A reply the hosts recorded: Change my answer reopens the same way',
    starts: {
      ...recorded('coming', CHIEF_CASE),
      recorded: { answer: 'coming', on: ON, by: 'Amara' },
    },
  },
} satisfies Record<string, { name: string; starts: Partial<Visit> }>;

export type GuestHouseholdState = keyof typeof GUEST_HOUSEHOLD_STATES;

export function isGuestHouseholdState(value: string | null): value is GuestHouseholdState {
  return value != null && Object.hasOwn(GUEST_HOUSEHOLD_STATES, value);
}

export function guestHouseholdStarts(state: GuestHouseholdState): Partial<Visit> {
  return GUEST_HOUSEHOLD_STATES[state].starts as Partial<Visit>;
}

export const GUEST_HOUSEHOLD_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'A household answers together (sc-5223)',
    states: (Object.keys(GUEST_HOUSEHOLD_STATES) as GuestHouseholdState[]).map((state) => ({
      to: `/demo/guest?state=${state}`,
      name: GUEST_HOUSEHOLD_STATES[state].name,
    })),
  },
];
