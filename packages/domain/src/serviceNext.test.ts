import { describe, expect, it } from 'vitest';
import {
  type FloorRead,
  type ServiceCourseRead,
  type ServiceGuestRead,
  type ServiceOrderRead,
  type ServicePlateRead,
  type ServiceTableRead,
  type ServiceTrayRead,
  floorTables,
  withKeptTaps,
} from './serviceFloor.ts';
import {
  canBringAfter,
  nextRequests,
  nextView,
  openWork,
  seatAsks,
  unsettled,
} from './serviceNext.ts';
import type { SectionQueueRead } from './serviceQueue.ts';
import type { GuestRequestRead } from './serviceRequests.ts';
import type { PlateStage } from './serviceStages.ts';

const NO_FLAGS = { allergens: [], allergenOther: null, diet: [], dietOther: null };
const FISH = { ...NO_FLAGS, allergens: ['fish'] };
const ME = 'u-bisi';

function plate(
  id: string,
  stage: PlateStage,
  extra: Partial<ServicePlateRead> = {},
): ServicePlateRead {
  return {
    id,
    guestId: 'g',
    courseId: 'main',
    isOrder: true,
    stage,
    items: [
      { key: 'rice', name: 'Jollof rice', state: 'ready' },
      { key: 'chicken', name: 'Chicken', state: 'ready' },
    ],
    trayId: null,
    owedReason: null,
    sentBack: [],
    ...extra,
  };
}

function order(
  id: string,
  stage: PlateStage,
  extra: Partial<ServiceOrderRead> = {},
): ServiceOrderRead {
  return { ...plate(id, stage), held: false, holding: [], choice: null, owed: [], ...extra };
}

function guest(
  id: string,
  seat: number,
  at: ServiceOrderRead | null,
  extra: Partial<ServiceGuestRead> = {},
): ServiceGuestRead {
  return { id, seat, name: `Guest ${id}`, flags: NO_FLAGS, order: at, noOrder: null, ...extra };
}

function table(
  name: string,
  guests: ServiceGuestRead[],
  extra: Partial<ServiceTableRead> = {},
): ServiceTableRead {
  return {
    key: name,
    kind: 'table',
    name,
    seats: [],
    section: { id: 'B', name: 'Section B' },
    people: [{ id: 's1', name: 'Bisi Lawal', you: true }],
    firedAt: '2027-03-06T19:00:00Z',
    guests,
    plates: guests.flatMap((g) =>
      g.order != null && g.order.stage === 'toServe' && !g.order.held && g.order.trayId == null
        ? [g.order]
        : [],
    ),
    ...extra,
  };
}

function course(tables: ServiceTableRead[], trays: ServiceTrayRead[] = []): ServiceCourseRead {
  return {
    course: { id: 'main', name: 'Main' },
    items: [
      {
        key: 'rice',
        name: 'Jollof rice',
        state: 'ready',
        readyIn: null,
        station: { id: 'jollof', name: 'Rice' },
      },
      {
        key: 'chicken',
        name: 'Chicken',
        state: 'preparing',
        readyIn: 6,
        station: { id: 'grill', name: 'Grill' },
      },
    ],
    tables,
    trays,
  };
}

function floor(courses: ServiceCourseRead[], extra: Partial<FloorRead> = {}): FloorRead {
  return {
    event: 'Wedding',
    courses,
    yours: [{ id: 'B', name: 'Section B' }],
    floorLead: 'Tomi Bello',
    manage: false,
    you: ME,
    leadsFloor: false,
    platesPerTrip: 3,
    ...extra,
  };
}

function request(
  id: string,
  tableKey: string,
  extra: Partial<GuestRequestRead> = {},
): GuestRequestRead {
  return {
    id,
    table: tableKey,
    seat: null,
    kind: 'table',
    words: 'Still water',
    openedAt: '2027-03-06T19:10:00+00:00',
    takenBy: null,
    takenAt: null,
    closed: null,
    canTake: true,
    canDone: false,
    canDecline: true,
    ...extra,
  };
}

describe('the next tray', () => {
  it('takes table order with Table 2 before Table 10, seats in order, up to plates per trip', () => {
    const ten = table('Table 10', [guest('a', 1, order('a1', 'toServe'))]);
    const two = table(
      'Table 2',
      [1, 2, 3, 4].map((n) => guest(`b${n}`, n, order(`b${n}p`, 'toServe'))),
    );
    const view = nextView(floor([course([ten, two])], { platesPerTrip: 3 }), 'en');

    expect(view.offer?.table.key).toBe('Table 2');
    expect(view.offer?.plates.map((one) => one.plate.id)).toEqual(['b1p', 'b2p', 'b3p']);
    expect(
      nextView(floor([course([ten, two])], { platesPerTrip: 1 }), 'en').offer?.plates,
    ).toHaveLength(1);
    expect(
      nextView(floor([course([ten, two])], { platesPerTrip: 8 }), 'en').offer?.plates,
    ).toHaveLength(4);
  });

  it('goes first to the table with the oldest owed plate', () => {
    const owed = plate('owed', 'toServe', {
      isOrder: false,
      owedReason: 'bringAfter',
      owedAt: '2027-03-06T19:09:00Z',
    });
    const two = table('Table 2', [guest('b', 1, order('b1', 'toServe'))]);
    const ten = table('Table 10', [guest('a', 1, order('a1', 'served', { owed: [owed] }))], {
      plates: [owed],
    });

    expect(nextView(floor([course([two, ten])]), 'en').offer?.table.key).toBe('Table 10');
  });

  it('offers nothing while a tray is in hand, and nothing at another section', () => {
    const tray: ServiceTrayRead = {
      id: 't',
      courseId: 'main',
      table: 'Table 2',
      waiter: { id: ME, name: 'Bisi' },
      plates: ['b1'],
      done: false,
      stops: [],
    };
    const two = table('Table 2', [
      guest('b', 1, order('b1', 'dishing', { trayId: 't' })),
      guest('c', 2, order('c1', 'toServe')),
    ]);
    expect(nextView(floor([course([two], [tray])]), 'en').offer).toBeNull();

    const theirs = table('Table 3', [guest('d', 1, order('d1', 'toServe'))], {
      section: { id: 'C', name: 'Section C' },
    });
    expect(nextView(floor([course([theirs])]), 'en').offer).toBeNull();
  });
});

describe('Next follows the section queue (sc-36033)', () => {
  const queue = (
    section: string,
    places: string[],
    changed: SectionQueueRead['changed'] = null,
  ) => ({
    section: { id: section, name: `Section ${section}` },
    places,
    version: changed == null ? 0 : 1,
    changed,
  });
  const at = (name: string, section = 'B', served = false) =>
    table(name, [guest(`${name}-g`, 1, order(`${name}-p`, served ? 'served' : 'toServe'))], {
      section: { id: section, name: `Section ${section}` },
    });

  it('offers the first table in the queue with a guest to serve, passing over one with nobody', () => {
    const read = floor([course([at('Table 2'), at('Table 4', 'B', true), at('Table 10')])], {
      queues: [queue('B', ['Table 4', 'Table 10', 'Table 2'])],
    });

    expect(nextView(read, 'en').offer?.table.key).toBe('Table 10');
  });

  it('sends owed plates first, oldest first, across both sections of a waiter on As well', () => {
    const owed = (id: string, owedAt: string) =>
      plate(id, 'toServe', { isOrder: false, owedReason: 'bringAfter', owedAt });
    const late = table('Table 9', [guest('x', 1, order('x1', 'served'))], {
      section: { id: 'C', name: 'Section C' },
      plates: [owed('o1', '2027-03-06T19:05:00Z')],
    });
    const later = table('Table 3', [guest('y', 1, order('y1', 'served'))], {
      plates: [owed('o2', '2027-03-06T19:09:00Z')],
    });
    const read = floor([course([at('Table 2'), later, late])], {
      yours: [
        { id: 'B', name: 'Section B' },
        { id: 'C', name: 'Section C', asWell: true },
      ],
      queues: [queue('B', ['Table 2', 'Table 3']), queue('C', ['Table 9'])],
    });

    expect(nextView(read, 'en').offer?.table.key).toBe('Table 9');
  });

  it('takes the table placed highest across both queues, and on a tie the waiter’s own section', () => {
    const tables = [at('Table 2'), at('Table 5'), at('Table 7', 'C'), at('Table 8', 'C')];
    const yours = [
      { id: 'C', name: 'Section C', asWell: true },
      { id: 'B', name: 'Section B' },
    ];
    const tie = floor([course(tables)], {
      yours,
      queues: [queue('B', ['Table 2', 'Table 5']), queue('C', ['Table 7', 'Table 8'])],
    });
    expect(nextView(tie, 'en').offer?.table.key).toBe('Table 2');

    const higher = floor([course([at('Table 2', 'B', true), ...tables.slice(1)])], {
      yours,
      queues: [queue('B', ['Table 2', 'Table 5']), queue('C', ['Table 7', 'Table 8'])],
    });
    expect(nextView(higher, 'en').offer?.table.key).toBe('Table 7');
  });

  it('offers a second waiter on the section the guest the first waiter’s tray left, then the next table', () => {
    const theirs: ServiceTrayRead = {
      id: 't-tomi',
      courseId: 'main',
      table: 'Table 2',
      waiter: { id: 'u-tomi', name: 'Tomi' },
      plates: ['b1'],
      done: false,
      stops: [],
    };
    const two = (other: ServiceOrderRead) =>
      table('Table 2', [
        guest('b', 1, order('b1', 'dishing', { trayId: 't-tomi' })),
        guest('c', 2, other),
      ]);
    const queues = [queue('B', ['Table 2', 'Table 10'])];

    const shared = nextView(
      floor([course([two(order('c1', 'toServe')), at('Table 10')], [theirs])], { queues }),
      'en',
    );
    expect(shared.offer?.table.key).toBe('Table 2');
    expect(shared.offer?.plates.map((one) => one.plate.id)).toEqual(['c1']);

    const emptied = nextView(
      floor([course([two(order('c1', 'served')), at('Table 10')], [theirs])], { queues }),
      'en',
    );
    expect(emptied.offer?.table.key).toBe('Table 10');
  });

  it('leaves the tray in hand as it is when the queue puts another table first', () => {
    const mine: ServiceTrayRead = {
      id: 't-mine',
      courseId: 'main',
      table: 'Table 10',
      waiter: { id: ME, name: 'Bisi' },
      plates: ['Table 10-p'],
      done: false,
      stops: [],
    };
    const ten = table('Table 10', [
      guest('Table 10-g', 1, order('Table 10-p', 'dishing', { trayId: 't-mine' })),
    ]);
    const read = (places: string[]) =>
      floor([course([at('Table 2'), ten], [mine])], { queues: [queue('B', places)] });

    expect(nextView(read(['Table 10', 'Table 2']), 'en').tray?.tray.id).toBe('t-mine');
    const moved = nextView(read(['Table 2', 'Table 10']), 'en');
    expect(moved.tray?.tray.id).toBe('t-mine');
    expect(moved.offer).toBeNull();
  });

  it('keeps table order for a section with no queue', () => {
    expect(nextView(floor([course([at('Table 10'), at('Table 2')])]), 'en').offer?.table.key).toBe(
      'Table 2',
    );
  });
});

describe('a tray a lead gave (sc-34107)', () => {
  const by = { at: '2027-03-06T19:20:00Z', by: { id: 'lead', name: 'Tomi Bello' } };
  const own: ServiceTrayRead = {
    id: 'own',
    courseId: 'main',
    table: 'Table 2',
    waiter: { id: ME, name: 'Bisi' },
    plates: ['b1'],
    done: false,
    stops: [],
  };
  const gave: ServiceTrayRead = { ...own, id: 'gave', table: 'Table 9', plates: ['g1'], given: by };
  const two = table('Table 2', [guest('b', 1, order('b1', 'dishing', { trayId: 'own' }))]);
  const nine = table('Table 9', [guest('g', 1, order('g1', 'checked', { trayId: 'gave' }))]);

  it('comes after the tray already in hand, ahead of any offer', () => {
    const view = nextView(floor([course([two, nine], [gave, own])]), 'en');

    expect([view.tray?.tray.id, view.given?.tray.id, view.offer]).toEqual(['own', 'gave', null]);
  });

  it('is the tray in hand when there is no other', () => {
    const view = nextView(floor([course([two, nine], [gave])]), 'en');

    expect([view.tray?.tray.id, view.tray?.tray.given?.by?.name, view.given]).toEqual([
      'gave',
      'Tomi Bello',
      null,
    ]);
  });
});

describe('the tray in hand', () => {
  const stops = [
    { id: 'pass', name: 'Pass', cooks: ['Ronke Alade'], marks: [] },
    {
      id: 'jollof',
      name: 'Rice',
      cooks: [],
      marks: [
        { plateId: 'b1', item: 'rice', mark: 'on' as const },
        { plateId: 'c1', item: 'rice', mark: null },
      ],
    },
    {
      id: 'grill',
      name: 'Grill',
      cooks: ['Tayo Bamidele'],
      marks: [
        { plateId: 'b1', item: 'chicken', mark: 'notOn' as const },
        { plateId: 'c1', item: 'chicken', mark: null },
      ],
    },
  ];
  const tray: ServiceTrayRead = {
    id: 't',
    courseId: 'main',
    table: 'Table 2',
    waiter: { id: ME, name: 'Bisi' },
    plates: ['c1', 'b1'],
    done: false,
    stops,
    paused: null,
  };
  const read = floor([
    course(
      [
        table('Table 2', [
          guest('b', 1, order('b1', 'dishing', { trayId: 't' })),
          guest('c', 2, order('c1', 'dishing', { trayId: 't' }), { flags: FISH }),
        ]),
      ],
      [tray],
    ),
  ]);

  it('lists its stops in route order with each plate by seat, and what is still to settle', () => {
    const inHand = nextView(read, 'en').tray;

    expect(inHand?.stops.map((stop) => stop.name)).toEqual(['Pass', 'Rice', 'Grill']);
    expect(inHand?.plates.map((one) => one.plate.id)).toEqual(['b1', 'c1']);
    expect(inHand?.stage).toBe('route');
    expect(inHand == null ? [] : unsettled(inHand)).toEqual([
      { plateId: 'c1', item: 'rice' },
      { plateId: 'b1', item: 'chicken' },
      { plateId: 'c1', item: 'chicken' },
    ]);
    expect(inHand != null && canBringAfter(inHand, 'b1', 'chicken')).toBe(true);
    expect(inHand != null && canBringAfter(inHand, 'c1', 'chicken')).toBe(false);
  });

  it('shows kept steps as made: a mark, the check, a pause, and plates per trip', () => {
    const kept = (kind: string, path: string, body: object) => ({
      key: kind + path,
      kind,
      path,
      body,
      tappedAt: '2027-03-06T19:20:00Z',
    });
    const marked = withKeptTaps(read, [
      kept('mark', '/trays/t/marks', { plateId: 'c1', item: 'rice', mark: 'on' }),
    ]);
    expect(nextView(marked, 'en').tray?.stops[1]?.rows[1]?.items[0]?.mark).toBe('on');

    const checked = withKeptTaps(read, [kept('check', '/trays/t/check', {})]);
    expect(nextView(checked, 'en').tray?.stage).toBe('checked');

    const paused = withKeptTaps(read, [kept('pauseTray', '/trays/t/pause', {})]);
    expect(nextView(paused, 'en').tray?.tray.paused?.at).toBe('2027-03-06T19:20:00Z');

    const perTrip = withKeptTaps(read, [
      kept('platesPerTrip', `/waiters/${ME}/plates-per-trip`, { plates: 5 }),
    ]);
    expect(nextView(perTrip, 'en').platesPerTrip).toBe(5);
  });

  it('All served kept leaves the flagged guest to be ticked by name', () => {
    const away = withKeptTaps(read, [
      { key: '1', kind: 'takeToTable', path: '/trays/t/take-to-table', body: {}, tappedAt: '' },
      { key: '2', kind: 'allServed', path: '/trays/t/all-served', body: {}, tappedAt: '' },
    ]);

    expect(nextView(away, 'en').tray?.plates.map((one) => one.plate.stage)).toEqual([
      'served',
      'onItsWay',
    ]);
  });
});

describe('requests on Next', () => {
  const two = table('Table 2', []);
  const nobody = table('Table 7', [], { section: { id: 'D', name: 'Section D' }, people: [] });
  const theirs = table('Table 9', [], { section: { id: 'C', name: 'Section C' } });

  it('lists the untaken at your section and the ones you took anywhere, oldest first, never a moment', () => {
    const read = floor([course([two, nobody, theirs])], {
      requests: [
        request('mine', 'Table 9', {
          takenBy: { name: 'Bisi', you: true },
          openedAt: '2027-03-06T19:05:00+00:00',
        }),
        request('untaken', 'Table 2'),
        request('taken', 'Table 2', { takenBy: { name: 'Kemi', you: false } }),
        request('closed', 'Table 2', {
          closed: { outcome: 'done', by: null, at: '', reason: null },
        }),
        request('moment', 'Table 2', { kind: 'moment' }),
        request('elsewhere', 'Table 9'),
        request('leads', 'Table 7'),
      ],
    });

    expect(nextRequests(read).map((one) => one.id)).toEqual(['mine', 'untaken']);
    expect(nextRequests({ ...read, leadsFloor: true }).map((one) => one.id)).toEqual([
      'mine',
      'untaken',
      'leads',
    ]);
    expect(nextRequests({ ...read, manage: true }).map((one) => one.id)).toEqual([
      'mine',
      'untaken',
    ]);
  });
});

describe('waiting on the kitchen', () => {
  it('lists held guests at your tables, oldest held first, with the time the station gave', () => {
    const held = (id: string, at: string) =>
      order(id, 'toServe', {
        held: true,
        holding: ['chicken'],
        steps: [{ stage: 'toServe', at, by: null }],
      });
    const two = table('Table 2', [
      guest('b', 1, held('b1', '2027-03-06T19:12:00Z')),
      guest('c', 2, held('c1', '2027-03-06T19:05:00Z')),
    ]);
    const waiting = nextView(floor([course([two])]), 'en').waiting;

    expect(waiting.map((one) => one.order.id)).toEqual(['c1', 'b1']);
    expect(waiting[0]?.items).toEqual(['Chicken']);
    expect(waiting[0]?.readyIn).toBe(6);
    expect(waiting[0]?.anyReady).toBe(true);
  });
});

describe('an item run out, on Next (sc-59384)', () => {
  const RICE = { key: 'rice', name: 'Jollof rice', state: 'ready' as const };
  const CHICKEN = { key: 'chicken', name: 'Chicken', state: 'runOut' as const };
  const BEEF = { key: 'beef', name: 'Beef', state: 'ready' as const };
  const ranOut = (
    tables: ServiceTableRead[],
    trays: ServiceTrayRead[] = [],
  ): ServiceCourseRead => ({
    ...course(tables, trays),
    items: [
      { ...RICE, readyIn: null, station: { id: 'jollof', name: 'Rice' } },
      { ...CHICKEN, readyIn: null, station: { id: 'grill', name: 'Grill' } },
      { ...BEEF, readyIn: null, station: { id: 'grill', name: 'Grill' } },
    ],
  });
  const dishing = [{ stage: 'dishing' as const, at: '2027-03-06T19:20:00Z', by: ME }];

  it('holds a guest waiting for a choice with the item named and no time', () => {
    const waits = order('w1', 'toServe', {
      items: [RICE, CHICKEN],
      held: true,
      holding: ['chicken'],
      waitingForChoice: ['chicken'],
    });
    const held = nextView(floor([ranOut([table('Table 2', [guest('w', 1, waits)])])]), 'en')
      .waiting[0];

    expect(held?.runOut).toEqual(['Chicken']);
    expect(held?.readyIn).toBeNull();
  });

  it('reads Run out at the stop, and a replacement as instead of the item, with its line', () => {
    const tray: ServiceTrayRead = {
      id: 't',
      courseId: 'main',
      table: 'Table 2',
      waiter: { id: ME, name: 'Bisi' },
      plates: ['a1', 'b1', 'c1'],
      done: false,
      paused: null,
      stops: [
        {
          id: 'grill',
          name: 'Grill',
          cooks: [],
          marks: [
            { plateId: 'a1', item: 'chicken', mark: null },
            { plateId: 'b1', item: 'beef', mark: null },
          ],
        },
      ],
    };
    const replaced = (at: string) => ({
      item: 'chicken',
      with: 'beef',
      withName: 'Beef',
      at,
      by: 'u-lead',
    });
    const read = floor([
      ranOut(
        [
          table('Table 2', [
            guest(
              'a',
              1,
              order('a1', 'dishing', { trayId: 't', items: [RICE, CHICKEN], steps: dishing }),
            ),
            guest(
              'b',
              4,
              order('b1', 'dishing', {
                trayId: 't',
                items: [RICE, BEEF],
                steps: dishing,
                replacements: [replaced('2027-03-06T19:22:00Z')],
              }),
            ),
            guest(
              'c',
              5,
              order('c1', 'dishing', {
                trayId: 't',
                items: [RICE, BEEF],
                steps: dishing,
                replacements: [replaced('2027-03-06T19:10:00Z')],
              }),
            ),
          ]),
        ],
        [tray],
      ),
    ]);
    const view = nextView(read, 'en');
    const rows = view.tray?.stops[0]?.rows ?? [];

    expect(rows[0]?.items[0]).toMatchObject({ key: 'chicken', runOut: true, instead: null });
    expect(rows[1]?.items[0]).toMatchObject({ key: 'beef', runOut: false, instead: 'Chicken' });
    expect(view.landed).toEqual([{ plateId: 'b1', seat: 4, item: 'Chicken', with: 'Beef' }]);
  });

  it('offers Bring after on the item run out while another at a later stop may still go', () => {
    type Mark = 'on' | 'notOn' | 'bringAfter' | null;
    const offered = (rice: Mark, item: 'chicken' | 'beef' = 'chicken', toFollow: string[] = []) => {
      const tray: ServiceTrayRead = {
        id: 't',
        courseId: 'main',
        table: 'Table 2',
        waiter: { id: ME, name: 'Bisi' },
        plates: ['a1'],
        done: false,
        paused: null,
        stops: [
          {
            id: 'grill',
            name: 'Grill',
            cooks: [],
            marks: [{ plateId: 'a1', item, mark: 'notOn' }],
          },
          {
            id: 'kitchen',
            name: 'Kitchen',
            cooks: [],
            marks: toFollow.includes('rice') ? [] : [{ plateId: 'a1', item: 'rice', mark: rice }],
          },
        ],
      };
      const items = [item === 'chicken' ? CHICKEN : BEEF, RICE];
      const plate = order('a1', 'dishing', { trayId: 't', items, toFollow, steps: dishing });
      const read = floor([ranOut([table('Table 2', [guest('a', 1, plate)])], [tray])]);
      const inHand = nextView(read, 'en').tray;

      return inHand != null && canBringAfter(inHand, 'a1', item);
    };

    expect(offered(null)).toBe(true);
    expect(offered('on')).toBe(true);
    expect(offered('notOn')).toBe(false);
    expect(offered('bringAfter')).toBe(false);
    expect(offered(null, 'chicken', ['rice'])).toBe(false);
    expect(offered(null, 'beef')).toBe(false);
  });
});

describe('asked at the table, on Next (sc-59426)', () => {
  const RICE = { key: 'rice', name: 'Jollof rice', state: 'ready' as const };
  const CHICKEN = { key: 'chicken', name: 'Chicken', state: 'runOut' as const };
  const FISHY = { key: 'fish', name: 'Grilled fish', state: 'runOut' as const };
  const ask = (guestId: string, at: string, ended: 'answered' | null = null) => ({
    guestId,
    at,
    by: 'u-lead',
    endedAt: ended == null ? null : at,
    ended,
    has: ['rice', 'chicken'],
    refused: {},
    emptied: false,
  });
  const waits = (id: string, items: string[]) =>
    order(id, 'toServe', {
      items: [RICE, CHICKEN, FISHY],
      held: true,
      holding: items,
      waitingForChoice: items,
    });
  const asked = (
    tables: ServiceTableRead[],
    asks: { chicken?: ReturnType<typeof ask>[]; fish?: ReturnType<typeof ask>[] },
  ): ServiceCourseRead => ({
    ...course(tables),
    items: [
      { ...RICE, readyIn: null },
      { ...CHICKEN, readyIn: null, asks: asks.chicken ?? [] },
      { ...FISHY, readyIn: null, asks: asks.fish ?? [] },
    ],
  });

  it('is one ask per table and item, its guests still to answer in seat order, aged from the earliest', () => {
    const two = table('Table 2', [
      guest('b', 2, waits('b1', ['chicken', 'fish'])),
      guest('a', 1, waits('a1', ['chicken'])),
      guest('c', 3, waits('c1', [])),
    ]);
    const read = floor([
      asked([two], {
        chicken: [
          ask('b', '2027-03-06T19:12:00Z'),
          ask('a', '2027-03-06T19:14:00Z'),
          ask('c', '2027-03-06T19:01:00Z', 'answered'),
        ],
        fish: [ask('b', '2027-03-06T19:20:00Z')],
      }),
    ]);
    const asks = nextView(read, 'en').asks;

    expect(asks.map((one) => [one.table.key, one.item.key, one.since])).toEqual([
      ['Table 2', 'chicken', '2027-03-06T19:12:00Z'],
      ['Table 2', 'fish', '2027-03-06T19:20:00Z'],
    ]);
    expect(asks[0]?.guests.map((one) => one.guest.id)).toEqual(['b', 'a']);
  });

  it('is listed with the requests by age, and never as a request', () => {
    const two = table('Table 2', [guest('a', 1, waits('a1', ['chicken']))]);
    const view = nextView(
      floor([asked([two], { chicken: [ask('a', '2027-03-06T19:12:00Z')] })], {
        requests: [
          request('older', 'Table 2', { openedAt: '2027-03-06T19:05:00Z' }),
          request('newer', 'Table 2', { openedAt: '2027-03-06T19:30:00Z' }),
        ],
      }),
      'en',
    );

    expect(
      openWork(view.requests, view.asks).map((one) =>
        one.kind === 'ask' ? 'ask' : one.request.id,
      ),
    ).toEqual(['older', 'ask', 'newer']);
    expect(view.requests.map((one) => one.id)).toEqual(['older', 'newer']);
  });

  it('goes to the people on the section, or the floor lead when nobody is on it', () => {
    const theirs = table('Table 9', [guest('a', 1, waits('a1', ['chicken']))], {
      section: { id: 'C', name: 'Section C' },
    });
    const nobody = table('Table 7', [guest('d', 1, waits('d1', ['chicken']))], {
      section: { id: 'D', name: 'Section D' },
      people: [],
    });
    const read = floor([
      asked([theirs, nobody], {
        chicken: [ask('a', '2027-03-06T19:12:00Z'), ask('d', '2027-03-06T19:13:00Z')],
      }),
    ]);

    expect(nextView(read, 'en').asks).toEqual([]);
    expect(nextView({ ...read, leadsFloor: true }, 'en').asks.map((one) => one.table.key)).toEqual([
      'Table 7',
    ]);
  });

  it('reads an asked guest as asked among the held, and leaves once nobody in it is asked', () => {
    const two = table('Table 2', [guest('a', 1, waits('a1', ['chicken', 'fish']))]);
    const view = nextView(
      floor([asked([two], { chicken: [ask('a', '2027-03-06T19:12:00Z')] })]),
      'en',
    );

    expect(view.waiting[0]?.runOut).toEqual(['Chicken', 'Grilled fish']);
    expect(view.waiting[0]?.asked).toEqual([true, false]);

    const answered = table('Table 2', [guest('a', 1, waits('a1', []))]);
    expect(
      nextView(floor([asked([answered], { chicken: [ask('a', '2027-03-06T19:12:00Z')] })]), 'en')
        .asks,
    ).toEqual([]);
  });

  it('says an item is available again to each person an ask on it was on', () => {
    const two = table('Table 2', [guest('a', 1, order('a1', 'toServe'))]);
    const ended = {
      ...ask('a', '2027-03-06T19:12:00Z'),
      ended: 'available' as const,
      endedAt: '2027-03-06T19:20:00Z',
    };
    const read = floor([
      {
        ...course([two]),
        items: [{ ...CHICKEN, state: 'ready' as const, readyIn: null, asks: [ended] }],
      },
    ]);

    expect(nextView(read, 'en').available).toEqual([
      { courseId: 'main', key: 'chicken', name: 'Chicken' },
    ]);
    expect(nextView({ ...read, yours: [] }, 'en').available).toEqual([]);
  });

  describe('at the seat on Floor', () => {
    const at = (read: FloorRead, guestId = 'a') => {
      const [shown] = floorTables(read);
      if (shown == null) throw new Error('no table');

      return seatAsks(read, shown, guestId).map((one) => ({
        course: one.course.course.id,
        item: one.item.key,
        answer: one.answer,
      }));
    };
    const answered = (byGuest = true) => [
      {
        item: 'chicken',
        with: 'beef',
        withName: 'Beef',
        at: '2027-03-06T19:15:00Z',
        by: ME,
        byGuest,
        plates: ['owed'],
      },
    ];
    const owed = (extra: Partial<ServicePlateRead> = {}) =>
      plate('owed', 'toServe', { isOrder: false, owedReason: 'toFollow', ...extra });
    const served = (extra: Partial<ServiceOrderRead>) => order('a1', 'served', extra);
    const main = (seated: ServiceOrderRead, ended: 'answered' | null) =>
      asked([table('Table 2', [guest('a', 1, seated)])], {
        chicken: [ask('a', '2027-03-06T19:12:00Z', ended)],
      });
    const dessert = () => {
      const next = course([table('Table 2', [guest('a', 1, order('d1', 'toServe'))])]);

      return { ...next, course: { id: 'dessert', name: 'Dessert' } };
    };

    it('changes an answer on an owed plate at To serve, though the order is served', () => {
      const read = floor([main(served({ owed: [owed()], replacements: answered() }), 'answered')]);

      expect(at(read)).toEqual([
        { course: 'main', item: 'chicken', answer: { with: 'beef', changeable: true } },
      ]);
    });

    it.each([
      ['Dishing', { stage: 'dishing' as const }],
      ['on a tray', { trayId: 't' }],
    ])('doesn’t change it once the owed plate is %s, whatever the order’s stage', (_, extra) => {
      const seated = order('a1', 'toServe', { owed: [owed(extra)], replacements: answered() });

      expect(at(floor([main(seated, 'answered')]))).toMatchObject([
        { answer: { changeable: false } },
      ]);
    });

    it('doesn’t change one whose plate is gone, and lists none the lead then chose', () => {
      expect(at(floor([main(served({ replacements: answered() }), 'answered')]))).toMatchObject([
        { answer: { changeable: false } },
      ]);
      expect(
        at(floor([main(served({ owed: [owed()], replacements: answered(false) }), 'answered')])),
      ).toEqual([]);
    });

    it('keeps an answer but doesn’t change it once the item is available again', () => {
      const seated = order('a1', 'toServe', { owed: [owed()], replacements: answered() });
      const back = main(seated, 'answered');
      const items = back.items.map((one) =>
        one.key === 'chicken' ? { ...one, state: 'ready' as const } : one,
      );

      expect(at(floor([back]))).toMatchObject([{ answer: { with: 'beef', changeable: true } }]);
      expect(at(floor([{ ...back, items }]))).toEqual([
        { course: 'main', item: 'chicken', answer: { with: 'beef', changeable: false } },
      ]);
    });

    it.each([
      ['on the same plate', ['owed']],
      ['on the plate Bring after moved it to', ['after']],
      ['as without, which took the plate away', []],
    ])('lists no answer once what they chose ran out and was replaced %s', (_, plates) => {
      const later = {
        item: 'beef',
        with: plates.length === 0 ? null : 'fish',
        withName: plates.length === 0 ? null : 'Grilled fish',
        at: '2027-03-06T19:25:00Z',
        by: ME,
        byGuest: false,
        plates,
      };
      const left = plates.map((id) => ({ ...owed(), id }));
      const read = (at: string) =>
        main(served({ owed: left, replacements: [...answered(), { ...later, at }] }), 'answered');
      const back = (one: ReturnType<typeof main>) => ({
        ...one,
        items: one.items.map((item) =>
          item.key === 'chicken' ? { ...item, state: 'ready' as const } : item,
        ),
      });

      expect(at(floor([read(later.at)]))).toEqual([]);
      expect(at(floor([back(read(later.at))]))).toEqual([]);
      expect(at(floor([back(read('2027-03-06T19:05:00Z'))]))).toMatchObject([
        { answer: { with: 'beef', changeable: false } },
      ]);
    });

    it('offers no change to an answer from an earlier run-out once the item has run out again', () => {
      const seated = order('a1', 'toServe', { owed: [owed()], replacements: answered() });
      const again = asked([table('Table 2', [guest('a', 1, seated)])], {
        chicken: [ask('b', '2027-03-06T20:02:00Z')],
      });

      expect(at(floor([again]))).toEqual([]);
    });

    it('asks about an owed item of an earlier course after a later one is fired', () => {
      const waiting = served({ owed: [owed()], waitingForChoice: ['chicken'] });
      const read = floor([main(waiting, null), dessert()]);

      expect(floorTables(read)[0]?.courseId).toBe('dessert');
      expect(at(read)).toEqual([{ course: 'main', item: 'chicken', answer: null }]);
    });

    it('keeps an earlier course’s answer only while it can change', () => {
      const read = (extra: Partial<ServicePlateRead>) =>
        floor([
          main(served({ owed: [owed(extra)], replacements: answered() }), 'answered'),
          dessert(),
        ]);

      expect(at(read({}))).toMatchObject([{ course: 'main', answer: { changeable: true } }]);
      expect(at(read({ stage: 'served' }))).toEqual([]);
    });
  });
});
