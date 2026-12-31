import { LOCALES } from '@soirely/domain';

import { type Needs, needsOf } from './GuestNeeds.ts';
import type { ReplyKind, ReplyVia } from './GuestsWords.ts';
import { RAISED } from '../limitReached/limitRules.ts';
import type { OptOuts } from './OptOuts.ts';
import type { WhatsAppConsent } from './WhatsAppConsent.ts';
import type { Receipt, RowLang } from './ReplyReceipt.ts';

/** The boards' sample (guests-a-spec.md §17), not spec: the wedding counted as Messaging B counts it. */
export const READER = 'Folake Adeyemi';
export const COLLEAGUE = 'Ana Souza';
export const REPLY_BY = '2026-11-04';
export const TODAY = '2026-11-03';

export const KWAME_RECEIPT: Receipt = {
  id: 'kwame-r1',
  state: 'delivered',
  on: '2026-10-02',
  at: '18:27',
};
export const OFFLINE_AS_OF = '09:32';
export const WEDDING = 'evt-wed-4';

export const COUNTS = {
  list: 156,
  notyet: 14,
  invited: 142,
  coming: 96,
  maybe: 10,
  noreply: 21,
  held: 6,
  notcoming: 9,
  /** Held behind a guest with no reply: with the 21, everyone without an answer of their own. */
  heldBehindNoReply: 4,
} as const;

export interface Companion {
  name: string;
  kind: ReplyKind;
  /** Their seat and meal pick (epics 31, 32): removing them says what goes first (sc-3773). */
  table?: string;
  meal?: boolean;
  /** sc-5519: their own needs (sc-3777); none is None recorded. */
  needs?: Needs;
  /** sc-1454: when door staff marked them arrived; Edit guest then offers no Remove for them. */
  arrived?: string;
  /** sc-3779: the guest's last choice for them, kept while a reply that isn't Coming holds them; none is a place nobody has chosen for. */
  chose?: 'coming' | 'notcoming';
}

/** sc-3790: a guest's language; null is Not set. The host's and the guest's own are the AC, not yet built. */
export type GuestLanguage = 'en' | 'es' | 'fr' | 'pt';
export const GUEST_LANGUAGES: readonly { code: GuestLanguage; name: string }[] = LOCALES.map(
  (one) => ({ code: one.code as GuestLanguage, name: one.nativeName }),
);
/** The organisation's language, for the Not set line: Ire Events' in the sample. */
export const ORGANISATION_LANGUAGE: GuestLanguage = 'en';

export function languageName(code: GuestLanguage | null | undefined): string | null {
  return GUEST_LANGUAGES.find((one) => one.code === code)?.name ?? null;
}

export interface Invited {
  by: string;
  how: string | null;
  day: string;
}

export interface SampleGuest {
  key: string;
  name: string;
  kind: ReplyKind | 'walkin';
  when: string | null;
  email: string | null;
  phone: string | null;
  companions: readonly Companion[];
  invited: Invited | null;
  /** A reply a host recorded for them (sc-3787): how they told, and the day. */
  recorded?: { how: string; day: string } | null;
  arrived?: string;
  language?: GuestLanguage | null;
  chose?: GuestLanguage | null;
  /** sc-3960: how messages greet them; none is their full name. */
  greetAs?: string | null;
  /** sc-3950: their WhatsApp consent with this organisation; none is Has not agreed to WhatsApp. */
  whatsApp?: WhatsAppConsent;
  optOuts?: OptOuts;
  /** sc-1363: when a guest who answered Not sure yet will be, or was, asked again; Not sent: too late is none. */
  askAgain?: AskAgain | null;
  /** sc-5519: the group's name (sc-3775); their companions follow it. */
  group?: string | null;
  /** sc-5519: their needs (sc-3777), seen only with guests.manage; none is None recorded. */
  needs?: Needs;
  /** sc-1291: the email answer link the reply was confirmed from; none is the page itself, which shows no source. sc-46343 adds WhatsApp's button and answer link, sc-187551 the reminder's. */
  via?: ReplyVia;
  /** sc-187551: the reply row in Spanish, the longest translation of its dated source. */
  replyLang?: 'es';
  /** sc-4328: each reply receipt that fell due, sent or not (sc-3942's delivery record, AC, not yet built). */
  receipts?: readonly Receipt[];
  receiptLang?: RowLang;
  /** sc-4328: a receipt still in its 5 minutes, when it goes; the demo says so, the product shows nothing. */
  receiptDue?: string;
  /** sc-5223: set on the web's guest form only; the app keeps it as the web set it. */
  invitedAsHousehold?: boolean;
  /** sc-5223: the named guest's own Not coming, true only while the household is Coming. */
  notComingByGuest?: boolean;
  /** sc-219127: agreed is a yes for the event's current dates, asked one the host has asked again about them; none is not asked. */
  newDates?: 'agreed' | 'asked';
}

export type AskAgain = { kind: 'will' | 'asked'; day: string } | { kind: 'wont' };

const SOIRELY: Invited = { by: 'Soirely’s message', how: null, day: '2026-10-12' };

function guest(
  key: string,
  name: string,
  kind: SampleGuest['kind'],
  rest: Partial<Omit<SampleGuest, 'key' | 'name' | 'kind'>> = {},
): SampleGuest {
  return {
    key,
    name,
    kind,
    when: null,
    email: null,
    phone: null,
    companions: [],
    invited: kind === 'notyet' ? null : SOIRELY,
    ...rest,
  };
}

export const GUESTS: readonly SampleGuest[] = [
  guest('musa', 'Alhaji Musa Bello', 'coming', {
    when: '2026-10-14',
    email: 'musa.bello@example.com',
    companions: [{ name: 'Guest of Alhaji Musa Bello', kind: 'coming' }],
    group: 'Bride’s side',
    needs: needsOf({ diet: ['halal'] }),
  }),
  guest('amaka', 'Amaka Eze', 'coming', {
    when: '2026-10-13',
    phone: '+234 803 555 0142',
    group: 'Bride’s side',
  }),
  guest('bisi', 'Bisi Adewale', 'notyet', {
    email: 'bisi.adewale@yahoo.com',
    greetAs: 'Auntie Bisi',
  }),
  guest('camille', 'Camille Dubois', 'notcoming', {
    when: '2026-10-20',
    email: 'camille.dubois@free.fr',
    group: 'Work',
  }),
  guest('folasade', 'Chief Mrs Folasade Okonkwo-Williams', 'maybe', {
    when: '2026-10-16',
    phone: '+234 802 300 1188',
    companions: [{ name: 'Guest of Chief Mrs Folasade Okonkwo-Williams', kind: 'held' }],
    group: 'Bride’s side',
    needs: needsOf({ access: ['step_free', 'near_exit'] }),
  }),
  guest('emeka', 'Dr Emeka Nwosu', 'noreply', {
    email: 'emeka.nwosu@nhs.net',
    phone: '+44 7700 900231',
    companions: [{ name: 'Adanna Nwosu', kind: 'held' }],
    invited: { by: READER, how: 'WhatsApp', day: '2026-10-09' },
    group: 'Bride’s side',
    needs: needsOf({
      allergies: ['peanuts', 'tree_nuts'],
      diet: ['no_alcohol'],
      note: 'Carries an adrenaline pen. His sister Adanna knows where it is.',
    }),
  }),
  guest('ines', 'Inês Duarte', 'coming', {
    when: '2026-10-13',
    email: 'ines.duarte@sapo.pt',
    companions: [
      {
        name: 'Rui Duarte',
        kind: 'coming',
        table: 'Table 4',
        meal: true,
        needs: needsOf({ allergies: ['sesame'] }),
      },
    ],
    language: 'es',
    chose: 'pt',
    group: 'Work',
    needs: needsOf({ diet: ['vegetarian'] }),
  }),
  guest('joaquin', 'Joaquín Ruiz', 'noreply', {
    invited: { by: READER, how: 'in person', day: '2026-10-09' },
    group: 'Groom’s side',
  }),
  guest('kwame', 'Kwame Mensah', 'coming', {
    when: '2026-10-02',
    email: 'kwame.mensah@outlook.com',
    phone: '+44 7700 900412',
    group: 'Groom’s side',
    receipts: [KWAME_RECEIPT],
  }),
  guest('lucia', 'Lucía Ortega', 'maybe', {
    when: '2026-10-18',
    phone: '+34 612 345 678',
    whatsApp: { kind: 'guest', day: '2026-11-02' },
    group: 'Old school friends',
  }),
  guest('marta', 'Marta Silva', 'coming', {
    when: '2026-10-11',
    email: 'marta.silva@gmail.com',
    group: 'Old school friends',
  }),
  guest('nadia', 'Nadia Haddad', 'noreply', { email: 'nadia.haddad@gmail.com' }),
  guest('ngozi', 'Ngozi Eze', 'coming', {
    when: '2026-10-02',
    email: 'ngozi.eze@gmail.com',
    invited: null,
    group: 'Bride’s side',
  }),
  guest('seun', 'Oluwaseun Ajayi', 'noreply', {
    phone: '+234 805 667 1209',
    invited: { by: COLLEAGUE, how: 'Text message', day: '2026-10-10' },
    group: 'Groom’s side',
  }),
  guest('sophie', 'Sophie Laurent', 'coming', {
    when: '2026-10-12',
    email: 'sophie.laurent@orange.fr',
    phone: '+33 6 41 27 88 05',
    companions: [{ name: 'Marc Laurent', kind: 'coming' }],
    language: 'fr',
    whatsApp: { kind: 'optedOut', day: '2026-11-01' },
    group: 'Work',
  }),
  guest('tomas', 'Tomás Ferreira', 'noreply', {
    email: 'tomas.ferreira@gmial.com',
    group: 'Old school friends',
  }),
  guest('yusuf', 'Yusuf Ibrahim', 'notyet', { phone: '+234 809 221 4410', group: 'Groom’s side' }),
];

export const FIRST_ROWS: Readonly<
  Record<'coming' | 'maybe' | 'noreply' | 'notcoming' | 'notyet', readonly string[]>
> = {
  coming: ['musa', 'amaka', 'ines'],
  maybe: ['folasade', 'lucia'],
  noreply: ['emeka', 'joaquin', 'nadia'],
  notcoming: ['camille'],
  notyet: ['bisi', 'yusuf'],
};

export const DRAFT_GUESTS: readonly SampleGuest[] = [
  guest('funke', 'Funke Bello', 'notyet', {
    email: 'funke.bello@gmail.com',
    companions: [{ name: 'Guest of Funke Bello', kind: 'notyet' }],
  }),
  guest('leila', 'Leila Mansour', 'notyet', { email: 'leila.mansour@gmail.com' }),
  guest('tobi', 'Tobi Ojo', 'notyet', { email: 'tobi.ojo@gmail.com' }),
  guest('tola', 'Tola Bakare', 'notyet', {
    email: 'tola.bakare@gmail.com',
    phone: '+234 803 618 2204',
  }),
  guest('grace', 'Grace Mensah', 'notyet', {
    email: 'grace.mensah@gmail.com',
    phone: '+44 7700 900874',
  }),
  guest('ryan', 'Ryan Cole', 'notyet', { email: 'ryan.cole@gmail.com', phone: '+1 202 555 0148' }),
  guest('tolani-ademola', 'Tolani Ademola', 'notyet', { email: 'tolani.ademola@gmail.com' }),
  guest('toyin-fashola', 'Toyin Fashola', 'notyet', { email: 'toyin.fashola@outlook.com' }),
  guest('uche-nwafor', 'Uche Nwafor', 'notyet', { email: 'uche.nwafor@yahoo.com' }),
  guest('vivian-eze', 'Vivian Eze', 'notyet', { email: 'vivian.eze@icloud.com' }),
  guest('tomas-os', 'Tomás Okonkwo-Silva', 'notyet'),
];

export const PAUSED_GUESTS: readonly SampleGuest[] = [
  guest('daniel', 'Daniel Okafor', 'coming', {
    when: '2026-10-21',
    email: 'daniel.okafor@ireevents.com',
  }),
  guest('hana', 'Hana Sato', 'coming', { when: '2026-10-22', email: 'hana.sato@ireevents.com' }),
  guest('yemi', 'Yemi Coker', 'maybe', { when: '2026-10-25', email: 'yemi.coker@ireevents.com' }),
  guest('zoe', 'Zoë Clarke', 'maybe', { when: '2026-10-27', email: 'zoe.clarke@ireevents.com' }),
];

/** sc-155983: a Paused event's guest with no reply, who Send reminder is still offered for. */
export const PAUSED_NO_REPLY: SampleGuest = guest('ayo', 'Ayo Lawal', 'noreply', {
  email: 'ayo.lawal@ireevents.com',
});

/** sc-203067: the Paused event's guest not yet invited, whose reply could be recorded while it was Live. */
export const PAUSED_NOT_YET: SampleGuest = guest('ife', 'Ifeoma Obi', 'notyet', {
  email: 'ifeoma.obi@ireevents.com',
});

/** sc-203099: a link replaced before Soirely kept what its message did. */
export const REPLACED_BEFORE = '2026-10-19';

/** Only the wedding has a Reply by date; the Paused party and the Draft have none (as the web demo). */
export function replyByOf(event: string): string | null {
  return event === WEDDING ? REPLY_BY : null;
}

export const DRAFT_COUNTS = { list: 12, notyet: 12 } as const;
export const PAUSED_COUNTS = { list: 48, invited: 45, coming: 20 } as const;

export const FROM_CONTACTS_ADDED: readonly SampleGuest[] = [
  guest('bimpe', 'Bimpe Adeyemi', 'notyet', { phone: '+44 7700 900877' }),
  guest('kofia', 'Dr Kofi Asante', 'notyet', { phone: '+233 24 412 8890' }),
];

export const KOFI_WALKIN = 'Kofi Asante';

export const WALK_IN: SampleGuest = guest('kofi', KOFI_WALKIN, 'walkin', {
  invited: null,
  arrived: '18:20',
});

/** The days and times of each state, as instants (London is on GMT in November). */
export const CLOCKS = {
  reader: '2026-11-03T09:41:00Z',
  askAgain: '2026-10-30T09:41:00Z',
  staffEarly: '2026-11-05T14:30:00Z',
  beforeOpen: '2026-11-05T15:20:00Z',
  staffOpen: '2026-11-05T16:05:00Z',
  onTheDay: '2026-11-05T18:41:00Z',
  secondDay: '2026-11-06T10:30:00Z',
  ended: '2026-11-07T15:20:00Z',
  /** sc-155983: more than 30 days after the wedding finished, so nothing can be sent. */
  longFinished: '2026-12-08T09:41:00Z',
} as const;

/** The door's count at each moment the boards draw: attended of expected (sc-1454, 5 Nov). */
export const ARRIVALS = {
  onTheDay: { arrived: 41, expected: 98 },
  staffOpen: { arrived: 3, expected: 98 },
  secondDay: { arrived: 87, expected: 99 },
  ended: { arrived: 93, expected: 99 },
} as const;

/** The plan states are drawn on Ireti at 40 as if Ire Events were on Free (spec §9). */
export const PLAN = { limit: 100, listed: 80, ireti: 'evt-ireti-2' } as const;

/** Each plan state's sample: how many are listed, picked, and the places for companions among rows not drawn. */
export const PLAN_SAMPLES = {
  roomLeft: { listed: 80, picked: 14, places: 0 },
  overLimit: { listed: 80, picked: 23, places: 3 },
  limitRefused: { listed: 80, picked: 23, places: 3 },
  /** sc-181860: the worked example's seven pasted rows, Tunde Ade's 2 places among them, onto 95 listed. */
  pasted: { listed: 95, picked: 7, places: 0 },
} as const;

/** sc-181860: Ireti at 40 as if Ire Events were on Enterprise and the event near the 10,000 ceiling; the same picks and pasted rows as the plan wall. */
export const PLAN_CEILING = {
  picked: { listed: 9_980, picked: 23, places: 3 },
  pasted: { listed: 9_995, picked: 7, places: 0 },
} as const;

/** sc-169213: Ireti at 40 at 149 with three picked, while Soirely support has raised People per event from Free's 100 to 150. */
export const PLAN_RAISED = {
  listed: 149,
  picked: 3,
  places: 0,
  limit: RAISED.guestAdded.allowed,
  rows: ['bimpe', 'kofi', 'kwame'],
} as const;

export interface Picked {
  key: string;
  name: string;
  country: string;
  number: string;
  e164: string | null;
  numbers: readonly { label: string; number: string }[];
  unreadable: boolean;
  listed: boolean;
  email: string | null;
}

export const PICKED: readonly Picked[] = [
  {
    key: 'bimpe',
    name: 'Bimpe Adeyemi',
    country: 'GB',
    number: '7700 900877',
    e164: '+44 7700 900877',
    numbers: [],
    unreadable: false,
    listed: false,
    email: 'bimpe.adeyemi@gmail.com',
  },
  {
    key: 'kofi',
    name: 'Dr Kofi Asante',
    country: 'GH',
    number: '24 412 8890',
    e164: '+233 24 412 8890',
    numbers: [
      { label: 'Mobile', number: '+233 24 412 8890' },
      { label: 'Work', number: '+233 30 221 0045' },
      { label: 'Home', number: '+233 30 277 1180' },
    ],
    unreadable: false,
    listed: false,
    email: null,
  },
  {
    key: 'hannah',
    name: 'Hannah Weber',
    country: 'GB',
    number: '0151 23',
    e164: null,
    numbers: [],
    unreadable: true,
    listed: false,
    email: null,
  },
  {
    key: 'kwame',
    name: 'Kwame Mensah',
    country: 'GB',
    number: '7700 900412',
    e164: '+44 7700 900412',
    numbers: [],
    unreadable: false,
    listed: true,
    email: null,
  },
  {
    key: 'mariam',
    name: 'Mariam Diallo',
    country: 'FR',
    number: '6 12 34 56 78',
    e164: '+33 6 12 34 56 78',
    numbers: [],
    unreadable: false,
    listed: false,
    email: 'mariam.diallo.orange.fr',
  },
  {
    key: 'unnamed',
    name: '',
    country: 'GB',
    number: '7700 900233',
    e164: '+44 7700 900233',
    numbers: [],
    unreadable: false,
    listed: false,
    email: null,
  },
];

/** reviewLongName: the nameless contact's name field holds a note, as a phone allows; 205 characters, past sc-1468's 200. */
export const LONG_CONTACT_NAME =
  'Chief Mrs Adaeze Okonkwo, met at the London wedding fair in March, sister of the bride, asked to be seated near the family table and to be sent the order of service before the day, prefers WhatsApp to email';

export const CONTACTS = [
  { name: 'Bimpe Adeyemi', number: '+44 7700 900877', ticked: true },
  { name: 'Dr Kofi Asante', number: '+233 24 412 8890', ticked: true },
  { name: 'Hannah Weber', number: '0151 23', ticked: true },
  { name: 'Lola Martins', number: '+44 7700 900120', ticked: false },
  { name: 'Mariam Diallo', number: '+33 6 12 34 56 78', ticked: false },
] as const;

export const PICKED_COUNT = 23;

/** sc-5223's Chief case: the named guest Not coming, the three with him Coming. */
export const CHIEF = guest('chief', 'Chief Okonkwo-Williams', 'coming', {
  when: '2026-10-21',
  email: 'chief.okonkwo-williams@gmail.com',
  phone: '+234 803 221 4087',
  group: 'Bride’s side',
  invitedAsHousehold: true,
  notComingByGuest: true,
  companions: [
    { name: 'Mrs Adaeze Okonkwo-Williams', kind: 'coming', chose: 'coming' },
    { name: 'Kamsi Okonkwo-Williams', kind: 'coming', chose: 'coming' },
    { name: 'Guest of Chief Okonkwo-Williams', kind: 'coming' },
  ],
});

export const THEIRS = { email: 'kwame.mensha@outlook.com', phone: '7700 900518' } as const;
