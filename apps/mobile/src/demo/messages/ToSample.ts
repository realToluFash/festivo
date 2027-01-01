import { crowdName } from '../sampleNames.ts';
import type { MealLanguage } from './MealCondition.ts';

export type Reply = 'coming' | 'notComing' | 'notSure' | 'none';

export interface SampleGuest {
  name: string;
  reply: Reply;
  invited: boolean;
  group: string | null;
  email: boolean;
  mobile: boolean;
  /** They replied for a party in which somebody coming can still choose a meal (sc-216614). */
  mealPending?: boolean;
}

export interface Group {
  id: string;
  name: string;
  deleted?: boolean;
}

export type Plain =
  | 'replied'
  | 'notReplied'
  | 'coming'
  | 'notComing'
  | 'notSure'
  | 'mealPending'
  | 'invited'
  | 'notInvited'
  | 'hasEmail'
  | 'hasMobile';
export type Condition = Plain | `group:${string}`;

export interface Saved {
  id: string;
  name: string;
  conditions: readonly Condition[];
}

export interface Book {
  groups: readonly Group[];
  saved: readonly Saved[];
  /** The reader has Messaging without menu.read or guests.read, so the meal condition is not theirs to use (sc-216614). */
  noMeals?: boolean;
  /** The language the meal condition's words are checked in; English without it. */
  mealLanguage?: MealLanguage;
}

export type Flag = 'noAddress' | 'bouncing' | 'complained';

export interface Pickable {
  id: string;
  name: string;
  email: string | null;
  mobile: boolean;
  flag: Flag | null;
  /** sc-201616's sample: their number's country, and what their texts and emails did. */
  country?: string;
  stopped?: boolean;
  bounces?: boolean;
  seen?: boolean;
}

const one = (
  name: string,
  reply: Reply,
  group: string | null,
  email: boolean,
  mobile: boolean,
  invited = true,
): SampleGuest => ({ name, reply, invited, group, email, mobile });

/** [group, reply, how many, with an email, with a mobile]: the web demo's 142, cell for cell. */
const CELLS: readonly [string | null, Reply, number, number, number][] = [
  ['family', 'coming', 10, 10, 4],
  ['family', 'notComing', 1, 1, 0],
  ['family', 'notSure', 1, 1, 1],
  ['oldSchool', 'coming', 9, 9, 3],
  ['oldSchool', 'none', 2, 2, 1],
  ['oldSchool', 'notComing', 1, 1, 0],
  ['work', 'coming', 16, 15, 6],
  ['work', 'notComing', 4, 3, 1],
  ['work', 'notSure', 2, 2, 0],
  [null, 'coming', 56, 53, 13],
  [null, 'none', 12, 12, 2],
  [null, 'notComing', 6, 5, 2],
  [null, 'notSure', 4, 4, 1],
];

function populated(): SampleGuest[] {
  let at = 0;
  const made = CELLS.flatMap(([group, reply, count, emails, mobiles]) =>
    Array.from({ length: count }, (_, index) => {
      at += 1;

      return one(crowdName(at - 1), reply, group, index < emails, index >= count - mobiles);
    }),
  );

  return [
    one('Abena Mensah', 'none', 'family', true, true),
    one('Chidi Okeke', 'none', 'family', true, false),
    one('Grace Adeyemi', 'none', 'family', false, true),
    one('Ifeoma Bello', 'none', 'family', true, true),
    one('Kofi Asante', 'none', 'family', false, false),
    one('Yetunde Bakare', 'none', 'family', true, false),
    ...['Bisi Adewale', 'Camille Dubois', 'Kemi Bankole', 'Kwame Mensah', 'Lucía Ortega'].map(
      (name) => one(name, 'coming', null, true, true),
    ),
    one('Dr Emeka Nwosu', 'none', null, true, true),
    one('Nadia Haddad', 'none', null, true, false),
    one('Oluwaseun Ajayi', 'none', null, false, true),
    one('Tomás Ferreira', 'none', null, true, false),
    one('Yusuf Ibrahim', 'none', null, false, true),
    one('Joaquín Ruiz', 'none', null, false, false, false),
    one('Mei Lin Chen', 'none', null, false, false, false),
    ...made,
  ];
}

/** Who replied for a party that still owes a choice on an open course, by group, as the web's demo has it: nobody in Work (sc-216614). */
const OWING: Readonly<Record<string, number>> = { family: 2, oldSchool: 3 };
const OWING_TOO = new Set(['Camille Dubois', 'Kwame Mensah']);

function withMeals(people: readonly SampleGuest[]): SampleGuest[] {
  const left = { ...OWING };

  return people.map((guest) => {
    const inGroup = guest.group == null ? 0 : (left[guest.group] ?? 0);

    if (guest.reply !== 'coming' || (inGroup === 0 && !OWING_TOO.has(guest.name))) return guest;
    if (guest.group != null) left[guest.group] = inGroup - 1;

    return { ...guest, mealPending: true };
  });
}

/** The wedding's 142 guests, each with their reply, invitation, group, channels and whether their party owes a meal choice; made up, as on the web's demo. */
export const POPULATION: readonly SampleGuest[] = withMeals(populated());

export const NO_GROUP = 'none';

export const GROUPS: readonly Group[] = [
  { id: 'family', name: 'Family' },
  { id: 'oldSchool', name: 'Old school friends' },
  { id: 'work', name: 'Work' },
];

export const SAVED: readonly Saved[] = [
  { id: 'comingMobile', name: 'Coming, with a mobile', conditions: ['coming', 'hasMobile'] },
  { id: 'elodie', name: 'Elodie’s friends', conditions: ['group:oldSchool'] },
  {
    id: 'familyNoReply',
    name: 'Family who haven’t replied',
    conditions: ['group:family', 'notReplied'],
  },
  { id: 'noReply', name: 'No reply yet', conditions: ['notReplied'] },
  { id: 'workEmail', name: 'Work, has an email', conditions: ['group:work', 'hasEmail'] },
];

export const MEAL_FAMILY: Saved = {
  id: 'mealFamily',
  name: 'Family, meal still to choose',
  conditions: ['mealPending', 'group:family'],
};

export const BOOK: Book = { groups: GROUPS, saved: SAVED };

export const LONG_NAME = 'Everyone on the bride’s side who hasn’t replied, with mobiles';
export const TAKEN_NAME = 'élodie’s friends';
export const NEW_NAME = 'Reminder: Family, no reply';

export const MORE_SAVED: readonly Saved[] = (
  [
    ['Coming, Family', ['coming', 'group:family']],
    ['Coming, Old school friends', ['coming', 'group:oldSchool']],
    ['Coming, Work', ['coming', 'group:work']],
    ['Coming, with an email', ['coming', 'hasEmail']],
    ['Family', ['group:family']],
    ['Has replied', ['replied']],
    ['Hasn’t replied, with an email', ['notReplied', 'hasEmail']],
    ['Invited', ['invited']],
    ['Isn’t coming', ['notComing']],
    ['No group', ['group:none']],
    ['Not sure yet', ['notSure']],
    ['Not sure, with a mobile', ['notSure', 'hasMobile']],
    ['Not yet invited', ['notInvited']],
    ['Old school friends', ['group:oldSchool']],
    ['Work', ['group:work']],
  ] as const
).map(([name, conditions], index) => ({ id: `more${index + 1}`, name, conditions }));

const DOMAINS = ['gmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'proton.me'] as const;
const BOUNCING = new Set(['Dayo Amoah', 'Ama Diallo']);
const COMPLAINED = new Set(['Diego Amoah', 'Ama Kamara']);
const BY_NAME = new Intl.Collator('en', { sensitivity: 'base' });

export function folded(text: string): string {
  return text.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('en');
}

function addressOf(name: string, index: number): string {
  const local = folded(name)
    .replaceAll(/[^a-z ]/gu, '')
    .trim()
    .replaceAll(/\s+/gu, '.');
  const domain = BOUNCING.has(name) ? 'gmial.com' : DOMAINS[index % DOMAINS.length];

  return `${local}@${domain}`;
}

function flagOf(name: string, email: boolean): Flag | null {
  if (!email) return 'noAddress';
  if (BOUNCING.has(name)) return 'bouncing';

  return COMPLAINED.has(name) ? 'complained' : null;
}

/** The guests Choose guests lists, A to Z, as the guest list sends them; companions have no contact details of their own and are not listed (sc-1468). */
export const PICKABLE: readonly Pickable[] = POPULATION.map((guest, index) => ({
  id: `g${index + 1}`,
  name: guest.name,
  email: guest.email ? addressOf(guest.name, index) : null,
  mobile: guest.mobile,
  flag: flagOf(guest.name, guest.email),
})).sort((a, b) => BY_NAME.compare(a.name, b.name));

let seated: readonly Pickable[] = [];

/** These guests in place of any of the same name, so each state's own details win over an earlier state's. */
export function seat(people: readonly Pickable[]): void {
  const names = new Set(people.map((one) => one.name));

  seated = [...seated.filter((one) => !names.has(one.name)), ...people];
}

export function pickables(): readonly Pickable[] {
  return seated.length === 0
    ? PICKABLE
    : [...PICKABLE, ...seated].sort((a, b) => BY_NAME.compare(a.name, b.name));
}

export function pickedOf(ids: readonly string[]): readonly Pickable[] {
  return pickables().filter((one) => ids.includes(one.id));
}

export function idOf(name: string): string {
  return PICKABLE.find((guest) => guest.name === name)?.id ?? '';
}
