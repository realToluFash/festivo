import { describe, expect, it } from 'vitest';
import type {
  FloorRead,
  FloorTable,
  ServiceGuestRead,
  ServiceOrderRead,
  ServiceTableRead,
} from './serviceFloor.ts';
import { floorGroups, floorTables } from './serviceFloor.ts';
import type { GuestRequestRead } from './serviceRequests.ts';
import {
  ariaSort,
  openingView,
  panelRequests,
  planOrder,
  planStep,
  planStop,
  pressSort,
  roomSections,
  roomWord,
  sortedRows,
} from './serviceRoomPlan.ts';
import type { PlateStage } from './serviceStages.ts';

const NO_FLAGS = { allergens: [], allergenOther: null, diet: [], dietOther: null };

function order(stage: PlateStage): ServiceOrderRead {
  return {
    id: `p-${stage}`,
    guestId: 'g',
    courseId: 'c',
    isOrder: true,
    stage,
    items: [],
    trayId: null,
    owedReason: null,
    sentBack: [],
    held: false,
    holding: [],
    choice: null,
    owed: [],
  };
}

function guest(id: string, at: ServiceOrderRead | null): ServiceGuestRead {
  return {
    id,
    seat: 1,
    name: null,
    flags: NO_FLAGS,
    order: at,
    noOrder: at == null ? 'notHereYet' : null,
  };
}

function table(name: string, section: string | null, stage: PlateStage | null): ServiceTableRead {
  return {
    key: name,
    kind: 'table',
    name,
    seats: [],
    section: section == null ? null : { id: section, name: `Section ${section}` },
    people: section === 'C' ? [] : [{ id: `p${section}`, name: `Waiter ${section}` }],
    firedAt: stage == null ? null : '2027-03-06T19:00:00Z',
    guests: [guest(`${name}-g`, stage == null ? null : order(stage))],
  };
}

function floor(tables: ServiceTableRead[], room?: FloorRead['room']): FloorRead {
  return {
    event: 'Wedding',
    courses: [{ course: { id: 'c', name: 'Mains' }, items: [], tables, trays: [] }],
    yours: [],
    floorLead: 'Ifeoma Nduka',
    manage: true,
    ...(room == null ? {} : { room }),
  };
}

const OUT_OF_ORDER = [
  table('Table 10', 'B', 'toServe'),
  table('Table 2', 'B', 'served'),
  table('Table 1', 'A', 'served'),
  table('Table 3', 'C', null),
];

describe('roomSections', () => {
  it('orders sections and their tables itself, Table 2 before Table 10, whatever order they arrive in', () => {
    const sections = roomSections(floor(OUT_OF_ORDER), 'en');

    expect(sections.map((one) => [one.name, one.tables.map((t) => t.key)])).toEqual([
      ['Section A', ['Table 1']],
      ['Section B', ['Table 2', 'Table 10']],
      ['Section C', ['Table 3']],
    ]);
    expect(planOrder(sections)).toEqual(['Table 1', 'Table 2', 'Table 10', 'Table 3']);
  });

  it('takes a section’s tables, then its rows, then its blocks of seats, with No section last (sc-146603)', () => {
    const row = { ...table('Row A', 'B', null), kind: 'row' as const };
    const seats = {
      ...table('seats', 'B', null),
      key: 'Seats 1 to 6',
      kind: 'block' as const,
      name: null,
      seats: ['1', '2', '3', '4', '5', '6'],
    };
    const tables = [table('Table 12', null, null), seats, row, ...OUT_OF_ORDER];

    expect(planOrder(roomSections(floor(tables), 'en'))).toEqual([
      'Table 1',
      'Table 2',
      'Table 10',
      'Row A',
      'Seats 1 to 6',
      'Table 3',
      'Table 12',
    ]);
  });

  it('names who is on each section, and nobody on one with no people', () => {
    const sections = roomSections(floor(OUT_OF_ORDER), 'en');

    expect(sections.map((one) => one.people.map((p) => p.name))).toEqual([
      ['Waiter A'],
      ['Waiter B'],
      [],
    ]);
  });

  it('is Behind while the API says a table in it is', () => {
    const room = {
      tables: [{ key: 'Table 10', wait: 22, behind: true }],
      sections: [{ id: 'B', behind: true }],
      behindAfter: 20,
      alerts: [],
    };
    const sections = roomSections(floor(OUT_OF_ORDER, room), 'en');

    expect(sections.map((one) => one.behind)).toEqual([false, true, false]);
  });

  it('is Behind on No section while the API says a table in no section is', () => {
    const room = {
      tables: [{ key: 'Table 12', wait: 22, behind: true }],
      sections: [{ id: null, behind: true }],
      behindAfter: 20,
      alerts: [],
    };
    const tables = [...OUT_OF_ORDER, table('Table 12', null, 'toServe')];
    const sections = roomSections(floor(tables, room), 'en');

    expect(sections.map((one) => [one.id, one.behind])).toEqual([
      ['A', false],
      ['B', false],
      ['C', false],
      ['', true],
    ]);
  });
});

describe('Behind on the plan and on Floor', () => {
  const room = {
    tables: [
      { key: 'Table 10', wait: 22, behind: true },
      { key: 'Table 2', wait: 19, behind: false },
    ],
    sections: [{ id: 'B', behind: true }],
    behindAfter: 20,
    alerts: null,
  };

  it('puts Behind above To serve, with the wait the API counted', () => {
    const tables = floorTables(floor(OUT_OF_ORDER, room));

    expect(tables.map((one) => [one.key, one.word, one.wait])).toEqual([
      ['Table 10', 'behind', 22],
      ['Table 2', 'served', 19],
      ['Table 1', 'served', null],
      ['Table 3', 'notHereYet', null],
    ]);
  });

  it('reads the same word on the plan, in List and on the waiter’s Floor', () => {
    const read = floor(OUT_OF_ORDER, room);
    const plan = roomSections(read, 'en').flatMap((one) => one.tables);
    const list = sortedRows(plan, { key: 'table', reversed: false }, 'en');
    const onFloor = floorGroups(read, 'en').flatMap((one) => ('tables' in one ? one.tables : []));
    const words = (tables: FloorTable[]) =>
      Object.fromEntries(tables.map((one) => [one.key, one.word]));

    expect(words(list)).toEqual(words(plan));
    expect(words(onFloor)).toEqual(words(plan));
  });
});

describe('roomWord', () => {
  function waiting(stage: PlateStage, items: string[]): ServiceTableRead {
    const one = table('Table 9', 'B', stage);
    const [g] = one.guests;
    if (g?.order == null) throw new Error('no order');

    return {
      ...one,
      guests: [
        { ...g, order: { ...g.order, held: true, waitingForChoice: items } },
        guest('b', order('served')),
      ],
    };
  }

  it('reads Waiting for a choice while a guest waits on an item run out, ahead of To serve and Waiting on the kitchen', () => {
    const [plain] = floorTables(floor([waiting('toServe', [])]));
    const [choice] = floorTables(floor([waiting('toServe', ['chicken'])]));

    expect(plain == null ? null : roomWord(plain)).toBe('waitingOnTheKitchen');
    expect(choice == null ? null : roomWord(choice)).toBe('waitingForChoice');
  });

  it('keeps Behind first', () => {
    const room = {
      tables: [{ key: 'Table 9', wait: 25, behind: true }],
      sections: [],
      behindAfter: 20,
      alerts: [],
    };
    const [behind] = floorTables(floor([waiting('toServe', ['chicken'])], room));

    expect(behind == null ? null : roomWord(behind)).toBe('behind');
  });

  it('leaves every other word as Floor has it', () => {
    const [served] = floorTables(floor([table('Table 1', 'A', 'served')]));

    expect(served == null ? null : roomWord(served)).toBe('served');
  });
});

describe('planStop and planStep', () => {
  const order = ['Table 1', 'Table 2', 'Table 10'];

  it('lands on the open table, else the one focused last, else the first', () => {
    expect(planStop(order, 'Table 10', 'Table 2')).toBe('Table 10');
    expect(planStop(order, null, 'Table 2')).toBe('Table 2');
    expect(planStop(order, null, null)).toBe('Table 1');
    expect(planStop([], null, null)).toBeNull();
  });

  it('moves next and previous, Home and End, and stays put at either end', () => {
    expect(planStep(order, 'Table 1', 'ArrowRight')).toBe('Table 2');
    expect(planStep(order, 'Table 1', 'ArrowDown')).toBe('Table 2');
    expect(planStep(order, 'Table 2', 'ArrowLeft')).toBe('Table 1');
    expect(planStep(order, 'Table 2', 'ArrowUp')).toBe('Table 1');
    expect(planStep(order, 'Table 2', 'Home')).toBe('Table 1');
    expect(planStep(order, 'Table 1', 'End')).toBe('Table 10');
    expect(planStep(order, 'Table 10', 'ArrowRight')).toBe('Table 10');
    expect(planStep(order, 'Table 1', 'ArrowLeft')).toBe('Table 1');
    expect(planStep(order, 'Table 1', 'a')).toBeNull();
  });
});

describe('sortedRows', () => {
  const room = {
    tables: [
      { key: 'Table 10', wait: 22, behind: true },
      { key: 'Table 2', wait: 4, behind: false },
    ],
    sections: [],
    behindAfter: 20,
    alerts: null,
  };
  const tables = floorTables(floor(OUT_OF_ORDER, room));
  const keys = (rows: FloorTable[]) => rows.map((one) => one.key);

  it('sorts Table numerically ascending and reverses on a second press', () => {
    const sort = { key: 'table' as const, reversed: false };

    expect(keys(sortedRows(tables, sort, 'en'))).toEqual([
      'Table 1',
      'Table 2',
      'Table 3',
      'Table 10',
    ]);
    expect(keys(sortedRows(tables, pressSort(sort, 'table'), 'en'))).toEqual([
      'Table 10',
      'Table 3',
      'Table 2',
      'Table 1',
    ]);
  });

  it('sorts Wait longest first with the tables that have none last', () => {
    expect(keys(sortedRows(tables, { key: 'wait', reversed: false }, 'en'))).toEqual([
      'Table 10',
      'Table 2',
      'Table 1',
      'Table 3',
    ]);
  });

  it('sorts Section ascending, then by table', () => {
    expect(keys(sortedRows(tables, { key: 'section', reversed: false }, 'en'))).toEqual([
      'Table 1',
      'Table 2',
      'Table 10',
      'Table 3',
    ]);
  });

  it('says which way each column is sorted', () => {
    expect(ariaSort({ key: 'wait', reversed: false }, 'wait')).toBe('descending');
    expect(ariaSort({ key: 'table', reversed: true }, 'table')).toBe('descending');
    expect(ariaSort({ key: 'table', reversed: false }, 'section')).toBe('none');
    expect(pressSort({ key: 'table', reversed: true }, 'wait')).toEqual({
      key: 'wait',
      reversed: false,
    });
  });
});

describe('openingView', () => {
  it('keeps the last choice, and opens on List with no plan', () => {
    expect(openingView(null, true)).toBe('plan');
    expect(openingView('list', true)).toBe('list');
    expect(openingView('plan', false)).toBe('list');
  });
});

describe('panelRequests', () => {
  const request = (id: string) => ({ id }) as GuestRequestRead;

  it('puts the request an alert went to at the top, the rest oldest first', () => {
    const requests = [request('a'), request('b'), request('c')];

    expect(panelRequests(requests, 'c').map((one) => one.id)).toEqual(['c', 'a', 'b']);
    expect(panelRequests(requests, null).map((one) => one.id)).toEqual(['a', 'b', 'c']);
  });
});
