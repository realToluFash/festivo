import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PixelRatio } from 'react-native';
import {
  GestureStateManager,
  type GestureTouchEvent,
  useManualGesture,
} from 'react-native-gesture-handler';
import { type SharedValue, makeMutable, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import {
  type Grip,
  type Place,
  draggedTo,
  gripAt,
  turnedOn,
  twistShown,
  twisting,
} from '../../kit/seatingGrips.ts';
import {
  type Point,
  type RoomView,
  TARGET,
  handleAt,
  toRoom,
  twisted,
  zoomAbout,
} from '../../kit/seatingRoom.ts';

const MOVE_FROM = 8;
/** A room let go stands on whole pixels, so one only moved is not drawn again. */
const PIXELS = PixelRatio.get();

/** `taken` once the plan has the fingers, which cancels the tap under them. That waits for a finger to move: taken as two land at once, React Native has not seen them yet, so it goes on to tap, and misses the tap after. */
type Held =
  | { kind: 'down'; x: number; y: number }
  | { kind: 'resize'; handle: number; taken: boolean }
  | { kind: 'pan'; x: number; y: number; view: RoomView }
  | { kind: 'move'; x: number; y: number; grip: Grip }
  | {
      kind: 'pinch';
      taken: boolean;
      view: RoomView;
      apart: number;
      angle: number;
      mid: [number, number];
      turned: number;
      grip: Grip | null;
      turning: boolean;
    };

export type GestureDone =
  | { kind: 'view'; view: RoomView }
  | { kind: 'moved'; id: string; at: [number, number] }
  | { kind: 'turned'; id: string; rotation: number }
  | { kind: 'resized' };

export type GestureNews =
  | { kind: 'held' | 'let go' | 'dropped' }
  | { kind: 'lifted'; id: string }
  | { kind: 'grabbed'; handle: number }
  | { kind: 'resizing'; x: number; y: number }
  | { kind: 'over'; done: GestureDone };

/** One finger moves an item in Arrange, or the room; two pinch it, or turn the chosen item. All of it runs on the UI thread, and React draws again only once the fingers lift (sc-190526). */
export function useRoomGestures({
  view,
  grips,
  chosen,
  handles,
  arranging,
  grid,
  settled,
  onNews,
}: {
  view: RoomView;
  grips: readonly Grip[];
  chosen: string | null;
  /** The chosen item's resize handles, in px about its middle. */
  handles: readonly Point[];
  arranging: boolean;
  grid: number | null;
  /** Counts the gestures over, so what one moved goes to where the plan has it, also when the plan did not take it. */
  settled: number;
  onNews: (news: GestureNews) => void;
}) {
  const live = useSharedValue(view);
  const now = useSharedValue<Held | null>(null);
  const grabs = useSharedValue(handles);
  /** Where what is under a finger is, in cm, for the label beside it. */
  const dragged = useSharedValue<[number, number] | null>(null);
  const [kept] = useState(() => new Map<string, SharedValue<Place>>());
  const places = useMemo(
    () =>
      grips.map((grip) => {
        const place = kept.get(grip.id) ?? makeMutable(grip.from);
        kept.set(grip.id, place);

        return place;
      }),
    [grips, kept],
  );

  const latest = useRef(onNews);
  useLayoutEffect(() => {
    latest.current = onNews;
  });
  const tell = useCallback((news: GestureNews) => latest.current(news), []);

  const { s, ox, oy } = view;
  useLayoutEffect(() => {
    scheduleOnUI(() => {
      'worklet';
      const kind = now.get()?.kind;
      if (kind !== 'pan' && kind !== 'pinch') live.set({ s, ox, oy });
    });
  }, [live, now, s, ox, oy, settled]);

  useLayoutEffect(() => {
    for (const id of kept.keys()) if (!grips.some((grip) => grip.id === id)) kept.delete(id);
    scheduleOnUI(() => {
      'worklet';
      const held = now.get();
      const inHand =
        held?.kind === 'move' || (held?.kind === 'pinch' && held.turning) ? held.grip?.id : null;
      grips.forEach(({ id, from }, i) => {
        const at = places[i]!.get();
        const there = at.xCm === from.xCm && at.yCm === from.yCm && at.rotation === from.rotation;
        if (id !== inHand && !there) places[i]!.set(from);
      });
    });
  }, [grips, places, kept, now, settled]);

  useLayoutEffect(() => grabs.set(handles), [grabs, handles]);

  const config = useMemo(() => {
    const put = (id: string, at: Place) => {
      'worklet';
      places[grips.findIndex((grip) => grip.id === id)]?.set(at);
    };
    const chosenGrip = () => {
      'worklet';

      return arranging ? (grips.find((grip) => grip.id === chosen) ?? null) : null;
    };
    const over = (tag: number) => {
      'worklet';
      const held = now.get();
      if (held == null) return;
      now.set(null);
      dragged.set(null);
      scheduleOnRN(tell, { kind: 'let go' });
      if (held.kind === 'down' || ('taken' in held && !held.taken)) {
        GestureStateManager.fail(tag);
        return;
      }
      GestureStateManager.deactivate(tag);

      if (held.kind === 'resize') {
        scheduleOnRN(tell, { kind: 'over', done: { kind: 'resized' } });
      } else if (held.kind === 'move') {
        const { id, from } = held.grip;
        const { xCm, yCm } = places[grips.findIndex((grip) => grip.id === id)]?.get() ?? from;
        scheduleOnRN(tell, { kind: 'over', done: { kind: 'moved', id, at: [xCm, yCm] } });
      } else if (held.kind === 'pinch' && held.turning && held.grip != null) {
        const { id, from } = held.grip;
        const rotation = twisted(from.rotation, held.turned);
        put(id, { ...from, rotation });
        scheduleOnRN(tell, { kind: 'over', done: { kind: 'turned', id, rotation } });
      } else {
        const { s: at, ox: left, oy: top } = live.get();
        const onPixels = {
          s: at,
          ox: Math.round(left * PIXELS) / PIXELS,
          oy: Math.round(top * PIXELS) / PIXELS,
        };
        live.set(onPixels);
        scheduleOnRN(tell, { kind: 'over', done: { kind: 'view', view: onPixels } });
      }
    };

    return {
      onTouchesDown: (e: GestureTouchEvent) => {
        'worklet';
        const [a, b] = e.allTouches;
        const held = now.get();
        if (a == null) return;
        if (held == null) scheduleOnRN(tell, { kind: 'held' });

        if (b == null) {
          const v = live.get();
          const from = chosenGrip()?.from;
          const handle =
            from == null
              ? null
              : handleAt(grabs.get(), a.x - v.ox - from.xCm * v.s, a.y - v.oy - from.yCm * v.s);
          now.set(
            handle == null
              ? { kind: 'down', x: a.x, y: a.y }
              : { kind: 'resize', handle, taken: false },
          );
          return;
        }
        if (held?.kind === 'move') {
          put(held.grip.id, held.grip.from);
          dragged.set(null);
        }
        if (held?.kind === 'move' || held?.kind === 'resize')
          scheduleOnRN(tell, { kind: 'dropped' });
        const goesOn = held?.kind === 'pinch' && held.turning;
        const grip = chosenGrip();
        const turned = goesOn ? held.turned : 0;
        now.set({
          kind: 'pinch',
          taken: held != null && held.kind !== 'down' && (!('taken' in held) || held.taken),
          view: live.get(),
          apart: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          angle: Math.atan2(b.y - a.y, b.x - a.x) - (turned * Math.PI) / 180,
          mid: [(a.x + b.x) / 2, (a.y + b.y) / 2],
          turned,
          grip: goesOn ? held.grip : grip?.turns === true ? grip : null,
          turning: goesOn,
        });
      },
      onTouchesMove: (e: GestureTouchEvent) => {
        'worklet';
        const [a, b] = e.allTouches;
        let held = now.get();
        if (held == null || a == null) return;

        if (held.kind === 'pinch') {
          if (b == null) return;
          if (!held.taken) GestureStateManager.activate(e.handlerTag);
          const { grip } = held;
          const stretch = Math.hypot(a.x - b.x, a.y - b.y) / held.apart;
          const turned = turnedOn(held.turned, Math.atan2(b.y - a.y, b.x - a.x) - held.angle);
          const turning = grip != null && (held.turning || twisting(turned, stretch));
          now.set({ ...held, taken: true, turned, turning });

          if (!turning) {
            live.set(zoomAbout(held.view, stretch, held.mid[0], held.mid[1]));
            return;
          }
          if (!held.turning) live.set(held.view);
          put(grip.id, { ...grip.from, rotation: grip.from.rotation + twistShown(turned) });
          return;
        }
        if (held.kind === 'resize') {
          if (!held.taken) {
            GestureStateManager.activate(e.handlerTag);
            scheduleOnRN(tell, { kind: 'grabbed', handle: held.handle });
            now.set({ ...held, taken: true });
          }
          scheduleOnRN(tell, { kind: 'resizing', x: a.x, y: a.y });
          return;
        }
        const dx = a.x - held.x;
        const dy = a.y - held.y;

        if (held.kind === 'down') {
          if (Math.hypot(dx, dy) <= MOVE_FROM) return;
          const { x, y } = held;
          const v = live.get();
          const grip = arranging
            ? grips[gripAt(grips, toRoom(v, x, y), TARGET / 2 / v.s)]
            : undefined;
          held = grip == null ? { kind: 'pan', x, y, view: v } : { kind: 'move', x, y, grip };
          now.set(held);
          GestureStateManager.activate(e.handlerTag);
          if (grip != null) scheduleOnRN(tell, { kind: 'lifted', id: grip.id });
        }
        if (held.kind === 'pan')
          live.set({ s: held.view.s, ox: held.view.ox + dx, oy: held.view.oy + dy });
        if (held.kind === 'move') {
          const { grip } = held;
          const at = draggedTo(grip, [dx, dy], live.get().s, grid);
          put(grip.id, { xCm: at[0], yCm: at[1], rotation: grip.from.rotation });
          dragged.set(at);
        }
      },
      onTouchesUp: (e: GestureTouchEvent) => {
        'worklet';
        const held = now.get();
        if (e.numberOfTouches === 0) over(e.handlerTag);
        else if (held?.kind === 'pinch' && !held.taken) {
          GestureStateManager.activate(e.handlerTag);
          now.set({ ...held, taken: true });
        }
      },
      onTouchesCancel: (e: GestureTouchEvent) => {
        'worklet';
        over(e.handlerTag);
      },
    };
  }, [grips, places, chosen, arranging, grid, live, now, grabs, dragged, tell]);

  return { gesture: useManualGesture(config), live, places, dragged };
}
