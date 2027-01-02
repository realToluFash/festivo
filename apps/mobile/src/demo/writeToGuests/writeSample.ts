import { compareGuestNames, messageWire } from '@soirely/domain';

import type { Person, Saved, Standing } from './writeRules.ts';

export const BALANCE = 6;
export const WRITER = 'Folake Adeyemi';
export const ORGANISATION = 'Ire Events';

/** Saturday 24 October, 9:41 in London. */
export const NOW = '2026-10-24T08:41:00Z';

export const GROUPS = {
  bride: 'Bride’s side',
  groom: 'Groom’s side',
  work: 'Work',
  school: 'Old school friends',
  evening: 'Evening',
} as const;
type Group = keyof typeof GROUPS;

/** What the message box says of its event, to the team and to its guests. */
export interface EventFacts {
  name: string;
  hosts: readonly string[];
  venue: string | null;
  zone: string;
  startsAt: string;
  endsAt: string;
  now: string;
  groups: readonly string[];
}

export const EVENT: EventFacts & { venue: string } = {
  name: 'Adaeze & Tunde’s wedding',
  hosts: ['Adaeze', 'Tunde'],
  venue: 'The Ashcombe Rooms',
  zone: 'Europe/London',
  startsAt: '2026-11-05T18:00:00Z',
  endsAt: '2026-11-07T15:00:00Z',
  now: NOW,
  groups: Object.keys(GROUPS),
};

export const SAVED: readonly Saved[] = [
  {
    id: 'evening',
    name: 'Evening guests',
    conditions: [
      { type: 'inGroup', groupId: 'evening', group: { name: GROUPS.evening, deleted: false } },
    ],
  },
];

/** Saved by a host who may read guests' meal choices. */
export const MEAL_SAVED: Saved = {
  id: 'meal-bride',
  name: 'Bride’s side, meal still to choose',
  conditions: [
    { type: 'mealPending' },
    { type: 'inGroup', groupId: 'bride', group: { name: GROUPS.bride, deleted: false } },
  ],
};

const LETTERS = { b: 'bride', g: 'groom', k: 'work', s: 'school', v: 'evening' } as const;

/** Name, group by letter, w WhatsApp agreed, m no mobile, e no email, x stopped address, f no Greet as, companions. */
const COMING = `
Amara Okafor
Kwame Mensah g w
Abena Owusu g
Ifeoma Nwosu b
Adebayo Ogunlesi k 1
João Almeida w
Laila Rahman b 1
Imani Njoroge w
Abiodun Salako
Anjali Mehta k w 1
Isabel Carvalho s m
Jide Akintola k m e
André Moreau s w 1
Ayodele Fashola g
Amaka Eze b
Ifeanyi Obi g w 1
Adaora Nnamdi b w 1
Alhaji Musa Bello b f 1
Ebele Chukwu b w
Efua Boateng g m
Inês Duarte k 1
Jamal Idris g 2
Ngozi Eze b w
Tunde Bakare k
Zainab Bello b w
Zoë Martin k 1
Chidi Udo b w
Binta Jallow b 1
Chiamaka Obi b w
Chinedu Eke b
Daniel Osei g w 1
Damilola Ojo b
Ekaete Bassey b w 1
Elena Petrova k m
Emmanuel Tetteh g w 1
Esther Kamau b 1
Fiifi Quaye g
Funke Alabi b w 1
Gbenga Oyedepo b
Hauwa Danjuma b w
Ikenna Agu b 1
Jumoke Sanni b
Kofi Annor v w 1
Kunle Adisa k
Lerato Molefe v 1
Mariam Toure v w
Marcus Bennett k 1
Musa Garba b
Nana Yeboah v w 1
Nneka Okoro b 1
Obiora Nwachukwu g
Olivia Hughes k m 1
Omotola Falana b w
Patience Mbeki v 1
Priya Nair k 1
Remi Oladipo b w 1
Rosa Fernandes s 1
Sade Cole v
Samuel Appiah v w
Temitope Ige b 1
Tolani Bakre v m
Uche Anozie b 1
Victor Lawson v 1
Yaw Darko g 1
`;

const MAYBE = `
Ayo Balogun g w
Chief Mrs Folasade Okonkwo-Williams b f 1
Lucía Ortega s
Mireille Fontaine e
Segun Adebayo g w
Wole Adeyinka g 1
Yetunde Afolabi b m 1
Nuria Vidal s
Tariq Aziz v
`;

const NOT_COMING = `
Camille Dubois k
Sola Obaseki g
Zach Opoku s 1
Zsofia Varga k m
Halima Yusuf b m
Peter Lindqvist k x
Rita Amoah g
`;

const NO_REPLY = `
Abimbola Lawal w f
Bolanle Okeke b m
Dr Emeka Nwosu b f 1
Farid Mansour k
Fatima Sesay e
Femi Oyelaran g 1
Folarin Bankole b
Gabriel Santos k
Gideon Asante g
Giulia Conti s
Grace Achieng k 1
Habib Rahman m
Helena Costa k
Hyun-woo Park s
Joaquín Ruiz g
Nadia Haddad x
Oluwaseun Ajayi g
Sibusiso Dlamini v 1
Tomás Ferreira
Uzoma Okpara b 1
Yewande Bakare b
`;

const NOT_YET = `
Bisi Adewale
Kelechi Nwosu b m 2
Rashid Osman b m
Taiwo Hassan v
`;

/** Who replied for a party that can still choose a meal: two on the bride's side, and nobody from work (sc-216614). */
const OWING = [
  'Abiodun Salako',
  'Ayodele Fashola',
  'Ifeoma Nwosu',
  'Kwame Mensah',
  'Laila Rahman',
  'Rosa Fernandes',
  'Sade Cole',
];

const TITLES = ['Alhaji', 'Chief', 'Mrs', 'Dr'];
const LANGUAGES: Readonly<Record<string, Person['language']>> = {
  'João Almeida': 'pt',
  'Inês Duarte': 'pt',
  'Isabel Carvalho': 'pt',
  'Rosa Fernandes': 'pt',
  'André Moreau': 'fr',
  'Mireille Fontaine': 'fr',
  'Camille Dubois': 'fr',
  'Lucía Ortega': 'es',
  'Nuria Vidal': 'es',
  'Joaquín Ruiz': 'es',
};

function plain(word: string): string {
  return word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function emailOf(name: string): string {
  return `${name
    .split(' ')
    .filter((part) => !TITLES.includes(part))
    .map(plain)
    .join('.')}@example.com`;
}

function readLine(line: string, standing: Standing): Person {
  const parts = line.split(' ');
  const flags = parts.filter((part) => /^([a-z]|\d)$/.test(part));
  const name = parts.filter((part) => !flags.includes(part)).join(' ');
  const letter = flags.find((flag): flag is keyof typeof LETTERS => flag in LETTERS);
  const mobile = !flags.includes('m');

  return {
    id: plain(name).replaceAll(' ', '-'),
    name,
    standing,
    group: letter == null ? null : (LETTERS[letter] satisfies Group),
    email: flags.includes('e') ? null : emailOf(name),
    emailStopped: flags.includes('x'),
    mobile,
    whatsApp: mobile && flags.includes('w'),
    greetAs: flags.includes('f') ? null : (name.split(' ')[0] ?? null),
    language: LANGUAGES[name] ?? 'en',
    companions: Number(flags.find((flag) => /\d/.test(flag)) ?? 0),
    walkIn: false,
    mealPending: OWING.includes(name),
  };
}

function read(lines: string, standing: Standing): Person[] {
  return lines
    .trim()
    .split('\n')
    .map((line) => readLine(line, standing));
}

/** Credits are tried, and texts are held, in this order. */
export const ADDED: readonly Person[] = [
  ...read(COMING, 'coming'),
  ...read(MAYBE, 'maybe'),
  ...read(NOT_COMING, 'notComing'),
  ...read(NO_REPLY, 'noReply'),
  ...read(NOT_YET, 'notYetInvited'),
];

export function byName<One extends { name: string }>(people: readonly One[]): readonly One[] {
  return [...people].sort((a, b) => compareGuestNames({ name: a.name }, { name: b.name }));
}

/** Named first over See all, before the alphabet. */
export const NAMED_FIRST = ['Isabel Carvalho', 'Laila Rahman', 'Jide Akintola'];

/** Invited, and no email, SMS or WhatsApp arrived. */
export const MISSED_INVITATION = ['jide-akintola', 'nadia-haddad'];

export const CHOSEN = ['abena-owusu', 'abiodun-salako', 'alhaji-musa-bello'];

/** sc-190523's walk-in fixture: four guests with pages, one companion and one walk-in. */
export const WALK_IN: readonly Person[] = [
  ...read('Abena Owusu g 1', 'coming'),
  ...read('Lucía Ortega s', 'maybe'),
  ...read('Zach Opoku s', 'notComing'),
  ...read('Gideon Asante g', 'noReply'),
  ...read('Kunle Adisa', 'coming').map((person) => ({
    ...person,
    email: null,
    mobile: false,
    walkIn: true,
  })),
];

export const TITLE = 'Shuttle times';
export const WIRE = messageWire([
  { kind: 'token', token: 'greeting' },
  {
    kind: 'text',
    text: ', two shuttles leave the car park at The Ashcombe Rooms for the reception, at 17:15 and 17:40. The last one back is at 00:30.\n\nSee you there,\n',
  },
  { kind: 'token', token: 'hosts' },
]);
const asks = (text: string) =>
  messageWire([
    { kind: 'token', token: 'greeting' },
    { kind: 'text', text },
  ]);
const JOIN_US =
  ', we would love to know whether you can join us. You can reply from your invitation';
const A_MINUTE = `${JOIN_US}, and it takes a minute. If your plans have changed since we wrote, tell us that too: the kitchen needs final numbers by Thursday, and a late yes is easier than an empty chair.`;
export const ASKS = asks(`${JOIN_US}.`);
/** Messages begun and closed, as their rows are drawn (sc-190522). */
export const BEGUN = {
  asks: 'We would love to know whether you can join us. You can reply from your invitation, and it takes a minute. If your plans have changed since we wrote, tell us that too.',
  kitchen:
    'The kitchen needs final numbers by Thursday, so please tell us by then whether you and your guest are coming. A late yes is easier than an empty chair, and we have kept your place at the family table.',
  shuttle:
    'The shuttle from the hotel now leaves at 16:15, a quarter of an hour later than we first wrote.',
  greets: asks(`${JOIN_US}, and it takes a minute.`),
  greetingAlone: asks(''),
  link: 'https://www.example.com/maps/the-ashcombe-rooms/car-park-and-shuttle-stop?from=the-hotel&day=thursday is where the shuttle stops.',
  address:
    'the-wedding-breakfast-and-shuttle-desk-of-the-ashcombe-rooms.reception@events.guest-services.example.com answers until noon.',
  longWord: `${'Wrenfieldsquareandashcomberooms'.repeat(3)} is where we meet.`,
} as const;
/** Four lines in the box of an iPad on its side, and five of one held upright. */
export const ASKS_MORE = asks(A_MINUTE);
/** Seventeen lines on an upright iPad. */
export const ASKS_MOST = asks(
  `${A_MINUTE} We have kept your place at the family table, beside your cousins, and the shuttle from the hotel leaves at 16:15. If you need a room for the night, the hotel is holding a few until Monday. The ceremony starts at 14:00 and doors open an hour before. Dinner is at 18:30, and the kitchen can cook around an allergy if it knows by Thursday. Children are welcome at the ceremony and the dinner. Parking is behind the hall, and the gate closes at midnight. If you would rather answer by phone, call either of us and we will record your reply for you. The hall is cool in the evening, so bring something warm. We will send the seating plan the week before, and the gift list is on your invitation. Thank you for telling us either way.`,
);
