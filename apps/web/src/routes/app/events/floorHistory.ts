import type {
  SeatingArrangement,
  SeatingPlan,
  SeatingRestoredItem,
  SingleSeat,
  SeatingRow,
  SeatingTable,
  RoomFeature,
} from '@soirely/api-client';

import type { ItemKind } from './seatingItems.ts';

export const HISTORY_CAP = 100;

export interface Spot {
  xCm: number;
  yCm: number;
  rotation?: number;
  widthCm?: number;
  lengthCm?: number;
}

export interface PlaceChange {
  id: string;
  kind: SeatingArrangement['kind'];
  name: string;
  before: Spot;
  after: Spot;
}

export interface NameChange {
  id: string;
  name: string;
  before: string;
  after: string;
}

export interface SectionChange {
  id: string;
  kind: ItemKind;
  name: string;
  before: string | null;
  after: string | null;
}

export interface Made {
  id: string;
  name: string;
  item: SeatingRestoredItem;
}

export type RoomStep =
  | { kind: 'place'; changes: readonly PlaceChange[] }
  | { kind: 'name'; changes: readonly NameChange[] }
  | { kind: 'section'; changes: readonly SectionChange[] }
  | { kind: 'add'; made: readonly Made[] }
  | { kind: 'delete'; made: readonly Made[] }
  | { kind: 'many'; steps: readonly RoomStep[] };

export interface History {
  past: readonly RoomStep[];
  future: readonly RoomStep[];
  /** Each item's version as your own last save left it: a different one now is a colleague's change. */
  seen: Readonly<Record<string, number>>;
}

export const NO_HISTORY: History = { past: [], future: [], seen: {} };

export type Way = 'undo' | 'redo';

export interface Skip {
  name: string;
  by: string | null;
  gone: boolean;
}

export type Act =
  | { act: 'place'; items: readonly (Spot & { id: string; kind: SeatingArrangement['kind'] })[] }
  | { act: 'name'; items: readonly { id: string; name: string }[] }
  | { act: 'section'; items: readonly { id: string; kind: ItemKind; sectionId: string | null }[] }
  | { act: 'remove'; items: readonly Made[]; emptyOnly: boolean }
  | { act: 'restore'; items: readonly Made[]; guests: boolean };

export type Prepared =
  | { kind: 'none' }
  /** Every item was skipped: nothing is sent and the step leaves the history. */
  | { kind: 'skippedAll'; skipped: Skip[]; history: History }
  /** Undo of an add somebody has since been seated in: nothing is sent and the step leaves. */
  | { kind: 'seatsChanged'; history: History }
  | { kind: 'send'; step: RoomStep; acts: Act[]; skipped: Skip[]; way: Way };

type Present = SeatingTable | SeatingRow | SingleSeat | RoomFeature;

function present(plan: SeatingPlan | null, id: string): Present | null {
  if (plan == null) return null;
  return (
    [...plan.tables, ...plan.rows, ...plan.singleSeats, ...plan.features].find(
      (one) => one.id === id,
    ) ?? null
  );
}

function seatedIn(one: Present | null): number {
  return one != null && 'seated' in one ? one.seated.length : 0;
}

export function stepIds(step: RoomStep): string[] {
  switch (step.kind) {
    case 'place':
    case 'name':
    case 'section':
      return step.changes.map((one) => one.id);
    case 'add':
    case 'delete':
      return step.made.map((one) => one.id);
    case 'many':
      return step.steps.flatMap(stepIds);
  }
}

/** A new step: Redo empties, the oldest past the cap goes, and what it saved is your own. */
export function recorded(history: History, step: RoomStep, plan: SeatingPlan | null): History {
  if (stepIds(step).length === 0) return history;
  return saw(
    { ...history, past: [...history.past, step].slice(-HISTORY_CAP), future: [] },
    stepIds(step),
    plan,
  );
}

export function saw(history: History, ids: readonly string[], plan: SeatingPlan | null): History {
  const seen = { ...history.seen };

  for (const id of ids) {
    const one = present(plan, id);

    if (one == null) delete seen[id];
    else seen[id] = one.version;
  }
  return { ...history, seen };
}

function unchanged(
  history: History,
  plan: SeatingPlan | null,
  id: string,
  name: string,
): Skip | null {
  const now = present(plan, id);

  if (now == null) return { name, by: null, gone: true };
  const mine = history.seen[id];

  return mine == null || mine === now.version ? null : { name, by: now.changedBy, gone: false };
}

function changedSpot(from: Spot, to: Spot): Spot {
  const turned = (['rotation', 'widthCm', 'lengthCm'] as const).filter(
    (key) => to[key] != null && to[key] !== from[key],
  );

  return { xCm: to.xCm, yCm: to.yCm, ...Object.fromEntries(turned.map((key) => [key, to[key]])) };
}

function prepareOne(
  step: RoomStep,
  way: Way,
  plan: SeatingPlan | null,
  history: History,
): { step: RoomStep | null; acts: Act[]; skipped: Skip[]; seatsChanged: boolean } {
  const back = way === 'undo';
  const skipped: Skip[] = [];
  const kept = <T extends { id: string; name: string }>(list: readonly T[]) =>
    list.filter((one) => {
      const skip = unchanged(history, plan, one.id, one.name);

      if (skip != null) skipped.push(skip);
      return skip == null;
    });

  switch (step.kind) {
    case 'place': {
      const changes = kept(step.changes);

      return {
        step: changes.length === 0 ? null : { kind: 'place', changes },
        acts:
          changes.length === 0
            ? []
            : [
                {
                  act: 'place',
                  items: changes.map((one) => ({
                    id: one.id,
                    kind: one.kind,
                    ...changedSpot(back ? one.after : one.before, back ? one.before : one.after),
                  })),
                },
              ],
        skipped,
        seatsChanged: false,
      };
    }
    case 'name': {
      const changes = kept(step.changes);

      return {
        step: changes.length === 0 ? null : { kind: 'name', changes },
        acts:
          changes.length === 0
            ? []
            : [
                {
                  act: 'name',
                  items: changes.map((one) => ({
                    id: one.id,
                    name: back ? one.before : one.after,
                  })),
                },
              ],
        skipped,
        seatsChanged: false,
      };
    }
    case 'section': {
      const changes = kept(step.changes);

      return {
        step: changes.length === 0 ? null : { kind: 'section', changes },
        acts:
          changes.length === 0
            ? []
            : [
                {
                  act: 'section',
                  items: changes.map((one) => ({
                    id: one.id,
                    kind: one.kind,
                    sectionId: back ? one.before : one.after,
                  })),
                },
              ],
        skipped,
        seatsChanged: false,
      };
    }
    case 'add':
    case 'delete': {
      const removing = (step.kind === 'add') === back;

      if (!removing)
        return {
          step,
          acts: [{ act: 'restore', items: step.made, guests: step.kind === 'delete' }],
          skipped,
          seatsChanged: false,
        };
      const made = kept(step.made);
      const emptyOnly = step.kind === 'add';

      return {
        step: made.length === 0 ? null : { ...step, made },
        acts: made.length === 0 ? [] : [{ act: 'remove', items: made, emptyOnly }],
        skipped,
        seatsChanged: emptyOnly && made.some((one) => seatedIn(present(plan, one.id)) > 0),
      };
    }
    case 'many': {
      const order = back ? [...step.steps].reverse() : step.steps;
      const parts = order.map((one) => prepareOne(one, way, plan, history));
      const steps = parts.flatMap((one) => (one.step == null ? [] : [one.step]));

      return {
        step: steps.length === 0 ? null : { kind: 'many', steps: back ? steps.reverse() : steps },
        acts: parts.flatMap((one) => one.acts),
        skipped: parts.flatMap((one) => one.skipped),
        seatsChanged: parts.some((one) => one.seatsChanged),
      };
    }
  }
}

export function prepared(history: History, way: Way, plan: SeatingPlan | null): Prepared {
  const from = way === 'undo' ? history.past : history.future;
  const step = from.at(-1);

  if (step == null) return { kind: 'none' };
  const rest: History =
    way === 'undo'
      ? { ...history, past: history.past.slice(0, -1) }
      : { ...history, future: history.future.slice(0, -1) };
  const out = prepareOne(step, way, plan, history);

  if (out.seatsChanged) return { kind: 'seatsChanged', history: rest };
  if (out.step == null) return { kind: 'skippedAll', skipped: out.skipped, history: rest };
  return { kind: 'send', step: out.step, acts: out.acts, skipped: out.skipped, way };
}

/** The step went through: it moves to the other side, its items are your own again, and items put back under new ids are known by them. */
export function stepped(
  history: History,
  done: Extract<Prepared, { kind: 'send' }>,
  plan: SeatingPlan | null,
  renamed: Readonly<Record<string, string>>,
  remade: Readonly<Record<string, SeatingRestoredItem>> = {},
): History {
  const rest =
    done.way === 'undo'
      ? { ...history, past: history.past.slice(0, -1) }
      : { ...history, future: history.future.slice(0, -1) };
  const step = remapStep(withRemade(done.step, remade), renamed);
  const moved =
    done.way === 'undo'
      ? { ...rest, future: [...rest.future, step] }
      : { ...rest, past: [...rest.past, step] };

  return saw(remapped(moved, renamed), stepIds(step), plan);
}

export function dropped(history: History, way: Way): History {
  return way === 'undo'
    ? { ...history, past: history.past.slice(0, -1) }
    : { ...history, future: history.future.slice(0, -1) };
}

function withRemade(
  step: RoomStep,
  remade: Readonly<Record<string, SeatingRestoredItem>>,
): RoomStep {
  switch (step.kind) {
    case 'add':
    case 'delete':
      return {
        ...step,
        made: step.made.map((one) => ({ ...one, item: remade[one.id] ?? one.item })),
      };
    case 'many':
      return { ...step, steps: step.steps.map((one) => withRemade(one, remade)) };
    default:
      return step;
  }
}

function remapId(id: string, renamed: Readonly<Record<string, string>>): string {
  return renamed[id] ?? id;
}

export function remapStep(step: RoomStep, renamed: Readonly<Record<string, string>>): RoomStep {
  if (Object.keys(renamed).length === 0) return step;
  switch (step.kind) {
    case 'place':
      return {
        ...step,
        changes: step.changes.map((one) => ({ ...one, id: remapId(one.id, renamed) })),
      };
    case 'name':
      return {
        ...step,
        changes: step.changes.map((one) => ({ ...one, id: remapId(one.id, renamed) })),
      };
    case 'section':
      return {
        ...step,
        changes: step.changes.map((one) => ({ ...one, id: remapId(one.id, renamed) })),
      };
    case 'add':
    case 'delete':
      return { ...step, made: step.made.map((one) => ({ ...one, id: remapId(one.id, renamed) })) };
    case 'many':
      return { ...step, steps: step.steps.map((one) => remapStep(one, renamed)) };
  }
}

export function remapped(history: History, renamed: Readonly<Record<string, string>>): History {
  if (Object.keys(renamed).length === 0) return history;
  return {
    past: history.past.map((one) => remapStep(one, renamed)),
    future: history.future.map((one) => remapStep(one, renamed)),
    seen: Object.fromEntries(
      Object.entries(history.seen).map(([id, version]) => [remapId(id, renamed), version]),
    ),
  };
}

export function shownBy(step: RoomStep, way: Way): string[] {
  switch (step.kind) {
    case 'place':
    case 'name':
    case 'section':
      return step.changes.map((one) => one.id);
    case 'add':
      return way === 'undo' ? [] : step.made.map((one) => one.id);
    case 'delete':
      return way === 'undo' ? step.made.map((one) => one.id) : [];
    case 'many':
      return step.steps.flatMap((one) => shownBy(one, way));
  }
}

export function spotOf(one: SeatingArrangement): Spot {
  return {
    xCm: one.xCm,
    yCm: one.yCm,
    ...(one.rotation == null ? {} : { rotation: one.rotation }),
    ...(one.widthCm == null ? {} : { widthCm: one.widthCm }),
    ...(one.lengthCm == null ? {} : { lengthCm: one.lengthCm }),
  };
}

export function spotOfItem(
  one: SeatingTable | SeatingRow | SingleSeat | RoomFeature,
  kind: SeatingArrangement['kind'],
): Spot {
  const at = { xCm: one.xCm, yCm: one.yCm };

  if (kind === 'seat' || !('rotation' in one)) return at;
  if (kind === 'row') return { ...at, rotation: one.rotation };
  return 'widthCm' in one
    ? { ...at, rotation: one.rotation, widthCm: one.widthCm, lengthCm: one.lengthCm }
    : { ...at, rotation: one.rotation };
}

export function placeStep(
  plan: SeatingPlan | null,
  after: readonly SeatingArrangement[],
  nameOf: (id: string) => string,
): RoomStep | null {
  const changes = after.flatMap((to): PlaceChange[] => {
    const from = present(plan, to.id);

    if (from == null) return [];
    const was = spotOfItem(from, to.kind);
    const now = { ...was, ...spotOf(to) };
    const keys = Object.keys(now) as (keyof Spot)[];

    return keys.every((key) => was[key] === now[key])
      ? []
      : [{ id: to.id, kind: to.kind, name: nameOf(to.id), before: was, after: now }];
  });

  return changes.length === 0 ? null : { kind: 'place', changes };
}

/** A size or turn saved from a panel, as one step against the plan before it is sent. */
export function panelStep(
  plan: SeatingPlan | null,
  kind: SeatingArrangement['kind'],
  id: string,
  to: Partial<Spot>,
  nameOf: (id: string) => string,
): RoomStep | null {
  const from = present(plan, id);

  return from == null
    ? null
    : placeStep(
        plan,
        [{ id, kind, version: from.version, ...spotOfItem(from, kind), ...to }],
        nameOf,
      );
}

export function madeBack(step: RoomStep): boolean {
  return (
    step.kind === 'add' ||
    step.kind === 'delete' ||
    (step.kind === 'many' && step.steps.some(madeBack))
  );
}
