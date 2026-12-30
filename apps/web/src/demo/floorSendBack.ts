import type { SentBackReason } from '@soirely/domain';

import type { DemoLink } from './settings.ts';

export type FloorState = 'list' | 'table' | 'sendBack';

export interface FloorSeat {
  seat: number;
  name: string;
  dish: string;
  sentBack: SentBackReason | null;
}

export interface FloorTableRow {
  id: string;
  name: string;
  yours: boolean;
  seats: readonly FloorSeat[];
}

export const FLOOR_LEAD = 'Ngozi Eze';
export const OPEN_TABLE = 'table-6';
export const OPEN_SEAT = 5;

export const FW = {
  floor: 'Floor',
  line: 'Joana & Rui’s wedding · Mains',
  yours: 'Yours · Section B',
  other: 'Other tables',
  otherSection: 'Section C',
  seats: 'Seats',
  served: 'Served',
  toServe: 'To serve',
  sendBack: 'Send back',
  cancel: 'Cancel',
  undo: 'Undo',
  undoUntil: 'Undo until 21:06',
  undone: 'Undone.',
  alertsLead: `Also alerts the floor lead, ${FLOOR_LEAD}.`,
  onIt: (section: string, who: string) => `On it · ${section} · ${who}`,
  count: (served: number, all: number) => `${served} of ${all} served`,
  covers: (count: number) => `${count} covers`,
  seat: (seat: number) => `Seat ${seat}`,
  title: (dish: string) => `Send back ${dish}?`,
  who: (guest: string, table: string) => `${guest} · ${table}`,
  sent: (guest: string, dish: string, reason: string) =>
    `Sent back: ${guest}’s ${dish} · ${reason}`,
  undoLine: (line: string) => `Undo ${line}`,
  owed: (reason: string, dish: string) => `Sent back · ${reason} · ${dish}`,
  reason: {
    wrongDish: 'Wrong dish',
    notRight: 'Not right',
    dropped: 'Dropped',
    allergyConcern: 'Allergy concern',
  } satisfies Record<SentBackReason, string>,
} as const;

const GUESTS = [
  'Ada Obi',
  'Tunde Bakare',
  'Folasade Bello',
  'Emeka Nwosu',
  'Kemi Oke',
  'Rui Carvalho',
  'Ifeoma Eze',
  'Samuel Okafor',
];
const DISHES = ['Goat curry', 'Grilled sea bass', 'Jollof rice', 'Mushroom risotto'];

function table(number: number, yours: boolean): FloorTableRow {
  return {
    id: `table-${number}`,
    name: `Table ${number}`,
    yours,
    seats: GUESTS.map((name, at) => ({
      seat: at + 1,
      name,
      dish: DISHES[at % DISHES.length] ?? '',
      sentBack: null,
    })),
  };
}

export function floorTables(): readonly FloorTableRow[] {
  return [
    ...[3, 4, 5, 6, 7, 8, 9].map((number) => table(number, true)),
    ...[10, 11, 12, 13].map((number) => table(number, false)),
  ];
}

export function floorStateOf(asked: string | null): FloorState {
  return asked === 'table' || asked === 'sendBack' ? asked : 'list';
}

export function servedAt(one: FloorTableRow): number {
  return one.seats.filter((seat) => seat.sentBack == null).length;
}

/** Records a return on one plate, or takes it off with null. */
export function markSentBack(
  tables: readonly FloorTableRow[],
  id: string,
  seat: number,
  reason: SentBackReason | null,
): readonly FloorTableRow[] {
  return tables.map((one) =>
    one.id !== id
      ? one
      : {
          ...one,
          seats: one.seats.map((each) =>
            each.seat === seat ? { ...each, sentBack: reason } : each,
          ),
        },
  );
}

export const FLOOR_SEND_BACK_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Send back holds Floor where it was',
    states: [
      { to: '/demo/floor', name: 'The list: open a table partway down, then Send back' },
      { to: '/demo/floor?state=table', name: 'Table 6, every plate served' },
      { to: '/demo/floor?state=sendBack', name: 'Send back open from partway down Table 6' },
    ],
  },
];
