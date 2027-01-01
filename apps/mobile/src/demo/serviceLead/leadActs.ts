import {
  type FireResult,
  type FireScope,
  type QueueMove,
  courseRelation,
  fireTargets,
  refusedInScope,
  steppedSuggestAt,
} from '@soirely/domain';

import {
  COURSES,
  type Course,
  type Guest,
  IFEOMA,
  MAIN,
  type Plate,
  STAFF,
  STARTERS,
} from './leadEvening.ts';
import { SUYA, type World, addMinutes, isFlagged, numberOf, roomOf } from './leadWorld.ts';

const HELD_MINUTES = 5;

export interface FireAsk {
  course: Course;
  scope: FireScope;
  ticked: readonly string[];
}

/** What a fire asks for, as the sheet's words name it. */
export const targetsOf = (world: World, { course, scope, ticked }: FireAsk): string[] =>
  fireTargets(roomOf(world), course, scope, ticked).map((table) => table.key);

function plateFor(world: World, guest: Guest, course: Course): Plate {
  if (course !== MAIN) return 'toServe';
  if (world.out != null && guest.dishes.includes(SUYA)) return 'choice';

  return guest.dishes.includes('plantain') ? 'kitchen' : 'toServe';
}

/** Fires the course at the tables it can still be fired at; a later course moves the room on to it. */
export function fire(
  world: World,
  ask: FireAsk,
  now: string,
  only?: readonly string[],
): { world: World; result: FireResult } {
  const room = roomOf(world);
  const { course, scope, ticked } = ask;
  const fired = (only ?? targetsOf(world, ask)).filter((key) =>
    targetsOf(world, ask).includes(key),
  );
  const moves = courseRelation(room, course) === 'later';
  const already = (
    scope.kind === 'choose'
      ? ticked
      : room.tables
          .filter((table) => scope.kind === 'all' || table.section?.id === scope.id)
          .map((table) => table.key)
  ).filter((key) => world.fired[key]?.[course] != null);

  return {
    world: {
      ...world,
      ...(moves ? { course, since: now, suggests: null, prompt: false } : {}),
      fired: {
        ...world.fired,
        ...Object.fromEntries(
          fired.map((key) => [key, { ...world.fired[key], [course]: now }] as const),
        ),
      },
      guests: world.guests.map((guest) =>
        fired.includes(guest.table) && guest.here
          ? { ...guest, plates: { ...guest.plates, [course]: plateFor(world, guest, course) } }
          : guest,
      ),
    },
    result: {
      fired,
      already,
      refused: refusedInScope(room, course, scope).map((table) => ({
        table: table.key,
        reason: 'nobody_seated',
      })),
      movedTo: moves ? course : null,
    },
  };
}

export function start(world: World, now: string): World {
  return {
    ...world,
    phase: 'on',
    startedAt: now,
    course: STARTERS,
    since: now,
    guests: world.guests.map((guest) => ({ ...guest, here: true })),
  };
}

export function moveOn(world: World, now: string): World {
  const next = world.course == null ? null : COURSES[numberOf(world.course)];

  return next == null
    ? world
    : { ...world, course: next.id, since: now, suggests: null, prompt: false };
}

export const end = (world: World, now: string): World => ({
  ...world,
  phase: 'ended',
  endedAt: now,
});

export const stepThreshold = (world: World, course: Course, by: 1 | -1): World => ({
  ...world,
  suggestAt: { ...world.suggestAt, [course]: steppedSuggestAt(world.suggestAt[course], by) },
});

/** Not yet, and Not now on the run of show's prompt, hold the suggestion back. */
export const holdBack = (world: World, now: string): World => ({
  ...world,
  prompt: false,
  suggests: world.suggests == null ? null : { heldUntil: addMinutes(now, HELD_MINUTES) },
});

export const pauseTray = (world: World, tray: string, now: string): World => ({
  ...world,
  trays: world.trays.map((one) =>
    one.id === tray && one.pausedAt == null ? { ...one, pausedAt: now, pausedBy: IFEOMA } : one,
  ),
});

export function giveTray(world: World, tray: string, to: string): World {
  const waiter = Object.values(STAFF)
    .flat()
    .find((one) => one.id === to);

  return waiter == null
    ? world
    : {
        ...world,
        trays: world.trays.map((one) =>
          one.id === tray ? { ...one, waiter, pausedAt: null, pausedBy: null } : one,
        ),
      };
}

function withPlaces(world: World, section: string, places: readonly string[], by: string): World {
  const was = world.queues[section];

  return {
    ...world,
    queues: { ...world.queues, [section]: { places, version: (was?.version ?? 0) + 1, by } },
  };
}

export function moveTable(world: World, section: string, key: string, move: QueueMove): World {
  const places = world.queues[section]?.places ?? [];
  const from = places.indexOf(key);
  const to = { forward: 0, up: from - 1, down: from + 1 }[move];
  if (from < 0 || to < 0 || to >= places.length || to === from) return world;
  const rest = places.filter((one) => one !== key);

  return withPlaces(world, section, [...rest.slice(0, to), key, ...rest.slice(to)], IFEOMA.name);
}

export const saveQueue = (
  world: World,
  section: string,
  places: readonly string[],
  by: string = IFEOMA.name,
): World => withPlaces(world, section, places, by);

const without = (dishes: readonly string[], dish: string | null) => [
  ...(dish == null ? [] : [dish]),
  ...dishes.filter((one) => one !== SUYA && one !== dish),
];

/** What a guest has in place of the dish that ran out, before anyone starts to dish it. */
export function chooseFor(
  world: World,
  guests: readonly string[],
  dish: string | null,
  now: string,
  bulk = false,
): World {
  return {
    ...world,
    guests: world.guests.map((guest) => {
      if (!guests.includes(guest.id)) return guest;
      const was =
        guest.instead?.with == null
          ? guest.dishes
          : guest.dishes.filter((one) => one !== guest.instead?.with);

      return {
        ...guest,
        dishes: without(was, dish),
        plates: { ...guest.plates, [MAIN]: dish == null ? 'kitchen' : 'toServe' },
        instead: { with: dish, at: now, by: IFEOMA.name, bulk },
      };
    }),
  };
}

const waiting = (guest: Guest) => guest.plates[MAIN] === 'choice' && guest.askedAt == null;
const flagged = (guest: Guest) => isFlagged(guest.flags);

/** A choice for everyone: it leaves out guests asked at their tables, and a dish leaves out guests with a flag. */
export function serveAll(world: World, dish: string | null, now: string): World {
  const covers = world.guests
    .filter((guest) => waiting(guest) && (dish == null || !flagged(guest)))
    .map((guest) => guest.id);
  const next = chooseFor(world, covers, dish, now, true);

  return {
    ...next,
    out: next.out == null ? null : { ...next.out, standing: { with: dish, ask: false, at: now } },
  };
}

export const ask = (world: World, guests: readonly string[], now: string): World => ({
  ...world,
  guests: world.guests.map((guest) =>
    guests.includes(guest.id) && waiting(guest) ? { ...guest, askedAt: now } : guest,
  ),
});

export function askEach(world: World, now: string): World {
  const next = ask(
    world,
    world.guests.map((guest) => guest.id),
    now,
  );

  return {
    ...next,
    out: next.out == null ? null : { ...next.out, standing: { with: null, ask: true, at: now } },
  };
}

/** The dish is back: whoever waited for a choice has it again, and what was chosen for others stays. */
export const markAvailable = (world: World): World => ({
  ...world,
  out: null,
  guests: world.guests.map((guest) =>
    guest.plates[MAIN] === 'choice'
      ? { ...guest, askedAt: null, plates: { ...guest.plates, [MAIN]: 'kitchen' } }
      : guest,
  ),
});
