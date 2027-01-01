import type { GuestRequestRead, ServiceFlags } from '@soirely/domain';

import {
  CHIDI,
  DISH,
  type Dish,
  GARDEN,
  HOT,
  IFEOMA,
  MAIN,
  SADE,
  SUNDAY,
  WEDDING,
  at,
  request,
  tableKey,
} from '../serviceNext/nextEvening.ts';

export const HALL = { id: 'hall', name: 'Main hall' } as const;
export const SECTIONS = [GARDEN, HALL] as const;
export const WALE = { id: 'wale', name: 'Wale Akande' } as const;
export const COOK = { id: 'bisi', name: 'Bisi Okon' } as const;

export const STARTERS = 'starters';
export const DESSERT = 'dessert';
export const COURSES = [
  { id: STARTERS, name: 'Starters' },
  { id: MAIN, name: 'Main course' },
  { id: DESSERT, name: 'Dessert' },
] as const;
export type Course = (typeof COURSES)[number]['id'];

/** The main course's dishes, as the menu has them. */
export const MENU: readonly Dish[] = ['jollof', 'curry', 'plantain', 'suya'];

export const TABLES = [
  { number: 1, section: HALL, seats: 10 },
  { number: 2, section: HALL, seats: 10 },
  { number: 5, section: HALL, seats: 10 },
  { number: 7, section: HALL, seats: 10 },
  { number: 9, section: GARDEN, seats: 8 },
  { number: 10, section: GARDEN, seats: 10 },
  { number: 11, section: GARDEN, seats: 8 },
  { number: 12, section: HALL, seats: 10 },
] as const;

export type Plate = 'toServe' | 'kitchen' | 'choice' | 'dishing' | 'onItsWay' | 'served';

export interface Guest {
  id: string;
  table: string;
  seat: number;
  name: string | null;
  flags: ServiceFlags;
  here: boolean;
  dishes: readonly string[];
  /** Where their plate of each course fired at their table is. */
  plates: Readonly<Partial<Record<Course, Plate>>>;
  /** What they have in place of a dish that ran out: null is without it. */
  instead: { with: string | null; at: string; by: string; bulk: boolean } | null;
  askedAt: string | null;
}

const NAMES: Readonly<Record<number, readonly (string | null)[]>> = {
  1: [
    'Folake Ade',
    'Kayode Ojo',
    'Zainab Musa',
    'Emeka Nna',
    'Ruth Ola',
    'Tayo Bello',
    'Nora Eze',
    'Jide Ola',
    'Bukola Ade',
    'Peter Obi',
  ],
  2: [
    'Lara Gold',
    'Yinka Bello',
    'Ola Peters',
    'Nnamdi Eze',
    'Rita Eze',
    'Ade Coker',
    'Bose Eze',
    'Tunji Ade',
    'Ese Oke',
    'Dami Oke',
  ],
  5: [
    'Amaka Obi',
    'Chuka Obi',
    'Ngozi Eze',
    'Lanre Ade',
    'Tola Ibe',
    'Musa Ali',
    'Yetunde Ade',
    'Kunle Ojo',
    'Ronke Bello',
    'Femi Cole',
  ],
  7: [
    'Ope Ojo',
    'Biodun Ade',
    'Gozie Obi',
    'Lami Musa',
    'Eno Bassey',
    'Oge Eze',
    'Ama Ojo',
    'Seun Ade',
    'Uju Ade',
    'Joy Eze',
  ],
  9: [
    'André Moreau',
    'Claire Moreau',
    'Halima Yusuf',
    'Musa Yusuf',
    'Aisha Yusuf',
    'Tobi Adeyinka',
    'Funmi Adeyinka',
    null,
  ],
  10: [
    'Dele Ade',
    'Nneka Obi',
    'Tope Ola',
    'Wale Ajayi',
    'Efe Odia',
    'Toyin Bello',
    'Ayo Bello',
    'Hassan Bello',
    'Gbemi Ala',
    'Dayo Ola',
  ],
  11: [
    'Obi Nna',
    'Kunle Balogun',
    'Temi Ogunleye',
    'Uche Mbah',
    'Remi Balogun',
    null,
    'Stella Anya',
    'Peter Igwe',
  ],
  12: [
    'Kemi Adewale',
    'Lekan Popoola',
    'Nkechi Ibe',
    'Olu Martins',
    'Simi Dada',
    'Habib Lawal',
    'Ireti Coker',
    'Gideon Addo',
    'Hadiza Umar',
    'Samuel Boateng',
  ],
};

/** A main course as it stands at 20:16: what is on the plate, and where the plate is. */
const J = ['jollof'] as const;
const C = ['curry'] as const;
const JP = ['jollof', 'plantain'] as const;
const SP = ['suya', 'plantain'] as const;
type Plated = readonly [readonly Dish[], Plate];
const many = (count: number, one: Plated): Plated[] => Array.from({ length: count }, () => one);

const SET: Readonly<Record<number, readonly Plated[]>> = {
  1: [...many(6, [J, 'served']), ...many(4, [C, 'served'])],
  2: [...many(4, [J, 'served']), ...many(4, [J, 'onItsWay']), ...many(2, [JP, 'kitchen'])],
  5: [...many(6, [C, 'served']), ...many(2, [J, 'toServe']), ...many(2, [JP, 'kitchen'])],
  7: many(10, [J, 'toServe']),
  9: [
    [C, 'served'],
    [J, 'served'],
    [J, 'dishing'],
    [J, 'dishing'],
    [JP, 'dishing'],
    [JP, 'kitchen'],
    [J, 'toServe'],
    [J, 'toServe'],
  ],
  10: [...many(4, [J, 'served']), ...many(6, [C, 'toServe'])],
  11: [
    [J, 'toServe'],
    [SP, 'choice'],
    [J, 'toServe'],
    [C, 'toServe'],
    [SP, 'choice'],
    [SP, 'choice'],
    [J, 'toServe'],
    [C, 'toServe'],
  ],
  12: many(10, [J, 'toServe']),
};

const ALLERGIES: Readonly<Record<string, readonly string[]>> = {
  'guest.2.6': ['tree_nuts'],
  'guest.9.4': ['milk'],
  'guest.11.5': ['fish'],
};

const guestId = (table: number, seat: number) => `guest.${table}.${seat}`;
export const KUNLE = guestId(11, 2);
export const REMI = guestId(11, 5);
export const SIXTH = guestId(11, 6);

const away = (table: number, seat: number) => table === 12 || (table === 9 && seat > 6);

export function guestsAt(stage: 'before' | 'main'): Guest[] {
  return TABLES.flatMap(({ number, seats }) =>
    Array.from({ length: seats }, (_, i): Guest => {
      const seat = i + 1;
      const id = guestId(number, seat);
      const [dishes, plate] = SET[number]?.[i] ?? [J, 'toServe'];
      const here = !away(number, seat);

      return {
        id,
        table: tableKey(number),
        seat,
        name: NAMES[number]?.[i] ?? null,
        flags: {
          allergens: [...(ALLERGIES[id] ?? [])],
          allergenOther: null,
          diet: [],
          dietOther: null,
        },
        here,
        dishes,
        plates:
          stage === 'before' || !here
            ? {}
            : number === 7
              ? { [STARTERS]: 'toServe' }
              : { [STARTERS]: 'served', [MAIN]: plate },
        instead: null,
        askedAt: stage === 'main' && plate === 'choice' ? at('20:10') : null,
      };
    }),
  );
}

const GIVEN = 'Ngozi Dapo Bimpe Chike Ladi Morayo Sola Kemi Tari'.split(' ');
const FAMILY = 'Danjuma Okoro Lawson Edet Falana Garba Sanni Udo Briggs Amadi'.split(' ');
const FLAGGED = guestId(9, 2);

export function sundaysGuests(): Guest[] {
  let count = 0;

  return guestsAt('before').map((guest) => {
    const nine = guest.table === tableKey(9);
    const given = GIVEN[(nine ? guest.seat - 1 : count) % GIVEN.length] ?? '';
    const family = nine ? 'Bello' : (FAMILY[count % FAMILY.length] ?? '');
    count += 1;

    return {
      ...guest,
      name: `${given} ${family}`,
      flags: { ...guest.flags, allergens: guest.id === FLAGGED ? ['peanuts'] : [] },
    };
  });
}

export interface Tray {
  id: string;
  table: string;
  waiter: { id: string; name: string };
  stage: 'dishing' | 'onItsWay';
  pausedBy: { id: string; name: string } | null;
  pausedAt: string | null;
}

export const TRAYS: readonly Tray[] = [
  {
    id: 'tray.chidi',
    table: tableKey(9),
    waiter: CHIDI,
    stage: 'dishing',
    pausedBy: null,
    pausedAt: null,
  },
  {
    id: 'tray.wale',
    table: tableKey(2),
    waiter: WALE,
    stage: 'onItsWay',
    pausedBy: null,
    pausedAt: null,
  },
];

export const STAFF: Readonly<Record<string, readonly { id: string; name: string }[]>> = {
  [GARDEN.id]: [CHIDI],
  [HALL.id]: [WALE, SADE],
};

const FIRED_MAIN: Readonly<Record<number, string>> = {
  1: '20:02',
  2: '20:02',
  5: '20:02',
  9: '20:00',
  10: '20:00',
  11: '19:50',
  12: '20:02',
};
const FIRED_STARTERS: Readonly<Record<number, string>> = { 7: '20:05' };

export type Fired = Readonly<Record<string, Readonly<Partial<Record<Course, string>>>>>;

export const firedAt = (stage: 'before' | 'main'): Fired =>
  Object.fromEntries(
    TABLES.map(({ number }) => {
      const main = FIRED_MAIN[number];

      return [
        tableKey(number),
        stage === 'before'
          ? {}
          : {
              [STARTERS]: at(FIRED_STARTERS[number] ?? '19:18'),
              ...(main == null ? {} : { [MAIN]: at(main) }),
            },
      ];
    }),
  );

export const QUEUES: Readonly<Record<string, readonly string[]>> = {
  [GARDEN.id]: [9, 11, 10].map(tableKey),
  [HALL.id]: [2, 5, 7, 12, 1].map(tableKey),
};

export const WATER: GuestRequestRead = request('water', {
  table: 9,
  words: 'Two more water glasses',
  opened: '20:08',
});

export const OUT_AT = at('20:05');
export const SINCE = at('19:48');
export { CHIDI, DISH, GARDEN, HOT, IFEOMA, MAIN, SADE, SUNDAY, WEDDING, at, tableKey };
