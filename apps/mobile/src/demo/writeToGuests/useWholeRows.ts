import {
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { LayoutChangeEvent, ViewInstance } from 'react-native';

import { screenReaderHolds } from '../../components/screenReaderFocus.ts';
import type { BodyHandle } from './WriteLayer.tsx';
import type { Rests } from './useRest.ts';
import {
  type Span,
  MESSAGE,
  NUDGE,
  blankUnder,
  cutByHead,
  inPage,
  isInSight,
  lastInSight,
  restAt,
  rowOf,
  rowsIn,
  showing,
  whoIsCut,
  wholesOf,
  within,
} from './wholeRows.ts';

interface Standing {
  place: (at: string, laid: Laid, control: boolean) => void;
  /** Whatever has a way in that begins so. */
  forget: (from: string) => void;
  /** What the head cuts, for it to take no press. */
  cut: readonly string[];
  bring: (at: string) => void;
  /** Whether a press on it is to bring its row first: a screen reader’s, or a key’s while its focus still brings it. */
  waits: (at: string) => boolean;
}

export const Rows = createContext<Standing>({
  place: () => undefined,
  forget: () => undefined,
  cut: [],
  bring: () => undefined,
  waits: () => false,
});

const READER_LOOKS_MS = 250;
const NOTHING = { cut: '', clipped: false, blank: 0, stops: '' };

/** Keeps the rows over a message whole at the head of the page they scroll in, and says when who it is to is cut. */
export function useWholeRows({
  on,
  foot,
  page,
  typedIn,
  reader,
  fit,
}: {
  on: boolean;
  /** The blank that is under the message whatever it holds. */
  foot: number;
  page: RefObject<BodyHandle | null>;
  /** The row of the field in use. */
  typedIn: () => string;
  /** Whether a screen reader is on. */
  reader: boolean;
  /** What the room turns on, other than the line of who it is to. */
  fit: string;
}) {
  const places = useRef(new Map<string, Span>());
  const controls = useRef(new Set<string>());
  const views = useRef(new Map<string, ViewInstance>());
  const held = useRef<string | null>(null);
  const brought = useRef<string | null>(null);
  const seen = useRef({ y: 0, room: 0 });
  const bare = useRef({ fit: '', room: 0 });
  const fitNow = useRef(fit);
  useLayoutEffect(() => {
    fitNow.current = fit;
  }, [fit]);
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
      // By the room without the line, which would otherwise cut the words that it stands in for.
      clipped: whoIsCut(spans, y, bare.current.fit === fitNow.current ? bare.current.room : room),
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
  const sized = useCallback(
    (room: number, named: boolean) => {
      const { fit: was, room: least } = bare.current;
      if (!named) bare.current = { fit: fitNow.current, room };
      else if (was === fitNow.current) bare.current = { fit: was, room: Math.max(least, room) };
      saw({ room });
    },
    [saw],
  );
  const place = useCallback(
    (at: string, { currentTarget, nativeEvent: { layout } }: Laid, control: boolean) => {
      places.current.set(at, { y: layout.y, high: layout.height });
      if (typeof currentTarget === 'object') views.current.set(at, currentTarget as ViewInstance);
      if (control) controls.current.add(at);
      look();
    },
    [look],
  );
  const forget = useCallback((from: string) => {
    for (const at of places.current.keys())
      if (at.startsWith(from)) {
        places.current.delete(at);
        views.current.delete(at);
      }
  }, []);
  const wanted = useCallback(
    (at: string) => {
      const { spans, wholes, y, room } = read();
      const row = spans.get(rowOf(at));
      const one = row != null && row.high > room ? (spans.get(at) ?? row) : row;

      return one == null || wholes.length === 0 ? null : { one, wholes, y, room };
    },
    [read],
  );
  const bring = useCallback(
    (at: string) => {
      const want = wanted(at);
      const to = want == null ? null : showing(want.wholes, want.one, want.y, want.room);
      brought.current = to == null ? null : at;
      if (to != null) page.current?.glideTo(to);
    },
    [wanted, page],
  );
  const waits = useCallback(
    (at: string) => {
      if (!reader && brought.current !== at) return false;
      const want = wanted(at);

      return want != null && !isInSight(want.one, want.y, want.room, NUDGE);
    },
    [reader, wanted],
  );
  useEffect(() => {
    if (!on || !reader) return undefined;
    let over = false;
    const looks = setInterval(() => {
      const asked = [...views.current].filter(([at]) => rowOf(at) !== MESSAGE);
      void Promise.all(
        asked.map(([at, view]) => screenReaderHolds(view).then((holds) => (holds ? at : ''))),
      ).then((found) => {
        if (over) return;
        const at = found.reduce((one, other) => (other.length > one.length ? other : one), '');
        if (at === held.current) return;
        held.current = at;
        if (at !== '') bring(at);
      });
    }, READER_LOOKS_MS);

    return () => {
      over = true;
      held.current = null;
      clearInterval(looks);
    };
  }, [on, reader, bring]);
  const cut = useMemo(() => (now.cut === '' ? [] : now.cut.split(' ')), [now.cut]);
  const standing = useMemo<Standing>(
    () => ({ place, forget, cut, bring, waits }),
    [place, forget, cut, bring, waits],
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
              const row = spans.get(rowOf(held.current ?? ''));
              const scrolled = reader && by == null && !(row != null && y > row.y);
              const kept = scrolled ? lastInSight(wholes, y, room) : typed;

              return restAt(wholes, { y, room, foot: kept, byHand: by === 'hand' });
            },
          }
        : undefined,
    [on, read, now.stops, typedIn, reader],
  );

  return { standing, rests, foot: foot + now.blank, clipped: now.clipped, saw, sized };
}

/** What of a layout event is read. */
export interface Laid {
  currentTarget?: LayoutChangeEvent['currentTarget'];
  nativeEvent: { layout: Pick<LayoutChangeEvent['nativeEvent']['layout'], 'y' | 'height'> };
}

/** For the view that is a row, or the message under them all. */
export function useWhole(row: string) {
  const { place, forget, cut } = useContext(Rows);
  useLayoutEffect(() => () => forget(row), [forget, row]);

  return {
    onLayout: (event: Laid) => place(row, event, false),
    pointerEvents: cut.includes(row) ? 'none' : 'auto',
    collapsable: false,
  } as const;
}

/** For the views in a row on the way to its controls and to who it names. A control the head cuts takes no press; focus brings its row, and a press by key or screen reader waits for that. */
export function useParts(row: string) {
  const { place, forget, cut, bring, waits } = useContext(Rows);
  useLayoutEffect(() => () => forget(`${row}/`), [forget, row]);

  return {
    part: (way: string) => ({
      onLayout: (event: Laid) => place(`${row}/${way}`, event, false),
    }),
    control: (way: string, press: () => void) => {
      const at = `${row}/${way}`;
      const isCut = cut.includes(at);

      return {
        onLayout: (event: Laid) => place(at, event, true),
        pointerEvents: isCut ? 'none' : 'auto',
        onFocus: () => bring(at),
        onPress: () => (isCut || waits(at) ? bring(at) : press()),
      } as const;
    },
  };
}

/** For a row that is one field: its focus brings the row. */
export function useBring(row: string): () => void {
  const { bring } = useContext(Rows);

  return () => bring(row);
}
