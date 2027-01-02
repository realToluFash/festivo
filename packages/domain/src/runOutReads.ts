import type { RunOutPanelRead, HowItsGoingRead } from './howItsGoing.ts';
import type { FloorRead } from './serviceFloor.ts';
import { roomAlerts } from './serviceRoomPlan.ts';

type Target = { courseId: string; item: string; markedAt?: string | undefined };

export interface RunOutSnapshot {
  read: RunOutPanelRead;
  asOf: Date;
}

export function isRunOutReadRefusal(error: unknown): boolean {
  return (
    error instanceof Error &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status < 500
  );
}

function keyOf({ courseId, item }: Target): string {
  return JSON.stringify([courseId, item]);
}

export function runOutTargets(source: FloorRead | HowItsGoingRead | null): Target[] {
  if (source == null) return [];
  if ('manage' in source && !source.manage) return [];

  const targets = new Map<string, Target>();
  const alerts = 'manage' in source ? roomAlerts(source) : source.alerts;
  for (const alert of alerts) {
    if (alert.kind !== 'runOut') continue;
    const target = { courseId: alert.course.id, item: alert.item.key };
    targets.set(keyOf(target), target);
  }
  function addItem(
    courseId: string,
    item: { key: string; state: string; runOut?: { at: string } | null },
  ): void {
    if (item.state !== 'runOut') return;
    const target = { courseId, item: item.key, markedAt: item.runOut?.at };
    targets.set(keyOf(target), target);
  }
  if ('manage' in source) {
    for (const { course, items } of source.courses) {
      for (const item of items) addItem(course.id, item);
    }
  } else if (source.course != null) {
    for (const item of source.kitchen) addItem(item.course?.id ?? source.course.id, item);
  }

  return [...targets.values()];
}

export function runOutReads(fetch: (target: Target) => Promise<RunOutPanelRead>) {
  const saved = new Map<string, RunOutSnapshot>();
  const pending = new Map<string, Promise<RunOutSnapshot>>();
  let known = new Map<string, Target>();

  function forget(key: string): void {
    saved.delete(key);
    pending.delete(key);
  }

  function read(target: Target, fresh = false): Promise<RunOutSnapshot> {
    const key = keyOf(target);
    const inFlight = pending.get(key);
    if (!fresh && inFlight != null) return inFlight;

    const request = fetch(target)
      .then((panel) => {
        const snapshot = { read: panel, asOf: new Date() };
        if (pending.get(key) === request) saved.set(key, snapshot);
        return snapshot;
      })
      .catch((error: unknown) => {
        if (pending.get(key) === request && isRunOutReadRefusal(error)) saved.delete(key);
        throw error;
      })
      .finally(() => {
        if (pending.get(key) === request) pending.delete(key);
      });
    pending.set(key, request);
    return request;
  }

  const cached = (target: Target): RunOutSnapshot | null => saved.get(keyOf(target)) ?? null;

  return {
    read,
    cached,
    open: async (target: Target, online: boolean): Promise<RunOutSnapshot | null> =>
      online ? read(target) : cached(target),
    forget: (target: Target) => forget(keyOf(target)),
    warm: (targets: Target[], online: boolean) => {
      const current = new Map(targets.map((target) => [keyOf(target), target]));
      for (const key of new Set([...saved.keys(), ...pending.keys()])) {
        const target = current.get(key);
        if (target == null) {
          forget(key);
          continue;
        }
        const markedAt = target.markedAt;
        const cachedAt = saved.get(key)?.read.runOut.at;
        const previousAt = known.get(key)?.markedAt;
        if (
          markedAt != null &&
          ((cachedAt != null && Date.parse(cachedAt) < Date.parse(markedAt)) ||
            (previousAt != null && Date.parse(previousAt) < Date.parse(markedAt)))
        )
          forget(key);
      }
      known = current;
      if (online) for (const target of targets) void read(target).catch(() => {});
    },
  };
}
