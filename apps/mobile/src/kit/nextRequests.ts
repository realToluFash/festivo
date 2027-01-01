import {
  type FloorRead,
  type GuestRequestRead,
  type NextAsk,
  type NextView,
  openWork,
} from '@soirely/domain';

import { type RequestLine, closedFirstByOther } from './floorRequestWords.ts';

export type NextCard =
  { kind: 'request'; request: GuestRequestRead } | { kind: 'ask'; ask: NextAsk };

type Lines = Readonly<Record<string, RequestLine>>;

/** Each request as it was when it was pressed, until its answer is settled. */
export type AsPressed = Readonly<Record<string, GuestRequestRead>>;

/** Next's open list with the requests somebody else closed before this person's press, each in its slot whoever's it is now (sc-217523). One still being settled shows as it was when it was pressed. */
export function nextCards(
  read: FloorRead,
  view: NextView,
  lines: Lines,
  pressed: AsPressed,
): NextCard[] {
  const open = new Set(view.requests.map((one) => one.id));
  const requests = (read.requests ?? []).flatMap((one) => {
    if (one.closed == null) return open.has(one.id) ? [one] : [];
    if (one.closed.by?.you === true) return [];
    const was = pressed[one.id];
    if (was != null) return [was];

    return closedFirstByOther(one, lines[one.id]) ? [one] : [];
  });

  return openWork(requests, view.asks).map((one) =>
    one.kind === 'request'
      ? { kind: 'request', request: one.request }
      : { kind: 'ask', ask: one.ask },
  );
}

/** The refused presses a read has just confirmed as closed by somebody else, still drawn as they were. */
export function confirmedClosed(
  read: FloorRead,
  lines: Lines,
  pressed: AsPressed,
): GuestRequestRead[] {
  return (read.requests ?? []).filter(
    (one) =>
      one.closed != null && pressed[one.id] != null && closedFirstByOther(one, lines[one.id]),
  );
}

/** Where focus goes after a closed card's Close: the next open request below, past any ask or closed card, else the first one left, else null for the Next heading. */
export function focusAfterClose(cards: readonly NextCard[], id: string): string | null {
  const openIn = (some: readonly NextCard[]) =>
    some.flatMap((one) =>
      one.kind === 'request' && one.request.closed == null ? [one.request.id] : [],
    );
  const at = cards.findIndex((one) => one.kind === 'request' && one.request.id === id);

  return openIn(cards.slice(at + 1))[0] ?? openIn(cards)[0] ?? null;
}
