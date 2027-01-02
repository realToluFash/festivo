import type { Channel, Person } from '../writeToGuests/writeRules.ts';
import { ADDED, BALANCE, EVENT, NOW, TITLE } from '../writeToGuests/writeSample.ts';
import { COMING, GOES_AT } from '../writeToGuests/writeStates.ts';
import type { Guest, Setup, Written } from './automaticRules.ts';

export const REPLY_BY = '2026-11-04';
export const PICKS_CLOSE = '2026-11-02';
export const FOLLOW_UP_DAY = '2026-11-01';

/** Mornings the boards are seen on, 9:41 in London. */
export const SEEN = {
  sat12Sep: '2026-09-12T08:41:00Z',
  thu8Oct: '2026-10-08T08:41:00Z',
  sat24Oct: NOW,
  tue27Oct: '2026-10-27T09:41:00Z',
  thu29Oct: '2026-10-29T09:41:00Z',
  mon2Nov: '2026-11-02T09:41:00Z',
  thu5Nov: '2026-11-05T09:41:00Z',
} as const;

const EVENT_LANGUAGE = 'en';

const OWE_NAMES = ['anjali-mehta', 'daniel-osei', 'funke-alabi', 'kofi-annor', 'remi-oladipo'];

/** The first three owe a name as well, so a course that closes with replies adds nine. */
const OWE_MEALS = [
  'anjali-mehta',
  'daniel-osei',
  'funke-alabi',
  'amara-okafor',
  'ayodele-fashola',
  'chidi-udo',
  'ifeoma-nwosu',
  'imani-njoroge',
  'joao-almeida',
  'jumoke-sanni',
  'kwame-mensah',
  'samuel-appiah',
];

const INVITED_BY_SMS = [
  'abimbola-lawal',
  'fatima-sesay',
  'folarin-bankole',
  'grace-achieng',
  'helena-costa',
  'hyun-woo-park',
  'oluwaseun-ajayi',
  'sibusiso-dlamini',
  'uzoma-okpara',
  'lucia-ortega',
  'mireille-fontaine',
  'wole-adeyinka',
];

const INVITED_BY_WHATSAPP = ['abimbola-lawal', ...OWE_NAMES, 'ayo-balogun', 'segun-adebayo'];

const TABLES: Readonly<Record<string, string>> = { 'abena-owusu': 'Table 3' };

export const tableOf = (id: string): string | null => TABLES[id] ?? null;

export function guestOf(person: Person): Guest {
  const channel = (one: Channel, ids: readonly string[]) => (ids.includes(person.id) ? [one] : []);

  return {
    ...person,
    language: person.language === EVENT_LANGUAGE ? null : person.language,
    invitedBy: [
      ...(person.email == null ? [] : (['email'] as const)),
      ...channel('sms', INVITED_BY_SMS),
      ...channel('whatsapp', INVITED_BY_WHATSAPP),
    ],
    owesNames: OWE_NAMES.includes(person.id),
    owesMeals: OWE_MEALS.includes(person.id),
    askAgain: null,
  };
}

/** The Messages tab's own 105 guests, with what an automatic message asks of them beside what the tab already knows. */
export const GUESTS: readonly Guest[] = ADDED.map(guestOf);

/** What the planner writes in Write to guests on the 24th, for the 31st. */
export const SHUTTLE: Written = {
  title: TITLE,
  at: GOES_AT,
  channels: ['email', 'sms'],
  audience: COMING,
  saved: [],
  to: GUESTS.filter(({ standing }) => standing === 'coming').map(({ id }) => id),
};

export type Changes = Readonly<Record<string, Partial<Guest>>>;

export function withChanges(guests: readonly Guest[], changes: Changes): readonly Guest[] {
  return guests.map((guest) => ({ ...guest, ...changes[guest.id] }));
}

export const BASE: Setup = {
  now: SEEN.sat24Oct,
  event: { startsAt: EVENT.startsAt, zone: EVENT.zone, language: EVENT_LANGUAGE },
  live: true,
  replyBy: REPLY_BY,
  courses: [],
  guests: GUESTS,
  switches: {
    reminders: true,
    before: true,
    remindersSms: true,
    remindersWhatsApp: false,
    beforeTexts: true,
  },
  estimates: {
    remindersSms: 'calculated',
    remindersWhatsApp: 'calculated',
    beforeTexts: 'calculated',
  },
  templates: { answers: true, page: true, before: true },
  credits: BALANCE,
  textTakesStop: false,
  may: { manage: true, editReplyBy: true },
  went: [],
  written: SHUTTLE,
  connected: true,
  refuses: {},
};
