import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';
import { type PanGesture, usePanGesture } from 'react-native-gesture-handler';
import { type SharedValue, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { Point } from '../../kit/seatingRoom.ts';
import type { Hit } from './seatingRoomSight.ts';

export interface Carried {
  guestId: string;
  over: Hit | null;
}

/** What a guest's row needs to be lifted off the list. Points are in the room's own box. */
export interface GuestDrag {
  at: SharedValue<Point>;
  origin: SharedValue<Point>;
  onLift: (guestId: string) => void;
  onOver: (x: number, y: number) => void;
  onLetGo: (x: number, y: number) => void;
  onLost: () => void;
}

function sameHit(a: Hit | null, b: Hit | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function useGuestDrag({
  starts,
  hitAt,
  onDrop,
}: {
  starts: { guestId: string; over: Hit } | null;
  /** Null over the guests' own panel, where letting go changes nothing. */
  hitAt: (x: number, y: number) => Hit | null;
  onDrop: (guestId: string, on: Hit) => void;
}): {
  drag: GuestDrag;
  carried: Carried | null;
  /** The room's box in the window, which the fingers' own points are given in. */
  measure: (box: RefObject<ViewInstance | null>) => void;
} {
  const at = useSharedValue<Point>({ x: 0, y: 0 });
  const origin = useSharedValue<Point>({ x: 0, y: 0 });
  const [carried, setCarried] = useState<Carried | null>(
    starts == null ? null : { guestId: starts.guestId, over: starts.over },
  );
  const latest = useRef({ hitAt, onDrop, carried });
  useLayoutEffect(() => {
    latest.current = { hitAt, onDrop, carried };
  });

  const measure = useCallback(
    (box: RefObject<ViewInstance | null>) =>
      box.current?.measureInWindow((x, y) => origin.set({ x, y })),
    [origin],
  );
  const drag = useMemo<GuestDrag>(
    () => ({
      at,
      origin,
      onLift: (guestId) => setCarried({ guestId, over: null }),
      onOver: (x, y) => {
        const over = latest.current.hitAt(x, y);
        setCarried((now) => (now == null || sameHit(now.over, over) ? now : { ...now, over }));
      },
      onLetGo: (x, y) => {
        const guestId = latest.current.carried?.guestId;
        const on = latest.current.hitAt(x, y);
        setCarried(null);
        if (guestId != null && on != null) latest.current.onDrop(guestId, on);
      },
      onLost: () => setCarried(null),
    }),
    [at, origin],
  );

  return { drag, carried, measure };
}

const GRIP_FROM = 4;
const HOLD_MS = 250;
/** Past the 10 points at which a hold gives way to a scroll. Left alone, a finger moved by exactly 10 lifts the guest at once. */
const NEVER_BY_DISTANCE = 20;

interface Finger {
  absoluteX: number;
  absoluteY: number;
}

function follow({ at, origin }: GuestDrag, { absoluteX, absoluteY }: Finger): Point {
  'worklet';
  const { x, y } = origin.get();
  const now = { x: absoluteX - x, y: absoluteY - y };
  at.set(now);

  return now;
}

function carry(drag: GuestDrag, finger: Finger): void {
  'worklet';
  const { x, y } = follow(drag, finger);
  scheduleOnRN(drag.onOver, x, y);
}

function letGo({ at, onLost, onLetGo }: GuestDrag, canceled: boolean): void {
  'worklet';
  const { x, y } = at.get();
  if (canceled) scheduleOnRN(onLost);
  else scheduleOnRN(onLetGo, x, y);
}

/** At once, from the grip. */
export function useGrip(drag: GuestDrag, guestId: string, enabled: boolean): PanGesture {
  return usePanGesture({
    enabled,
    maxPointers: 1,
    minDistance: GRIP_FROM,
    onActivate: (event) => {
      'worklet';
      follow(drag, event);
      scheduleOnRN(drag.onLift, guestId);
    },
    onUpdate: (event) => {
      'worklet';
      carry(drag, event);
    },
    onDeactivate: (event) => {
      'worklet';
      letGo(drag, event.canceled);
    },
  });
}

/** From the rest of the row after a hold, so that a swipe still scrolls the list. */
export function useHeldRow(drag: GuestDrag, guestId: string, enabled: boolean): PanGesture {
  return usePanGesture({
    enabled,
    maxPointers: 1,
    activateAfterLongPress: HOLD_MS,
    minDistance: NEVER_BY_DISTANCE,
    onActivate: (event) => {
      'worklet';
      follow(drag, event);
      scheduleOnRN(drag.onLift, guestId);
    },
    onUpdate: (event) => {
      'worklet';
      carry(drag, event);
    },
    onDeactivate: (event) => {
      'worklet';
      letGo(drag, event.canceled);
    },
  });
}
