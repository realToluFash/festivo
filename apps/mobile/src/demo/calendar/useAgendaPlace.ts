import type { CalendarMonth } from '@soirely/domain';
import {
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
} from 'react-native';

import { SETTLED_MS } from '../../components/intoView.ts';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { type Block, blockAt, monthOfBlock } from './agendaRules.ts';

/** A list that has been moved reports its way there. Until it arrives, that is not the reader scrolling. */
const ARRIVES_MS = 700;
const NEAR = 2;

export interface AgendaHandle {
  /** Brings a day, or a month's line, to the top. */
  land: (key: string, how: { animated: boolean; focuses: boolean }) => void;
}

/** A block at the top of the page, and how far into it the page stands. */
export interface AgendaPlace {
  key: string;
  into: number;
}

export const cardOf = (day: string) => day.slice(0, 7);

/** Keeps Agenda at the block it was left on, whatever changes over it, and tells which month that is as the reader scrolls. */
export function useAgendaPlace({
  blocks,
  from,
  focuses,
  opening = false,
  onMonth,
  leftRef,
  ref,
}: {
  blocks: readonly Block[];
  from: string | null;
  focuses: boolean;
  /** Makes no room under the list for where it opens. */
  opening?: boolean;
  onMonth: (month: CalendarMonth) => void;
  /** Where the reader scrolled to, which outlives the list: one drawn again opens there. */
  leftRef: RefObject<AgendaPlace | null>;
  ref: RefObject<AgendaHandle | null>;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const placed = useRef(new Map<string, number>());
  const heads = useRef(new Map<string, TextHandle>());
  const size = useRef({ content: 0, room: 0 });
  const offset = useRef(0);
  const kept = useRef<AgendaPlace | null>(from == null ? null : { key: from, into: 0 });
  const moved = useRef<{ y: number; until: number } | null>(null);
  const waits = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [tail, setTail] = useState(0);
  const under = useRef(0);
  const stands = useRef(!opening);
  const listed = useRef(blocks);
  useLayoutEffect(() => {
    listed.current = blocks;
  }, [blocks]);
  useLayoutEffect(() => {
    if (leftRef.current != null) kept.current = leftRef.current;
  }, [leftRef]);

  const placeOf = (block: Block): number | undefined => {
    const own = placed.current.get(block.key);
    if (block.kind !== 'day') return own;
    const card = placed.current.get(cardOf(block.day));
    const within = block.opens ? 0 : own;

    return card == null || within == null ? undefined : card + within;
  };
  /** The room under the list that a place near its end needs to stand at the top. */
  const roomUnder = (y: number) =>
    Math.max(0, Math.ceil(y + size.current.room - (size.current.content - under.current)));
  const makeRoom = (next: number) => {
    under.current = next;
    setTail(next);
  };
  const goTo = (y: number, animated: boolean) => {
    const needs = roomUnder(y);
    if (stands.current && needs > under.current) {
      moved.current = { y, until: Date.now() + ARRIVES_MS };
      makeRoom(needs);

      return;
    }
    const to = Math.max(0, Math.min(y, size.current.content - size.current.room));
    moved.current = { y: to, until: Date.now() + ARRIVES_MS };
    if (Math.abs(to - offset.current) > 0.5) scroll.current?.scrollTo({ y: to, animated });
  };
  /** Puts what was at the top back there, once what is over it has been laid out again. */
  const settle = () => {
    clearTimeout(waits.current);
    waits.current = setTimeout(() => {
      const place = kept.current;
      if (place == null || size.current.content === 0 || size.current.room === 0) return;
      const same = listed.current.find(({ key }) => key === place.key);
      const block = same ?? listed.current.find((one) => one.kind === 'day' && one.key > place.key);
      const y = block == null ? undefined : placeOf(block);
      if (y != null) goTo(y + (same == null ? 0 : place.into), false);
    }, 0);
  };
  const focusOn = (key: string) =>
    setTimeout(() => moveScreenReaderFocus(heads.current.get(key) ?? null), SETTLED_MS);

  useImperativeHandle(ref, () => ({
    land: (key, { animated, focuses: takes }) => {
      kept.current = { key, into: 0 };
      leftRef.current = null;
      stands.current = true;
      const block = listed.current.find((one) => one.key === key);
      const y = block == null ? undefined : placeOf(block);
      if (y == null) settle();
      else goTo(y, animated);
      if (takes) focusOn(key);
    },
  }));

  const [opensOn] = useState(focuses ? from : null);
  useEffect(() => {
    if (opensOn == null || leftRef.current != null) return undefined;
    const wait = focusOn(opensOn);

    return () => clearTimeout(wait);
  }, [opensOn, leftRef]);
  useEffect(() => () => clearTimeout(waits.current), []);

  return {
    scroll,
    tail,
    onHead: useCallback((day: string, node: TextHandle | null) => {
      if (node == null) heads.current.delete(day);
      else heads.current.set(day, node);
    }, []),
    /** Told where a month's card stands on the page, and a day in its card. */
    onPlaced:
      (key: string) =>
      ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
        if (placed.current.get(key) === layout.y) return;
        placed.current.set(key, layout.y);
        settle();
      },
    onLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
      size.current.room = layout.height;
      settle();
    },
    onContentSizeChange: (_wide: number, content: number) => {
      size.current.content = content;
      settle();
    },
    onScrollBeginDrag: () => {
      moved.current = null;
    },
    onMomentumScrollEnd: () => {
      const needs = roomUnder(offset.current);
      if (needs >= under.current) return;
      size.current.content -= under.current - needs;
      makeRoom(needs);
    },
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = nativeEvent.contentOffset.y;
      offset.current = y;
      const own = moved.current;
      if (own != null && (Math.abs(y - own.y) <= NEAR || Date.now() < own.until)) return;
      moved.current = null;
      const places = new Map<string, number>();
      for (const block of listed.current) {
        const at = placeOf(block);
        if (at != null) places.set(block.key, at);
      }
      const block = blockAt(listed.current, places, y);
      if (block == null) return;
      kept.current = { key: block.key, into: y - (places.get(block.key) ?? 0) };
      leftRef.current = kept.current;
      onMonth(monthOfBlock(block));
    },
  };
}
