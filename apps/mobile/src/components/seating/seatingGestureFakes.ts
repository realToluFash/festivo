import { type ReactNode, createElement, useEffect, useRef, useState } from 'react';

type Props = Record<string, unknown> & { children?: ReactNode };
type Moves = { transform?: Record<string, number | string>[]; opacity?: number };
type Living = HTMLElement & { moves?: () => Moves; laid?: object };
type Callbacks = Record<
  'onTouchesDown' | 'onTouchesMove' | 'onTouchesUp' | 'onTouchesCancel',
  (event: unknown) => void
>;

interface Shared<T> {
  get: () => T;
  set: (next: T) => void;
}

const made = {
  gesture: null as Callbacks | null,
  states: [] as string[],
  heard: new Set<() => void>(),
};

function shared<T>(first: T): Shared<T> {
  let held = first;

  return {
    get: () => held,
    set: (next) => {
      held = next;
      made.heard.forEach((hear) => hear());
    },
  };
}

const plain = ({ testID, children }: Props) =>
  createElement('div', { 'data-testid': testID }, children);

export const gestureHandler = {
  GestureDetector: ({ children }: Props) => children,
  GestureHandlerRootView: plain,
  GestureStateManager: {
    activate: () => made.states.push('active'),
    deactivate: () => made.states.push('ended'),
    fail: () => made.states.push('failed'),
  },
  useManualGesture: (callbacks: Callbacks) => {
    made.gesture = callbacks;

    return {};
  },
};

/** Styles are worked out when a test asks where something is, not when React draws, as on the UI thread. */
export const reanimated = {
  default: {
    View: ({ testID, style, pointerEvents, children }: Props) =>
      createElement(
        'div',
        {
          'data-testid': testID,
          'data-touch': pointerEvents,
          ref: (one: Living | null) => {
            const moves = [style].flat(3).find((part) => typeof part === 'function');
            if (one == null || moves == null) return;
            one.moves = moves as () => Moves;
            one.laid = Object.assign({}, ...[style].flat(3).filter((part) => part !== moves));
          },
        },
        children,
      ),
  },
  makeMutable: shared,
  useSharedValue: <T>(first: T) => useState(() => shared(first))[0],
  useAnimatedStyle: (moves: () => Moves) => moves,
  useAnimatedReaction: <T>(of: () => T, then: (now: T, was: T | null) => void) => {
    const latest = useRef({ of, then });
    useEffect(() => {
      latest.current = { of, then };
    });
    useEffect(() => {
      let was: T | null = null;
      const hear = () => {
        const now = latest.current.of();
        latest.current.then(now, was);
        was = now;
      };
      made.heard.add(hear);
      hear();

      return () => void made.heard.delete(hear);
    }, []);
  },
};

export const worklets = {
  scheduleOnRN: <A extends unknown[]>(run: (...args: A) => void, ...args: A) => run(...args),
  scheduleOnUI: (run: () => void) => run(),
};

export type Finger = readonly [x: number, y: number];

export const fingers = {
  down: (...at: Finger[]) => send('onTouchesDown', at),
  move: (...at: Finger[]) => send('onTouchesMove', at),
  /** The fingers still on the plan. */
  up: (...left: Finger[]) => send('onTouchesUp', left),
  cancel: () => send('onTouchesCancel', []),
};

function send(name: keyof Callbacks, at: readonly Finger[]) {
  made.gesture?.[name]({
    handlerTag: 1,
    numberOfTouches: at.length,
    allTouches: at.map(([x, y], id) => ({ id, x, y, absoluteX: x, absoluteY: y })),
  });
}

export const gestureStates = made.states;

export function forgetGestures() {
  made.gesture = null;
  made.states.length = 0;
  made.heard.clear();
}

/** How each layer over something in the page is laid out, and moved right now, the nearest first. */
export function movedBy(one: Element | null): Record<string, number | string>[] {
  const layers = [];
  for (let at = one as Living | null; at != null; at = at.parentElement)
    if (at.moves != null) layers.push(Object.assign({}, at.laid, ...(at.moves().transform ?? [])));

  return layers;
}
