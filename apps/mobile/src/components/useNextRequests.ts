import type { FloorRead, GuestRequestRead, NextView } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';

import { type RequestLine, withoutClosedFirst } from '../kit/floorRequestWords.ts';
import { SETTLED_MS } from '../kit/keyboard.ts';
import {
  type AsPressed,
  type NextCard,
  confirmedClosed,
  focusAfterClose,
  nextCards,
} from '../kit/nextRequests.ts';
import type { RequestClosing, RequestTaken } from '../kit/useFloor.ts';
import { moveOnto } from './ReadOut.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
  screenReaderHolds,
} from './screenReaderFocus.ts';

type Stop = 'words' | 'actions' | 'notice';
type Aim =
  { stop: 'words'; id: string } | { stop: 'notice'; id: string; words: string } | 'heading';

function without<T>(from: Readonly<Record<string, T>>, id: string): Record<string, T> {
  const { [id]: _, ...rest } = from;

  return rest;
}

function takeLine(answer: RequestTaken): RequestLine | null {
  return answer === 'taken' ? null : answer;
}

function closeLine(answer: RequestClosing): RequestLine | null {
  if (answer === 'closed' || answer === 'blank' || answer === 'refused') return null;

  return answer === 'failed' ? 'closeFailed' : answer;
}

/** Next's requests: each press and its refusal, and the card kept for one somebody else closed first until it is closed or the person leaves Next (sc-217523). */
export function useNextRequests({
  read,
  view,
  here,
  floor,
  refusalOf,
  announce,
}: {
  read: FloorRead | null;
  view: NextView | null;
  /** Whether Next is the screen in front. */
  here: boolean;
  floor: {
    takeRequest: (id: string) => Promise<RequestTaken>;
    finishRequest: (id: string) => Promise<RequestClosing>;
    declineRequest: (id: string, reason: string) => Promise<RequestClosing>;
  };
  refusalOf: (request: GuestRequestRead, line: RequestLine | undefined) => string | null;
  announce: (words: string) => void;
}) {
  const [lines, setLines] = useState<Record<string, RequestLine>>({});
  const [pressed, setPressed] = useState<AsPressed>({});
  const [aim, setAim] = useState<{ at: Aim } | null>(null);
  const [wasHere, setWasHere] = useState(here);
  const visit = useRef(0);
  const presses = useRef(new Map<string, number>());
  const stops = useRef(new Map<string, ScreenReaderTarget | null>());
  const heading = useRef<ScreenReaderTarget | null>(null);

  if (here !== wasHere) {
    setWasHere(here);
    if (!here) {
      setLines(withoutClosedFirst(lines));
      setPressed({});
      setAim(null);
    }
  }
  useEffect(() => {
    if (!here) visit.current += 1;
  }, [here]);

  const cards: NextCard[] =
    read == null || view == null ? [] : nextCards(read, view, lines, pressed);

  const confirmed = read == null ? [] : confirmedClosed(read, lines, pressed);
  const confirmedKey = JSON.stringify(
    confirmed.map((one) => ({ id: one.id, words: refusalOf(one, lines[one.id]) ?? '' })),
  );
  // Asked before the pressed controls go: once they have, nothing says whether focus was on them.
  useEffect(() => {
    let gone = false;
    const settling = JSON.parse(confirmedKey) as { id: string; words: string }[];
    if (settling.length === 0) return;
    void Promise.all(
      settling.map(({ id }) => screenReaderHolds(stops.current.get(`actions.${id}`) ?? null)),
    ).then((holds) => {
      if (gone) return;
      const held = settling.find((_, at) => holds[at]);
      const unread = settling.filter((one) => one !== held && one.words !== '');
      setPressed((was) => settling.reduce((left, { id }) => without(left, id), was));
      if (held != null) setAim({ at: { stop: 'notice', id: held.id, words: held.words } });
      // One call for them all: a second would take back the first before it is spoken.
      if (unread.length > 0) announce(unread.map((one) => one.words).join(' '));
    });

    return () => {
      gone = true;
    };
  }, [announce, confirmedKey]);

  useEffect(() => {
    if (aim == null) return;
    const { at } = aim;
    const timer = setTimeout(() => {
      const stop = at === 'heading' ? null : stops.current.get(`${at.stop}.${at.id}`);
      const move = () => moveScreenReaderFocus(stop ?? heading.current);
      if (stop != null && at !== 'heading' && at.stop === 'notice') moveOnto(at.words, move);
      else move();
    }, SETTLED_MS);

    return () => clearTimeout(timer);
  }, [aim]);

  const press = async <T>(
    request: GuestRequestRead,
    send: () => Promise<T>,
    lineOf: (answer: T) => RequestLine | null,
  ): Promise<T> => {
    const { id } = request;
    const mine = (presses.current.get(id) ?? 0) + 1;
    const from = visit.current;
    presses.current.set(id, mine);
    setPressed((was) => ({ ...was, [id]: request }));
    const answer = await send();
    if (presses.current.get(id) !== mine) return answer;
    const line = lineOf(answer);
    const closedFirst = line === 'takeClosed' || line === 'notClosed';
    const dropped = closedFirst && visit.current !== from;
    setLines((was) =>
      line == null || dropped ? without(was, id) : { ...without(was, id), [id]: line },
    );
    if (!closedFirst || dropped) setPressed((was) => without(was, id));

    return answer;
  };

  return {
    cards,
    lines,
    heading: (node: ScreenReaderTarget | null) => {
      heading.current = node;
    },
    take: (request: GuestRequestRead) =>
      press(request, () => floor.takeRequest(request.id), takeLine),
    done: (request: GuestRequestRead) =>
      press(request, () => floor.finishRequest(request.id), closeLine),
    decline: (request: GuestRequestRead, reason: string) =>
      press(request, () => floor.declineRequest(request.id, reason), closeLine),
    close: (id: string) => {
      const next = focusAfterClose(cards, id);
      presses.current.set(id, (presses.current.get(id) ?? 0) + 1);
      setLines((was) => without(was, id));
      setAim({ at: next == null ? 'heading' : { stop: 'words', id: next } });
    },
    stop: (stop: Stop, id: string) => (node: ScreenReaderTarget | null) => {
      if (node == null) stops.current.delete(`${stop}.${id}`);
      else stops.current.set(`${stop}.${id}`, node);
    },
  };
}
