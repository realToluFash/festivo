import {
  type ReactNode,
  type Ref,
  createContext,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';

import { useList } from '../serviceNext/NextList.tsx';
import { Allows } from '../serviceNext/PressZone.tsx';
import { type Spot, type Stand, held } from './holding.ts';
import { type PressGuard, pressGuard } from './pressGuard.ts';

type Drops = Readonly<Record<string, number>>;
const LEVEL: Drops = {};
const NO_ROWS: readonly (readonly string[])[] = [];
const SAME = 0.25;

function known<T>(make: () => T) {
  const all = new Map<string, T>();

  return (key: string): T => {
    const had = all.get(key);
    if (had != null) return had;
    const made = make();
    all.set(key, made);

    return made;
  };
}

/** Everything in a list that keeps its place or loses it, by name. */
function desk() {
  const nodes = new Map<string, ViewInstance>();
  const refs = new Map<string, (node: ViewInstance | null) => void>();
  const looks = new Set<() => void>();
  const placed = { tops: new Map<string, number>() };

  return {
    nodes,
    guardOf: known(pressGuard),
    refOf: (key: string) => {
      const had = refs.get(key);
      if (had != null) return had;
      const ref = (node: ViewInstance | null) => {
        if (node == null) nodes.delete(key);
        else nodes.set(key, node);
      };
      refs.set(key, ref);

      return ref;
    },
    topOf: (key: string) => placed.tops.get(key) ?? null,
    place: (tops: Map<string, number>) => {
      placed.tops = tops;
      looks.forEach((look) => look());
    },
    watch: (look: () => void) => {
      looks.add(look);

      return () => {
        looks.delete(look);
      };
    },
  };
}

const Desk = createContext<ReturnType<typeof desk> | null>(null);
const Dropped = createContext<Drops>(LEVEL);

export interface HeldHandle {
  /** Brings a part of the list `under` its top edge, with `and` in view too. */
  show: (name: string, under: number, and?: ViewInstance | null) => void;
  /** Keeps the place everything has now, for `goBack`. */
  remember: (origin: string) => void;
  /** With the next change it stands as it was remembered. */
  goBack: () => void;
}

type Asked = { do: 'show'; name: string; under: number } | { do: 'back' };

/** What is in a list: as something in it changes, what is being worked on keeps its place on the screen, and what had to move takes no press for a moment. */
export function Holds({
  first = null,
  worked,
  rows = NO_ROWS,
  startAt = null,
  ref,
  style,
  children,
}: {
  first?: string | null;
  worked: string | null;
  rows?: readonly (readonly string[])[];
  startAt?: string | null;
  ref?: Ref<HeldHandle>;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const list = useList();
  const { width, height, fontScale } = useWindowDimensions();
  const [all] = useState(desk);
  const [drops, setDrops] = useState(LEVEL);
  const stand = useRef<Stand | null>(null);
  const asked = useRef<Asked | null>(
    startAt == null ? null : { do: 'show', name: startAt, under: START_UNDER },
  );
  const kept = useRef<{ stand: Stand; origin: string } | null>(null);
  const size = `${width}|${height}|${fontScale}`;
  const sized = useRef(size);

  const hold = () => {
    if (list == null) return;
    const spots = new Map<string, Spot>();
    for (const [key, node] of all.nodes) {
      const top = list.topOf(node);
      if (top != null)
        spots.set(key, { top, tall: node.getBoundingClientRect().height - (drops[key] ?? 0) });
    }
    const { offset, tall } = list.at();
    if (spots.size === 0 || tall === 0) return;
    const turned = sized.current !== size;
    if (turned) {
      sized.current = size;
      stand.current = null;
      kept.current = null;
    }
    const was: Stand = stand.current ?? { offset, tall, spots, drops: turned ? LEVEL : drops };
    const from = { ...was, offset: stand.current == null ? offset : was.offset, tall };
    const content = list.content();
    const ask = asked.current;
    const back = ask?.do === 'back' ? kept.current : null;
    asked.current = null;
    if (back != null) kept.current = null;
    const next =
      back == null
        ? held(from, { spots, content }, { first, worked, rows })
        : held(
            { ...back.stand, tall },
            { spots, content },
            { first, worked: inSight(back.stand, worked) ? worked : back.origin, rows },
          );
    const shown = ask?.do === 'show' ? spots.get(ask.name) : null;
    const to =
      ask?.do === 'show' && shown != null
        ? Math.min(Math.max(0, shown.top - ask.under), Math.max(0, content - tall))
        : next.offset;
    stand.current = { offset: to, tall, spots, drops: next.drops };
    if (Math.abs(to - offset) > SAME) list.to(to);
    if (!alike(next.drops, drops)) setDrops(next.drops);
    next.moved.forEach((key) => all.guardOf(key).shut());
    const tops = new Map([...spots].map(([key, { top }]) => [key, top + (next.drops[key] ?? 0)]));
    if ([...tops].some(([key, top]) => all.topOf(key) !== top)) all.place(tops);
  };

  useLayoutEffect(hold);
  const latest = useRef(hold);
  useLayoutEffect(() => {
    latest.current = hold;
  });
  useEffect(
    () =>
      list?.watch(() => {
        if (stand.current == null || asked.current != null) latest.current();
        else stand.current = { ...stand.current, ...list.at() };
      }),
    [list],
  );

  useImperativeHandle(ref, () => ({
    show: (name, under, and = null) => {
      const top = stand.current?.spots.get(name)?.top;
      if (list == null || top == null) return;
      const { tall } = list.at();
      const end = list.topOf(and);
      const foot = and == null || end == null ? 0 : end + and.getBoundingClientRect().height;
      const to = Math.max(top - under, foot + under - tall);
      list.to(Math.min(Math.max(0, to), Math.max(0, list.content() - tall)));
    },
    remember: (origin) => {
      const now = stand.current;
      if (now != null) kept.current = { stand: now, origin };
    },
    goBack: () => {
      if (kept.current != null) asked.current = { do: 'back' };
    },
  }));

  return (
    <Desk.Provider value={all}>
      <Dropped.Provider value={drops}>
        <View style={style} onLayout={hold}>
          {children}
        </View>
      </Dropped.Provider>
    </Desk.Provider>
  );
}

const START_UNDER = 8;

function inSight({ spots, offset, tall, drops }: Stand, key: string | null): boolean {
  const spot = key == null ? null : spots.get(key);
  if (key == null || spot == null) return false;
  const top = spot.top + (drops[key] ?? 0) - offset;

  return top + spot.tall > 0 && top < tall;
}

const alike = (one: Drops, other: Drops) =>
  Object.keys({ ...one, ...other }).every((key) => one[key] === other[key]);

export function useTop(name: string): number | null {
  const all = useContext(Desk);
  const [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => all?.watch(() => setTop(all.topOf(name))), [all, name]);

  return top;
}

/** A part of the list, which may sit lower in its row than the row begins. */
export function Part({
  name,
  style,
  children,
}: {
  name: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const all = useContext(Desk);
  const drop = useContext(Dropped)[name] ?? 0;

  return (
    <View
      ref={all?.refOf(name)}
      collapsable={false}
      style={[style, drop > 0 && { paddingTop: drop }]}
    >
      {children}
    </View>
  );
}

/** Controls that take no press for a moment after `changes` does, nor one begun before it. */
export function Guarded({
  name = null,
  changes,
  style,
  children,
}: {
  /** The part of the list it is, which its moving guards too. */
  name?: string | null;
  changes: string | number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const all = useContext(Desk);
  const [own] = useState(pressGuard);
  const guard: PressGuard = (name == null ? null : all?.guardOf(name)) ?? own;
  const outer = useContext(Allows);
  const was = useRef(changes);
  useLayoutEffect(() => {
    if (was.current === changes) return;
    was.current = changes;
    guard.shut();
  }, [changes, guard]);
  const allows = () => outer() && guard.allows();

  return (
    <Allows.Provider value={allows}>
      <View
        onTouchStart={guard.down}
        onTouchEnd={guard.up}
        onTouchCancel={guard.up}
        onPointerDown={guard.down}
        onPointerUp={guard.up}
        onPointerLeave={guard.gone}
        onPointerCancel={guard.gone}
        style={style ?? styles.whole}
      >
        {children}
      </View>
    </Allows.Provider>
  );
}

const styles = StyleSheet.create({ whole: { alignSelf: 'stretch' } });
