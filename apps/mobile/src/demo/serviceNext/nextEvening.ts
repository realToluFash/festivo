import type {
  FloorRead,
  GuestRequestRead,
  OwedReason,
  ServiceAskRead,
  ServiceFlags,
  ServiceGuestRead,
  ServiceOrderRead,
  ServicePlateRead,
  ServiceTableRead,
} from '@soirely/domain';

/** A time on the wedding's day, in London's own offset. */
export const at = (clock: string) => `2026-11-05T${clock}${clock.length === 5 ? ':00' : ''}+00:00`;

/** When the plantain the whole table waits for is done. */
export const PLANTAIN_BY = at('20:26');

export const WEDDING = 'Adaeze & Tunde’s wedding';
/** Another event in the same rooms, which has a Table 9 too. */
export const SUNDAY = 'Zainab & Femi’s wedding';

export const CHIDI = { id: 'chidi', name: 'Chidi Okeke' } as const;
export const IFEOMA = { id: 'ifeoma', name: 'Ifeoma Nduka' } as const;
export const SADE = { id: 'sade', name: 'Sade Bankole' } as const;
const COOK = 'Bisi Okon';
export const GARDEN = { id: 'garden', name: 'Garden room' } as const;

export const MAIN = 'main';
export const PASS = { id: 'pass', name: 'Pass' } as const;
export const HOT = { id: 'hot', name: 'Hot kitchen', cooks: [COOK] } as const;

const DISHES = {
  jollof: 'Jollof rice',
  plantain: 'Fried plantain',
  suya: 'Suya wrap',
  curry: 'Coconut curry',
  egusi: 'Egusi',
  yam: 'Pounded yam',
  fish: 'Grilled fish',
  chips: 'Yam chips',
} as const;
export type Dish = keyof typeof DISHES;
export const DISH = DISHES as Readonly<Record<string, string>>;

export const FIRED = at('19:55');
const PREPARING: readonly Dish[] = ['plantain'];
const RUN_OUT: readonly Dish[] = ['suya'];

const flags = (allergens: string[] = []): ServiceFlags => ({
  allergens,
  allergenOther: null,
  diet: [],
  dietOther: null,
});

export const itemsOf = (dishes: readonly string[]): ServicePlateRead['items'] =>
  dishes.map((key) => ({
    key,
    name: DISH[key] ?? null,
    state: RUN_OUT.includes(key as Dish)
      ? 'runOut'
      : PREPARING.includes(key as Dish)
        ? 'preparing'
        : 'ready',
  }));

export function owedPlate(
  id: string,
  guestId: string,
  item: ServicePlateRead['items'][number],
  reason: OwedReason,
  owedAt: string,
): ServicePlateRead {
  return {
    id,
    guestId,
    courseId: MAIN,
    isOrder: false,
    stage: 'toServe',
    items: [item],
    trayId: null,
    owedReason: reason,
    owedAt,
    sentBack: [],
  };
}

interface Seated {
  id: string;
  seat: number;
  name: string | null;
  dishes: readonly Dish[];
  allergens?: string[];
  /** Held until every dish on the plate is ready. */
  waits?: boolean;
}

function guest({ id, seat, name, dishes, allergens, waits = false }: Seated): ServiceGuestRead {
  const waitingForChoice = dishes.filter((dish) => RUN_OUT.includes(dish));
  const holding = waits
    ? dishes.filter((dish) => PREPARING.includes(dish) || RUN_OUT.includes(dish))
    : [];
  const order: ServiceOrderRead = {
    id: `plate.${id}`,
    guestId: id,
    courseId: MAIN,
    isOrder: true,
    stage: 'toServe',
    items: itemsOf(dishes),
    trayId: null,
    owedReason: null,
    sentBack: [],
    held: holding.length > 0,
    holding,
    choice: waits && waitingForChoice.length === 0 ? 'waitForAll' : null,
    owed: [],
    waitingForChoice,
    replacements: [],
  };

  return { id, seat, name, flags: flags(allergens), order, noOrder: null };
}

export const plateOf = (guestId: string) => `plate.${guestId}`;
export const tableKey = (number: number) => `table-${number}`;

function table(number: number, guests: readonly Seated[]): ServiceTableRead {
  return {
    key: tableKey(number),
    kind: 'table',
    name: `Table ${number}`,
    seats: [],
    section: { ...GARDEN },
    people: [{ ...CHIDI, you: true }],
    firedAt: FIRED,
    guests: guests.map(guest),
  };
}

const HALIMA: Seated = { id: 'halima', seat: 3, name: 'Halima Yusuf', dishes: ['jollof'] };
const MUSA: Seated = {
  id: 'musa',
  seat: 4,
  name: 'Musa Yusuf',
  dishes: ['jollof'],
  allergens: ['milk'],
};
const AISHA: Seated = {
  id: 'aisha',
  seat: 5,
  name: 'Aisha Yusuf',
  dishes: ['jollof', 'plantain'],
};
const TOBI: Seated = {
  id: 'tobi',
  seat: 6,
  name: 'Tobi Adeyinka',
  dishes: ['jollof', 'plantain'],
  waits: true,
};

const ELEVEN: readonly Seated[] = [
  { id: 'kunle', seat: 2, name: 'Kunle Balogun', dishes: ['suya', 'plantain'], waits: true },
  {
    id: 'remi',
    seat: 5,
    name: 'Remi Balogun',
    dishes: ['suya', 'plantain'],
    allergens: ['fish'],
    waits: true,
  },
  { id: 'eleven-six', seat: 6, name: null, dishes: ['suya', 'plantain'], waits: true },
];

const asked = (guestId: string, curry = false): ServiceAskRead => ({
  guestId,
  at: at('20:10'),
  by: IFEOMA.name,
  endedAt: null,
  ended: null,
  has: ['suya', 'plantain'],
  refused: curry ? { curry: { why: 'notStated' } } : {},
  emptied: false,
});

export function request(
  id: string,
  {
    table,
    seat = null,
    words,
    opened,
    taken = null,
  }: {
    table: number;
    seat?: number | null;
    words: string;
    opened: string;
    taken?: GuestRequestRead['takenBy'];
  },
): GuestRequestRead {
  return {
    id,
    table: tableKey(table),
    seat: seat == null ? null : String(seat),
    kind: 'table',
    words,
    openedAt: at(opened),
    takenBy: taken,
    takenAt: taken == null ? null : at(opened),
    closed: null,
    canTake: taken == null,
    canDone: taken?.you === true,
    canDecline: true,
  };
}

export const WATER = request('water', {
  table: 9,
  seat: 2,
  words: 'Two more water glasses',
  opened: '20:08',
});

export interface Tonight {
  /** Who is at Table 9, for the trays that need more or longer names. */
  nine?: readonly Seated[];
  asks?: boolean;
  requests?: readonly GuestRequestRead[];
  /** Table 12's guests, for a second tray. */
  twelve?: boolean;
  /** Somebody at Table 12 is asked too. */
  asksTwelve?: boolean;
  onSection?: boolean;
  /** Kunle waits for the floor lead's choice and is asked nothing. */
  leadChooses?: boolean;
}

export function tonight({
  nine = [HALIMA, MUSA, AISHA, TOBI],
  asks = true,
  requests = [WATER],
  asksTwelve = false,
  twelve = asksTwelve,
  onSection = true,
  leadChooses = false,
}: Tonight = {}): FloorRead {
  const eleven = leadChooses ? ELEVEN.slice(0, 1) : asks ? ELEVEN : [];

  return {
    event: 'evt-wed-4',
    courses: [
      {
        course: { id: MAIN, name: 'Main course' },
        items: (['jollof', 'curry', 'plantain', 'suya'] as const).map((key) => ({
          key,
          name: DISHES[key],
          state: RUN_OUT.includes(key) ? 'runOut' : PREPARING.includes(key) ? 'preparing' : 'ready',
          readyIn: PREPARING.includes(key) ? 8 : null,
          station: { id: HOT.id, name: HOT.name },
          ...(key === 'suya' && !leadChooses
            ? {
                asks: [...eleven, ...(asksTwelve ? [FEMI] : [])].map((one) =>
                  asked(one.id, one.id === 'remi'),
                ),
              }
            : {}),
        })),
        tables: [
          table(9, nine),
          ...(eleven.length > 0 ? [table(11, eleven)] : []),
          ...(twelve ? [table(12, asksTwelve ? [...TWELVE, FEMI] : TWELVE)] : []),
          table(10, []),
        ],
        trays: [],
      },
    ],
    yours: onSection ? [{ ...GARDEN }] : [],
    floorLead: IFEOMA.name,
    you: CHIDI.id,
    yourName: CHIDI.name,
    platesPerTrip: 3,
    requests: [...requests],
    manage: false,
  };
}

const SUNDAY_NINE: readonly Seated[] = [
  { id: 'ngozi', seat: 1, name: 'Ngozi Bello', dishes: ['egusi', 'yam'] },
  { id: 'dapo', seat: 2, name: 'Dapo Bello', dishes: ['fish', 'chips'], allergens: ['peanuts'] },
];
const AT_THE_PASS: readonly Dish[] = ['yam', 'chips'];

/** Sunday's floor as the waiter first sees it: one table fired, and nothing on a tray. */
export function sunday(): FloorRead {
  const floor = tonight({ nine: SUNDAY_NINE, asks: false, requests: [] });
  const items = (['egusi', 'yam', 'fish', 'chips'] as const).map((key) => {
    const { id, name } = AT_THE_PASS.includes(key) ? PASS : HOT;

    return {
      key,
      name: DISHES[key],
      state: 'ready' as const,
      readyIn: null,
      station: { id, name },
    };
  });

  return {
    ...floor,
    event: 'evt-sun-8',
    courses: floor.courses.map((course) => ({
      ...course,
      items,
      tables: course.tables
        .filter(({ guests }) => guests.length > 0)
        .map((one) => ({ ...one, firedAt: at('19:40') })),
    })),
  };
}

const FEMI: Seated = {
  id: 'femi',
  seat: 3,
  name: 'Femi Martins',
  dishes: ['suya', 'plantain'],
  waits: true,
};
const TWELVE: readonly Seated[] = [
  { id: 'dayo', seat: 1, name: 'Dayo Martins', dishes: ['jollof'] },
  { id: 'ene', seat: 2, name: 'Ene Martins', dishes: ['curry'] },
];

/** The most a trip carries, the flagged guest last. */
export const EIGHT: readonly Seated[] = [
  'Zainab Yusuf',
  'Idris Yusuf',
  'Halima Yusuf',
  'Musa Yusuf',
  'Aisha Yusuf',
  'Tobi Adeyinka',
  'Amina Yusuf',
  'Bola Yusuf',
].map((name, index) => ({
  id: `eight-${index + 1}`,
  seat: index + 1,
  name,
  dishes: ['jollof'] as const,
  ...(index === 7 ? { allergens: ['peanuts'] } : {}),
}));

export const LONG: readonly Seated[] = [
  HALIMA,
  MUSA,
  {
    id: 'long',
    seat: 12,
    name: 'Oluwadamilare Adebayo-Ogunlesi-Williams',
    dishes: ['jollof', 'plantain'],
  },
];
