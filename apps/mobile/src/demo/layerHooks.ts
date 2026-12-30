import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, Keyboard, PanResponder, type ScrollViewInstance } from 'react-native';

import { useFocusedFieldInSight } from '../components/focusedFieldInSight.ts';
import { SETTLED_MS, useBodyScreenScroll, useWindowOrigin } from '../components/Screen.tsx';
import { moveScreenReaderFocus } from '../components/screenReaderFocus.ts';
import { useShellLayout } from '../components/settingsShell.ts';
import type { TextHandle } from '../components/Text.tsx';
import { glide } from '../motion.ts';
import { useReducedMotion } from '../reducedMotion.ts';
import { tokens } from '../theme/tokens.ts';
import { type Cut, TURNED_MS, cutFrom, placeLeft } from './turnedPlace.ts';

const DISMISS_PULL = 90;
const PULLS_FROM = 8;
export { TURNED_MS };

export function hiddenBehind(covered: boolean) {
  return {
    accessibilityElementsHidden: covered,
    importantForAccessibility: covered ? 'no-hide-descendants' : 'auto',
  } as const;
}

/** To the title as a layer arrives, and back to it as what covered it goes. */
export function useArrival(covered: boolean): RefObject<TextHandle | null> {
  const title = useRef<TextHandle>(null);

  useEffect(() => {
    if (covered) return undefined;
    const move = setTimeout(() => moveScreenReaderFocus(title.current), SETTLED_MS);

    return () => clearTimeout(move);
  }, [covered]);

  return title;
}

export function useRise(from: number): Animated.Value {
  const reduced = useReducedMotion();
  const [rise] = useState(() => new Animated.Value(reduced ? 0 : from));

  useEffect(() => {
    const run = glide(rise, 0, tokens.motionBase);
    run.start();

    return () => run.stop();
  }, [rise]);

  return rise;
}

/** It settles after a close too: closing may only step back a page, and the sheet stays. */
export function usePullToClose(rise: Animated.Value, on: boolean, onClose: () => void) {
  const pull = useMemo(() => {
    const settle = () => glide(rise, 0, tokens.motionBase).start();

    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) => on && dy > PULLS_FROM && dy > Math.abs(dx),
      onPanResponderMove: (_, { dy }) => rise.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_, { dy, vy }) => {
        if (dy > DISMISS_PULL || vy > 1) onClose();
        settle();
      },
      onPanResponderTerminate: settle,
    });
  }, [rise, on, onClose]);

  return pull.panHandlers;
}

/** Each way up goes back to where it was left, unless the body was touched since: the turn cuts the place to fit. */
function usePlaceByLayout(
  scroll: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
): { laidOut: () => void; touched: () => void; scrolledIn: (room: number) => void } {
  const layout = useShellLayout();
  const room = useRef<number | null>(null);
  const cut = useRef<Cut | null>(null);
  const left = useRef(new Map<string, number>());
  const back = useRef<number | null>(null);

  useLayoutEffect(() => {
    const places = left.current;
    const now = () => placeLeft(offset.current, cut.current, Date.now());
    back.current = places.get(layout) ?? null;
    const landed = setTimeout(() => {
      back.current = null;
    }, TURNED_MS);

    return () => {
      clearTimeout(landed);
      places.set(layout, now());
      cut.current = null;
    };
  }, [layout, offset]);

  return {
    laidOut: () => {
      if (back.current == null || Keyboard.isVisible()) return;
      scroll.current?.scrollTo({ y: back.current, animated: false });
    },
    touched: () => {
      back.current = null;
      cut.current = null;
      left.current.clear();
    },
    scrolledIn: (height) => {
      if (room.current != null && room.current !== height)
        cut.current = cutFrom(offset.current, cut.current, Date.now());
      room.current = height;
    },
  };
}

/** The same scroll, which ends each move it is asked for where `lands` says, and tells of it. */
function useLanding(
  scroll: RefObject<ScrollViewInstance | null>,
  lands: ((y: number) => number) | undefined,
  onAsked: () => void,
): RefObject<ScrollViewInstance | null> {
  const latest = useRef(lands);
  useLayoutEffect(() => {
    latest.current = lands;
  }, [lands]);

  return useMemo(
    () => ({
      get current() {
        const view = scroll.current;
        if (view == null) return null;
        const scrollTo = ({ y, animated }: { y: number; animated: boolean }) => {
          onAsked();
          view.scrollTo({ y: latest.current?.(y) ?? y, animated });
        };

        return {
          getInnerViewRef: () => view.getInnerViewRef(),
          getNativeScrollRef: () => view.getNativeScrollRef(),
          scrollTo,
        } as unknown as ScrollViewInstance;
      },
    }),
    [scroll, onAsked],
  );
}

/** A layer's scrolling body: the field being typed in stays above the keys, and a turn keeps the place. */
export function useLayerScroll(
  scroll: RefObject<ScrollViewInstance | null>,
  {
    onTouched,
    onScrolled,
    onFinger,
    lands,
  }: {
    onTouched?: (() => void) | undefined;
    onScrolled?: (y: number) => void;
    onFinger?: (on: 'touch' | 'drag', down: boolean) => void;
    /** Where a move that brings the field into sight may end, if not just anywhere. */
    lands?: ((y: number) => number) | undefined;
  },
) {
  const offset = useRef(0);
  const windowOrigin = useWindowOrigin();
  const origin = useRef(windowOrigin);
  const screenScroll = useBodyScreenScroll(scroll, offset, origin);
  const askedFrom = useRef<number | null>(null);
  const onAsked = useCallback(() => {
    askedFrom.current = offset.current;
  }, []);
  const landing = useLanding(scroll, lands, onAsked);
  const sight = useFocusedFieldInSight(landing, offset, origin, screenScroll.answeringNow);
  const place = usePlaceByLayout(scroll, offset);

  useEffect(() => {
    origin.current = windowOrigin;
  }, [windowOrigin]);

  return {
    offset,
    screenScroll,
    hold: sight.hold,
    laidOut: place.laidOut,
    resized: () => {
      sight.resized();
      screenScroll.resized.forEach((follow) => follow());
    },
    handlers: {
      onScroll: ({
        nativeEvent: { contentOffset, layoutMeasurement },
      }: {
        nativeEvent: { contentOffset: { y: number }; layoutMeasurement: { height: number } };
      }) => {
        place.scrolledIn(layoutMeasurement.height);
        offset.current = contentOffset.y;
        sight.scrolled();
        screenScroll.scrolled.forEach((landed) => landed(offset.current));
        onScrolled?.(offset.current);
      },
      onTouchStart: () => {
        askedFrom.current = null;
        onTouched?.();
        place.touched();
        sight.touched(true);
        onFinger?.('touch', true);
      },
      onTouchEnd: () => {
        sight.touched(false);
        onFinger?.('touch', false);
      },
      onTouchCancel: () => {
        sight.touched(false);
        onFinger?.('touch', false);
      },
      onScrollBeginDrag: () => {
        sight.dragged(true);
        onFinger?.('drag', true);
      },
      onScrollEndDrag: () => {
        sight.dragged(false);
        onFinger?.('drag', false);
      },
      onMomentumScrollBegin: () => sight.glided(true),
      onMomentumScrollEnd: () => {
        sight.glided(false);
        // As a glide begins, iOS tells of the end of the one it stops.
        if (askedFrom.current == null || askedFrom.current === offset.current) return;
        askedFrom.current = null;
        // It goes no lower than the page went then, which may still have been making room for the keys.
        sight.resized();
      },
    },
  };
}
