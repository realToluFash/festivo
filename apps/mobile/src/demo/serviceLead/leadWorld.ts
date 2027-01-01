import {
  type AskCount,
  type FloorRead,
  type GoingItem,
  type GoingSection,
  type GoingTray,
  type GuestRequestRead,
  type HowItsGoingRead,
  type PlateStage,
  type QueueBoardRead,
  type QueuePlaceRead,
  type RoomAlertRead,
  type RunOutGuest,
  type RunOutPanelRead,
  type ServiceCourseRead,
  type ServiceFlags,
  type ServiceGuestRead,
  type ServiceOrderRead,
  type ServicePhase,
  type ServiceRoom,
  type ServiceTableRead,
} from '@soirely/domain';

import {
  COOK,
  COURSES,
  type Course,
  DESSERT,
  DISH,
  type Fired,
  type Guest,
  HOT,
  IFEOMA,
  MAIN,
  MENU,
  OUT_AT,
  type Plate,
  QUEUES,
  SECTIONS,
  SINCE,
  STAFF,
  STARTERS,
  TABLES,
  SUNDAY,
  TRAYS,
  type Tray,
  WATER,
  WEDDING,
  at,
  firedAt,
  guestsAt,
  sundaysGuests,
  tableKey,
} from './leadEvening.ts';

export const SUYA = 'suya';
export const GRILL = { id: 'grill', name: 'Grill' } as const;
const BEHIND_AFTER = 20;
const REQUEST_AFTER = 5;
const MINUTE = 60_000;

/** Everything the service's own server knows; each read is made from it and from nothing else. */
export interface World {
  event: string;
  phase: ServicePhase;
  startedAt: string | null;
  endedAt: string | null;
  course: Course | null;
  since: string | null;
  fired: Fired;
  suggestAt: Readonly<Record<Course, number>>;
  /** The suggestion is there, and until when it is held back. */
  suggests: { heldUntil: string | null } | null;
  prompt: boolean;
  menu: boolean;
  /** The event is on: nobody can start service before it is. */
  happening: boolean;
  guests: readonly Guest[];
  trays: readonly Tray[];
  requests: readonly GuestRequestRead[];
  staff: typeof STAFF;
  queues: Readonly<Record<string, { places: readonly string[]; version: number; by: string }>>;
  /** Suya wrap, while it is run out. */
  out: {
    at: string;
    standing: { with: string | null; ask: boolean; at: string } | null;
  } | null;
  plantainBy: string;
  /** From when the plantain has been held up. */
  heldUpSince: string | null;
  grill: boolean;
  owed: Readonly<Record<string, { count: number; since: string }>>;
  /** Alerts of the kinds this evening has no cause for. */
  others: readonly RoomAlertRead[];
  sections: readonly { id: string; name: string }[];
  manage: boolean;
}

const queues = (): World['queues'] =>
  Object.fromEntries(
    Object.entries(QUEUES).map(([id, places]) => [id, { places, version: 1, by: IFEOMA.name }]),
  );

export function onMain(): World {
  return {
    event: WEDDING,
    phase: 'on',
    startedAt: at('19:18'),
    endedAt: null,
    course: MAIN,
    since: SINCE,
    fired: firedAt('main'),
    suggestAt: { [STARTERS]: 70, [MAIN]: 70, [DESSERT]: 70 },
    suggests: null,
    prompt: false,
    menu: true,
    happening: true,
    guests: guestsAt('main'),
    trays: TRAYS,
    requests: [WATER],
    staff: STAFF,
    queues: queues(),
    out: { at: OUT_AT, standing: { with: null, ask: true, at: at('20:10') } },
    plantainBy: at('20:24'),
    heldUpSince: null,
    grill: false,
    owed: {},
    others: [],
    sections: SECTIONS,
    manage: true,
  };
}

export function beforeService(): World {
  return {
    ...onMain(),
    phase: 'notStarted',
    startedAt: null,
    course: null,
    since: null,
    fired: firedAt('before'),
    guests: guestsAt('before').map((guest) => ({ ...guest, here: false })),
    trays: [],
    requests: [],
    out: null,
  };
}

/** The same rooms on Sunday, with Sunday's guests. */
export function sunday(): World {
  return {
    ...beforeService(),
    event: SUNDAY,
    guests: sundaysGuests().map((guest) => ({ ...guest, here: false })),
  };
}

const ms = (iso: string) => new Date(iso).getTime();
export const minutesSince = (iso: string, now: string) =>
  Math.max(0, Math.floor((ms(now) - ms(iso)) / MINUTE));
const minutesTo = (iso: string, now: string) =>
  Math.max(1, Math.ceil((ms(iso) - ms(now)) / MINUTE));
export const addMinutes = (iso: string, minutes: number) =>
  new Date(ms(iso) + minutes * MINUTE).toISOString();

const nameOfCourse = (id: Course) => COURSES.find((one) => one.id === id)?.name ?? '';
const numberOf = (id: Course) => COURSES.findIndex((one) => one.id === id) + 1;
const courseOf = (id: Course) => ({ id, name: nameOfCourse(id) });
const nameOfTable = (key: string) =>
  `Table ${TABLES.find((one) => tableKey(one.number) === key)?.number ?? ''}`;
const sectionOf = (key: string) =>
  TABLES.find((one) => tableKey(one.number) === key)?.section ?? SECTIONS[0];
const ON_TRAY: readonly Plate[] = ['dishing', 'onItsWay'];

const isCourse = (id: string): id is Course => COURSES.some((one) => one.id === id);
const firedTables = (world: World, course: Course) =>
  TABLES.map(({ number }) => tableKey(number)).filter((key) => world.fired[key]?.[course] != null);

export function roomOf(world: World): ServiceRoom {
  const courses = world.menu ? COURSES : [];
  const now = world.course;

  return {
    phase: world.phase,
    startedAt: world.startedAt,
    endedAt: world.endedAt,
    course:
      now == null || world.since == null
        ? null
        : { ...courseOf(now), number: numberOf(now), since: world.since },
    courses: courses.map(({ id, name }, i) => ({
      id,
      name,
      number: i + 1,
      suggestAt: world.suggestAt[id],
      firedAt:
        firedTables(world, id)
          .map((key) => world.fired[key]?.[id] ?? '')
          .sort()[0] ?? null,
    })),
    tables: TABLES.map(({ number, section, seats }) => ({
      key: tableKey(number),
      kind: 'table',
      name: `Table ${number}`,
      seats: [],
      section: { ...section },
      seated: seats,
      fired: Object.fromEntries(
        Object.entries(world.fired[tableKey(number)] ?? {}).filter((one) => one[1] != null),
      ),
    })),
    sections: world.sections.map((one) => ({ ...one })),
    suggestion: suggestionOf(world),
    prompt:
      world.prompt && world.phase === 'on'
        ? { course: courseOf(DESSERT), item: { id: 'dance', title: 'First dance' } }
        : null,
  };
}

function servedTables(world: World, course: Course): { served: number; of: number } {
  const due = firedTables(world, course).filter((key) =>
    world.guests.some((guest) => guest.table === key && guest.plates[course] != null),
  );

  return {
    of: due.length,
    served: due.filter((key) =>
      world.guests
        .filter((guest) => guest.table === key && guest.plates[course] != null)
        .every((guest) => guest.plates[course] === 'served'),
    ).length,
  };
}

function suggestionOf(world: World): ServiceRoom['suggestion'] {
  const now = world.course;
  const next = now == null ? null : COURSES[numberOf(now)];
  if (now == null || next == null || world.suggests == null || world.phase !== 'on') return null;

  return {
    course: { ...next },
    after: courseOf(now),
    ...servedTables(world, now),
    heldUntil: world.suggests.heldUntil,
  };
}

const STAGE: Readonly<Record<Plate, PlateStage>> = {
  toServe: 'toServe',
  kitchen: 'toServe',
  choice: 'toServe',
  dishing: 'dishing',
  onItsWay: 'onItsWay',
  served: 'served',
};

const COURSE_DISHES: Readonly<Record<Course, (guest: Guest) => readonly string[]>> = {
  [STARTERS]: () => ['soup'],
  [MAIN]: ({ dishes }) => dishes,
  [DESSERT]: () => ['chinchin'],
};
const NAMES: Readonly<Record<string, string>> = {
  ...DISH,
  soup: 'Groundnut soup',
  chinchin: 'Chin chin',
};
export const dishName = (key: string) => NAMES[key] ?? null;

const stateOf = (world: World, key: string, now: string) =>
  key === SUYA && world.out != null
    ? 'runOut'
    : key === 'plantain' && ms(world.plantainBy) > ms(now)
      ? 'preparing'
      : 'ready';

function orderOf(world: World, guest: Guest, course: Course, now: string): ServiceOrderRead | null {
  const plate = guest.plates[course];
  if (plate == null) return null;
  const dishes = COURSE_DISHES[course](guest);
  const tray = world.trays.find((one) => one.table === guest.table);

  return {
    id: `plate.${course}.${guest.id}`,
    guestId: guest.id,
    courseId: course,
    isOrder: true,
    stage: STAGE[plate],
    items: dishes.map((key) => ({ key, name: dishName(key), state: stateOf(world, key, now) })),
    trayId: ON_TRAY.includes(plate) ? (tray?.id ?? null) : null,
    owedReason: null,
    sentBack: [],
    held: plate === 'kitchen' || plate === 'choice',
    holding: plate === 'kitchen' || plate === 'choice' ? ['plantain'] : [],
    choice: plate === 'kitchen' ? 'waitForAll' : null,
    owed: [],
    waitingForChoice: plate === 'choice' ? [SUYA] : [],
    replacements: [],
  };
}

function guestRead(world: World, guest: Guest, course: Course, now: string): ServiceGuestRead {
  const order = orderOf(world, guest, course, now);

  return {
    id: guest.id,
    seat: guest.seat,
    name: guest.name,
    flags: guest.flags,
    order,
    noOrder: order != null ? null : guest.here ? null : 'notHereYet',
  };
}

const stillWaits = (guest: Guest) =>
  Object.values(guest.plates).some((plate) => plate !== 'served');

/** How long a table has waited: from when the oldest course with a plate still to serve was fired there. */
function waitOf(world: World, key: string, now: string): number | null {
  const waiting = COURSES.filter(
    ({ id }) =>
      world.fired[key]?.[id] != null &&
      world.guests.some(
        (guest) => guest.table === key && guest.plates[id] != null && guest.plates[id] !== 'served',
      ),
  );
  const from = waiting[0] == null ? null : world.fired[key]?.[waiting[0].id];

  return from == null ? null : minutesSince(from, now);
}

function isBehind(world: World, key: string, now: string): boolean {
  const wait = waitOf(world, key, now);
  const onWay = world.guests.some(
    (guest) =>
      guest.table === key && Object.values(guest.plates).some((plate) => ON_TRAY.includes(plate)),
  );

  return wait != null && wait >= BEHIND_AFTER && !onWay;
}

const openRequests = (world: World) => world.requests.filter((one) => one.closed == null);

const choosing = (world: World) =>
  world.out == null ? [] : world.guests.filter((guest) => guest.plates[MAIN] === 'choice');

function askingOf(world: World): AskCount | null {
  const asked = world.guests.filter((guest) => guest.askedAt != null && guest.instead == null);

  return asked.length === 0 ? null : { chosen: 0, asked: asked.length };
}

export function alertsOf(world: World, now: string): RoomAlertRead[] {
  if (world.phase !== 'on' || !world.manage) return [];
  const behind = world.sections.flatMap((section): RoomAlertRead[] => {
    const late = TABLES.filter((one) => one.section.id === section.id)
      .map(({ number }) => tableKey(number))
      .filter((key) => isBehind(world, key, now))
      .map((table) => ({ table, wait: waitOf(world, table, now) ?? 0 }))
      .sort((a, b) => b.wait - a.wait);
    const worst = late[0];

    return worst == null
      ? []
      : [
          {
            kind: 'behind',
            id: `behind.${section.id}`,
            table: worst.table,
            section: { ...section },
            wait: worst.wait,
            since: addMinutes(now, BEHIND_AFTER - worst.wait),
          },
        ];
  });
  const open = openRequests(world)
    .filter((one) => minutesSince(one.openedAt, now) >= REQUEST_AFTER)
    .map((one): RoomAlertRead => ({
      kind: 'request',
      id: `request.${one.id}`,
      table: one.table ?? '',
      request: one.id,
      words: one.words,
      since: addMinutes(one.openedAt, REQUEST_AFTER),
    }));
  const waiting = choosing(world).length;
  const asking = askingOf(world);
  const out: RoomAlertRead[] =
    world.out == null || waiting === 0
      ? []
      : [
          {
            kind: 'runOut',
            id: `runOut.${SUYA}`,
            item: { key: SUYA, name: dishName(SUYA) },
            course: courseOf(MAIN),
            station: { id: HOT.id, name: HOT.name },
            waiting,
            asking,
            since: world.out.at,
          },
        ];
  const paused = world.trays.flatMap((tray): RoomAlertRead[] =>
    tray.pausedAt == null
      ? []
      : [
          {
            kind: 'paused',
            id: `paused.${tray.id}`,
            table: tray.table,
            tray: tray.id,
            waiter: tray.waiter,
            pausedBy: tray.pausedBy,
            since: tray.pausedAt,
          },
        ],
  );
  const nobody = world.sections
    .filter(
      (section) =>
        (world.staff[section.id]?.length ?? 0) === 0 &&
        world.guests.some(
          (guest) =>
            sectionOf(guest.table).id === section.id &&
            Object.values(guest.plates).includes('toServe'),
        ),
    )
    .map((section): RoomAlertRead => ({
      kind: 'nobody',
      id: `nobody.${section.id}`,
      section: { ...section },
      since: world.since ?? now,
    }));

  return [...open, ...behind, ...out, ...paused, ...nobody, ...world.others].sort(
    (a, b) => ms(b.since) - ms(a.since),
  );
}

function trayRead(world: World, tray: Tray): GoingTray {
  const plates = world.guests.filter(
    (guest) =>
      guest.table === tray.table &&
      Object.values(guest.plates).some((plate) => ON_TRAY.includes(plate)),
  );

  return {
    id: tray.id,
    table: tray.table,
    plates: plates.length,
    stage: tray.stage,
    paused: tray.pausedAt != null,
    waiter: tray.waiter,
    expected: {},
  };
}

interface Counted {
  due: number;
  served: number;
  onTray: number;
  kitchen: number;
  choice: number;
  toServe: number;
}

function countOf(guests: readonly Guest[], course: Course): Counted {
  const plates = guests.flatMap((guest) => guest.plates[course] ?? []);
  const of = (...kinds: Plate[]) => plates.filter((plate) => kinds.includes(plate)).length;

  return {
    due: plates.length,
    served: of('served'),
    onTray: of(...ON_TRAY),
    kitchen: of('kitchen'),
    choice: of('choice'),
    toServe: of('toServe'),
  };
}

function kitchenOf(world: World, course: Course, now: string): GoingItem[] {
  const waitingFor = (key: string, state: GoingItem['state']) => {
    if (state === 'runOut') return choosing(world).length;
    if (state === 'ready') return 0;

    return world.guests.filter(
      (guest) => guest.plates[MAIN] === 'kitchen' && guest.dishes.includes(key),
    ).length;
  };
  const item = (key: string, of: Course, earlier: boolean): GoingItem => {
    const state = stateOf(world, key, now);
    const grill = key === SUYA && world.grill;
    const station = of === DESSERT ? null : grill ? { ...GRILL } : { id: HOT.id, name: HOT.name };

    return {
      key,
      name: dishName(key),
      station,
      people: station == null || grill ? [] : [COOK.name],
      state,
      readyIn: state === 'preparing' ? minutesTo(world.plantainBy, now) : null,
      waiting: waitingFor(key, state),
      heldUp:
        key === 'plantain' && world.heldUpSince != null
          ? minutesSince(world.heldUpSince, now)
          : null,
      course: earlier ? courseOf(of) : null,
      runOut: state === 'runOut' && world.out != null ? { at: world.out.at, by: COOK } : null,
    };
  };
  const dishes: Readonly<Record<Course, readonly string[]>> = {
    [STARTERS]: ['soup'],
    [MAIN]: MENU,
    [DESSERT]: ['chinchin', 'chefs'],
  };
  const before = numberOf(course) > numberOf(MAIN) && world.out != null ? [SUYA] : [];

  return [
    ...dishes[course].map((key) => item(key, course, false)),
    ...before.map((key) => item(key, MAIN, true)),
  ];
}

const NOT_GOING: Omit<HowItsGoingRead, 'phase'> = {
  course: null,
  counts: null,
  sections: [],
  kitchen: [],
  alerts: [],
  earlier: [],
  tables: [],
};

export function goingOf(world: World, now: string): HowItsGoingRead {
  if (world.phase !== 'on') return { phase: world.phase, ...NOT_GOING };
  const course = world.course;
  const all = course == null ? null : countOf(world.guests, course);
  const notHere =
    course == null
      ? 0
      : world.guests.filter((guest) => !guest.here && world.fired[guest.table]?.[course] != null)
          .length;
  const sections = world.sections.map((section): GoingSection => {
    const guests = world.guests.filter((guest) => sectionOf(guest.table).id === section.id);
    const counts =
      course == null || !SECTIONS.some((one) => one.id === section.id)
        ? { due: 0, served: 0, onTray: 0, toServe: 0 }
        : countOf(guests, course);
    const staff = world.staff[section.id] ?? [];
    const left = counts.toServe + counts.onTray;

    return {
      id: section.id,
      name: section.name,
      people: staff.length,
      due: counts.due,
      served: counts.served,
      toServe: counts.toServe,
      behind: TABLES.some(
        (one) => one.section.id === section.id && isBehind(world, tableKey(one.number), now),
      ),
      leftEach: staff.length === 0 || left === 0 ? null : Math.ceil(left / staff.length),
      waiters: staff.map(({ id, name }) => ({
        id,
        name,
        user: id,
        trays: world.trays
          .filter((tray) => tray.waiter.id === id)
          .map((tray) => trayRead(world, tray)),
      })),
    };
  });

  return {
    phase: world.phase,
    course: course == null ? null : courseOf(course),
    counts: all == null ? null : { ...all, notHere },
    sections: sections.sort(
      (a, b) =>
        Number(a.people > 0) - Number(b.people > 0) || (b.leftEach ?? 0) - (a.leftEach ?? 0),
    ),
    kitchen: course == null ? [] : kitchenOf(world, course, now),
    alerts: alertsOf(world, now),
    earlier: COURSES.filter(
      ({ id }) =>
        course != null && numberOf(id) < numberOf(course) && firedTables(world, id).length > 0,
    ).map(({ id }) => {
      const { served, due } = countOf(world.guests, id);
      const first = firedTables(world, id)
        .map((key) => world.fired[key]?.[id] ?? now)
        .sort()[0];

      return { course: courseOf(id), served, due, minutes: minutesSince(first ?? now, now) };
    }),
    tables: TABLES.map(({ number, section }) => ({
      key: tableKey(number),
      kind: 'table',
      name: `Table ${number}`,
      seats: [],
      section: section.id,
    })),
  };
}

export function floorOf(world: World, now: string): FloorRead {
  const tables = (course: Course): ServiceTableRead[] =>
    TABLES.map(({ number, section }) => {
      const key = tableKey(number);

      return {
        key,
        kind: 'table',
        name: `Table ${number}`,
        seats: [],
        section: { ...section },
        people: (world.staff[section.id] ?? []).map((one) => ({ ...one })),
        firedAt: world.fired[key]?.[course] ?? null,
        guests: world.guests
          .filter((guest) => guest.table === key)
          .map((guest) => guestRead(world, guest, course, now)),
      };
    });

  return {
    event: 'evt-wed-4',
    courses: COURSES.map(({ id, name }): ServiceCourseRead => ({
      course: { id, name },
      items:
        id === MAIN
          ? kitchenOf(world, MAIN, now).map((item) => ({
              ...item,
              runOut: item.runOut == null ? null : { ...item.runOut, by: COOK.name },
            }))
          : [],
      tables: tables(id),
      trays:
        id === MAIN
          ? world.trays.map((tray) => ({
              id: tray.id,
              courseId: MAIN,
              table: tray.table,
              waiter: tray.waiter,
              plates: world.guests
                .filter(
                  (guest) =>
                    guest.table === tray.table && ON_TRAY.includes(guest.plates[MAIN] ?? 'served'),
                )
                .map((guest) => `plate.${MAIN}.${guest.id}`),
              done: false,
              paused: tray.pausedAt == null ? null : { at: tray.pausedAt, by: tray.pausedBy },
            }))
          : [],
    })),
    yours: [],
    floorLead: IFEOMA.name,
    you: IFEOMA.id,
    yourName: IFEOMA.name,
    leadsFloor: true,
    requests: [...world.requests],
    manage: world.manage,
    room: {
      tables: TABLES.map(({ number }) => {
        const key = tableKey(number);

        return { key, wait: waitOf(world, key, now), behind: isBehind(world, key, now) };
      }),
      sections: world.sections.map(({ id }) => ({
        id,
        behind: TABLES.some(
          (one) => one.section.id === id && isBehind(world, tableKey(one.number), now),
        ),
      })),
      behindAfter: BEHIND_AFTER,
      alerts: world.manage ? alertsOf(world, now) : null,
    },
  };
}

export function boardOf(world: World): QueueBoardRead {
  const course = world.course;

  return {
    phase: world.phase,
    sections: world.sections.map((section) => {
      const queue = world.queues[section.id] ?? { places: [], version: 1, by: IFEOMA.name };
      const places = queue.places.map((key): QueuePlaceRead => {
        const guests = world.guests.filter((guest) => guest.table === key);
        const plates = guests.flatMap((guest) => Object.values(guest.plates));
        const counts =
          course == null
            ? { due: 0, served: 0, choice: 0, onTray: 0, kitchen: 0 }
            : countOf(guests, course);
        const toServe = plates.filter((plate) => plate === 'toServe').length;

        return {
          key,
          kind: 'table',
          name: nameOfTable(key),
          seats: [],
          seated: guests.length,
          offered: toServe > 0,
          toServe,
          owed: world.owed[key]?.count ?? 0,
          owedSince: world.owed[key]?.since ?? null,
          served: plates.length > 0 && plates.every((plate) => plate === 'served'),
          trays: world.trays
            .filter((tray) => tray.table === key)
            .map((tray) => ({ id: tray.id, name: tray.waiter.name })),
          course: {
            due: counts.due,
            served: counts.served,
            choice: counts.choice,
            onTray: counts.onTray,
            kitchen: counts.kitchen,
          },
          flags: guests
            .filter((guest) => isFlagged(guest.flags) && stillWaits(guest))
            .map(({ flags }) => flags),
        };
      });

      return {
        id: section.id,
        name: section.name,
        version: queue.version,
        ordered: world.guests.some(
          (guest) =>
            sectionOf(guest.table).id === section.id && Object.keys(guest.plates).length > 0,
        ),
        places,
        people: (world.staff[section.id] ?? []).map(({ id, name }) => {
          const tray = world.trays.find((one) => one.waiter.id === id);

          return {
            id,
            name,
            user: id,
            tray: tray == null ? null : { table: tray.table, plates: trayRead(world, tray).plates },
          };
        }),
      };
    }),
  };
}

/** An allergy or a diet: whoever has one is chosen for by name. */
export const isFlagged = ({ allergens, allergenOther, diet, dietOther }: ServiceFlags) =>
  allergens.length > 0 || diet.length > 0 || allergenOther != null || dietOther != null;

export function panelOf(world: World): RunOutPanelRead | null {
  const out = world.out;
  if (out == null) return null;
  const read = (guest: Guest): RunOutGuest => ({
    guestId: guest.id,
    name: guest.name ?? '',
    table: { key: guest.table, name: nameOfTable(guest.table) },
    seat: String(guest.seat),
    flags: guest.flags,
    has: [...guest.dishes],
    refused: guest.flags.allergens.length > 0 ? { curry: { why: 'notStated' } } : {},
    emptied: false,
  });
  const byFlagThenSeat = (a: Guest, b: Guest) =>
    Number(isFlagged(b.flags)) - Number(isFlagged(a.flags)) ||
    a.table.localeCompare(b.table, 'en', { numeric: true }) ||
    a.seat - b.seat;
  const waiting = choosing(world).toSorted(byFlagThenSeat);
  const free = waiting.filter((guest) => guest.askedAt == null);
  const plain = free.filter((guest) => !isFlagged(guest.flags)).length;

  return {
    item: {
      key: SUYA,
      name: dishName(SUYA),
      course: courseOf(MAIN),
      station: { id: HOT.id, name: HOT.name },
    },
    runOut: { at: out.at, by: COOK },
    standing: out.standing == null ? null : { ...out.standing, by: IFEOMA },
    choices: ['jollof', 'curry'].map((key) => ({ key, name: dishName(key), covers: plain })),
    without: { covers: free.length },
    ask: { covers: free.length },
    asking: askingOf(world),
    waiting: waiting.map((guest) => ({ ...read(guest), askedAt: guest.askedAt })),
    changed: world.guests.flatMap((guest) =>
      guest.instead == null
        ? []
        : [
            {
              ...read(guest),
              with: guest.instead.with,
              withName: guest.instead.with == null ? null : dishName(guest.instead.with),
              bulk: guest.instead.bulk,
              byGuest: false,
              at: guest.instead.at,
              by: IFEOMA,
              canChoose: guest.plates[MAIN] === 'toServe' || guest.plates[MAIN] === 'kitchen',
            },
          ],
    ),
  };
}

export { isCourse, nameOfCourse, nameOfTable, numberOf, sectionOf };
