import { compareGuestNames } from '@soirely/domain';

import {
  type Companion,
  type Guest,
  type GuestState,
  STATES,
  asDraft,
  byName,
  withAllInvited,
} from './guestListRules.ts';

export const GROUPS = {
  bride: 'Bride’s side',
  groom: 'Groom’s side',
  work: 'Work',
  school: 'Old school friends',
} as const;

const { bride: BS, groom: GS, work: WK, school: OS } = GROUPS;

export interface Named {
  name: string;
  group?: string;
  allergies?: readonly string[];
  needs?: readonly string[];
  /** A name, null for a place not named yet, or a name with what they are allergic to. */
  companions?: readonly (string | null | readonly [string, ...string[]])[];
  changed?: boolean;
}

const COMING: readonly Named[] = [
  { name: 'Abena Owusu', group: GS },
  { name: 'Abiodun Salako', changed: true },
  { name: 'Adaora Nnamdi', group: BS, allergies: ['Peanuts'] },
  { name: 'Adebayo Ogunlesi', group: WK, needs: ['Vegetarian'], companions: ['Funmi Ogunlesi'] },
  { name: 'Alhaji Musa Bello', group: BS, needs: ['Halal'], companions: [null] },
  { name: 'Amaka Eze', group: BS, changed: true },
  { name: 'Amara Okafor' },
  { name: 'André Moreau', group: OS, companions: [['Claire Moreau', 'Fish']] },
  { name: 'Anjali Mehta', group: WK, allergies: ['Tree nuts', 'Sesame'] },
  { name: 'Ayodele Fashola', group: GS },
  { name: 'Ebele Chukwu', group: BS },
  { name: 'Efua Boateng', group: GS, changed: true },
  { name: 'Ifeanyi Obi', group: GS },
  { name: 'Ifeoma Nwosu', group: BS, changed: true },
  { name: 'Imani Njoroge' },
  {
    name: 'Inês Duarte',
    group: WK,
    allergies: ['Sesame'],
    companions: ['Rui Duarte'],
  },
  { name: 'Isabel Carvalho', group: OS },
  { name: 'Jamal Idris', group: GS, companions: [['Layla Idris', 'Milk'], null] },
  { name: 'Jide Akintola', group: WK, changed: true },
  { name: 'João Almeida' },
  { name: 'Kwame Mensah', group: GS },
  { name: 'Laila Rahman', group: BS, companions: [null] },
  { name: 'Ngozi Eze', group: BS, changed: true },
  { name: 'Tunde Bakare', group: WK },
  { name: 'Tunde Bakare', group: GS },
  { name: 'Zainab Bello', group: BS },
  { name: 'Zoë Martin', group: WK, companions: [null] },
];

const MAYBE: readonly Named[] = [
  { name: 'Ayo Balogun', group: GS, changed: true },
  {
    name: 'Chief Mrs Folasade Okonkwo-Williams',
    group: BS,
    needs: ['Step-free access', 'A seat near an exit'],
    companions: [null],
  },
  { name: 'Lucía Ortega', group: OS, changed: true },
  { name: 'Mireille Fontaine' },
  { name: 'Segun Adebayo', group: GS, allergies: ['Fish'] },
  { name: 'Wole Adeyinka', group: GS, companions: ['Kemi Adeyinka'] },
  { name: 'Yetunde Afolabi', group: BS, companions: [null] },
];

const NO_REPLY: readonly Named[] = [
  { name: 'Abimbola Lawal' },
  { name: 'Bolanle Okeke', group: BS },
  {
    name: 'Dr Emeka Nwosu',
    group: BS,
    allergies: ['Peanuts', 'Tree nuts'],
    companions: ['Adanna Nwosu'],
  },
  { name: 'Farid Mansour', group: WK },
  { name: 'Fatima Sesay' },
  { name: 'Femi Oyelaran', group: GS, companions: [null] },
  { name: 'Folarin Bankole', group: BS },
  { name: 'Gabriel Santos', group: WK },
  { name: 'Gideon Asante', group: GS },
  { name: 'Giulia Conti', group: OS },
  { name: 'Grace Achieng', group: WK, companions: ['Peter Achieng'] },
  { name: 'Habib Rahman' },
  { name: 'Hassan Bakr', companions: [null] },
  { name: 'Helena Costa', group: WK },
  { name: 'Hyun-woo Park', group: OS },
  { name: 'Joaquín Ruiz', group: GS },
  { name: 'Nadia Haddad', changed: true },
  { name: 'Oluwaseun Ajayi', group: GS },
  { name: 'Sibusiso Dlamini', group: OS, companions: [null] },
  { name: 'Tereza Kowalska', group: WK, companions: ['Jan Kowalski'] },
  { name: 'Tomás Ferreira' },
  { name: 'Uzoma Okpara', group: BS, companions: [null] },
  { name: 'Yewande Bakare', group: BS, companions: ['Dele Bakare'] },
  { name: 'Yinka Olatunji', group: GS, companions: [null] },
  { name: 'Yolanda Mokoena', group: WK, companions: [null] },
  { name: 'Yusra Khalil', companions: ['Omar Khalil'] },
  { name: 'Yvonne Mutua', group: OS, companions: [null] },
  { name: 'Zeynep Arslan', group: WK, companions: ['Emre Arslan'] },
  { name: 'Zodwa Khumalo', group: GS, companions: [null] },
  { name: 'Zola Ncube', group: BS, companions: [null] },
  { name: 'Zuri Wekesa', companions: ['Baraka Wekesa'] },
];

const NOT_COMING: readonly Named[] = [
  { name: 'Camille Dubois', group: WK, changed: true },
  { name: 'Sola Obaseki', group: GS, companions: [null] },
  { name: 'Zach Opoku', group: OS, companions: [null] },
  { name: 'Zsofia Varga', group: WK, companions: ['Bence Varga'] },
];

const NOT_YET: readonly Named[] = [
  { name: 'Bisi Adewale' },
  {
    name: 'Kelechi Nwosu',
    group: BS,
    allergies: ['Peanuts', 'Tree nuts'],
    companions: [['Obinna Eze', 'Sesame'], null],
    changed: true,
  },
  { name: 'Rashida Bello', group: BS },
  { name: 'Sade Akande', changed: true },
  { name: 'Tariq Hassan', group: WK },
  { name: 'Temitope Alabi', group: BS },
  { name: 'Uche Okoro' },
  { name: 'Valentina Rossi', group: WK },
  { name: 'Wanjiru Kamau', group: OS, companions: [null] },
  { name: 'Yusuf Ibrahim', group: GS },
  { name: 'Zainab Yusuf', group: BS },
];

/** The boards' guests, by the reply they are drawn with. */
export const DRAWN: Readonly<Record<GuestState, readonly Named[]>> = {
  coming: COMING,
  maybe: MAYBE,
  noReply: NO_REPLY,
  notComing: NOT_COMING,
  notYetInvited: NOT_YET,
};

const EARLY = [
  'Ekow',
  'Elena',
  'Elif',
  'Emmanuel',
  'Enitan',
  'Esi',
  'Esther',
  'Ewa',
  'Fabio',
  'Faith',
  'Farah',
  'Fiifi',
  'Florence',
  'Funke',
  'Gbenga',
  'Gift',
  'Gloria',
  'Goran',
  'Greta',
  'Hadiza',
  'Halima',
  'Hana',
  'Hugo',
  'Hussein',
  'Ibrahim',
  'Idowu',
];

const LATE = [
  'Samira',
  'Sandra',
  'Seun',
  'Shola',
  'Simone',
  'Sipho',
  'Stella',
  'Tamara',
  'Tanvir',
  'Thabo',
  'Tobi',
  'Tunde',
  'Uchenna',
  'Ugo',
  'Umar',
  'Usha',
  'Vanessa',
  'Victor',
  'Vikram',
  'Wale',
  'Wendy',
  'Winston',
  'Xavier',
  'Ximena',
  'Yaa',
  'Yemi',
  'Yohannes',
  'Yuki',
  'Zahra',
  'Zanele',
  'Zofia',
  'Zubair',
];

const SURNAMES = [
  'Abara',
  'Agarwal',
  'Asamoah',
  'Banda',
  'Castillo',
  'Chanda',
  'Danso',
  'Ekwueme',
  'Fofanah',
  'Garba',
  'Hinds',
  'Iwu',
  'Jalloh',
  'Kiplagat',
  'Lungu',
  'Moyo',
  'Novak',
  'Okonjo',
  'Pereira',
  'Quaye',
  'Rao',
  'Sow',
  'Tembo',
  'Udoka',
];

const WITH_THEM = ['Ada', 'Bola', 'Chris', 'Dami', 'Eli', 'Fola', 'Kofi', 'Lina', 'Mina', 'Nia'];
const ALLERGENS = ['Peanuts', 'Shellfish', 'Milk', 'Tree nuts', 'Eggs', 'Sesame', 'Fish', 'Soy'];
const NEEDS = ['Vegetarian', 'Halal', 'Vegan', 'Step-free access', 'Gluten-free', 'Kosher'];
export const FILLER_GROUPS = [BS, GS, WK, null, OS, BS, GS, null, WK];

const fullNames = (firsts: readonly string[]) =>
  firsts.flatMap((first) => SURNAMES.map((last) => `${first} ${last}`));
export const NAMES: readonly string[] = fullNames([...EARLY, ...LATE]);

/** How many guests of each reply the event has, the named ones included. */
export const ASKED = {
  coming: 612,
  maybe: 48,
  noReply: 214,
  notComing: 66,
  notYetInvited: 60,
} as const;
export const PEOPLE = 1186;

function after(name: string, other: string): boolean {
  return compareGuestNames({ name }, { name: other }) > 0;
}

/** As many of the names as asked for, spread evenly along their order. */
function spread(names: readonly string[], count: number): string[] {
  if (names.length < count) throw new Error(`asked for ${count} of ${names.length} names`);

  return Array.from(
    { length: count },
    (_unused, nth) => names[Math.floor(((nth + 0.5) * names.length) / count)] ?? '',
  );
}

export function needsAt(nth: number): Pick<Guest, 'allergies' | 'needs'> {
  return {
    allergies: nth % 19 === 4 ? [ALLERGENS[nth % ALLERGENS.length] ?? ''] : [],
    needs: nth % 13 === 6 ? [NEEDS[nth % NEEDS.length] ?? ''] : [],
  };
}

function companionsOf(guest: Named, id: string): Companion[] {
  return (guest.companions ?? []).map((one, at) => ({
    id: `${id}.${at + 1}`,
    name: one == null ? null : typeof one === 'string' ? one : one[0],
    allergies: one == null || typeof one === 'string' ? [] : one.slice(1),
  }));
}

export function asGuest(one: Named, id: string, state: GuestState): Guest {
  return {
    id,
    name: one.name,
    reply: state === 'notYetInvited' ? 'noReply' : state,
    invited: state !== 'notYetInvited',
    group: one.group ?? null,
    allergies: one.allergies ?? [],
    needs: one.needs ?? [],
    companions: companionsOf(one, id),
    changed: one.changed ?? false,
  };
}

function build(): Guest[] {
  const guests: Guest[] = [];
  const add = (one: Named, state: GuestState) =>
    guests.push(asGuest(one, `g${guests.length + 1}`, state));
  for (const state of STATES) for (const one of DRAWN[state]) add(one, state);

  const taken = new Set(guests.map((guest) => guest.name));
  let early = fullNames(EARLY);
  let late = fullNames(LATE);
  const take = (names: readonly string[], count: number): string[] => {
    const picked = spread(names, count);
    for (const name of picked) taken.add(name);
    early = early.filter((name) => !taken.has(name));
    late = late.filter((name) => !taken.has(name));

    return picked;
  };

  const noReply = take(
    late.filter((name) => after(name, 'Tomás Ferreira')),
    ASKED.noReply - NO_REPLY.length,
  );
  const maybe = take(
    late.filter((name) => after(name, 'Segun Adebayo')),
    ASKED.maybe - MAYBE.length,
  );
  const notYet = take(early, ASKED.notYetInvited - NOT_YET.length);
  const notComing = take([...early, ...late], ASKED.notComing - NOT_COMING.length);
  const coming = take(
    [...early, ...late].filter((name) => after('Zainab Bello', name)),
    ASKED.coming - COMING.length,
  );

  let withThem = PEOPLE - Object.values(ASKED).reduce((sum, count) => sum + count, 0);
  withThem -= guests.reduce((sum, guest) => sum + guest.companions.length, 0);
  let nth = 0;
  const filler = (name: string, bringsFrom: number): Named => {
    nth += 1;
    const surname = name.split(' ')[1] ?? '';
    const brings = Math.min(withThem, bringsFrom);
    withThem -= brings;

    return {
      name,
      ...(FILLER_GROUPS[nth % FILLER_GROUPS.length] == null
        ? {}
        : { group: FILLER_GROUPS[nth % FILLER_GROUPS.length] ?? '' }),
      ...needsAt(nth),
      companions: Array.from({ length: brings }, (_unused, at) =>
        (nth + at) % 3 === 0
          ? null
          : at === 1 && nth % 2 === 0
            ? ([
                `${WITH_THEM[(nth + 3) % WITH_THEM.length]} ${surname}`,
                ALLERGENS[(nth + 2) % ALLERGENS.length] ?? '',
              ] as const)
            : `${WITH_THEM[nth % WITH_THEM.length]} ${surname}`,
      ),
    };
  };

  coming.forEach((name, at) =>
    add(filler(name, at % 4 === 1 ? (at % 28 === 5 ? 2 : 1) : 0), 'coming'),
  );
  for (const name of maybe) add(filler(name, 0), 'maybe');
  for (const name of noReply) add(filler(name, 0), 'noReply');
  for (const name of notComing) add(filler(name, 0), 'notComing');
  notYet.forEach((name, at) => add(filler(name, at % 10 === 3 ? 1 : 0), 'notYetInvited'));
  if (withThem !== 0) throw new Error(`${withThem} companions were left without a guest`);

  return guests;
}

/** The event of the long list: 1,000 guests who are 1,186 people. */
export const GUESTS: readonly Guest[] = build();

export const SORTED: readonly Guest[] = byName(GUESTS);
export const SORTED_DRAFT: readonly Guest[] = byName(asDraft(GUESTS));
export const SORTED_ALL_INVITED: readonly Guest[] = withAllInvited(SORTED);

export function named(name: string, guests: readonly Guest[] = SORTED): Guest | null {
  return guests.find((guest) => guest.name === name) ?? null;
}
