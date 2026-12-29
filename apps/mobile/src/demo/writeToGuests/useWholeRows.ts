import {
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { LayoutChangeEvent } from 'react-native';

import type { BodyHandle } from './WriteLayer.tsx';
import type { Rests } from './useRest.ts';
import {
  type Span,
  MESSAGE,
  NUDGE,
  blankUnder,
  cutByHead,
  inPage,
  restAt,
  rowOf,
  rowsIn,
  showing,
  whoStarts,
  wholesOf,
  within,
} from './wholeRows.ts';

interface Standing {
  place: (at: string, span: Span, control: boolean) => void;
  /** Whatever has a way in that begins so. */
  forget: (from: string) => void;
  /** What the head cuts, for it to take no press. */
  cut: readonly string[];
  bring: (at: string) => void;
}

export const Rows = createContext<Standing>({
  place: () => undefined,
  forget: () => undefined,
  cut: [],
  bring: () => undefined,
});

const NOTHING = { cut: '', clipped: false, blank: 0, stops: '' };

/** Keeps the rows over a message whole at the head of the page they scroll in, and says when the head cuts who it is to. */
export function useWholeRows({
  on,
  foot,
  page,
  typedIn,
}: {
  on: boolean;
  /** The blank that is under the message whatever it holds. */
  foot: number;
  page: RefObject<BodyHandle | null>;
  /** The row of the field in use. */
  typedIn: () => string;
}) {
  const places = useRef(new Map<string, Span>());
  const controls = useRef(new Set<string>());
  const seen = useRef({ y: 0, room: 0 });
  const [now, setNow] = useState(NOTHING);
  const read = useCallback(() => {
    const spans = inPage(places.current);
    const { y, room } = seen.current;
    const message = spans.get(MESSAGE);

    return {
      spans,
      y,
      room,
      wholes: on && room > 0 ? wholesOf(rowsIn(spans, controls.current), room) : [],
      content: message == null ? 0 : message.y + message.high + foot,
    };
  }, [on, foot]);
  const look = useCallback(() => {
    const { spans, wholes, y, room, content } = read();
    const cut = cutByHead(wholes, y, room, NUDGE);
    const last = wholes.at(-1);
    const next = {
      cut: [...spans]
        .filter(([, one]) => cut != null && within(one, cut))
        .map(([at]) => at)
        .join(' '),
      clipped: y > whoStarts(spans),
      blank: blankUnder(wholes, content, room),
      stops:
        last == null || wholes.some(({ high }) => high > room)
          ? ''
          : [...wholes.map((one) => one.y), last.y + last.high].join(' '),
    };
    setNow((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
  }, [read]);
  const saw = useCallback(
    (part: Partial<typeof seen.current>) => {
      Object.assign(seen.current, part);
      look();
    },
    [look],
  );
  const place = useCallback(
    (at: string, { y, high }: Span, control: boolean) => {
      places.current.set(at, { y, high });
      if (control) controls.current.add(at);
      look();
    },
    [look],
  );
  const forget = useCallback((from: string) => {
    for (const at of places.current.keys()) if (at.startsWith(from)) places.current.delete(at);
  }, []);
  const bring = useCallback(
    (at: string) => {
      const { spans, wholes, y, room } = read();
      const row = spans.get(rowOf(at));
      const one = row != null && row.high > room ? (spans.get(at) ?? row) : row;
      const to = one == null || wholes.length === 0 ? null : showing(wholes, one, y, room);
      if (to != null) page.current?.glideTo(to);
    },
    [read, page],
  );
  const cut = useMemo(() => (now.cut === '' ? [] : now.cut.split(' ')), [now.cut]);
  const standing = useMemo<Standing>(
    () => ({ place, forget, cut, bring }),
    [place, forget, cut, bring],
  );
  const rests = useMemo<Rests | undefined>(
    () =>
      on
        ? {
            stops: now.stops === '' ? [] : now.stops.split(' ').map(Number),
            at: (y, by) => {
              const { spans, wholes, room } = read();
              const field = by === 'typing' ? spans.get(typedIn()) : undefined;
              const typed = field == null ? null : field.y + field.high;

              return restAt(wholes, { y, room, foot: typed, byHand: by === 'hand' });
            },
          }
        : undefined,
    [on, read, now.stops, typedIn],
  );

  return { standing, rests, foot: foot + now.blank, clipped: now.clipped, saw };
}

/** What of a layout event is read. */
export interface Laid {
  nativeEvent: { layout: Pick<LayoutChangeEvent['nativeEvent']['layout'], 'y' | 'height'> };
}

const spanOf = ({ nativeEvent: { layout } }: Laid): Span => ({
  y: layout.y,
  high: layout.height,
});

/** For the view that is a row, or the message under them all. */
export function useWhole(row: string) {
  const { place, forget, cut } = useContext(Rows);
  useLayoutEffect(() => () => forget(row), [forget, row]);

  return {
    onLayout: (event: Laid) => place(row, spanOf(event), false),
    pointerEvents: cut.includes(row) ? 'none' : 'auto',
    collapsable: false,
  } as const;
}

/** For the views in a row on the way to its controls and to who it names. A control that is cut takes no press; a keyboard’s focus brings its row, and its press waits for that. */
export function useParts(row: string) {
  const { place, forget, cut, bring } = useContext(Rows);
  useLayoutEffect(() => () => forget(`${row}/`), [forget, row]);

  return {
    part: (way: string) => ({
      onLayout: (event: Laid) => place(`${row}/${way}`, spanOf(event), false),
    }),
    control: (way: string, press: () => void) => {
      const at = `${row}/${way}`;
      const isCut = cut.includes(at);

      return {
        onLayout: (event: Laid) => place(at, spanOf(event), true),
        pointerEvents: isCut ? 'none' : 'auto',
        onFocus: () => bring(at),
        onPress: isCut ? () => bring(at) : press,
      } as const;
    },
  };
}
