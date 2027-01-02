import {
  type FloorRead,
  type GuestRequestRead,
  type NextAsk,
  type NextView,
  openWork,
} from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { confirmedClosed, focusAfterClose, nextCards } from './nextRequests.ts';

const closedBy = (you: boolean | null) => ({
  outcome: 'done',
  by: you == null ? null : { name: 'Grace Udo', you },
  at: '2026-11-29T20:23:00',
  reason: null,
});
const request = (id: string, minute: number, closed: object | null = null) =>
  ({
    id,
    openedAt: `2026-11-29T20:${minute}:00`,
    takenBy: null,
    closed,
  }) as unknown as GuestRequestRead;
const ask = { since: '2026-11-29T20:15:00' } as unknown as NextAsk;

function next(requests: GuestRequestRead[], asks: NextAsk[] = []) {
  const open = requests.filter((one) => one.closed == null);

  return {
    read: { requests } as unknown as FloorRead,
    view: { requests: open, asks } as unknown as NextView,
  };
}
const drawn = (cards: ReturnType<typeof nextCards>) =>
  cards.map((one) =>
    one.kind === 'ask' ? 'ask' : `${one.request.id}${one.request.closed == null ? '' : ' closed'}`,
  );

describe('nextCards', () => {
  it('keeps a request somebody else closed before the press in its slot, among an ask and open requests', () => {
    const { read, view } = next(
      [request('water', 10, closedBy(false)), request('spoon', 21)],
      [ask],
    );

    for (const line of ['takeClosed', 'notClosed'] as const)
      expect(drawn(nextCards(read, view, { water: line }, {}))).toEqual([
        'water closed',
        'ask',
        'spoon',
      ]);
  });

  it('keeps one whose closer’s name was erased', () => {
    const { read, view } = next([request('water', 10, closedBy(null))]);

    expect(drawn(nextCards(read, view, { water: 'notClosed' }, {}))).toEqual(['water closed']);
  });

  it('takes away one closed elsewhere with no refused press, or after a press that failed', () => {
    const { read, view } = next([request('water', 10, closedBy(false))]);

    expect(nextCards(read, view, {}, {})).toEqual([]);
    expect(nextCards(read, view, { water: 'closeFailed' }, {})).toEqual([]);
  });

  it('takes away one the same person closed on another device, even while a press is out', () => {
    const { read, view } = next([request('water', 10, closedBy(true))]);

    expect(nextCards(read, view, { water: 'notClosed' }, {})).toEqual([]);
    expect(nextCards(read, view, {}, { water: request('water', 10) })).toEqual([]);
  });

  it('shows one closed before its press was answered as it was when pressed', () => {
    const { read, view } = next([request('water', 10, closedBy(false))]);

    expect(drawn(nextCards(read, view, {}, { water: request('water', 10) }))).toEqual(['water']);
  });

  it('leaves out an open request that is no longer this person’s', () => {
    const { read, view } = next([request('water', 10)]);
    const pressed = { water: request('water', 10) };

    expect(nextCards(read, { ...view, requests: [] }, {}, pressed)).toEqual([]);
  });
});

describe('confirmedClosed', () => {
  it('waits for both the refusal and the read that shows the close', () => {
    const pressed = { water: request('water', 10) };
    const open = next([request('water', 10)]).read;
    const closed = next([request('water', 10, closedBy(false))]).read;

    expect(confirmedClosed(open, { water: 'notClosed' }, pressed)).toEqual([]);
    expect(confirmedClosed(closed, {}, pressed)).toEqual([]);
    expect(confirmedClosed(closed, { water: 'notClosed' }, pressed)).toHaveLength(1);
    expect(confirmedClosed(closed, { water: 'notClosed' }, {})).toEqual([]);
  });
});

describe('focusAfterClose', () => {
  it('goes past the ask and another closed card to the next open request', () => {
    const shown = openWork(
      [
        request('water', 10, closedBy(false)),
        request('ice', 16, closedBy(false)),
        request('spoon', 21),
      ],
      [ask],
    );

    expect(focusAfterClose(shown, 'water')).toBe('spoon');
  });

  it('goes to the first one left when none is below, and to the heading when none is left', () => {
    const last = request('water', 30, closedBy(false));
    const above = openWork([request('ice', 16), request('spoon', 21), last], []);

    expect(focusAfterClose(above, 'water')).toBe('ice');
    expect(focusAfterClose(openWork([last], [ask]), 'water')).toBeNull();
  });
});
