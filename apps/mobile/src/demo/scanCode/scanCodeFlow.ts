import type { Arrival, CheckIn } from '@soirely/api-client';

import {
  type WaitingArrival,
  rescanned,
  scanned,
  unwait,
  waitFor,
  withWaiting,
} from '../../kit/doorScan.ts';
import { ANOTHER, ME, at } from './scanCodeSample.ts';

/** What a scan opened. `scan` is its own: a press keeps to the result it was made on. */
export type Open = { scan: number } & (
  | { kind: 'guest'; guestId: string; twice: boolean; closedFor: string | null }
  | { kind: 'notOnList' }
);

/** What the server says to an arrival recorded without a connection; `later` is still to come. */
export type Answer = 'recorded' | 'first' | 'erased' | 'closed' | 'later';

export interface Door {
  now: string;
  camera: 'opening' | 'ready' | 'refused';
  list: CheckIn | null;
  waiting: readonly WaitingArrival[];
  offlineSince: string | null;
  open: Open | null;
  scans: number;
  /** Whom the open result itself recorded, and can still undo. */
  recorded: readonly string[];
  erased: number;
  /** The arrivals never confirmed, once this person may no longer see the event. */
  ended: { unsynced: number } | null;
}

export const shownList = ({ list, waiting }: Pick<Door, 'list' | 'waiting'>) =>
  list == null ? null : withWaiting(list, waiting);

/** No code is read while a result is open, so nobody at the door loses the one they are on. */
export function readsOn(door: Door): boolean {
  return door.camera === 'ready' && door.list != null && door.ended == null && door.open == null;
}

export function read(door: Door, code: string): Door {
  const list = shownList(door);
  if (list == null || !readsOn(door)) return door;
  const found = scanned(list, code);
  const scan = door.scans + 1;

  return {
    ...door,
    scans: scan,
    recorded: [],
    open:
      found.kind === 'notOnList'
        ? { scan, kind: 'notOnList' }
        : {
            scan,
            kind: 'guest',
            guestId: found.guest.id,
            twice: found.arrived != null,
            closedFor: null,
          },
  };
}

export function next(door: Door, scan: number): Door {
  return door.open?.scan === scan ? { ...door, open: null, recorded: [] } : door;
}

function personIn(door: Door, id: string) {
  const list = shownList(door);
  if (list == null || door.open?.kind !== 'guest') return null;
  const party = rescanned(list, door.open.guestId);
  if (party.kind !== 'guest') return null;

  return [party.guest, ...party.companions].find((one) => one.id === id) ?? null;
}

export const resultShows = (door: Door, id: string) => personIn(door, id) != null;

function withArrival(list: CheckIn, id: string, arrival: Arrival | null): CheckIn {
  const placed = <T extends { id: string; arrival: Arrival | null }>(person: T): T =>
    person.id === id ? { ...person, arrival } : person;

  return {
    ...list,
    count: { ...list.count, attended: list.count.attended + (arrival == null ? -1 : 1) },
    guests: list.guests.map((guest) => ({
      ...placed(guest),
      companions: guest.companions.map(placed),
    })),
  };
}

export function checkIn(door: Door, scan: number, id: string): Door {
  const person = personIn(door, id);
  if (door.open?.scan !== scan || door.list == null || person == null) return door;
  if (person.arrival != null || person.erased === true) return door;
  const recorded = [...door.recorded, id];

  return door.offlineSince == null
    ? { ...door, recorded, list: withArrival(door.list, id, { at: door.now, by: ME }) }
    : { ...door, recorded, waiting: waitFor(door.waiting, { guestId: id, at: door.now, by: ME }) };
}

export function undo(door: Door, scan: number, id: string): Door {
  if (door.open?.scan !== scan || door.list == null || !door.recorded.includes(id)) return door;
  const recorded = door.recorded.filter((one) => one !== id);

  return door.waiting.some((one) => one.guestId === id)
    ? { ...door, recorded, waiting: unwait(door.waiting, id) }
    : { ...door, recorded, list: withArrival(door.list, id, null) };
}

export const gotIt = (door: Door): Door => (door.erased === 0 ? door : { ...door, erased: 0 });

/** Nothing on screen goes with the connection: an open result, what it recorded and its Undo all stay. */
export function losesConnection(door: Door): Door {
  return door.offlineSince == null ? { ...door, offlineSince: door.now } : door;
}

const eraseIn = (list: CheckIn, id: string): CheckIn => ({
  ...list,
  guests: list.guests.map((guest) =>
    guest.id === id ? { ...guest, fullName: 'Erased guest', erased: true, code: null } : guest,
  ),
});

function answered(door: Door, { guestId, at: tapped, by }: WaitingArrival, answer: Answer): Door {
  if (door.list == null) return door;
  const left = { ...door, waiting: unwait(door.waiting, guestId) };
  const recorded = door.recorded.filter((one) => one !== guestId);
  const open = door.open?.kind === 'guest' && resultShows(door, guestId) ? door.open : undefined;

  switch (answer) {
    case 'later':
      return door;
    case 'recorded':
      return { ...left, list: withArrival(door.list, guestId, { at: tapped, by }) };
    case 'first':
      return {
        ...left,
        recorded,
        list: withArrival(door.list, guestId, { at: at('19:06'), by: ANOTHER }),
        ...(open != null && {
          open: { ...open, twice: open.twice || open.guestId === guestId },
        }),
      };
    case 'erased':
      return { ...left, recorded, erased: door.erased + 1, list: eraseIn(door.list, guestId) };
    case 'closed':
      return { ...left, recorded, ...(open != null && { open: { ...open, closedFor: guestId } }) };
  }
}

export function reconnects(
  door: Door,
  answers: Readonly<Partial<Record<string, Answer>>> = {},
): Door {
  return door.waiting.reduce<Door>(
    (now, arrival) => answered(now, arrival, answers[arrival.guestId] ?? 'recorded'),
    { ...door, offlineSince: null },
  );
}
