import type {
  KitchenStationsRead,
  ServiceCourseItem,
  ServiceGuest,
  ServicePlate,
  ServiceRead,
  ServiceTable,
  ServiceTray,
  ServiceTrayMark,
} from '@soirely/api-client';
import type { ItemMark, ItemState, ServiceFlags } from '@soirely/domain';

import { CHIDI, FIRED, HOT, IFEOMA, MAIN, PASS, SADE, at } from '../serviceNext/nextEvening.ts';

export { at };

export const WALE = { id: 'wale', name: 'Wale Akande' } as const;
export const BISI = 'Bisi Okon';
export const TARIQ = 'Tariq Hassan';
export const LEAD = IFEOMA.name;
export const PASTRY = { id: 'pastry', name: 'Pastry' } as const;
const STARTERS = 'starters';
const COURSES = [
  { id: STARTERS, name: 'Starters' },
  { id: MAIN, name: 'Main course' },
] as const;
const WALK = [PASS, HOT, PASTRY] as const;

const MENU = {
  catfish: { name: 'Catfish pepper soup', course: STARTERS, station: HOT },
  groundnut: { name: 'Groundnut soup', course: STARTERS, station: HOT },
  jollof: { name: 'Jollof rice', course: MAIN, station: HOT },
  curry: { name: 'Coconut curry', course: MAIN, station: HOT },
  plantain: { name: 'Fried plantain', course: MAIN, station: HOT },
  suya: { name: 'Suya wrap', course: MAIN, station: HOT },
  long: {
    name: 'Slow-cooked egusi and pumpkin-seed stew with pounded yam',
    course: MAIN,
    station: HOT,
  },
  rolls: { name: 'Bread rolls', course: MAIN, station: PASS },
  puff: { name: 'Puff-puff', course: MAIN, station: PASTRY },
  egusi: { name: 'Egusi', course: MAIN, station: HOT },
  fish: { name: 'Grilled fish', course: MAIN, station: HOT },
  yam: { name: 'Pounded yam', course: MAIN, station: PASS },
  chips: { name: 'Yam chips', course: MAIN, station: PASS },
} as const;
export type Dish = keyof typeof MENU;
const DISHES = Object.keys(MENU) as Dish[];
export const USUAL: readonly Dish[] = [
  'catfish',
  'groundnut',
  'jollof',
  'curry',
  'plantain',
  'suya',
];

export const isDish = (key: string): key is Dish => key in MENU;
export const nameOfDish = (key: Dish) => MENU[key].name;

interface Seated {
  seat: number;
  variant?: string;
  dishes: readonly Dish[];
  /** What the waiter has said of a dish on the tray, and when. */
  marks?: Partial<Record<Dish, readonly [mark: ItemMark, clock: string]>>;
  allergens?: readonly string[];
  diet?: readonly string[];
  /** Nothing of theirs leaves the kitchen before these do. */
  waitsFor?: readonly Dish[];
}

interface Carried {
  waiter: { id: string; name: string };
  started: string;
  paused?: string;
}

/** A table, or seats with no table's name, and the tray that has its plates in its own order. */
export interface Laid {
  number: number;
  nameless?: boolean;
  guests: readonly Seated[];
  tray?: Carried;
}

export interface DishNow {
  state: ItemState;
  readyIn?: number | null;
  changed: string;
  since?: string;
  by?: string;
}

const PLANTAIN: DishNow = {
  state: 'preparing',
  readyIn: 10,
  changed: '20:19',
  since: '20:12',
  by: BISI,
};
const SUYA: DishNow = { state: 'runOut', changed: '20:05', by: TARIQ };

const flags = ({ allergens = [], diet = [] }: Seated): ServiceFlags => ({
  allergens: [...allergens],
  allergenOther: null,
  diet: [...diet],
  dietOther: null,
});

export const plateOf = (table: number, seat: number) => `plate.${table}.${seat}`;
export const trayOf = (table: number) => `tray.${table}`;
const courseOf = ({ dishes }: Seated) => MENU[dishes[0] ?? 'jollof'].course;

function guestOf(
  { number, tray }: Laid,
  seated: Seated,
  state: (dish: Dish) => ItemState,
): ServiceGuest {
  const { seat, variant = null, dishes, waitsFor = [] } = seated;
  const plate: ServicePlate = {
    id: plateOf(number, seat),
    guestId: `guest.${number}.${seat}`,
    courseId: courseOf(seated),
    isOrder: true,
    stage: tray == null ? 'toServe' : 'dishing',
    items: dishes.map((key) => ({ key, name: MENU[key].name, state: state(key) })),
    variant,
    toFollow: [],
    trayId: tray == null ? null : trayOf(number),
    owedReason: null,
    owedAt: null,
  };

  return {
    id: plate.guestId,
    seat: String(seat),
    flags: flags(seated),
    order: {
      ...plate,
      owed: [],
      held: waitsFor.length > 0,
      holding: [...waitsFor],
      waitingForChoice: dishes.filter((key) => state(key) === 'runOut'),
      replacements: [],
    },
  };
}

function trayAt({ number, guests, tray }: Laid, course: string): ServiceTray | null {
  if (tray == null) return null;
  const marks = (station: string): ServiceTrayMark[] =>
    guests.flatMap(({ seat, dishes, marks: said = {} }) =>
      dishes
        .filter((key) => MENU[key].station.id === station)
        .map((key) => {
          const [mark, clock] = said[key] ?? [null, null];

          return {
            plateId: plateOf(number, seat),
            item: key,
            mark,
            at: clock == null ? null : at(clock),
          };
        }),
    );

  return {
    id: trayOf(number),
    courseId: course,
    table: `table-${number}`,
    waiter: { ...tray.waiter },
    plates: guests.map(({ seat }) => plateOf(number, seat)),
    stops: WALK.map(({ id, name }) => ({ id, name, marks: marks(id) })),
    steps: [{ step: 'start', at: at(tray.started), by: tray.waiter.name }],
    paused: tray.paused == null ? null : { at: at(tray.paused), by: { ...IFEOMA } },
    done: false,
  };
}

export interface Tonight {
  laid: readonly Laid[];
  dishes?: Partial<Record<Dish, DishNow>>;
  menu?: readonly Dish[];
  /** When each course in it was. */
  fired?: string;
}

/** Every course fired so far, in the menu's order, as the station reads them. */
export function kitchen({ laid, dishes = {}, menu = USUAL, fired }: Tonight): ServiceRead[] {
  const now: Partial<Record<Dish, DishNow>> = { plantain: PLANTAIN, suya: SUYA, ...dishes };
  const state = (key: Dish) => now[key]?.state ?? 'ready';
  const used = new Set(laid.flatMap(({ guests }) => guests.flatMap((one) => one.dishes)));
  const waiting = (key: Dish) =>
    laid
      .flatMap(({ guests }) => guests)
      .filter((one) => one.dishes.includes(key) && one.marks?.[key]?.[0] !== 'on').length;
  const item = (key: Dish): ServiceCourseItem => {
    const one = now[key];
    const out = one?.state === 'runOut';
    const ranOut = { at: at(one?.changed ?? '20:05'), by: one?.by ?? null };

    return {
      id: one == null ? null : `item.${key}`,
      key,
      name: MENU[key].name,
      station: { ...MENU[key].station },
      state: state(key),
      readyIn: one?.readyIn ?? null,
      changedAt: one == null ? null : at(one.changed),
      changedBy: one?.by ?? null,
      preparingSince: one?.state === 'preparing' ? at(one.since ?? one.changed) : null,
      runOut: out ? { ...ranOut, availableAt: null, availableBy: null } : null,
      standing: null,
      waiting: out ? waiting(key) : 0,
      runOuts: [],
      asks: [],
      asking: null,
    };
  };

  return COURSES.map((course) => {
    const here = laid.filter(
      ({ guests }) => guests[0] != null && courseOf(guests[0]) === course.id,
    );

    return {
      course: { ...course },
      items: DISHES.filter(
        (key) => MENU[key].course === course.id && (menu.includes(key) || used.has(key)),
      ).map(item),
      tables: here.map((one): ServiceTable => ({
        key: `table-${one.number}`,
        kind: 'table',
        name: one.nameless === true ? null : `Table ${one.number}`,
        seats: one.nameless === true ? one.guests.map(({ seat }) => String(seat)) : [],
        firedAt: fired == null ? FIRED : at(fired),
        guests: one.guests.map((seated) => guestOf(one, seated, state)),
        plates: [],
      })),
      trays: here.flatMap((one) => trayAt(one, course.id) ?? []),
      phase: 'on',
    };
  });
}

const TWO_GUESTS: readonly Seated[] = [
  { seat: 5, variant: 'Plain', dishes: ['jollof'] },
  { seat: 6, variant: 'Fish', dishes: ['curry'], allergens: ['peanuts'] },
  {
    seat: 7,
    variant: 'Chicken',
    dishes: ['jollof', 'plantain'],
    marks: { jollof: ['on', '20:19'] },
  },
];

export const TWO: Laid = {
  number: 2,
  guests: TWO_GUESTS,
  tray: { waiter: WALE, started: '20:19' },
};
/** As it starts at the Pass, with nothing on it yet. */
export const TWO_STARTS: Laid = {
  ...TWO,
  guests: TWO_GUESTS.map(({ marks: _, ...one }) => one),
  tray: { waiter: WALE, started: '20:18' },
};
export const TEN: Laid = {
  number: 10,
  guests: [
    { seat: 1, variant: 'Chicken', dishes: ['jollof'] },
    { seat: 2, variant: 'Plain', dishes: ['jollof'] },
    { seat: 3, variant: 'Chicken', dishes: ['curry'] },
    { seat: 4, variant: 'Chicken', dishes: ['jollof', 'plantain'] },
  ],
  tray: { waiter: CHIDI, started: '20:20' },
};
/** On its way: the Pass has its rolls to put on first. */
export const FIVE: Laid = {
  number: 5,
  guests: [
    { seat: 1, variant: 'Chicken', dishes: ['jollof', 'rolls'] },
    { seat: 2, variant: 'Fish', dishes: ['curry'] },
    { seat: 3, variant: 'Plain', dishes: ['curry'] },
    { seat: 4, variant: 'Chicken', dishes: ['jollof'] },
  ],
  tray: { waiter: SADE, started: '20:20' },
};
export const FOUR: Laid = {
  number: 4,
  guests: [
    { seat: 5, dishes: ['jollof'] },
    { seat: 6, dishes: ['jollof'] },
    { seat: 7, dishes: ['curry'], allergens: ['peanuts'] },
  ],
  tray: { waiter: SADE, started: '20:18', paused: '20:18' },
};
export const SIX: Laid = {
  number: 6,
  guests: [
    { seat: 6, dishes: ['jollof'], allergens: ['fish', 'milk'] },
    { seat: 7, dishes: ['jollof'] },
    { seat: 8, dishes: ['curry'], allergens: ['peanuts'], diet: ['vegetarian'] },
  ],
  tray: { waiter: WALE, started: '20:24' },
};
export const NINE: Laid = {
  number: 9,
  guests: [{ seat: 5, variant: 'Chicken', dishes: ['jollof'] }],
  tray: { waiter: CHIDI, started: '20:14', paused: '20:15' },
};
export const TWELVE: Laid = {
  number: 12,
  guests: [{ seat: 2, variant: 'Fish', dishes: ['curry'] }],
  tray: { waiter: WALE, started: '20:16', paused: '20:17' },
};
/** One dish in each way a tray shows one. */
export const ELEVEN: Laid = {
  number: 11,
  guests: [
    { seat: 2, variant: 'Beef', dishes: ['suya'] },
    { seat: 4, variant: 'Fish', dishes: ['curry', 'plantain'] },
    { seat: 5, variant: 'Plain', dishes: ['jollof'], marks: { jollof: ['notOn', '20:10'] } },
    { seat: 6, variant: 'Chicken', dishes: ['jollof'], marks: { jollof: ['on', '20:10'] } },
  ],
  tray: { waiter: CHIDI, started: '20:09' },
};
export const SEVEN: Laid = {
  number: 7,
  guests: [{ seat: 3, dishes: ['groundnut'] }],
  tray: { waiter: WALE, started: '20:24' },
};
export const SEAT_TWELVE: Laid = {
  number: 30,
  nameless: true,
  guests: [{ seat: 12, variant: 'Fish', dishes: ['curry'] }],
  tray: { waiter: SADE, started: '20:23' },
};

const noTray = (number: number, dish: Dish, seats: number): Laid => ({
  number,
  guests: Array.from({ length: seats }, (_, index) => ({ seat: index + 1, dishes: [dish] })),
});
export const WAITING: Laid = {
  number: 14,
  guests: [1, 2, 3].map((seat) => ({
    seat,
    dishes: ['suya', 'plantain'],
    waitsFor: ['suya', 'plantain'],
  })),
};
/** Before the disher gave the plantain a time, its guests waited for the wrap alone. */
export const WAITING_BEFORE: Laid = {
  ...WAITING,
  guests: WAITING.guests.map((one) => ({ ...one, waitsFor: ['suya'] })),
};
export const NOT_STARTED: readonly Laid[] = [
  noTray(15, 'jollof', 1),
  noTray(16, 'catfish', 6),
  noTray(17, 'groundnut', 4),
];
export const ONE_CURRY = noTray(18, 'curry', 1);

/** Sunday's Hot kitchen, two minutes after the waiter started Table 9's tray. */
export const SUNDAY_EVENING: Tonight = {
  laid: [
    {
      number: 9,
      guests: [
        { seat: 1, variant: 'Beef', dishes: ['egusi', 'yam'], marks: { yam: ['on', '19:48'] } },
        {
          seat: 2,
          variant: 'Fish',
          dishes: ['fish', 'chips'],
          marks: { chips: ['on', '19:48'] },
          allergens: ['peanuts'],
        },
      ],
      tray: { waiter: CHIDI, started: '19:48' },
    },
    noTray(10, 'egusi', 4),
    noTray(11, 'fish', 3),
  ],
  menu: ['egusi', 'fish', 'yam', 'chips'],
  fired: '19:40',
};

export const HOT_EVENING: Tonight = { laid: [TWO, TEN, FIVE, WAITING, ...NOT_STARTED] };

export const AT = { pass: PASS.id, hot: HOT.id, pastry: PASTRY.id } as const;
const PEOPLE: Readonly<Record<string, string>> = { [PASS.id]: TARIQ, [HOT.id]: BISI };

export function stationsFor({
  you,
  event,
  assigned: yours,
}: {
  you: string;
  event: string;
  assigned: readonly string[];
}): KitchenStationsRead {
  return {
    event,
    you,
    yours: yours[0] ?? null,
    allYours: [...yours],
    stations: WALK.map(({ id, name }) => {
      const other = PEOPLE[id] ?? you;
      const people = [...(yours.includes(id) ? [you] : []), ...(other === you ? [] : [other])];

      return { id, name, people: people.map((one) => ({ id: one, name: one, you: one === you })) };
    }),
    fired: COURSES.map((course) => ({ ...course, firedAt: FIRED })),
  };
}
