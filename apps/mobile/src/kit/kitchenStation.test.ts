import {
  ApiError,
  type ServicePlate,
  type ServiceRead,
  type ServiceTray,
  asServiceRead,
  keepServiceTap,
  keptServiceTap,
  memoryServiceTapStore,
  sendServiceTaps,
} from '@soirely/api-client';
import { readFileSync } from 'node:fs';
import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import { type ServiceFlags, formatTimeOfDay } from '@soirely/domain';

import en from '../i18n/locales/en.json';
import {
  NO_FLAGS,
  type StationMark,
  hereSince,
  notSentLine,
  openingStation,
  pickedKey,
  refusedAccess,
  rememberPick,
  runOutTaken,
  shownStationNames,
  shownStations,
  stationAsOf,
  stationTime,
  stationView,
  stationsMoved,
  stationsView,
  topOfHere,
  topicMessage,
  undoCloses,
  undoOpen,
  undoPlan,
  undoWords,
  withoutRefused,
} from './kitchenStation.ts';

const say = ((key: string, o?: Record<string, unknown>) =>
  key === 'service.floor.seatRange' ? `Seats ${o?.first} to ${o?.last}` : key) as never;

const PASS = 'pass';
const GRILL = 'grill';
const COLD = 'cold';
const at = (minutes: number) => new Date(Date.UTC(2027, 2, 6, 19, minutes)).toISOString();
const now = new Date(at(10));

const stations = { [PASS]: 'Pass', [GRILL]: 'Grill', [COLD]: 'Cold room' };
const station = (id: keyof typeof stations) => ({ id, name: stations[id] });

function plate(
  id: string,
  guest: string,
  course: string,
  keys: string[],
  extra: Partial<ServicePlate> = {},
): ServicePlate {
  return {
    id,
    guestId: guest,
    courseId: course,
    isOrder: true,
    stage: 'toServe',
    items: keys.map((key) => ({
      key,
      name: key === 'chef' ? null : key[0]!.toUpperCase() + key.slice(1),
      state: 'ready',
    })),
    variant: null,
    toFollow: [],
    trayId: null,
    owedReason: null,
    owedAt: null,
    ...extra,
  };
}

interface Guest {
  id: string;
  seat: string;
  order: ServicePlate | null;
  owed?: ServicePlate[];
  allergens?: string[];
  flags?: Partial<ServiceFlags>;
  held?: string[];
}

function read(
  course: { id: string; name: string },
  items: {
    key: string;
    at: keyof typeof stations;
    state?: 'ready' | 'preparing' | 'runOut';
    readyIn?: number | null;
    waiting?: number;
  }[],
  guests: Guest[],
  trays: ServiceTray[] = [],
): ServiceRead {
  return {
    course,
    items: items.map((one) => ({
      id: null,
      key: one.key,
      name: one.key[0]!.toUpperCase() + one.key.slice(1),
      station: station(one.at),
      state: one.state ?? 'ready',
      readyIn: one.readyIn ?? null,
      changedAt: one.state === 'preparing' ? at(0) : null,
      changedBy: null,
      preparingSince: one.state === 'preparing' ? at(0) : null,
      runOut:
        one.state === 'runOut'
          ? { at: at(6), by: 'u1', availableAt: null, availableBy: null }
          : null,
      standing: null,
      waiting: one.waiting ?? 0,
      runOuts: [],
      asks: [],
      asking: null,
    })),
    tables: [
      {
        key: 't4',
        kind: 'table',
        name: 'Table 4',
        seats: [],
        firedAt: at(0),
        plates: [],
        guests: guests.map((guest) => ({
          id: guest.id,
          seat: guest.seat,
          flags: { ...NO_FLAGS, allergens: guest.allergens ?? [], ...guest.flags },
          order:
            guest.order == null
              ? null
              : {
                  ...guest.order,
                  owed: guest.owed ?? [],
                  held: (guest.held ?? []).length > 0,
                  holding: guest.held ?? [],
                  waitingForChoice: [],
                  replacements: [],
                },
        })),
      },
    ],
    trays,
    phase: 'on',
  };
}

function tray(
  id: string,
  plates: string[],
  stops: {
    id: keyof typeof stations;
    marks: [string, string, ('on' | 'notOn' | null)?, number?][];
  }[],
  extra: Partial<ServiceTray> = {},
): ServiceTray {
  return {
    id,
    courseId: 'main',
    table: 't4',
    waiter: { id: 'w', name: 'Chidi Okafor' },
    plates,
    stops: stops.map((stop) => ({
      ...station(stop.id),
      marks: stop.marks.map(([plateId, item, mark, minute]) => ({
        plateId,
        item,
        mark: mark ?? null,
        at: mark == null ? null : at(minute ?? 0),
      })),
    })),
    steps: [{ step: 'start', at: at(1), by: 'w' }],
    done: false,
    ...extra,
  };
}

const MAIN = { id: 'main', name: 'Mains' };
const STARTER = { id: 'starter', name: 'Starter' };
const ITEMS = [
  { key: 'jollof', at: GRILL },
  { key: 'plantain', at: COLD },
  { key: 'chef', at: PASS },
] as const;

describe('stationView', () => {
  it('names a tray for a block of single seats by its seats', () => {
    const p = (id: string, guest: string) =>
      plate(id, guest, 'main', ['jollof', 'plantain'], { stage: 'dishing', trayId: 'x' });
    const walking = {
      ...tray(
        'b1',
        ['p1'],
        [
          { id: PASS, marks: [] },
          { id: COLD, marks: [['p1', 'plantain']] },
          { id: GRILL, marks: [['p1', 'jollof']] },
        ],
        { steps: [{ step: 'start', at: at(3), by: 'w' }] },
      ),
      table: 'block:none:1',
    };
    const main = read(MAIN, [...ITEMS], [{ id: 'a', seat: '1', order: p('p1', 'a') }], [walking]);
    const block = { ...main.tables[0]!, key: 'block:none:1', name: null, seats: ['1', '2', '10'] };
    const view = stationView(GRILL, [{ ...main, tables: [block] }], now, say, PASS);

    expect(view.heading.map((one) => one.table)).toEqual(['Seats 1 to 10']);
  });

  it('says nothing is fired before any course is', () => {
    expect(stationView(GRILL, [], now, say, PASS)).toEqual({
      fired: false,
      pass: false,
      latest: null,
      left: [],
      heading: [],
      here: [],
    });
  });

  it('lists only its own items on Left to dish, and the Pass the items no station dishes and Chef’s choice', () => {
    const main = read(
      MAIN,
      [...ITEMS],
      [{ id: 'a', seat: '1', order: plate('p1', 'a', 'main', ['jollof', 'plantain']) }],
    );

    expect(
      stationView(GRILL, [main], now, say, PASS).left.map((one) => [one.key, one.toDish]),
    ).toEqual([['jollof', 1]]);
    expect(stationView(PASS, [main], now, say, PASS).left.map((one) => one.key)).toEqual(['chef']);
  });

  it('counts plates not yet On here, owed plates among them, and keeps an earlier course’s item only while a plate needs it', () => {
    const onTray = plate('p1', 'a', 'main', ['jollof'], { stage: 'dishing', trayId: 't1' });
    const notOn = plate('p2', 'b', 'main', ['jollof'], { stage: 'dishing', trayId: 't1' });
    const served = plate('p3', 'c', 'main', ['jollof'], { stage: 'served' });
    const owed = plate('p4', 'c', 'main', ['jollof'], { isOrder: false, owedReason: 'bringAfter' });
    const t1 = tray(
      't1',
      ['p1', 'p2'],
      [
        { id: PASS, marks: [] },
        {
          id: GRILL,
          marks: [
            ['p1', 'jollof', 'on'],
            ['p2', 'jollof', 'notOn'],
          ],
        },
      ],
    );
    const main = read(
      MAIN,
      [...ITEMS],
      [
        { id: 'a', seat: '1', order: onTray },
        { id: 'b', seat: '2', order: notOn },
        { id: 'c', seat: '3', order: served, owed: [owed] },
      ],
      [t1],
    );
    const starterNeeded = read(
      STARTER,
      [{ key: 'puff', at: GRILL }],
      [{ id: 'a', seat: '1', order: plate('s1', 'a', 'starter', ['puff']) }],
    );
    const starterDone = read(
      STARTER,
      [{ key: 'puff', at: GRILL }],
      [{ id: 'a', seat: '1', order: plate('s1', 'a', 'starter', ['puff'], { stage: 'served' }) }],
    );

    expect(
      stationView(GRILL, [starterNeeded, main], now, say, PASS).left.map((one) => [
        one.course,
        one.key,
        one.toDish,
      ]),
    ).toEqual([
      [null, 'jollof', 2],
      ['Starter', 'puff', 1],
    ]);
    expect(
      stationView(GRILL, [starterDone, main], now, say, PASS).left.map((one) => one.key),
    ).toEqual(['jollof']);
  });

  it('counts the guests held on an item, and reads Held up by the shared rule', () => {
    const main = read(
      MAIN,
      [{ key: 'jollof', at: GRILL, state: 'preparing', readyIn: 5 }],
      [{ id: 'a', seat: '1', order: plate('p1', 'a', 'main', ['jollof']), held: ['jollof'] }],
    );
    const [line] = stationView(GRILL, [main], new Date(at(4)), say, PASS).left;

    expect([line?.waiting, line?.heldUp]).toEqual([1, null]);
    expect(stationView(GRILL, [main], new Date(at(5)), say, PASS).left[0]?.heldUp).toBe(5);

    const nobodyHeld = read(
      MAIN,
      [{ key: 'jollof', at: GRILL, state: 'preparing', readyIn: 5 }],
      [{ id: 'a', seat: '1', order: plate('p1', 'a', 'main', ['jollof']) }],
    );
    expect(stationView(GRILL, [nobodyHeld], new Date(at(9)), say, PASS).left[0]?.heldUp).toBeNull();
  });

  it('reads a run-out item by when it was marked and the plates waiting for a choice, never Held up (sc-59384)', () => {
    const main = read(
      MAIN,
      [
        { key: 'jollof', at: GRILL, state: 'runOut', waiting: 2 },
        { key: 'beef', at: GRILL },
      ],
      [{ id: 'a', seat: '1', order: plate('p1', 'a', 'main', ['jollof']), held: ['jollof'] }],
    );
    const [out, beef] = stationView(GRILL, [main], new Date(at(40)), say, PASS).left;

    expect([out?.runOut, out?.waitingForChoice, out?.heldUp, out?.toDish]).toEqual([
      { at: at(6) },
      2,
      null,
      1,
    ]);
    expect([beef?.runOut, beef?.waitingForChoice]).toEqual([null, 0]);
  });

  it('keeps an earlier course’s run-out item on Left to dish while a plate still needs it (sc-59384)', () => {
    const owed = plate('o1', 'a', 'starter', ['puff'], { isOrder: false, owedReason: 'toFollow' });
    const starter = read(
      STARTER,
      [{ key: 'puff', at: GRILL, state: 'runOut', waiting: 1 }],
      [{ id: 'a', seat: '1', order: null }],
    );
    starter.tables[0]!.plates.push(owed);
    starter.tables[0]!.guests[0]!.order = {
      ...plate('s1', 'a', 'starter', ['puff'], { stage: 'served' }),
      owed: [owed],
      held: false,
      holding: [],
      waitingForChoice: ['puff'],
      replacements: [],
    };
    const main = read(MAIN, [{ key: 'jollof', at: GRILL }], []);
    const left = stationView(GRILL, [starter, main], now, say, PASS).left;

    expect(left.map((one) => [one.course, one.key, one.runOut != null])).toEqual([
      [null, 'jollof', false],
      ['Starter', 'puff', true],
    ]);
  });

  it('lists started trays heading here oldest first, with each item’s count and the flagged plates', () => {
    const p = (id: string, guest: string) =>
      plate(id, guest, 'main', ['jollof', 'plantain'], { stage: 'dishing', trayId: 'x' });
    const older = tray(
      'older',
      ['p1', 'p2'],
      [
        { id: PASS, marks: [] },
        {
          id: COLD,
          marks: [
            ['p1', 'plantain'],
            ['p2', 'plantain'],
          ],
        },
        {
          id: GRILL,
          marks: [
            ['p1', 'jollof'],
            ['p2', 'jollof'],
          ],
        },
      ],
    );
    const newer = tray(
      'newer',
      ['p3'],
      [
        { id: PASS, marks: [] },
        { id: COLD, marks: [['p3', 'plantain']] },
        { id: GRILL, marks: [['p3', 'jollof']] },
      ],
      { steps: [{ step: 'start', at: at(3), by: 'w' }], waiter: { id: 'f', name: 'Funmi Bakare' } },
    );
    const main = read(
      MAIN,
      [...ITEMS],
      [
        { id: 'a', seat: '1', order: p('p1', 'a'), allergens: ['peanuts'] },
        { id: 'b', seat: '2', order: p('p2', 'b') },
        { id: 'c', seat: '3', order: p('p3', 'c') },
      ],
      [newer, older],
    );
    const view = stationView(GRILL, [main], now, say, PASS);

    expect(view.here).toEqual([]);
    expect(
      view.heading.map((one) => [
        one.id,
        one.waiter,
        one.needs.map((need) => [need.name, need.count]),
        one.flagged,
      ]),
    ).toEqual([
      ['older', 'Chidi Okafor', [['Jollof', 2]], 1],
      ['newer', 'Funmi Bakare', [['Jollof', 1]], 0],
    ]);
  });

  it('marks a paused tray Paused under Heading here, whoever paused it, and names a given tray’s new waiter (sc-34107)', () => {
    const p = (id: string, guest: string) =>
      plate(id, guest, 'main', ['jollof', 'plantain'], { stage: 'dishing', trayId: 'x' });
    const stops: Parameters<typeof tray>[2] = [
      { id: PASS, marks: [] },
      { id: COLD, marks: [['p1', 'plantain']] },
      { id: GRILL, marks: [['p1', 'jollof']] },
    ];
    const paused = tray('paused', ['p1'], stops, {
      paused: { at: at(2), by: { id: 'lead', name: 'Ada Lead' } },
    });
    const given = tray('given', ['p1'], stops, {
      waiter: { id: 'b', name: 'Bisi Lawal' },
      paused: null,
    });
    const view = (one: ReturnType<typeof tray>) =>
      stationView(
        GRILL,
        [read(MAIN, [...ITEMS], [{ id: 'a', seat: '1', order: p('p1', 'a') }], [one])],
        now,
        say,
        PASS,
      ).heading.map((row) => [row.waiter, row.paused]);

    expect(view(paused)).toEqual([['Chidi Okafor', true]]);
    expect(view(given)).toEqual([['Bisi Lawal', false]]);
  });

  it('moves a tray already here back under Heading here while it is paused, and Carry on faces it again (sc-34107)', () => {
    const p = (id: string, guest: string) =>
      plate(id, guest, 'main', ['jollof'], { stage: 'dishing', trayId: 'x' });
    const pause = { at: at(5), by: { id: 'lead', name: 'Ada Lead' } };
    const unmarkedPass: Parameters<typeof tray>[2] = [
      { id: PASS, marks: [] },
      {
        id: GRILL,
        marks: [
          ['p1', 'jollof'],
          ['p2', 'jollof'],
        ],
      },
    ];
    const markedHere: Parameters<typeof tray>[2] = [
      { id: PASS, marks: [] },
      {
        id: GRILL,
        marks: [
          ['p1', 'jollof', 'on', 4],
          ['p2', 'jollof'],
        ],
      },
    ];
    const view = (
      stops: Parameters<typeof tray>[2],
      paused: NonNullable<ServiceTray['paused']> | null,
      shown: string = GRILL,
    ) => {
      const { heading, here } = stationView(
        shown,
        [
          read(
            MAIN,
            [...ITEMS],
            [
              { id: 'a', seat: '1', order: p('p1', 'a') },
              { id: 'b', seat: '2', order: p('p2', 'b') },
            ],
            [tray('x', ['p1', 'p2'], stops, { paused })],
          ),
        ],
        now,
        say,
        PASS,
      );
      return {
        heading: heading.map((row) => [row.id, row.paused, row.needs.map((need) => need.count)]),
        here: here.map((one) => [one.tray.id, one.tray.hereSince]),
      };
    };

    expect(view(unmarkedPass, pause)).toEqual({ heading: [['x', true, [2]]], here: [] });
    expect(view(markedHere, pause)).toEqual({ heading: [['x', true, [1]]], here: [] });
    expect(view(unmarkedPass, null)).toEqual({ heading: [], here: [['x', at(1)]] });
    expect(view(markedHere, null)).toEqual({ heading: [], here: [['x', at(1)]] });
    expect(view(unmarkedPass, pause, PASS)).toEqual({ heading: [], here: [['x', at(1)]] });
  });

  it('has a tray here by its earlier stops, by a mark at this stop, and at the Pass as it starts', () => {
    const byEarlier = tray(
      't',
      ['p1'],
      [
        { id: PASS, marks: [['p1', 'chef', 'on', 2]] },
        { id: COLD, marks: [['p1', 'plantain', 'on', 4]] },
        { id: GRILL, marks: [['p1', 'jollof']] },
      ],
    );
    const byMarkHere = tray(
      't',
      ['p1'],
      [
        { id: PASS, marks: [['p1', 'chef']] },
        { id: COLD, marks: [['p1', 'plantain']] },
        {
          id: GRILL,
          marks: [
            ['p1', 'jollof', 'notOn', 6],
            ['p1', 'rice'],
          ],
        },
      ],
    );

    expect(hereSince(byEarlier, GRILL)).toBe(at(4));
    expect(hereSince(byMarkHere, GRILL)).toBe(at(6));
    expect(hereSince(byMarkHere, PASS)).toBe(at(1));
    expect(hereSince(byMarkHere, COLD)).toBeNull();
  });

  it('faces a tray from across the counter, an owed plate first on the tray last from the left, flags in place, the variant and the course', () => {
    const owed = plate('o1', 'c', 'starter', ['puff'], {
      isOrder: false,
      owedReason: 'toFollow',
      stage: 'dishing',
      trayId: 't',
    });
    const one = plate('p1', 'a', 'main', ['jollof'], {
      stage: 'dishing',
      trayId: 't',
      variant: 'Child’s portion',
    });
    const two = plate('p2', 'b', 'main', ['plantain'], { stage: 'dishing', trayId: 't' });
    const t = tray(
      't',
      ['o1', 'p1', 'p2'],
      [
        { id: PASS, marks: [] },
        {
          id: GRILL,
          marks: [
            ['o1', 'puff'],
            ['p1', 'jollof', 'on', 5],
          ],
        },
      ],
    );
    const main = read(
      MAIN,
      [
        { key: 'jollof', at: GRILL, state: 'preparing' },
        { key: 'plantain', at: COLD },
      ],
      [
        { id: 'a', seat: '1', order: one, allergens: ['peanuts'] },
        { id: 'b', seat: '2', order: two },
      ],
      [t],
    );
    const starter = read(
      STARTER,
      [{ key: 'puff', at: GRILL }],
      [{ id: 'c', seat: '3', order: null, owed: [] }],
    );
    starter.tables[0]!.plates.push(owed);
    const [here] = stationView(GRILL, [starter, main], now, say, PASS).here;

    expect(
      here?.faced.map((p) => [
        p.position,
        p.seat,
        p.variant,
        p.flagged,
        p.items.map((i) => [i.course, i.key, i.mark, i.preparing]),
      ]),
    ).toEqual([
      [1, '2', null, false, []],
      [2, '1', 'Child’s portion', true, [[null, 'jollof', 'on', true]]],
      [3, '3', null, false, [['Starter', 'puff', null, false]]],
    ]);
    expect(JSON.stringify(here)).not.toMatch(/name":"(?!Jollof|Puff|Plantain|Chidi)/);
  });

  it('reads Run out on a plate as you face it for an item run out (sc-59384)', () => {
    const one = plate('p1', 'a', 'main', ['jollof', 'beef'], { stage: 'dishing', trayId: 't' });
    const t = tray(
      't',
      ['p1'],
      [
        { id: PASS, marks: [] },
        {
          id: GRILL,
          marks: [
            ['p1', 'jollof'],
            ['p1', 'beef'],
          ],
        },
      ],
    );
    const main = read(
      MAIN,
      [
        { key: 'jollof', at: GRILL, state: 'runOut' },
        { key: 'beef', at: GRILL },
      ],
      [{ id: 'a', seat: '1', order: one }],
      [t],
    );
    const [here] = stationView(GRILL, [main], now, say, PASS).here;

    expect(here?.faced[0]?.items.map((i) => [i.key, i.runOut, i.preparing])).toEqual([
      ['jollof', true, false],
      ['beef', false, false],
    ]);
  });

  it('lets a tray go once every plate is marked here, once it is taken to the table, and once its last plate needing here is taken off', () => {
    const p1 = plate('p1', 'a', 'main', ['jollof'], { stage: 'dishing', trayId: 't' });
    const main = (t: ServiceTray) =>
      read(MAIN, [...ITEMS], [{ id: 'a', seat: '1', order: p1 }], [t]);
    const marked = tray(
      't',
      ['p1'],
      [
        { id: PASS, marks: [] },
        { id: GRILL, marks: [['p1', 'jollof', 'on', 3]] },
      ],
    );
    const taken = tray(
      't',
      ['p1'],
      [
        { id: PASS, marks: [] },
        { id: GRILL, marks: [['p1', 'jollof', null]] },
      ],
      {
        steps: [
          { step: 'start', at: at(1), by: 'w' },
          { step: 'takeToTable', at: at(4), by: 'w' },
        ],
      },
    );
    const takenOff = tray('t', [], [{ id: PASS, marks: [] }]);

    for (const t of [marked, taken, takenOff]) {
      const view = stationView(GRILL, [main(t)], now, say, PASS);
      expect([view.here, view.heading]).toEqual([[], []]);
    }
  });

  it('puts the tray that arrived first on top', () => {
    const p = (id: string) => plate(id, id, 'main', ['jollof'], { stage: 'dishing', trayId: id });
    const late = tray(
      'late',
      ['b'],
      [
        { id: PASS, marks: [['b', 'chef', null]] },
        {
          id: GRILL,
          marks: [
            ['b', 'jollof', 'notOn', 2],
            ['b', 'rice'],
          ],
        },
      ],
    );
    const early = tray(
      'early',
      ['c'],
      [
        { id: PASS, marks: [['c', 'chef', null]] },
        {
          id: GRILL,
          marks: [
            ['c', 'jollof', 'on', 1],
            ['c', 'rice'],
          ],
        },
      ],
    );
    const main = read(
      MAIN,
      [...ITEMS],
      [
        { id: 'b', seat: '2', order: p('b') },
        { id: 'c', seat: '3', order: p('c') },
      ],
      [late, early],
    );

    expect(stationView(GRILL, [main], now, say, PASS).here.map((one) => one.tray.id)).toEqual([
      'early',
      'late',
    ]);
  });
});

describe('openingStation', () => {
  const list = (yours: string | null) => ({
    event: 'Adaeze & Tunde’s wedding',
    you: 'Gbenga Salami',
    stations: [
      { id: PASS, name: 'Pass', people: [] },
      { id: GRILL, name: 'Grill', people: [] },
    ],
    yours,
    allYours: yours == null ? [] : [yours],
    fired: [],
  });

  it('opens on the roster’s station even after another was picked', () => {
    expect(openingStation(list(GRILL), PASS)).toBe(GRILL);
  });

  it('opens someone on no station on the one last picked, or the list', () => {
    expect(openingStation(list(null), GRILL)).toBe(GRILL);
    expect(openingStation(list(null), null)).toBeNull();
    expect(openingStation(list(null), 'gone')).toBeNull();
  });
});

describe('the stations the screen shows and its title names (sc-36034)', () => {
  const list = (allYours: string[]) => ({
    event: 'Adaeze & Tunde’s wedding',
    you: 'Gbenga Salami',
    stations: [
      { id: PASS, name: 'Pass', people: [] },
      { id: GRILL, name: 'Grill', people: [] },
      { id: COLD, name: 'Fryer', people: [] },
    ],
    yours: allYours[0] ?? null,
    allYours,
    fired: [],
  });

  it('are both of a disher’s two, whichever of them is open', () => {
    const two = list([GRILL, COLD]);

    expect(shownStations(two, GRILL).map((one) => one.id)).toEqual([GRILL, COLD]);
    expect(shownStationNames(two, GRILL, 'en')).toBe('Grill and Fryer');
    expect(shownStationNames(two, COLD, 'en')).toBe('Grill and Fryer');
    expect(shownStationNames(two, GRILL, 'es')).toBe('Grill y Fryer');
  });

  it('join in the copy’s English on a phone set to American', () => {
    const three = list([PASS, GRILL, COLD]);

    expect(shownStationNames(three, GRILL, 'en-US')).toBe('Pass, Grill and Fryer');
  });

  it('are the one picked when it is not theirs, and their own when they are on one', () => {
    expect(shownStationNames(list([GRILL, COLD]), PASS, 'en')).toBe('Pass');
    expect(shownStationNames(list([GRILL]), GRILL, 'en')).toBe('Grill');
    expect(shownStationNames(list([]), GRILL, 'en')).toBe('Grill');
  });

  it('leave the screen where it is while theirs are the same, whatever station was picked', () => {
    expect(stationsMoved([GRILL, COLD], list([GRILL, COLD]))).toBeNull();
    expect(stationsMoved([GRILL, COLD], list([COLD, GRILL]))).toBeNull();
    expect(stationsMoved([GRILL], list([]))).toBeNull();
  });

  it('move the screen when the lead adds, swaps or takes one', () => {
    expect(stationsMoved([GRILL], list([GRILL, COLD]))).toEqual({
      opens: GRILL,
      station: 'Fryer',
      asWellAs: 'Grill',
    });
    expect(stationsMoved([GRILL], list([COLD]))).toEqual({
      opens: COLD,
      station: 'Fryer',
      asWellAs: null,
    });
    expect(stationsMoved([GRILL, COLD], list([GRILL]))).toEqual({
      opens: GRILL,
      station: 'Grill',
      asWellAs: null,
    });
  });

  it('take the screen’s move from stationsMoved alone, never from the station on screen', () => {
    const view = readFileSync(
      new URL('../components/station/KitchenStationView.tsx', import.meta.url),
      'utf8',
    );
    const effect =
      /useEffect\(\(\) => \{(?:(?!useEffect\()[\s\S])*?yours\.current = list\.allYours;[\s\S]*?\n {2}\}, \[[^\]]*\]\);/u.exec(
        view,
      )?.[0] ?? '';

    expect(effect).toMatch(
      /const to = stationsMoved\(was, list\);\s+if \(to == null\) return;\s+setStation\(to\.opens\);/u,
    );
    expect(effect.match(/setStation\([^;]*\);/gu)).toEqual([
      'setStation(openingStation(list, picked));',
      'setStation(to.opens);',
    ]);
    expect(effect).not.toMatch(/(?<![.'])\bstation\b(?!:)/u);
    expect(effect).toContain('}, [loaded, picked, t]);');
  });

  it('name the title, its spoken label and the title Back shows', () => {
    const view = readFileSync(
      new URL('../components/station/KitchenStationView.tsx', import.meta.url),
      'utf8',
    );

    expect(view.match(/t\('station\.title(Said)?', \{ station: shownNames \}\)/g)).toHaveLength(3);
    expect(view).not.toMatch(/t\('station\.title(Said)?', \{ station: (?!shownNames )/);
  });
});

describe('undo after a mark (sc-4015)', () => {
  const marked = Date.parse(at(0));
  const mark: StationMark = {
    courseId: 'mains',
    key: 'jollof',
    was: 'ready',
    to: 'preparing',
    tapKey: 'tap-1',
    at: marked,
  };
  const after = (ms: number) => new Date(marked + ms);
  const course = (id: string | null): ServiceRead => ({
    ...read({ id: 'mains', name: 'Mains' }, [{ key: 'jollof', at: 'grill' }], []),
    items: [
      {
        id,
        key: 'jollof',
        name: 'Jollof rice',
        station: station(GRILL),
        state: 'preparing',
        readyIn: 10,
        changedAt: at(0),
        changedBy: 'Kemi',
        preparingSince: at(0),
        runOut: null,
        standing: null,
        waiting: 0,
        runOuts: [],
        asks: [],
        asking: null,
      },
    ],
  });
  const tap = (key: string) =>
    keptServiceTap(
      'e1',
      { kind: 'itemState', courseId: 'mains', item: 'jollof', state: 'preparing', readyIn: 10 },
      { item: 'ready' },
      key,
    );

  it('is offered until two minutes have passed, by the server’s clock', () => {
    expect(undoOpen(mark, after(119_000))).toBe(true);
    expect(undoOpen(mark, after(120_000))).toBe(false);
  });

  it('closes each mark’s window two minutes after it, so the clock redraws then and not on a tick', () => {
    expect(undoCloses([mark, { ...mark, key: 'chicken', at: marked + 30_000 }])).toEqual([
      marked + 120_000,
      marked + 150_000,
    ]);
    expect(undoCloses([])).toEqual([]);
  });

  it('is offered on an item’s first mark, which has no id yet', () => {
    expect(undoOpen(mark, after(1_000))).toBe(true);
    expect(undoPlan(mark, [], [course(null)])).toEqual({ kind: 'unknown' });
    expect(undoPlan(mark, [], [course('item-1')])).toEqual({
      kind: 'send',
      subject: 'item-1',
      expected: { item: 'preparing', of: { courseId: mark.courseId, item: mark.key } },
    });
  });

  it('expects the state the mark left, which the server refuses an undo without', () => {
    expect(undoPlan({ ...mark, was: 'preparing', to: 'ready' }, [], [course('item-1')])).toEqual({
      kind: 'send',
      subject: 'item-1',
      expected: { item: 'ready', of: { courseId: mark.courseId, item: mark.key } },
    });
  });

  it('says what the mark made, so a new time while Preparing reads Preparing', () => {
    expect(undoWords({ ...mark, was: 'preparing', to: 'preparing' })).toBe('station.undoPreparing');
    expect(undoWords({ ...mark, was: 'preparing', to: 'ready' })).toBe('station.undoReady');
    expect(undoWords(mark)).toBe('station.undoPreparing');
  });

  it('takes a mark that was never sent out of what is kept, rather than sending an undo', () => {
    expect(undoPlan(mark, [tap('tap-1')], [course(null)])).toEqual({
      kind: 'drop',
      tapKey: 'tap-1',
    });
    expect(undoPlan(mark, [tap('other')], [course('item-1')])).toEqual({
      kind: 'send',
      subject: 'item-1',
      expected: { item: 'preparing', of: { courseId: mark.courseId, item: mark.key } },
    });
  });

  it('is no longer offered on a mark refused as Not sent', () => {
    const marks = new Map([
      ['mains|jollof', mark],
      ['mains|plantain', { ...mark, key: 'plantain', tapKey: 'tap-2' }],
    ]);

    expect([...withoutRefused(marks, new Set(['tap-1'])).keys()]).toEqual(['mains|plantain']);
  });

  it('keeps a mark with no tap, which no refusal can name', () => {
    const marks = new Map([
      ['mains|jollof', { ...mark, tapKey: null }],
      ['mains|plantain', { ...mark, key: 'plantain', tapKey: 'tap-1' }],
    ]);

    expect([...withoutRefused(marks, new Set(['tap-1'])).keys()]).toEqual(['mains|jollof']);
  });
});

describe('a mark kept offline, and its Not sent line (sc-4015)', () => {
  async function english() {
    const i18n = createInstance();
    await i18n.init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });

    return i18n.t;
  }

  const jollof = (): ServiceRead => ({
    ...read({ id: 'mains', name: 'Mains' }, [{ key: 'jollof', at: 'grill' }], []),
    items: [
      {
        id: 'item-1',
        key: 'jollof',
        name: 'Jollof rice',
        station: station(GRILL),
        state: 'preparing',
        readyIn: 10,
        changedAt: at(0),
        changedBy: 'Kemi',
        preparingSince: at(0),
        runOut: null,
        standing: null,
        waiting: 0,
        runOuts: [],
        asks: [],
        asking: null,
      },
    ],
  });
  const ready = keptServiceTap(
    'e1',
    { kind: 'itemState', courseId: 'mains', item: 'jollof', state: 'ready', readyIn: null },
    { item: 'ready' },
    'tap-1',
  );

  it('stays kept while there is no connection, and is sent when there is one', async () => {
    const store = memoryServiceTapStore();
    await keepServiceTap(store, ready);

    const offline = await sendServiceTaps(store, async () => {
      throw new TypeError('Network request failed');
    });
    expect(offline.left.map((one) => one.key)).toEqual(['tap-1']);
    expect(offline.refused).toEqual([]);

    const online = await sendServiceTaps(store, async () => ({}));
    expect(online.left).toEqual([]);
    expect(online.refetch).toBe(true);
  });

  it('says who got there first when another disher marked the item while it was kept', async () => {
    const store = memoryServiceTapStore();
    await keepServiceTap(store, ready);
    const sent = await sendServiceTaps(store, async () => {
      throw new ApiError({
        type: 'https://soirely.com/errors/service_changed',
        title: 'Service changed',
        status: 409,
        changed: [{ item: 'jollof', state: 'preparing', by: 'Kemi' }],
      } as ConstructorParameters<typeof ApiError>[0]);
    });
    const t = await english();

    expect(sent.left).toEqual([]);
    expect(
      sent.refused.flatMap((one) => one.lines).map((line) => notSentLine(t, line, [jollof()])),
    ).toEqual(['Jollof rice is now Preparing, marked by Kemi.']);
  });

  it('names a plate Floor sent by its seat, or its table, never by the table’s key (sc-106642)', async () => {
    const t = await english();
    const plates = read(
      { id: 'mains', name: 'Mains' },
      [{ key: 'jollof', at: 'grill' }],
      [{ id: 'g1', seat: '3', order: null }],
    );
    const off = (guestId: string) =>
      ({ kind: 'offTray', plateId: 'p1', guestId, table: 't4', by: 'Ada' }) as const;

    expect(notSentLine(t, off('g1'), [plates])).toBe('Ada took Seat 3 off this tray.');
    expect(notSentLine(t, off('g9'), [plates])).toBe('Ada took Table 4 off this tray.');
    expect(notSentLine(t, { ...off('g9'), table: 't9' }, [plates])).toBe(
      'Ada took  off this tray.',
    );
  });
});

describe('the station’s times (sc-4015)', () => {
  it('are 24-hour, whatever the device’s own setting', () => {
    expect(stationTime(new Date(2027, 2, 6, 19, 42), 'en-US')).toBe('19:42');
  });

  it('keep the unpadded hour before ten that the strip has always shown', () => {
    expect(stationTime(new Date(2027, 2, 6, 9, 5), 'es')).toBe('9:05');
  });
});

describe('the Kitchen station row’s as of (sc-97945)', () => {
  const read = new Date('2027-03-06T08:05:00Z');

  it('is 24-hour, whatever the device’s own setting', () => {
    expect(stationAsOf(new Date(2027, 2, 6, 19, 42), 'en-US')).toBe('19:42');
  });

  it('reads the device’s zone, not the event’s, for the same last read', () => {
    const ahead = stationAsOf(read, 'en', 'Africa/Lagos');
    const behind = stationAsOf(read, 'en', 'America/New_York');

    expect(ahead).toBe(formatTimeOfDay(read, 'en', 'Africa/Lagos'));
    expect(behind).toBe(formatTimeOfDay(read, 'en', 'America/New_York'));
    expect([ahead, behind]).toEqual(['09:05', '03:05']);
  });

  it('is the Offline band’s form, zero-padded before ten in every locale', () => {
    for (const locale of ['en', 'es', 'fr', 'pt', 'pt-BR']) {
      expect(stationAsOf(read, locale, 'Africa/Lagos')).toBe(
        formatTimeOfDay(read, locale, 'Africa/Lagos'),
      );
      expect(stationAsOf(read, locale, 'Africa/Lagos')).toBe('09:05');
    }
  });
});

describe('picking a station from the list (sc-4015)', () => {
  it('keeps the pick on this device for the event, and writes nothing else', async () => {
    const writes: [string, string][] = [];
    await rememberPick(
      { getItem: async () => null, setItem: async (key, value) => void writes.push([key, value]) },
      'a1',
      'e1',
      GRILL,
    );

    expect(writes).toEqual([[pickedKey('a1', 'e1'), GRILL]]);
  });

  it('changes no roster: the screen calls the API only to read, to send service taps and to run an item out', () => {
    const source = readFileSync(
      new URL('../components/station/KitchenStationView.tsx', import.meta.url),
      'utf8',
    );
    const calls = [
      ...new Set([...source.matchAll(/\bapi\.(\w+)\(/gu)].map((one) => one[1])),
    ].sort();

    expect(calls).toEqual([
      'kitchenStations',
      'runOutItem',
      'sendServiceTap',
      'serviceRead',
      'serviceSubscription',
    ]);
  });
});

describe('the view’s wiring QA failed (sc-4015)', () => {
  const view = () =>
    readFileSync(new URL('../components/station/KitchenStationView.tsx', import.meta.url), 'utf8');
  const refused = (status: number, worksAt?: 'floor' | 'pass') =>
    new ApiError({ type: 'about:blank', title: 'No', status, ...(worksAt ? { worksAt } : {}) });

  it('reads who marked an item run out first, and when, from a 409 item_run_out only (sc-59384)', () => {
    const taken = new ApiError({
      type: 'https://soirely.com/errors/item_run_out',
      title: 'That item has already been marked run out.',
      status: 409,
      runOut: { at: at(6), by: { id: 'u1', name: 'Tayo Bamidele' } },
    } as never);
    const other = new ApiError({
      type: 'https://soirely.com/errors/item_not_run_out',
      title: 'x',
      status: 409,
    });

    expect(runOutTaken(taken)).toEqual({ name: 'Tayo Bamidele', at: at(6) });
    expect(runOutTaken(other)).toBeNull();
    expect(runOutTaken(new Error('offline'))).toBeNull();
  });

  it('sends a floor worker refused here to the floor card, and anyone else to no access', () => {
    expect(refusedAccess(refused(403, 'floor'))).toBe('floor');
    expect(refusedAccess(refused(403, 'pass'))).toBe('none');
    expect(refusedAccess(refused(403))).toBe('none');
    expect(refusedAccess(refused(500, 'floor'))).toBeNull();
    expect(refusedAccess(new Error('offline'))).toBeNull();
    expect(view()).toMatch(/refusedAccess\(error\)/u);
  });

  it('re-reads when the stations change: a stations message is data, not a heartbeat or a phase', () => {
    expect(topicMessage(JSON.stringify({ type: 'stations' }))).toEqual({ kind: 'data' });
    expect(topicMessage(JSON.stringify({ type: 'heartbeat' }))).toEqual({ kind: 'heartbeat' });
    expect(topicMessage(JSON.stringify({ type: 'phase', phase: 'wrapped' }))).toEqual({
      kind: 'phase',
      phase: 'wrapped',
    });
    expect(topicMessage('not json')).toEqual({ kind: 'data' });
    expect(view()).toMatch(/topicMessage\(data\)/u);
  });

  it('tells the freshness line how many marks are kept on the device', () => {
    expect(view()).toMatch(/\.waiting\(kept\.length\)/u);
  });
});

describe('the row’s as of reads the device’s time (sc-97945)', () => {
  const row = readFileSync(new URL('../components/StationWayIn.tsx', import.meta.url), 'utf8');

  it('passes no zone to stationAsOf and no longer imports formatEventClock', () => {
    expect(row).toMatch(/asOf: \(at\) => stationAsOf\(at, dateLocale\(\)\)/u);
    expect(row).not.toMatch(/formatEventClock/u);
  });
});

describe('a block of single seats (sc-100403)', () => {
  const ten = Array.from({ length: 10 }, (_, i) => String(i + 1));

  it.each([
    [ten, 'Seats 1 to 10'],
    [['11'], 'Seat 11'],
    [['By the door', 'Window'], 'By the door to Window'],
  ])('parses %j, and names its tray and arrival line', async (seats, name) => {
    const i18n = createInstance();
    await i18n.init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });
    const base = read(
      MAIN,
      [...ITEMS],
      [{ id: 'a', seat: seats[0]!, order: plate('p1', 'a', 'main', ['jollof']) }],
      [tray('t', ['p1'], [{ id: GRILL, marks: [['p1', 'jollof']] }], { table: 'block:none:1' })],
    );
    const block = { ...base.tables[0]!, key: 'block:none:1', kind: 'block', name: null, seats };
    const parsed = asServiceRead(JSON.parse(JSON.stringify({ ...base, tables: [block] })));
    const view = stationView(GRILL, [parsed!], now, i18n.t, PASS);
    const [here] = view.here;

    expect(view.fired).toBe(true);

    expect(here?.tray.table).toBe(name);
    expect(i18n.t('station.arrived', { table: here!.tray.table, count: 1 })).toContain(name);
    expect(here?.faced[0]?.seat).toBe(seats[0]);
  });
});

describe('the Pass sees every tray (sc-4012)', () => {
  const FLAGGED = { allergens: ['peanuts'] };
  type Listed = { key: string; at: keyof typeof stations };
  const items: Listed[] = [{ key: 'jollof', at: GRILL }];
  const onTray = (id: string, guest: string, keys: string[]) =>
    plate(id, guest, 'main', keys, { stage: 'dishing', trayId: 'x' });
  const view = (
    station: string,
    trays: ServiceTray[],
    guests?: Guest[],
    itemList: Listed[] = items,
  ) =>
    stationView(
      station,
      [
        read(
          MAIN,
          itemList,
          guests ?? [
            { id: 'a', seat: '1', order: onTray('p1', 'a', ['jollof']), ...FLAGGED },
            { id: 'b', seat: '2', order: onTray('p2', 'b', ['jollof']) },
          ],
          trays,
        ),
      ],
      now,
      say,
      PASS,
    );
  const noPassItem = (...marks: ['on' | 'notOn' | null, ...unknown[]][]) =>
    tray(
      'x',
      ['p1', 'p2'],
      [
        { id: PASS, marks: [] },
        {
          id: GRILL,
          marks: [
            ['p1', 'jollof', marks[0]?.[0] ?? null, 3],
            ['p2', 'jollof', marks[1]?.[0] ?? null, 3],
          ],
        },
      ],
    );

  it('lists a tray with no Pass item as it starts, with every plate', () => {
    const at4 = view(PASS, [noPassItem()]);

    expect(at4.here).toHaveLength(1);
    expect(at4.here[0]!.faced.map((one) => [one.seat, one.items])).toEqual([
      ['2', []],
      ['1', []],
    ]);
    expect(at4.here[0]!.tray.hereSince).toBe(at(1));
  });

  it('lets that tray leave at a mark at a later stop, at Take to the table, and when every plate is off', () => {
    expect(view(PASS, [noPassItem(['on'])]).here).toHaveLength(0);
    expect(
      view(PASS, [
        {
          ...noPassItem(),
          steps: [
            { step: 'start', at: at(1), by: 'w' },
            { step: 'takeToTable', at: at(4), by: 'w' },
          ],
        },
      ]).here,
    ).toHaveLength(0);
    expect(view(PASS, [{ ...noPassItem(), plates: [] }]).here).toHaveLength(0);
  });

  it('keeps a paused tray as you face it, marked Paused after the trays not paused, and back in its place by start time on Carry on (sc-34107)', () => {
    const pause = { at: at(5), by: { id: 'lead', name: 'Ada Lead' } };
    const started = (id: string, minute: number, paused = false) => ({
      ...noPassItem(),
      id,
      steps: [{ step: 'start' as const, at: at(minute), by: 'w' }],
      paused: paused ? pause : null,
    });
    const shown = (...trays: ServiceTray[]) => {
      const { heading, here } = view(PASS, trays);

      expect(heading).toEqual([]);
      return {
        here: here.map((one) => [one.tray.id, one.tray.paused]),
        top: topOfHere(here),
      };
    };

    expect(shown(started('c', 3, true), started('a', 1, true), started('b', 2))).toEqual({
      here: [
        ['b', false],
        ['a', true],
        ['c', true],
      ],
      top: { framed: true, arrivedFirst: false },
    });
    expect(shown(started('c', 3, true), started('a', 1), started('b', 2))).toEqual({
      here: [
        ['a', false],
        ['b', false],
        ['c', true],
      ],
      top: { framed: true, arrivedFirst: true },
    });
    expect(shown(started('b', 2, true), started('a', 1, true)).top).toEqual({
      framed: false,
      arrivedFirst: false,
    });
    expect(shown(started('a', 1)).top).toEqual({ framed: false, arrivedFirst: false });
  });

  it('keeps the Pass’s paused tray after the trays not paused for a disher on the Pass and another station (sc-34107)', () => {
    const p = (id: string, guest: string, trayId: string) =>
      plate(id, guest, 'main', ['jollof'], { stage: 'dishing', trayId });
    const trayOf = (id: string, plateId: string, minute: number, paused: boolean) =>
      tray(
        id,
        [plateId],
        [
          { id: PASS, marks: [] },
          { id: GRILL, marks: [[plateId, 'jollof']] },
        ],
        {
          steps: [{ step: 'start', at: at(minute), by: 'w' }],
          paused: paused ? { at: at(5), by: { id: 'w', name: 'Chidi Okafor' } } : null,
        },
      );
    const both = stationsView(
      [station(PASS), station(GRILL)],
      [
        read(
          MAIN,
          items,
          [
            { id: 'a', seat: '1', order: p('p1', 'a', 'old') },
            { id: 'b', seat: '2', order: p('p2', 'b', 'new') },
          ],
          [trayOf('old', 'p1', 1, true), trayOf('new', 'p2', 2, false)],
        ),
      ],
      now,
      say,
      PASS,
    );

    expect(both.here.map((one) => [one.tray.id, one.tray.station])).toEqual([
      ['new', 'Pass'],
      ['new', 'Grill'],
      ['old', 'Pass'],
    ]);
    expect(both.heading.map((one) => [one.id, one.station])).toEqual([['old', 'Grill']]);
  });

  const owing = (marks: ('on' | 'notOn' | null)[], later: 'on' | null = null) =>
    tray(
      'x',
      ['p1', 'p2'],
      [
        {
          id: PASS,
          marks: [
            ['p1', 'chef', marks[0] ?? null, 3],
            ['p2', 'chef', marks[1] ?? null, 3],
          ],
        },
        { id: GRILL, marks: [['p1', 'jollof', later, 3]] },
      ],
    );
  const chef: Listed[] = [...items, { key: 'chef', at: PASS }];
  const chefGuests: Guest[] = [
    { id: 'a', seat: '1', order: onTray('p1', 'a', ['jollof', 'chef']), ...FLAGGED },
    { id: 'b', seat: '2', order: onTray('p2', 'b', ['chef']) },
  ];

  it('leaves a tray with a Pass item once each is On or Not on, and keeps it after a later mark while one is unmarked', () => {
    expect(view(PASS, [owing(['on', 'notOn'])], chefGuests, chef).here).toHaveLength(0);
    expect(view(PASS, [owing(['on', null])], chefGuests, chef).here).toHaveLength(1);
    expect(view(PASS, [owing([null, null], 'on')], chefGuests, chef).here).toHaveLength(1);
  });

  it('leaves at a later stop’s mark once the last plate with a Pass item is taken off', () => {
    const emptied = (later: 'on' | null) => ({
      ...owing([null, null], later),
      plates: ['p1'],
      stops: owing([null, null], later).stops.map((stop) => ({
        ...stop,
        marks: stop.marks.filter((one) => one.plateId === 'p1' && one.item !== 'chef'),
      })),
    });

    expect(view(PASS, [emptied(null)], chefGuests, chef).here).toHaveLength(1);
    expect(view(PASS, [emptied('on')], chefGuests, chef).here).toHaveLength(0);
  });

  it('marks each flagged plate at the Pass and no plate at another station', () => {
    const atPass = view(PASS, [noPassItem()]);
    const seats = Object.fromEntries(atPass.here[0]!.faced.map((one) => [one.seat, one.markThis]));

    expect(seats).toEqual({ '1': true, '2': false });
    expect(
      view(GRILL, [noPassItem()]).here.flatMap((one) => one.faced.map((plate) => plate.markThis)),
    ).toEqual([false, false]);
  });

  it('has no Heading here at the Pass and keeps it at another station', () => {
    const walking = tray(
      'x',
      ['p1', 'p2'],
      [
        { id: PASS, marks: [] },
        { id: COLD, marks: [['p1', 'plantain']] },
        { id: GRILL, marks: [['p1', 'jollof']] },
      ],
    );
    const cold: Listed[] = [...items, { key: 'plantain', at: COLD }];
    const at = (station: string) =>
      view(
        station,
        [walking],
        [{ id: 'a', seat: '1', order: onTray('p1', 'a', ['jollof', 'plantain']) }],
        cold,
      );

    expect(at(PASS).pass).toBe(true);
    expect(at(PASS).heading).toEqual([]);
    expect(at(GRILL).pass).toBe(false);
    expect(at(GRILL).heading.map((one) => one.id)).toEqual(['x']);
  });

  it('marks a plate flagged by an allergen, a diet or an Other note, and not an unflagged one', () => {
    const marked = (flags?: Partial<ServiceFlags>) =>
      view(
        PASS,
        [noPassItem()],
        [
          { id: 'a', seat: '1', order: onTray('p1', 'a', ['jollof']), ...(flags ? { flags } : {}) },
          { id: 'b', seat: '2', order: onTray('p2', 'b', ['jollof']) },
        ],
      ).here[0]!.faced.map((one) => [one.seat, one.markThis]);

    expect(marked({ allergens: ['peanuts'] })).toEqual([
      ['2', false],
      ['1', true],
    ]);
    expect(marked({ diet: ['vegan'] })).toEqual([
      ['2', false],
      ['1', true],
    ]);
    expect(marked({ allergenOther: 'kiwi' })).toEqual([
      ['2', false],
      ['1', true],
    ]);
    expect(marked({ dietOther: 'no pork' })).toEqual([
      ['2', false],
      ['1', true],
    ]);
    expect(marked()).toEqual([
      ['2', false],
      ['1', false],
    ]);
  });

  it('knows the Pass from the station list, before any tray starts and before any course is fired', () => {
    const noTray = view(PASS, []);
    const noCourse = stationView(PASS, [], now, say, PASS);

    expect(noTray.pass).toBe(true);
    expect(noTray.heading).toEqual([]);
    expect(noCourse.pass).toBe(true);
    expect(noCourse.heading).toEqual([]);
    expect(view(GRILL, []).pass).toBe(false);
  });

  it('carries no guest name', () => {
    const faced = view(PASS, [noPassItem()]).here[0]!.faced;

    expect(Object.keys(faced[0]!).sort()).toEqual(
      ['flagged', 'flags', 'items', 'markThis', 'plateId', 'position', 'seat', 'variant'].sort(),
    );
  });
});

describe('a tray’s plates on its ticket (sc-4018)', () => {
  const MENU = [
    { key: 'jollof', at: GRILL },
    { key: 'plantain', at: COLD },
    { key: 'chef', at: PASS },
  ] as const;
  const onTray = (id: string, guest: string, course: string, keys: string[], extra = {}) =>
    plate(id, guest, course, keys, { stage: 'dishing', trayId: 'x', ...extra });

  it('keeps the tray’s order, every item on the plate in the menu’s order, an earlier course named', () => {
    const owed = onTray('o1', 'c', 'starter', ['soup'], { isOrder: false, owedReason: 'toFollow' });
    const starter = read(
      STARTER,
      [{ key: 'soup', at: COLD }],
      [{ id: 'b', seat: '2', order: null, owed: [owed] }],
    );
    starter.tables[0]!.plates.push(owed);
    const main = read(
      MAIN,
      [...MENU],
      [
        {
          id: 'a',
          seat: '1',
          order: onTray('p1', 'a', 'main', ['chef', 'plantain', 'jollof'], {
            variant: 'Child’s portion',
          }),
          allergens: ['peanuts'],
        },
        {
          id: 'b',
          seat: '2',
          order: onTray('p2', 'b', 'main', ['jollof', 'plantain'], {
            variant: 'Jollof',
            toFollow: ['plantain'],
          }),
        },
      ],
      [tray('x', ['o1', 'p1', 'p2'], [{ id: PASS, marks: [] }])],
    );
    const here = stationView(PASS, [starter, main], now, say, PASS).here[0]!;

    expect(here.plates.map((one) => one.plateId)).toEqual(['o1', 'p1', 'p2']);
    expect(here.faced.map((one) => one.plateId)).toEqual(['p2', 'p1', 'o1']);
    expect(here.plates[0]!.items).toEqual([{ key: 'soup', name: 'Soup', course: 'Starter' }]);
    expect(here.plates[1]!.items.map((one) => one.name)).toEqual(['Jollof', 'Plantain', null]);
    expect(here.plates[1]!.variant).toBe('Child’s portion');
    expect(here.plates[1]!.flags.allergens).toEqual(['peanuts']);
    expect(here.plates[2]!.items.map((one) => one.key)).toEqual(['jollof']);
    expect(here.plates[2]!.variant).toBeNull();
  });
});

describe('stationsView (sc-36034)', () => {
  it('shows a disher on two stations the trays of both, each naming its station', () => {
    const p = plate('p1', 'a', 'main', ['jollof', 'plantain'], { stage: 'dishing', trayId: 'b1' });
    const walking = tray(
      'b1',
      ['p1'],
      [
        { id: PASS, marks: [] },
        { id: COLD, marks: [['p1', 'plantain']] },
        { id: GRILL, marks: [['p1', 'jollof']] },
      ],
    );
    const fired = [read(MAIN, [...ITEMS], [{ id: 'a', seat: '1', order: p }], [walking])];
    const grill = stationView(GRILL, fired, now, say, PASS);
    const cold = stationView(COLD, fired, now, say, PASS);
    const both = stationsView([station(GRILL), station(COLD)], fired, now, say, PASS);

    expect(both.heading.length).toBe(grill.heading.length + cold.heading.length);
    expect(both.here.length).toBe(grill.here.length + cold.here.length);
    expect(
      [...both.heading, ...both.here.map((one) => one.tray)].map((one) => one.station).sort(),
    ).toEqual(
      [
        ...grill.heading.map(() => 'Grill'),
        ...grill.here.map(() => 'Grill'),
        ...cold.heading.map(() => 'Cold room'),
        ...cold.here.map(() => 'Cold room'),
      ].sort(),
    );
    expect(both.left).toEqual([...grill.left, ...cold.left]);
  });
});
