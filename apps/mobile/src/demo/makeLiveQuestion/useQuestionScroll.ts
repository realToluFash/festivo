import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Animated,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native';

import { screenReaderHolds, useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import {
  type AskOpen,
  type Place,
  type Seen,
  follows,
  isWhole,
  showsWhole,
} from './makeLiveQuestionRules.ts';

export type Answer = 'confirm' | 'keep';

/** The question's scroller, and its buttons as a screen reader is asked about them. */
interface Refs extends Record<Answer, RefObject<ViewInstance | null>> {
  scroll: RefObject<ScrollViewInstance | null>;
}

/** A press as it began, and the event that let it go. React Native hands a held press's release to `onPressOut` and then to `onPress`. */
interface Begun {
  whole: boolean;
  turn: number;
  letGo: GestureResponderEvent | null;
}

const READER_LOOKS_MS = 250;
const NOWHERE: Place = { y: 0, high: 0 };

/** The question's scrolling, and which presses count: one that begins on a button in view whole. Any other shows the question's end and starts nothing. */
export function useQuestionScroll(
  ask: AskOpen,
  startsAtEnd: boolean,
  { scroll, confirm, keep }: Refs,
) {
  const reduced = useReducedMotion();
  const reading = useScreenReaderOn();
  const seen = useRef<Seen>({ offset: 0, room: 0, content: 0 });
  const answers = useRef(0);
  const places = useRef<Record<Answer, Place>>({ confirm: NOWHERE, keep: NOWHERE });
  const begun = useRef<Record<Answer, Begun | null>>({ confirm: null, keep: null });
  const edge = useRef<number | null>(null);
  const dragged = useRef<number | null>(null);
  const fromEnd = useRef<number | null>(startsAtEnd ? 0 : null);
  const [down] = useState(() => new Animated.Value(0));
  const [bar, setBar] = useState({ room: 0, content: 0 });
  const [under, setUnder] = useState(false);
  const { at, turn } = ask;

  const placeOf = (one: Answer): Place => {
    const { y, high } = places.current[one];

    return { y: answers.current + y, high };
  };
  const toPlace = (y: number, animated: boolean) => scroll.current?.scrollTo({ y, animated });
  const see = (next: Partial<Seen>) => {
    const was = seen.current;
    seen.current = { ...was, ...next };
    const { room, content } = seen.current;
    setUnder(follows(seen.current));
    if (room === was.room && content === was.content) return;
    setBar({ room, content });
    if (fromEnd.current != null) toPlace(Math.max(0, content - room - fromEnd.current), false);
  };
  const bring = (one: Answer, animated: boolean) => {
    const place = placeOf(one);
    if (!isWhole(place, seen.current)) toPlace(showsWhole(place, seen.current), animated);
  };

  const arrived = useRef(turn);
  useLayoutEffect(() => {
    if (at === 'asking' || at === 'changed') {
      if (arrived.current === turn) return;
      arrived.current = turn;
      if (at === 'changed') begun.current = { confirm: null, keep: null };
      fromEnd.current = null;
      scroll.current?.scrollTo({ y: 0, animated: false });
    } else if (fromEnd.current === 0) scroll.current?.scrollToEnd({ animated: false });
  }, [at, turn, scroll]);

  const reached = useRef(bring);
  useEffect(() => {
    reached.current = bring;
  });
  useEffect(() => {
    if (!reading || !under) return undefined;
    const looks = setInterval(() => {
      for (const [one, button] of [
        ['confirm', confirm],
        ['keep', keep],
      ] as const)
        void screenReaderHolds(button.current).then((holds) => {
          if (holds) reached.current(one, false);
        });
    }, READER_LOOKS_MS);

    return () => clearInterval(looks);
  }, [reading, under, confirm, keep]);

  return {
    down,
    bar,
    under,
    /** What a button is given: `press` acts only for a press that counts. */
    answer: (one: Answer, press: () => void) => ({
      onLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
        places.current[one] = { y: layout.y, high: layout.height };
      },
      onFocus: () => bring(one, false),
      onPressIn: () => {
        const whole = isWhole(placeOf(one), seen.current);
        begun.current[one] = { whole, turn, letGo: null };
        edge.current = whole ? null : seen.current.offset;
      },
      onPressOut: (event: GestureResponderEvent) => {
        const press = begun.current[one];
        if (press != null) press.letGo = event;
      },
      onPress: (event: GestureResponderEvent) => {
        const finger = begun.current[one];
        const began = finger?.letGo == null || finger.letGo === event ? finger : null;
        if (began != null && began.turn !== turn) return;
        if (began?.whole === false || !isWhole(placeOf(one), seen.current)) {
          bring(one, !reduced);

          return;
        }
        const { offset, room, content } = seen.current;
        fromEnd.current = one === 'confirm' ? Math.max(0, content - room - offset) : null;
        press();
      },
    }),
    answersAt: ({ nativeEvent }: LayoutChangeEvent) => {
      answers.current = nativeEvent.layout.y;
    },
    handlers: {
      scrollEventThrottle: 16,
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => see({ room: nativeEvent.layout.height }),
      onContentSizeChange: (_width: number, content: number) => see({ content }),
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        down.setValue(nativeEvent.contentOffset.y);
        see({ offset: nativeEvent.contentOffset.y });
      },
      onTouchEnd: () => {
        edge.current = null;
      },
      onScrollBeginDrag: () => {
        dragged.current = edge.current;
        fromEnd.current = null;
      },
      onScrollEndDrag: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        const from = dragged.current;
        dragged.current = null;
        if (from == null || nativeEvent.contentOffset.y < from) return;
        const { room, content } = seen.current;
        toPlace(Math.max(0, content - room), !reduced);
      },
    },
  };
}
