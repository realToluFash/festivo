import type { SeatingPlan } from '@soirely/api-client';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { Point, RoomView, Size } from '../../kit/seatingRoom.ts';
import type { Pad } from './seatingPad.ts';
import type { Box } from './seatingPadBeside.ts';
import { chairAt } from './seatingPadFrame.ts';
import type { PadStart } from './seatingPadStates.ts';
import { placeAt } from './seatingRoomRules.ts';
import { middleAt } from './seatingRoomSight.ts';

type Held = RefObject<ViewInstance | null>;

export interface Openers {
  add: Held;
  filter: Held;
  key: Held;
  count: Held;
  settings: Held;
}

/** What opens a menu, a sheet or the guests, for a menu to stand under and for focus to come back to. */
export function useOpeners(): Openers {
  const add = useRef<ViewInstance>(null);
  const filter = useRef<ViewInstance>(null);
  const key = useRef<ViewInstance>(null);
  const count = useRef<ViewInstance>(null);
  const settings = useRef<ViewInstance>(null);

  return useMemo(() => ({ add, filter, key, count, settings }), []);
}

export type Boxes = RefObject<Map<string, ViewInstance>>;

/** Every place's own box, whichever of the three views draws it. */
export function useBoxes(): {
  boxes: Boxes;
  hold: (placeId: string) => (box: ViewInstance | null) => void;
} {
  const boxes = useRef(new Map<string, ViewInstance>());
  const hold = useCallback(
    (placeId: string) => (box: ViewInstance | null) => {
      if (box == null) boxes.current.delete(placeId);
      else boxes.current.set(placeId, box);
    },
    [],
  );

  return { boxes, hold };
}

const LAID_OUT_MS = 60;

/** Where something stands on the canvas, once it is laid out, and again when the iPad is turned. */
export function useBoxOn(
  canvas: Held,
  size: Size,
  of: string | null,
  find: (of: string) => ViewInstance | null | undefined,
): Box | null {
  const [found, setFound] = useState<{ of: string; size: Size; box: Box } | null>(null);
  const latest = useRef(find);

  useEffect(() => {
    latest.current = find;
  });
  useEffect(() => {
    if (of == null) return undefined;
    let gone = false;
    const wait = setTimeout(() => {
      canvas.current?.measureInWindow((x, y) => {
        latest.current(of)?.measureInWindow((left, top, width, height) => {
          if (!gone) setFound({ of, size, box: { left: left - x, top: top - y, width, height } });
        });
      });
    }, LAID_OUT_MS);

    return () => {
      gone = true;
      clearTimeout(wait);
    };
  }, [canvas, of, size]);

  return found != null && found.of === of && found.size === size ? found.box : null;
}

const UNDER_FINGER = 10;

/** A picture of somebody on their way has no finger under them: they start where one would be. */
export function useStartsOver(
  { carried }: PadStart,
  plan: SeatingPlan,
  view: RoomView,
  at: SharedValue<Point>,
): void {
  const placed = useRef(false);

  useEffect(() => {
    if (carried == null || placed.current) return;
    placed.current = true;
    const { over } = carried;
    const item = placeAt(plan, over.placeId);
    if (item == null) return;
    const spot = over.kind === 'chair' ? chairAt(item, view, over.seat) : middleAt(item, view);
    if (spot == null) return;
    const off = over.kind === 'chair' ? 0 : UNDER_FINGER;
    at.set({ x: spot.x + off, y: spot.y + 2 * off });
  }, [carried, plan, view, at]);
}

/** Focus goes back to what opened a menu, a popover, the guests or a sheet, once it has gone. */
export function useFocusBack(pad: Pad, openers: Openers, boxes: Boxes): void {
  const { open, chosen, settings, view } = pad;
  const { sheet, tray } = pad.floor;
  const beside = sheet?.kind === 'current' || (tray && view === 'room');
  const now =
    settings != null
      ? 'settings'
      : open == null
        ? beside
          ? 'count'
          : null
        : open.kind === 'item'
          ? `place.${chosen}`
          : open.kind === 'chair'
            ? `place.${open.chair.id}`
            : open.kind;
  const was = useRef(now);

  useEffect(() => {
    const before = was.current;
    if (before === now) return undefined;
    was.current = now;
    if (now != null || before == null) return undefined;
    const back = setTimeout(() => {
      const opener = before.startsWith('place.')
        ? boxes.current.get(before.slice('place.'.length))
        : openers[before as keyof Openers].current;
      moveScreenReaderFocus(opener ?? null);
    }, SETTLED_MS);

    return () => clearTimeout(back);
  }, [now, openers, boxes]);
}
