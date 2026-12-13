import { type Item, type Party, type Plan, type Room, freedFrom, inside } from './seating.ts';

export const HISTORY_CAP = 100;

export const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/** A step is where an item is, its turn and its size; a name, seats, ends, shape or unusable chairs never are. */
export const PLACE_KEYS = ['x', 'y', 'rot', 'd', 'w', 'l'] as const;

/** sc-4717's tools are each one step, and Renumber and Section change an item's name and section as well as where it is. */
export const TOOL_KEYS = [...PLACE_KEYS, 'name', 'sec'] as const;

export type StepKey = (typeof TOOL_KEYS)[number];

export type Side = Readonly<Record<string, Item | null>>;

export interface Step {
  id: number;
  before: Side;
  after: Side;
  keys: readonly StepKey[];
  /** Guests a deletion moved to Without a seat: its Undo seats them back (sc-57680). */
  freed: readonly Party[];
}

export interface History {
  past: readonly Step[];
  future: readonly Step[];
  next: number;
  /** Each item's version as your own last save left it, null once you deleted it: a different one now is a colleague's change. */
  seen: Readonly<Record<string, number | null>>;
}

export const NO_HISTORY: History = { past: [], future: [], next: 1, seen: {} };

export interface Skip {
  name: string;
  by: string | null;
  gone: boolean;
}

export type Outcome =
  | { kind: 'none' }
  | { kind: 'seatsChanged'; history: History }
  | { kind: 'skippedAll'; skipped: Skip[]; history: History }
  | {
      kind: 'done';
      items: Item[];
      tray: Party[];
      history: History;
      back: string[];
      skipped: Skip[];
    };

export function isPlaceEdit(change: Partial<Item>): boolean {
  const keys = Object.keys(change);

  return keys.length > 0 && keys.every((key) => (PLACE_KEYS as readonly string[]).includes(key));
}

function moved(a: Item, b: Item, keys: readonly StepKey[]): StepKey[] {
  return keys.filter((key) => a[key] !== b[key]);
}

export function stepOf(
  was: readonly Item[],
  now: readonly Item[],
  id: number,
  keys: readonly StepKey[] = PLACE_KEYS,
): Step | null {
  const before: Record<string, Item | null> = {};
  const after: Record<string, Item | null> = {};
  const then = new Map(was.map((item) => [item.id, item]));
  const later = new Map(now.map((item) => [item.id, item]));

  for (const [key, item] of then) {
    const next = later.get(key);

    if (next == null || moved(item, next, keys).length > 0) {
      before[key] = item;
      after[key] = next ?? null;
    }
  }
  for (const [key, item] of later) {
    if (then.has(key)) continue;
    before[key] = null;
    after[key] = item;
  }
  if (Object.keys(after).length === 0) return null;
  const gone = Object.entries(after)
    .filter(([, item]) => item == null)
    .map(([key]) => then.get(key))
    .filter((item) => item != null);

  return { id, before, after, keys, freed: freedFrom(gone) };
}

function written(item: Item, by: string): Item {
  return { ...item, version: (item.version ?? 1) + 1, changedBy: by };
}

function saw(history: History, side: Side): History {
  const seen = { ...history.seen };

  for (const [key, item] of Object.entries(side)) seen[key] = item?.version ?? null;
  return { ...history, seen };
}

export function recorded(history: History, step: Step): History {
  return {
    ...history,
    past: [...history.past, step].slice(-HISTORY_CAP),
    future: [],
    next: Math.max(history.next, step.id) + 1,
  };
}

export function logged<T extends { plan: Plan; hist: History }>(
  now: T,
  next: T,
  by: string,
  was: readonly Item[] = now.plan.items,
  keys: readonly StepKey[] = PLACE_KEYS,
): T {
  const step = stepOf(was, next.plan.items, next.hist.next, keys);

  if (step == null) return next;
  const touched = new Set(Object.keys(step.after));
  const items = next.plan.items.map((item) => (touched.has(item.id) ? written(item, by) : item));
  const wrote = items.filter((item) => touched.has(item.id));
  const after = Object.fromEntries(
    Object.keys(step.after).map((key) => [key, wrote.find((item) => item.id === key) ?? null]),
  );

  return {
    ...next,
    plan: { ...next.plan, items },
    hist: saw(recorded(next.hist, { ...step, after }), after),
  };
}

function same(
  now: Item | undefined,
  expected: Item | null,
  version: number | null | undefined,
): boolean {
  if (expected == null) return now == null;
  return now != null && (now.version ?? 1) === (version ?? expected.version ?? 1);
}

function seated(item: Item | undefined): number {
  return item?.chairs.filter((chair) => chair.state === 'taken').length ?? 0;
}

function applied(
  items: readonly Item[],
  expect: Side,
  target: Side,
  keys: readonly StepKey[],
  by: string,
  seen: History['seen'] = {},
): { items: Item[]; wrote: Item[]; back: string[]; done: string[]; skipped: Skip[] } {
  let list = [...items];
  const wrote: Item[] = [];
  const back: string[] = [];
  const done: string[] = [];
  const skipped: Skip[] = [];

  for (const [key, goal] of Object.entries(target)) {
    const now = list.find((item) => item.id === key);
    const want = expect[key] ?? null;

    if (!same(now, want, seen[key])) {
      skipped.push({
        name: (now ?? want ?? goal)?.name ?? '',
        by: now?.changedBy ?? null,
        gone: now == null,
      });
      continue;
    }
    done.push(key);
    if (goal == null) {
      list = list.filter((item) => item.id !== key);
      continue;
    }
    const changes = want == null ? null : moved(want, goal, keys);
    const made =
      now == null || changes == null
        ? written(goal, by)
        : written({ ...now, ...Object.fromEntries(changes.map((one) => [one, goal[one]])) }, by);

    list = now == null ? [...list, made] : list.map((item) => (item.id === key ? made : item));
    wrote.push(made);
    back.push(key);
  }
  return { items: list, wrote, back, done, skipped };
}

function done(side: Side, keys: readonly string[]): Side {
  return Object.fromEntries(keys.map((key) => [key, side[key] ?? null]));
}

function settled(side: Side, wrote: readonly Item[]): Side {
  return Object.fromEntries(
    Object.entries(side).map(([key, item]) => [key, wrote.find((one) => one.id === key) ?? item]),
  );
}

/** Undo skips what a colleague changed since; it refuses a deletion's whole Undo once a freed guest is seated (sc-57680). */
export function undone(
  history: History,
  items: readonly Item[],
  tray: readonly Party[],
  by: string,
): Outcome {
  const step = history.past.at(-1);

  if (step == null) return { kind: 'none' };
  const rest = { ...history, past: history.past.slice(0, -1) };
  const comesBack = Object.keys(step.before).some(
    (key) => step.before[key] != null && step.after[key] == null,
  );
  const waiting = new Set(tray.map((party) => party.id));
  const goes = Object.keys(step.before).filter(
    (key) => step.before[key] == null && step.after[key] != null,
  );
  const lost =
    (comesBack && step.freed.some((party) => !waiting.has(party.id))) ||
    goes.some((key) => seated(items.find((item) => item.id === key)) > 0);

  if (lost) return { kind: 'seatsChanged', history: rest };
  const out = applied(items, step.after, step.before, step.keys, by, history.seen);

  if (out.done.length === 0) return { kind: 'skippedAll', skipped: out.skipped, history: rest };
  const freed = new Set(comesBack ? step.freed.map((party) => party.id) : []);
  const moving = { ...step, before: settled(step.before, out.wrote) };

  return {
    kind: 'done',
    items: out.items,
    tray: tray.filter((party) => !freed.has(party.id)),
    history: saw({ ...rest, future: [...rest.future, moving] }, done(moving.before, out.done)),
    back: out.back,
    skipped: out.skipped,
  };
}

export function redone(
  history: History,
  items: readonly Item[],
  tray: readonly Party[],
  by: string,
): Outcome {
  const step = history.future.at(-1);

  if (step == null) return { kind: 'none' };
  const rest = { ...history, future: history.future.slice(0, -1) };
  const out = applied(items, step.before, step.after, step.keys, by, history.seen);

  if (out.done.length === 0) return { kind: 'skippedAll', skipped: out.skipped, history: rest };
  const gone = items.filter((item) => out.done.includes(item.id) && step.after[item.id] == null);
  const moving = { ...step, after: settled(step.after, out.wrote) };

  return {
    kind: 'done',
    items: out.items,
    tray: [...tray, ...freedFrom(gone)],
    history: saw({ ...rest, past: [...rest.past, moving] }, done(moving.after, out.done)),
    back: out.back,
    skipped: out.skipped,
  };
}

export interface Kept {
  event: string;
  person: string;
  last: number;
  steps: readonly Step[];
}

export function keptKey(event: string, person: string): string {
  return `soirely.seating.kept.${event}.${person}`;
}

/** The kept steps to offer, or null: nobody else signed in here is offered them, nor anyone without seating.manage, and 7 days after the last step they are dropped without asking. */
export function keptFor(
  kept: Kept | null,
  { event, person, manage, at }: { event: string; person: string; manage: boolean; at: number },
): readonly Step[] | null {
  if (kept == null || kept.event !== event || kept.person !== person || !manage) return null;
  if (at - kept.last > KEEP_MS || kept.steps.length === 0) return null;
  return kept.steps;
}

/** Whether a kept step can still be saved as it was made: an item changed or deleted since (412), one now outside the room, or a deletion of an item somebody now sits in drops it. */
function stillFits(step: Step, items: readonly Item[], room: Room): boolean {
  return Object.entries(step.after).every(([key, goal]) => {
    const now = items.find((item) => item.id === key);
    const want = step.before[key] ?? null;

    if (!same(now, want, undefined)) return false;
    if (goal == null) return seated(now) === 0;
    const at =
      now == null
        ? goal
        : {
            ...now,
            ...Object.fromEntries(
              moved(want ?? goal, goal, step.keys).map((one) => [one, goal[one]]),
            ),
          };

    return inside(at, room);
  });
}

/** Restore: each kept step saved in the order it was made, with the versions it was made against; Restore is then one step in the history. */
export function restored<T extends { plan: Plan; hist: History }>(
  now: T,
  steps: readonly Step[],
  by: string,
): T & { saved: number; dropped: number } {
  const room = now.plan.room;
  let items = [...now.plan.items];
  let saved = 0;

  for (const step of steps) {
    if (room == null || !stillFits(step, items, room)) continue;
    items = applied(items, step.before, step.after, step.keys, by).items;
    saved += 1;
  }
  const after = { ...now, plan: { ...now.plan, items } };
  const step = stepOf(now.plan.items, items, now.hist.next, TOOL_KEYS);

  return {
    ...after,
    hist: step == null ? now.hist : saw(recorded(now.hist, step), step.after),
    saved,
    dropped: steps.length - saved,
  };
}
