import { ApiError } from '@soirely/api-client';
import {
  type FloorRead,
  type HowItsGoingRead,
  type RunOutPanelRead,
  roomAlerts,
} from '@soirely/domain';

type Target = { courseId: string; item: string };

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
  if ('kitchen' in source && source.course != null) {
    for (const item of source.kitchen) {
      if (item.state !== 'runOut') continue;
      const target = { courseId: item.course?.id ?? source.course.id, item: item.key };
      targets.set(keyOf(target), target);
    }
  }

  return [...targets.values()];
}

export function runOutReads(fetch: (target: Target) => Promise<RunOutPanelRead>) {
  const saved = new Map<string, RunOutPanelRead>();
  const pending = new Map<string, Promise<RunOutPanelRead>>();

  function read(target: Target, fresh = false): Promise<RunOutPanelRead> {
    const key = keyOf(target);
    const inFlight = pending.get(key);
    if (!fresh && inFlight != null) return inFlight;

    const request = fetch(target)
      .then((panel) => {
        if (pending.get(key) === request) saved.set(key, panel);
        return panel;
      })
      .catch((error: unknown) => {
        if (pending.get(key) === request && error instanceof ApiError && error.status < 500)
          saved.delete(key);
        throw error;
      })
      .finally(() => {
        if (pending.get(key) === request) pending.delete(key);
      });
    pending.set(key, request);
    return request;
  }

  return {
    read,
    open: async (target: Target, online: boolean): Promise<RunOutPanelRead> => {
      if (!online) {
        const panel = saved.get(keyOf(target));
        if (panel != null) return panel;
      }
      return read(target);
    },
    warm: (targets: Target[], online: boolean) => {
      const keys = new Set(targets.map(keyOf));
      for (const key of saved.keys()) if (!keys.has(key)) saved.delete(key);
      for (const key of pending.keys()) if (!keys.has(key)) pending.delete(key);
      if (online) for (const target of targets) void read(target).catch(() => {});
    },
  };
}
