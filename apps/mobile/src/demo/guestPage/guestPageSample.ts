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
import { LONG_LIST } from '../guestList/longList.ts';
import type { Conversation, Seat } from './guestPageRules.ts';

export const ZONE = 'Europe/London';
export const REPLY_BY = '2026-11-04';
export const HOST = 'Folake Adeyemi';
export const EVENT_NAME = LONG_LIST.name;

/** The clock of the boards: the Saturday they open on, and the day after replies close. */
export const TODAY = '2026-10-24T09:41:00+01:00';
export const AFTER_CLOSE = '2026-11-05T09:41:00Z';

export const INES = 'Inês Duarte';
export const EMEKA = 'Dr Emeka Nwosu';
export const JAMAL = 'Jamal Idris';
export const BISI = 'Bisi Adewale';
export const FOLASADE = 'Chief Mrs Folasade Okonkwo-Williams';
export const SOPHIE = 'Sophie Laurent';
export const CAMILLE = 'Camille Dubois';

const day = (date: number, time = '10:00') =>
  `2026-10-${String(date).padStart(2, '0')}T${time}:00+01:00`;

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

const ALLERGY: Readonly<Record<string, Allergen>> = {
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
  Halal: 'halal',
  Kosher: 'kosher',
};
const ACCESS: Readonly<Record<string, AccessNeed>> = {
  'Step-free access': 'step_free',
  'A seat near an exit': 'near_exit',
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
  const standing = standingOf(guest);
  const state =
    standing === 'coming' || standing === 'notYetInvited' ? standing : ('held' as const);

  return guest.companions.map((one) => ({
    id: one.id,
    fullName: one.name,
    state,
    // As the API sends it: true until the guest says otherwise, so Record a reply starts with them ticked.
    coming: true,
    namedByGuest: false,
    needs: needsOf(one.allergies, []),
  }));
}

function plain(guest: Listed): GuestDetails {
  const replied = guest.reply !== 'noReply';

  return {
    id: guest.id,
    fullName: guest.name,
    greetAs: null,
    group: guest.group == null ? null : { id: guest.group, name: guest.group },
    email: null,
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
    added: { at: day(2), by: HOST },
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

/** In a draft nobody has been asked anything, and nothing is recorded of them yet. */
export function detailsOf(guest: Listed, draft = false): GuestDetails {
  const told = plain(guest);

  return draft ? told : { ...told, ...DRAWN[guest.name]?.(told) };
}

export function listedAs(guest: Listed, details: GuestDetails): Listed {
  return { ...guest, reply: details.reply, invited: details.invitation != null };
}

export function repliedByPhone(guest: GuestDetails): GuestDetails {
  const { fromEmailLink: _, ...rest } = guest;

  return {
    ...rest,
    replyRecorded: { by: HOST, how: 'phone' },
    replyReceipts: [received(day(12, '16:20'))],
  };
}

export const SEATS: Readonly<Record<string, Seat>> = {
  'Isabel Carvalho': { table: 'Table 3', seat: 5, section: 'Near the stage' },
  [SOPHIE]: { table: 'Table 3', seat: 5, section: 'Near the stage' },
};

export const CONVERSATIONS: Readonly<Record<string, Conversation>> = {
  [INES]: { count: 2, latest: 'Is there parking at the venue?' },
};
