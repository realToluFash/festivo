import { PROPOSED, SECTION_COLOURS } from './SeatingTokens.ts';

/** Seating A's sample, as seating-a-spec §8 has it: the wedding at The Ashcombe Rooms, counted as Messaging B counts it (142 invited, 96 coming). */
export type Kind = 'round' | 'rect' | 'head' | 'cocktail' | 'row' | 'single';
export type ChairState = 'taken' | 'held' | 'empty' | 'unusable';

export interface Chair {
  state: ChairState;
  who: string | null;
  /** A seated guest who has not said Coming keeps their reply, so the counts leave them out (sc-5033). */
  reply?: 'Not sure yet' | 'No reply';
  /** Who the assistant's proposal puts here, on a chair still free (sc-147449); never Auto-seat's, which the app draws as free. */
  proposed?: string | undefined;
}

export interface Item {
  id: string;
  kind: Kind;
  name: string;
  label: string;
  x: number;
  y: number;
  d: number;
  w: number;
  l: number;
  ends: number;
  spacing: number;
  rot: number;
  sec: string | null;
  chairs: Chair[];
}

export const COLOURS = SECTION_COLOURS;

export type ColourName = (typeof COLOURS)[number][0];

export interface Section {
  key: string;
  name: string;
  colour: ColourName;
}

export interface Party {
  id: string;
  lead: string;
  plus: number;
  group: string;
  reply: 'Not sure yet' | 'No reply' | null;
  /** Who comes with the lead, by name or as "Guest of {name}" (Guests A), as the web's demo has them. */
  companions: readonly string[];
}

export interface Person {
  name: string;
  colour: string;
  viewer: boolean;
}

export const ROOM = { name: 'Main hall', w: 2400, l: 1800 };
export const VENUE = { name: 'The Ashcombe Rooms', town: 'London' };
export const ORG = 'Ire Events';
/** Where Ire Events is based, as its settings hold it (sc-127585). */
export const ORG_COUNTRY = 'GB';
export const EVENT_NAME = 'Adaeze & Tunde’s wedding';
export const COMING = 96;
export const NOT_SURE_OR_NO_REPLY = 31;
export const OFFLINE_AT = '18:42';
export const NO_SECTION_EDGE = PROPOSED.seatEdge;

export const SECTIONS: readonly Section[] = [
  { key: 'stage', name: 'Stage side', colour: 'Plum' },
  { key: 'garden', name: 'Garden side', colour: 'Teal' },
  { key: 'bar', name: 'By the bar', colour: 'Olive' },
];

const PRESENCE = PROPOSED.presence;

export const READER = 'Folake Adeyemi';
/** The guest whose details open Seating with Change (sc-4027, sc-145124). */
export const KWAME = 'Kwame Mensah';
export const PRIYA: Person = { name: 'Priya Shah', colour: PRESENCE[0], viewer: false };
export const SADE: Person = { name: 'Sade Bello', colour: PRESENCE[1], viewer: true };
export const FOLAKE: Person = { name: READER, colour: PRESENCE[2], viewer: false };
export const ANA: Person = { name: 'Ana Souza', colour: PRESENCE[2], viewer: false };
export const JULIEN: Person = { name: 'Julien Moreau', colour: PRESENCE[3], viewer: false };
export const TOM: Person = { name: 'Tom Baker', colour: PRESENCE[5], viewer: false };
/** The fifth here when three colleagues chose one table (sc-60717), in the colour a viewer would otherwise have. */
export const NGOZI: Person = { name: 'Ngozi Eze', colour: PRESENCE[1], viewer: false };
/** Four colleagues on Table 10, beside the five on Table 9, and four on Table 6, above it on the iPad, so full cards meet side by side and row above row (sc-138508). */
export const NEXT_FOUR: readonly Person[] = [
  { name: 'Diego Ruiz', colour: PRESENCE[5], viewer: false },
  { name: 'Bea Costa', colour: PRESENCE[3], viewer: false },
  { name: 'Marc Laurent', colour: PRESENCE[0], viewer: false },
  { name: 'Hana Ito', colour: PRESENCE[4], viewer: false },
];
export const ABOVE_FOUR: readonly Person[] = [
  { name: 'Lena Fischer', colour: PRESENCE[3], viewer: false },
  { name: 'Sofia Rossi', colour: PRESENCE[5], viewer: false },
  { name: 'Yuki Tanaka', colour: PRESENCE[2], viewer: false },
  { name: 'Amir Haddad', colour: PRESENCE[0], viewer: false },
];
export const SIX: readonly Person[] = [
  PRIYA,
  SADE,
  ANA,
  JULIEN,
  { name: 'Kemi Okafor', colour: PRESENCE[4], viewer: true },
  TOM,
];

/** Who sits where, as the web's demo seats them (seatingSeed); the last names at Tables 3, 4, 6, 7 and 9 are the iPhone's on the day only. */
const NAMES: Record<string, readonly string[]> = {
  top: [
    'Adaeze Obi',
    'Tunde Bakare',
    'Chiamaka Obi',
    'Oluwaseun Bakare',
    'Ngozi Obi',
    'Kunle Bakare',
  ],
  t1: [
    'Ike Nwosu',
    'Amaka Nwosu',
    'Tobi Ade',
    'Kemi Ade',
    'Sam Okoro',
    'Joy Okoro',
    'Paul Mensah',
    'Efua Asante',
    'Ben Asante',
    'Abena Asante',
  ],
  t2: [
    'Ngozi Okeke',
    'Ike Okeke',
    'Chioma Eze',
    'Obinna Eze',
    'Lara Silva',
    'Bruno Silva',
    'Fatima Bello',
    'Musa Bello',
    'Emma Clarke',
    'James Clarke',
  ],
  t3: [
    'Ifeoma Uche',
    'Chuka Uche',
    'Rosa Lima',
    'Tiago Lima',
    'Aisha Bello',
    'Sani Bello',
    'Nkem Obi',
    'Dapo Obi',
    'Lucía Ortega',
  ],
  t4: [
    'Ada Obi',
    'Chidi Obi',
    'Funmi Adeyemi',
    'Bisi Bakare',
    'Kola Bakare',
    'Yemi Bakare',
    'Grace Mensah',
    'Daniel Mensah',
    'Tomás Ferreira',
  ],
  t5: [
    'Inês Costa',
    'Rui Costa',
    'Maria Santos',
    'João Santos',
    'Ana Ferreira',
    'Pedro Ferreira',
    'Lucas Moreau',
    'Claire Moreau',
    'Hana Sato',
    'Kenji Sato',
  ],
  t6: [
    'Elena Rossi',
    'Marco Rossi',
    'Ama Owusu',
    'Kwesi Owusu',
    'Lina Haddad',
    'Sami Haddad',
    'Zara Khan',
    'Imran Khan',
    'Lea Martin',
    'Sophie Laurent',
  ],
  t7: [
    'Tola Bakare',
    'Femi Bakare',
    'Ronke Bakare',
    'Dayo Bakare',
    'Bayo Bakare',
    'Lola Bakare',
    'Seun Bakare',
    'Inês Duarte',
    'Rui Duarte',
  ],
  t8: [
    'Amara Diallo',
    'Moussa Diallo',
    'Leila Haddad',
    'Omar Haddad',
    'Zoe Martin',
    'Kwame Mensah',
    'Efua Mensah',
    'Yaw Mensah',
  ],
  t9: [
    'Sofia Rossi',
    'Luca Rossi',
    'Yaa Mensah',
    'Kojo Mensah',
    'Nia Okafor',
    'Obi Okafor',
    'Marc Laurent',
  ],
  rowA: ['Priyanka Nair', 'Yuki Tanaka', 'Emeka Obi', 'Lars Johansson'],
  door: ['Grace Obi'],
};

interface Plan {
  id: string;
  kind: Kind;
  name: string;
  x: number;
  y: number;
  seats: number;
  taken: number;
  day?: number;
  sec?: string;
  d?: number;
  w?: number;
  l?: number;
  ends?: number;
  label?: string;
  unusable?: readonly number[];
  held?: readonly number[];
}

const PLAN: readonly Plan[] = [
  {
    id: 'top',
    kind: 'head',
    name: 'Top table',
    x: 1200,
    y: 230,
    w: 360,
    l: 76,
    seats: 6,
    taken: 6,
  },
  ...[1, 2, 3, 4, 5].map((n): Plan => ({
    id: `t${n}`,
    kind: 'round',
    name: `Table ${n}`,
    x: 30 + 390 * n,
    y: 620,
    d: 180,
    seats: 10,
    sec: 'stage',
    taken: [10, 10, 8, 8, 10][n - 1] ?? 0,
    day: [10, 10, 9, 9, 10][n - 1] ?? 0,
    unusable: n === 3 ? [7] : [],
  })),
  {
    id: 't6',
    kind: 'round',
    name: 'Table 6',
    x: 420,
    y: 1020,
    d: 180,
    seats: 10,
    sec: 'garden',
    taken: 9,
    day: 10,
  },
  {
    id: 't7',
    kind: 'round',
    name: 'Table 7',
    x: 810,
    y: 1020,
    d: 180,
    seats: 10,
    sec: 'garden',
    taken: 7,
    day: 9,
    held: [8],
  },
  {
    id: 't8',
    kind: 'round',
    name: 'Table 8',
    x: 1200,
    y: 1020,
    d: 180,
    seats: 10,
    sec: 'garden',
    taken: 5,
    day: 8,
  },
  {
    id: 't9',
    kind: 'rect',
    name: 'Table 9',
    x: 1590,
    y: 1020,
    w: 240,
    l: 76,
    ends: 2,
    seats: 8,
    sec: 'garden',
    taken: 6,
    day: 7,
  },
  {
    id: 't10',
    kind: 'round',
    name: 'Table 10',
    x: 1980,
    y: 1020,
    d: 180,
    seats: 10,
    sec: 'garden',
    taken: 0,
  },
  {
    id: 'bar1',
    kind: 'cocktail',
    name: 'Bar 1',
    x: 1800,
    y: 1700,
    d: 60,
    seats: 4,
    sec: 'bar',
    taken: 0,
  },
  {
    id: 'bar2',
    kind: 'cocktail',
    name: 'Bar 2',
    x: 2060,
    y: 1700,
    d: 60,
    seats: 4,
    sec: 'bar',
    taken: 0,
  },
  { id: 'rowA', kind: 'row', name: 'Row A', label: 'A', x: 560, y: 1480, seats: 8, taken: 4 },
  { id: 'door', kind: 'single', name: 'By the door', x: 180, y: 1690, seats: 1, taken: 1 },
  { id: 'interp', kind: 'single', name: 'Interpreter', x: 1760, y: 230, seats: 1, taken: 0 },
];

function chairsOf(plan: Plan, day: boolean): Chair[] {
  let left = day ? (plan.day ?? plan.taken) : plan.taken;
  const names = NAMES[plan.id] ?? [];
  let named = 0;

  return Array.from({ length: plan.seats }, (_, index): Chair => {
    const seat = index + 1;
    if (plan.unusable?.includes(seat)) return { state: 'unusable', who: null };
    if (plan.held?.includes(seat)) return { state: 'held', who: null };
    if (left <= 0) return { state: 'empty', who: null };
    left -= 1;
    named += 1;
    return { state: 'taken', who: names[named - 1] ?? null };
  });
}

function itemsOf(plans: readonly Plan[], day: boolean): Item[] {
  return plans.map((plan) => ({
    id: plan.id,
    kind: plan.kind,
    name: plan.name,
    label: plan.label ?? '',
    x: plan.x,
    y: plan.y,
    d: plan.d ?? 0,
    w: plan.w ?? 0,
    l: plan.l ?? 0,
    ends: plan.ends ?? 0,
    spacing: plan.kind === 'row' ? 50 : 0,
    rot: 0,
    sec: plan.sec ?? null,
    chairs: chairsOf(plan, day),
  }));
}

/** The room as the boards draw it; `day` is the iPhone's on-the-day counts (93 seated). */
export const sampleItems = (day: boolean): Item[] => itemsOf(PLAN, day);

const LONG_NAMES: readonly Plan[] = [
  { id: 't11', kind: 'round', name: 'Table 11', x: 1050, y: 1450, d: 180, seats: 10, taken: 0 },
  {
    id: 't12',
    kind: 'rect',
    name: 'Grandparents and their godchildren',
    x: 1420,
    y: 1450,
    w: 240,
    l: 76,
    ends: 2,
    seats: 8,
    sec: 'bar',
    taken: 0,
  },
  {
    id: 't13',
    kind: 'cocktail',
    name: 'Schwiegerelternundgeschwistertisch',
    x: 2200,
    y: 1400,
    d: 60,
    seats: 4,
    sec: 'bar',
    taken: 0,
  },
];

/** Table 11, a long name with spaces and a one-word name wider than its line at large text (sc-204943). */
export const longNameItems = (): Item[] => itemsOf(LONG_NAMES, false);

export const GROUPS = ['Adaeze’s family', 'Friends', 'Work'] as const;

const party = (id: string, lead: string, companions: readonly string[], group: string): Party => ({
  id,
  lead,
  plus: companions.length,
  group,
  reply: null,
  companions,
});

/** Without a seat: 12 people planning, 3 on the day (Joaquín Ruiz + 1, Marta Silva). */
export function sampleTray(day: boolean): Party[] {
  if (day)
    return [
      party('joaquin', 'Joaquín Ruiz', ['Guest of Joaquín Ruiz'], 'Friends'),
      party('marta', 'Marta Silva', [], 'Work'),
    ];

  return [
    party('kwame', 'Kwame Mensah', ['Guest of Kwame Mensah'], 'Friends'),
    party('ines', 'Inês Duarte', ['Rui Duarte'], 'Friends'),
    party('lucia', 'Lucía Ortega', [], 'Friends'),
    party('tomas', 'Tomás Ferreira', [], 'Friends'),
    party('amaka', 'Amaka Eze', ['Guest of Amaka Eze', 'Guest of Amaka Eze'], 'Adaeze’s family'),
    party('sophie', 'Sophie Laurent', ['Marc Laurent'], 'Work'),
    party('marta', 'Marta Silva', [], 'Work'),
  ];
}

/** sc-5223's Chief case: a household coming without its named guest waits led by its first named companion; with Ifeoma and Kamsi seated, its unnamed place alone reads as the named guest's. */
export const CHIEF_HOUSEHOLD = party(
  'okonkwo',
  'Ifeoma Okonkwo-Williams',
  ['Kamsi Okonkwo-Williams', 'Guest of Chief Okonkwo-Williams'],
  'Adaeze’s family',
);
export const CHIEF_NAMED = party(
  'okonkwo-named',
  'Ifeoma Okonkwo-Williams',
  ['Kamsi Okonkwo-Williams'],
  'Adaeze’s family',
);
export const CHIEF_PLACE_LEFT = party(
  'okonkwo-place',
  'Guest of Chief Okonkwo-Williams',
  [],
  'Adaeze’s family',
);

/** With Show Not sure yet and no reply too: two of the 31, each with their reply in their own words. */
export const NOT_YET: readonly Party[] = [
  { ...party('hugo', 'Hugo Lambert', [], 'Work'), reply: 'Not sure yet' },
  { ...party('nadia', 'Nadia Rahman', ['Guest of Nadia Rahman'], 'Friends'), reply: 'No reply' },
];
