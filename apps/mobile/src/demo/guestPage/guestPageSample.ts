import {
  ACCESS_NEEDS,
  ALLERGENS,
  type AccessNeed,
  type Allergen,
  type Companion,
  DIETS,
  type Diet,
  type GuestDetails,
  type GuestNeeds,
} from '@soirely/api-client';

import { type Guest as Listed, byName, standingOf } from '../guestList/guestListRules.ts';
import { GROUPS, SORTED } from '../guestList/guestListSample.ts';
import { emailOf } from '../writeToGuests/writeSample.ts';
import type { Conversation, Seat } from './guestPageRules.ts';

export const ZONE = 'Europe/London';
export const REPLY_BY = '2026-11-04';
export const HOST = 'Folake Adeyemi';

/** The clock of the boards: the Saturday they open on, and the day after replies close. */
export const TODAY = '2026-10-24T09:41:00+01:00';
export const AFTER_CLOSE = '2026-11-05T09:41:00Z';
/** The wedding's second day. */
export const ON_THE_DAY = '2026-11-06T09:41:00Z';

export const INES = 'Inês Duarte';
export const EMEKA = 'Dr Emeka Nwosu';
export const JAMAL = 'Jamal Idris';
export const BISI = 'Bisi Adewale';
export const FOLASADE = 'Chief Mrs Folasade Okonkwo-Williams';
export const SOPHIE = 'Sophie Laurent';
export const CAMILLE = 'Camille Dubois';
export const ABIMBOLA = 'Abimbola Lawal';
export const FEMI = 'Femi Oyelaran';
const ISABEL = 'Isabel Carvalho';
/** The boards draw these two with no way to reach them. */
const NO_CONTACT = [BISI, ISABEL];

const day = (date: number, time = '10:00') =>
  `2026-10-${String(date).padStart(2, '0')}T${time}:00+01:00`;
export const ADDED = { at: day(2), by: HOST };
/** The Overview's draft is seen on 12 September, so its guests were added before then. */
const ADDED_EARLY = { at: '2026-09-07T10:00:00+01:00', by: HOST };

function needs(part: Partial<GuestNeeds>): GuestNeeds {
  return {
    allergies: [],
    diet: [],
    access: [],
    otherAllergy: null,
    otherDiet: null,
    otherAccess: null,
    note: null,
    ...part,
  };
}

/** The list keeps its needs in English words, and says them in the language shown. */
const ALLERGY: Readonly<Record<string, Allergen>> = {
  'Cereals containing gluten': 'gluten',
  Crustaceans: 'crustaceans',
  Soya: 'soybeans',
  Celery: 'celery',
  Mustard: 'mustard',
  'Sulphur dioxide and sulphites': 'sulphites',
  Lupin: 'lupin',
  Molluscs: 'molluscs',
  Peanuts: 'peanuts',
  'Tree nuts': 'tree_nuts',
  Sesame: 'sesame',
  Milk: 'milk',
  Eggs: 'eggs',
  Fish: 'fish',
};
const DIET: Readonly<Record<string, Diet>> = {
  Vegetarian: 'vegetarian',
  Vegan: 'vegan',
  Pescatarian: 'pescatarian',
  Halal: 'halal',
  Kosher: 'kosher',
  'No pork': 'no_pork',
  'No beef': 'no_beef',
  'No alcohol': 'no_alcohol',
};
const ACCESS: Readonly<Record<string, AccessNeed>> = {
  'Step-free access': 'step_free',
  'A seat near an exit': 'near_exit',
  'A hearing loop': 'hearing_loop',
  'Sign language': 'sign_language',
  'Space for a wheelchair at the table': 'wheelchair_space',
};

function coded<Code extends string>(
  words: readonly string[],
  codes: Readonly<Record<string, Code>>,
  order: readonly Code[],
): { known: Code[]; other: string[] } {
  const known = words.map((word) => codes[word]).filter((code) => code != null);

  return {
    known: order.filter((code) => known.includes(code)),
    other: words.filter((word) => codes[word] == null),
  };
}

export function needsOf(allergies: readonly string[], others: readonly string[]): GuestNeeds {
  const allergic = coded(allergies, ALLERGY, ALLERGENS);
  const access = coded(
    others.filter((word) => ACCESS[word] != null),
    ACCESS,
    ACCESS_NEEDS,
  );
  const diet = coded(
    others.filter((word) => ACCESS[word] == null),
    DIET,
    DIETS,
  );

  return needs({
    allergies: [...allergic.known, ...(allergic.other.length > 0 ? (['other'] as const) : [])],
    otherAllergy: allergic.other.join(', ') || null,
    diet: [...diet.known, ...(diet.other.length > 0 ? (['other'] as const) : [])],
    otherDiet: diet.other.join(', ') || null,
    access: access.known,
  });
}

/** One guest renamed, so that somebody on the list answered as a household; every count stays as it is. */
function withSophie(guests: readonly Listed[]): readonly Listed[] {
  const at = guests.findIndex((guest) => guest.name === 'Vikram Lungu' && guest.reply === 'coming');
  const [companion] = guests[at]?.companions ?? [];
  if (at === -1 || companion == null)
    throw new Error('the guest who makes room for Sophie Laurent has gone');

  return byName(
    guests.map((guest, index) =>
      index === at
        ? {
            ...guest,
            name: SOPHIE,
            group: GROUPS.bride,
            allergies: [],
            needs: [],
            companions: [{ ...companion, name: 'Marc Laurent', allergies: ['Tree nuts'] }],
          }
        : guest,
    ),
  );
}

export const LISTED: readonly Listed[] = withSophie(SORTED);

function companionsOf(guest: Listed): Companion[] {
  const stateOf = (one: Listed['companions'][number]) => {
    const standing = standingOf(guest, one);

    return standing === 'maybe' || standing === 'noReply' ? 'held' : standing;
  };

  return guest.companions.map((one) => ({
    id: one.id,
    fullName: one.name,
    state: stateOf(one),
    // As the API sends it: true until the guest says otherwise, so Record a reply starts with them ticked.
    coming: true,
    namedByGuest: false,
    needs: needsOf(one.allergies, []),
  }));
}

function plain(guest: Listed, unasked: boolean): GuestDetails {
  const replied = guest.reply !== 'noReply';

  return {
    id: guest.id,
    fullName: guest.name,
    greetAs: null,
    group: guest.group == null ? null : { id: guest.group, name: guest.group },
    email: NO_CONTACT.includes(guest.name) ? null : emailOf(guest.name),
    mobile: null,
    language: null,
    chosenLanguage: null,
    messageLanguage: null,
    organisationLanguage: 'en',
    reply: guest.reply,
    repliedAt: replied ? day(13) : null,
    invitation: guest.invited ? { at: day(10), how: 'soirelyMessage', by: null } : null,
    needs: needsOf(guest.allergies, guest.needs),
    companions: companionsOf(guest),
    added: unasked ? ADDED_EARLY : ADDED,
    optOuts: { email: null, texts: null, whatsApp: null },
    whatsAppConsent: null,
    replyReceipts: [],
  };
}

const received = (at: string) => ({
  id: `receipt.${at}`,
  state: 'delivered' as const,
  reason: null,
  code: null,
  at,
});

/** What the boards say of the guests they draw, over what the list says of everybody. The numbers are the ones kept for fiction that the app's own check passes. */
const DRAWN: Readonly<Record<string, (guest: GuestDetails) => Partial<GuestDetails>>> = {
  [INES]: (guest) => ({
    greetAs: 'Inês',
    email: 'ines.duarte@example.com',
    mobile: '+442079460456',
    language: 'pt',
    chosenLanguage: 'pt',
    messageLanguage: 'pt',
    needs: needs({
      ...guest.needs,
      diet: ['vegetarian'],
      note: 'Flying in from Lisbon on the morning of the wedding.',
    }),
    added: { at: day(3), by: HOST },
    repliedAt: day(12, '14:04'),
    fromEmailLink: true,
    whatsAppConsent: { at: day(12, '14:04'), by: 'guest', how: null, recordedBy: null },
    replyReceipts: [received(day(12, '14:05'))],
  }),
  [EMEKA]: () => ({
    greetAs: 'Dr Nwosu',
    email: 'emeka.nwosu@example.com',
    mobile: '+442079460123',
    invitation: { at: day(9), how: 'whatsapp', by: HOST },
  }),
  [JAMAL]: (guest) => ({
    greetAs: 'Jamal',
    email: 'jamal.idris@example.com',
    mobile: '+442079460234',
    language: 'en',
    messageLanguage: 'en',
    repliedAt: day(11, '18:20'),
    whatsAppReplySource: 'whatsAppButton',
    needs: needs({ diet: ['halal'] }),
    companions: guest.companions.map((one, at) =>
      at === 0 ? { ...one, needs: needs({ allergies: ['milk'], diet: ['vegetarian'] }) } : one,
    ),
    whatsAppConsent: { at: day(11, '18:20'), by: 'guest', how: null, recordedBy: null },
  }),
  [BISI]: () => ({ added: { at: day(20), by: HOST } }),
  [FOLASADE]: () => ({
    greetAs: 'Chief Folasade',
    email: 'folasade.ow@example.com',
    mobile: '+442079460567',
    repliedAt: day(12, '09:15'),
  }),
  [SOPHIE]: () => ({
    greetAs: 'Sophie',
    email: 'sophie.laurent@example.com',
    mobile: '+442079460789',
    language: 'fr',
    messageLanguage: 'fr',
    invitedAsHousehold: true,
    fromEmailLink: true,
    optOuts: { email: day(16), texts: null, whatsApp: null },
    whatsAppConsent: { at: day(14), by: 'host', how: 'inPerson', recordedBy: HOST },
  }),
  [CAMILLE]: () => ({
    email: 'camille.dubois@example.com',
    mobile: '+442079460345',
    language: 'fr',
    messageLanguage: 'fr',
    repliedAt: day(11, '12:30'),
    whatsAppReplySource: 'whatsAppButton',
    whatsAppConsent: { at: day(11, '12:30'), by: 'guest', how: null, recordedBy: null },
  }),
};

/** Before anybody is invited nobody has been asked anything, and nothing is recorded of them yet. */
export function detailsOf(guest: Listed, unasked = false): GuestDetails {
  const told = plain(guest, unasked);

  return unasked ? told : agreeing(guest, { ...told, ...DRAWN[guest.name]?.(told) });
}

/** On another event a guest of the boards may have been invited and nothing more, or not even that: what is drawn of their answer then goes. */
function agreeing(guest: Listed, told: GuestDetails): GuestDetails {
  if (guest.reply !== 'noReply') return told;
  const { fromEmailLink: _, whatsAppReplySource: __, ...rest } = told;

  return {
    ...rest,
    repliedAt: null,
    replyReceipts: [],
    invitation: guest.invited ? told.invitation : null,
    whatsAppConsent: told.whatsAppConsent?.by === 'host' ? told.whatsAppConsent : null,
  };
}

function worded(
  codes: readonly string[],
  words: Readonly<Record<string, string>>,
  other: string | null,
): string[] {
  const named = Object.entries(words);

  return codes
    .map((code) => (code === 'other' ? other : named.find(([, one]) => one === code)?.[0]))
    .filter((word) => word != null);
}

const allergiesListed = (of: GuestNeeds | null | undefined) =>
  of == null ? [] : worded(of.allergies, ALLERGY, of.otherAllergy);
const othersListed = (of: GuestNeeds | null | undefined) =>
  of == null
    ? []
    : [...worded(of.diet, DIET, of.otherDiet), ...worded(of.access, ACCESS, of.otherAccess)];

const sameWords = (ones: readonly string[], others: readonly string[]) =>
  ones.join('\n') === others.join('\n');

/** The boards draw some guests with needs on their page that their row leaves out, so a row's needs move only when the change is to them. */
export function listedAs(guest: Listed, details: GuestDetails, before = details): Listed {
  const allergies = allergiesListed(details.needs);
  const others = othersListed(details.needs);

  return {
    ...guest,
    name: details.fullName,
    reply: details.reply,
    invited: details.invitation != null,
    group: details.group?.name ?? null,
    allergies: sameWords(allergies, allergiesListed(before.needs)) ? guest.allergies : allergies,
    needs: sameWords(others, othersListed(before.needs)) ? guest.needs : others,
    companions: details.companions.map((one) => ({
      id: one.id,
      name: one.fullName,
      allergies: allergiesListed(one.needs),
      ...(one.state === 'notComing' ? { away: true as const } : {}),
    })),
  };
}

export function repliedByPhone(guest: GuestDetails): GuestDetails {
  const { fromEmailLink: _, ...rest } = guest;

  return {
    ...rest,
    replyRecorded: { by: HOST, how: 'phone' },
    replyReceipts: [received(day(12, '16:20'))],
  };
}

export function notReplied(guest: GuestDetails): GuestDetails {
  return { ...guest, reply: 'noReply', repliedAt: null };
}

export function repliesNotComing(guest: GuestDetails): GuestDetails {
  return {
    ...guest,
    reply: 'notComing',
    repliedAt: TODAY,
    fromEmailLink: true,
    companions: guest.companions.map((one) => ({ ...one, state: 'notComing', coming: false })),
  };
}

/** Nobody on the list has two places without a name. */
export function withAnotherPlace(guest: GuestDetails): GuestDetails {
  return {
    ...guest,
    companions: guest.companions.flatMap((one) => [one, { ...one, id: `${one.id}.another` }]),
  };
}

export const SEATS: Readonly<Record<string, Seat>> = {
  [ISABEL]: { table: 'Table 3', seat: 5, section: 'Near the stage' },
  [SOPHIE]: { table: 'Table 3', seat: 5, section: 'Near the stage' },
};

export const CONVERSATIONS: Readonly<Record<string, Conversation>> = {
  [INES]: { count: 2, latest: 'Is there parking at the venue?' },
};
