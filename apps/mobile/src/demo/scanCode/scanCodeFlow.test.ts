import { describe, expect, it } from 'vitest';

import { speechIn } from '../writeToGuests/writeWords.ts';
import {
  type Door,
  checkIn,
  gotIt,
  next,
  read,
  reconnects,
  shownList,
  undo,
} from './scanCodeFlow.ts';
import { partyOf, saidOfOpen } from './scanCodeRows.ts';
import { GUESTS, codeOf, idOf } from './scanCodeSample.ts';
import { ROUND, STATE_KEYS, type StateKey, startOf, stepped, stepsLeft } from './scanCodeStates.ts';

const speech = speechIn('en');
const attended = (door: Door) => shownList(door)?.count.attended;
const at = (key: StateKey) => startOf(key).door;
const rows = (door: Door) => partyOf(door, speech)?.rows ?? [];
const { anjali, musa, jamal } = {
  anjali: idOf('anjali'),
  musa: idOf('musa'),
  jamal: idOf('jamal'),
};

describe('a scan at the door', () => {
  it('reads no code while a result is open', () => {
    const open = at('guest');

    expect(read(open, codeOf(GUESTS.adebayo))).toBe(open);
    expect(read(next(open, open.scans), codeOf(GUESTS.adebayo)).open).toMatchObject({
      kind: 'guest',
      guestId: idOf('adebayo'),
      twice: true,
    });
  });

  it('counts an arrival once, and takes it back', () => {
    const open = at('guest');
    const once = checkIn(open, open.scans, musa);

    expect(attended(once)).toBe(249);
    expect(checkIn(once, once.scans, musa)).toBe(once);
    expect(attended(undo(once, once.scans, musa))).toBe(248);
  });

  it('drops a press made on a result that is gone', () => {
    const first = at('guest');
    const second = read(next(first, first.scans), codeOf(GUESTS.jamal));

    expect(next(second, first.scans)).toBe(second);
    expect(checkIn(second, first.scans, jamal)).toBe(second);
  });

  it('keeps the reply an arrival was found with, and says it waits', () => {
    const [row] = rows(at('offline'));

    expect(row).toMatchObject({
      line: 'Coming · Waiting to sync',
      mark: 'arrived',
      arrivedAt: '19:07',
      checksIn: false,
    });
    expect(attended(at('offline'))).toBe(262);
  });
});

it('says an arrival still waits when its code is read again', () => {
  const again = read(at('offline-ready'), codeOf(GUESTS.anjali));

  expect(rows(again)[0]).toMatchObject({
    line: 'Arrived at 19:07 · Kelechi Obi · Waiting to sync',
    arrivedAt: null,
    checksIn: false,
  });
  expect(partyOf(again, speech)?.nothingNew).toBe(true);
  expect(rows(reconnects(again))[0]?.line).toBe('Arrived at 19:07 · Kelechi Obi');
});

describe('back online', () => {
  const answered = (key: StateKey) => {
    const { door, steps } = startOf(key);
    const [step] = steps;

    return step == null ? door : stepped(door, step);
  };

  it('records what waited, and nothing on the row has moved but the wait', () => {
    const now = answered('offline');

    expect(attended(now)).toBe(262);
    expect(now.waiting).toEqual([]);
    expect(rows(now)[0]).toMatchObject({ line: 'Coming', arrivedAt: '19:07' });
  });

  it('shows who recorded it first, with nothing left to undo', () => {
    const now = answered('offline-first');

    expect(attended(now)).toBe(262);
    expect(rows(now)[0]).toMatchObject({
      line: 'Arrived at 19:06 · Ifeoma Nwosu',
      arrivedAt: null,
      checksIn: false,
    });
    expect(partyOf(now, speech)?.nothingNew).toBe(true);
  });

  it('takes a refused arrival off the count, and says why on its row', () => {
    const now = answered('offline-closed');

    expect(attended(now)).toBe(261);
    expect(shownList(now)?.count.expected).toBe(612);
    expect(rows(now)[0]).toMatchObject({ line: 'Coming', mark: null, arrivedAt: null });
    expect(rows(now)[0]?.checksIn).toBe(false);
    expect(partyOf(now, speech)?.refused).toBe(true);
    expect(saidOfOpen(now, speech)).toContain('Check-in was closed');
  });

  it('counts each erased guest in one notice, and leaves the open party alone', () => {
    const { door, steps } = startOf('offline-party');
    const [first, second] = steps;
    if (first == null || second == null) throw new Error('Two refusals are to come.');
    const one = stepped(door, first);
    const two = stepped(one, second);

    expect([door, one, two].map(attended)).toEqual([262, 261, 260]);
    expect([door, one, two].map(({ erased }) => erased)).toEqual([0, 1, 2]);
    expect(rows(two)).toEqual(rows(door));
    expect(gotIt(two).open).toBe(two.open);
    expect(gotIt(two).erased).toBe(0);
  });

  it('brings no refusal once its result is closed', () => {
    const { door, steps } = startOf('offline-closed');
    const closed = next(door, door.scans);

    expect(stepsLeft(door, steps)).toEqual(steps);
    expect(stepsLeft(closed, steps)).toEqual([]);
    expect(stepsLeft(read(closed, codeOf(GUESTS.jamal)), steps)).toEqual([]);
    expect(stepsLeft(undo(door, door.scans, anjali), steps)).toEqual(steps);
  });

  it('never keeps a refused arrival waiting', () => {
    const now = reconnects(at('offline'), { [anjali]: 'closed' });

    expect(now.waiting).toEqual([]);
    expect(undo(now, now.scans, anjali)).toBe(now);
  });
});

it('draws every state it lists', () => {
  expect(
    STATE_KEYS.filter((key) => startOf(key).door.open?.kind === 'guest')
      .map(at)
      .map(rows),
  ).not.toContainEqual([]);
});

it.each(['guest', 'arrived', 'already', 'party'] as const)(
  'hands over another guest’s code after the one in hand: %s',
  (state) => {
    const { door, steps } = startOf(state);
    const opened = [...steps, ...ROUND].slice(0, 1).reduce(stepped, next(door, door.scans)).open;

    expect(opened?.kind).toBe('guest');
    expect(opened).not.toMatchObject({ guestId: door.open?.kind === 'guest' && door.open.guestId });
  },
);
