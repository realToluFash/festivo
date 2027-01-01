import type { GuestRequestRead, RoomAlertRead } from '@soirely/domain';

import { ask } from './leadActs.ts';
import {
  CHIDI,
  DESSERT,
  type Guest,
  HALL,
  HOT,
  IFEOMA,
  MAIN,
  type Plate,
  SIXTH,
  STARTERS,
  WALE,
  at,
  tableKey,
} from './leadEvening.ts';
import { GRILL, type World, addMinutes } from './leadWorld.ts';

const HELD_UP = 12;

/** What the rest of the team does to the evening while the floor lead looks on. */
type Does = (world: World, now: string) => World;

const openOnes =
  (change: (one: GuestRequestRead, now: string) => GuestRequestRead): Does =>
  (world, now) => ({
    ...world,
    requests: world.requests.map((one) => (one.closed == null ? change(one, now) : one)),
  });

const takenBy = (who: NonNullable<GuestRequestRead['takenBy']>) =>
  openOnes((one, now) => ({ ...one, takenBy: who, takenAt: now, canTake: false }));

export const requestTaken = takenBy({ name: CHIDI.name, you: false });
export const requestYours = takenBy({ name: IFEOMA.name, you: true });
/** Whoever has it has had their name erased since. */
export const requestNameless = takenBy({ name: '', you: false });

export const requestDone = openOnes((one, now) => ({
  ...one,
  closed: { outcome: 'done', by: { name: CHIDI.name, you: false }, at: now, reason: null },
}));

const plates =
  (course: typeof MAIN | typeof STARTERS, tables: readonly number[], to: Plate) =>
  (world: World): World => ({
    ...world,
    guests: world.guests.map((guest) =>
      tables.some((number) => tableKey(number) === guest.table) && guest.plates[course] != null
        ? { ...guest, plates: { ...guest.plates, [course]: to } }
        : guest,
    ),
  });

export const nextTray: Does = (world) => ({
  ...world,
  guests: world.guests.map((guest) => {
    const plate = guest.plates[MAIN];
    if (guest.table === tableKey(9) && plate === 'dishing') return served(guest);
    if (guest.table === tableKey(11) && plate === 'toServe')
      return { ...guest, plates: { ...guest.plates, [MAIN]: 'dishing' } };

    return guest;
  }),
  trays: world.trays.map((tray) =>
    tray.waiter.id === CHIDI.id ? { ...tray, table: tableKey(11), stage: 'dishing' } : tray,
  ),
});

const served = (guest: Guest): Guest => ({
  ...guest,
  plates: { ...guest.plates, [MAIN]: 'served' },
});

export const mostServed: Does = (world) => ({
  ...plates(MAIN, [1, 2, 5, 9, 10], 'served')(plates(STARTERS, [7], 'served')(world)),
  trays: [],
  requests: [],
  suggests: { heldUntil: null },
});

export const prompted: Does = (world) => ({ ...world, suggests: null, prompt: true });

const AMAKA = {
  id: 'guest.5.1',
  name: 'Amaka Obi',
  flags: { allergens: ['fish'], allergenOther: null, diet: [], dietOther: null },
};

const sentBack = (now: string): RoomAlertRead => ({
  kind: 'allergy',
  id: 'allergy.5.1',
  table: tableKey(5),
  plate: 'plate.main.guest.5.1',
  guest: { ...AMAKA, seat: '1' },
  since: addMinutes(now, -1),
});

const leftBehind = (now: string): RoomAlertRead => ({
  kind: 'leftBehind',
  id: 'left.5.1',
  table: tableKey(5),
  guest: AMAKA,
  since: addMinutes(now, -2),
});

const plantainHeldUp = (now: string): RoomAlertRead => ({
  kind: 'heldUp',
  id: 'heldUp.plantain',
  item: { key: 'plantain', name: 'Fried plantain' },
  station: { id: HOT.id, name: HOT.name },
  minutes: HELD_UP,
  since: addMinutes(now, -4),
});

const nobodyOnGrill = (now: string): RoomAlertRead => ({
  kind: 'stationNobody',
  id: 'station.grill',
  station: { ...GRILL },
  since: addMinutes(now, -5),
});

const pausedFor =
  (waiter: string): Does =>
  (world, now) => ({
    ...world,
    trays: world.trays.map((tray) =>
      tray.waiter.id === waiter
        ? { ...tray, stage: 'dishing', pausedAt: addMinutes(now, -6), pausedBy: IFEOMA }
        : tray,
    ),
  });

export const walePaused = pausedFor(WALE.id);
export const chidiPaused = pausedFor(CHIDI.id);

export const nothingOut: Does = (world) => ({
  ...world,
  out: null,
  guests: world.guests.map((guest) =>
    guest.plates[MAIN] === 'choice'
      ? { ...guest, askedAt: null, plates: { ...guest.plates, [MAIN]: 'toServe' } }
      : guest,
  ),
});

export const allTroubles: Does = (world, now) => ({
  ...chidiPaused(hallLeft(kitchenTroubles(world, now), now), now),
  requests: [],
  others: [sentBack(now), leftBehind(now), plantainHeldUp(now), nobodyOnGrill(now)],
});

const FISH = { allergens: ['fish'], allergenOther: null, diet: [], dietOther: null };
const WAITS = [5, 11].flatMap((table) =>
  (table === 5 ? [1, 3, 4, 6, 8] : [1, 2, 3, 5, 6, 7, 8]).map((seat) => `guest.${table}.${seat}`),
);
const FLAGGED = ['guest.5.1', 'guest.5.3', 'guest.11.5', 'guest.11.7', 'guest.11.8'];
const ASKED = ['guest.11.5', SIXTH];

/** Twelve wait for a choice: five of them have a flag, and two were asked, one of those flagged. */
export const twelveWait: Does = (world, now) => {
  const all: World = {
    ...world,
    guests: world.guests.map((guest) =>
      WAITS.includes(guest.id)
        ? {
            ...guest,
            dishes: ['suya', 'plantain'],
            flags: FLAGGED.includes(guest.id) ? FISH : guest.flags,
            plates: { ...guest.plates, [MAIN]: 'choice' },
            askedAt: null,
          }
        : guest,
    ),
  };

  return ask(all, ASKED, now);
};

/** Nobody asked yet, and the one who has a flag to be chosen for by name. */
export const nobodyAsked: Does = (world) => ({
  ...world,
  guests: world.guests.map((guest) => ({ ...guest, askedAt: null })),
  out: world.out == null ? null : { ...world.out, standing: null },
});

const TERRACE = { id: 'terrace', name: 'Terrace' } as const;

/** A section with nobody on it and, so far, no table. */
export const terrace: Does = (world) => ({
  ...world,
  sections: [...world.sections, TERRACE],
  staff: { ...world.staff, [TERRACE.id]: [] },
  queues: { ...world.queues, [TERRACE.id]: { places: [], version: 1, by: IFEOMA.name } },
});

/** Nobody is on the Main hall: what its tray was to take is to serve again. */
export const hallLeft: Does = (world) => ({
  ...world,
  staff: { ...world.staff, [HALL.id]: [] },
  trays: world.trays.filter(({ waiter }) => waiter.id !== WALE.id),
  guests: world.guests.map((guest) =>
    guest.table === tableKey(2) && guest.plates[MAIN] === 'onItsWay'
      ? { ...guest, plates: { ...guest.plates, [MAIN]: 'toServe' } }
      : guest,
  ),
});

export const kitchenTroubles: Does = (world, now) => ({
  ...world,
  others: [...world.others, plantainHeldUp(now), nobodyOnGrill(now)],
  heldUpSince: addMinutes(now, -HELD_UP),
  plantainBy: addMinutes(now, 10),
  grill: true,
  out: null,
  guests: world.guests.map((guest) =>
    guest.plates[MAIN] === 'choice'
      ? { ...guest, askedAt: null, plates: { ...guest.plates, [MAIN]: 'kitchen' } }
      : guest,
  ),
});

/** Two plates to follow at Table 5, which goes first in its queue. */
export const platesOwed: Does = (world) => ({
  ...world,
  owed: { [tableKey(5)]: { count: 1, since: at('20:04') } },
  queues: {
    ...world.queues,
    [HALL.id]: {
      places: [5, 2, 7, 12, 1].map(tableKey),
      version: 2,
      by: IFEOMA.name,
    },
  },
});

/** Somebody else saves the section's queue while it is being built here. */
export const queueSaved =
  (section: string, places: readonly number[]): Does =>
  (world) => ({
    ...world,
    queues: {
      ...world.queues,
      [section]: {
        places: places.map(tableKey),
        version: (world.queues[section]?.version ?? 0) + 1,
        by: SADE_LEADS,
      },
    },
  });

const SADE_LEADS = 'Sade Bankole';

/** The room on dessert: every main course is served, and what ran out was chosen for. */
export const onDessert: Does = (world) => ({
  ...plates(
    MAIN,
    [1, 2, 5, 9, 10, 11],
    'served',
  )(plates(STARTERS, [7], 'served')(chosenFor(world))),
  trays: [],
  requests: [],
  course: DESSERT,
  since: at('21:02'),
});

const chosenFor = (world: World): World => ({
  ...world,
  guests: world.guests.map((guest) =>
    guest.plates[MAIN] === 'choice'
      ? { ...guest, instead: { with: 'jollof', at: at('20:20'), by: IFEOMA.name, bulk: false } }
      : guest,
  ),
});
