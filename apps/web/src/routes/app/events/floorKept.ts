import type { SeatingArrangement } from '@soirely/api-client';

const PREFIX = 'soirely:floorKept:';
export const KEPT_DAYS = 7;
const DAY_MS = 86_400_000;

export type KeptItem = SeatingArrangement & { version: number };

export interface KeptStep {
  token: string;
  items: readonly KeptItem[];
}

interface Stored {
  at: number;
  steps: KeptStep[];
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** One per event and person, so whoever else signs in on this device is never offered them. */
function keyOf(eventId: string, userId: string): string {
  return `${PREFIX}${eventId}:${userId}`;
}

function read(eventId: string, userId: string, now: number): Stored | null {
  const key = keyOf(eventId, userId);

  try {
    const raw = storage()?.getItem(key);

    if (raw == null) return null;
    const kept = JSON.parse(raw) as Stored;

    if (now - kept.at < KEPT_DAYS * DAY_MS) {
      const steps = kept.steps.filter((step) => step.items.length > 0);

      if (steps.length !== kept.steps.length) write(eventId, userId, { ...kept, steps });
      if (steps.length > 0) return { ...kept, steps };
    }
  } catch {
    // A set that does not read is cleared below, as an expired one is.
  }
  forgetKept(eventId, userId);
  return null;
}

function write(eventId: string, userId: string, kept: Stored): void {
  try {
    if (kept.steps.length === 0) storage()?.removeItem(keyOf(eventId, userId));
    else storage()?.setItem(keyOf(eventId, userId), JSON.stringify(kept));
  } catch {
    // A device that will not store them keeps them only while the page is open.
  }
}

export function keptSteps(eventId: string, userId: string, now = Date.now()): KeptStep[] {
  return read(eventId, userId, now)?.steps ?? [];
}

/** Keeping a step again replaces it, and the seven days run from the last one kept. */
export function keepStep(eventId: string, userId: string, step: KeptStep, now = Date.now()): void {
  const steps = (read(eventId, userId, now)?.steps ?? []).filter((one) => one.token !== step.token);

  write(eventId, userId, { at: now, steps: [...steps, step] });
}

export function forgetStep(eventId: string, userId: string, token: string, now = Date.now()): void {
  updateKeptSteps(eventId, userId, (steps) => steps.filter((step) => step.token !== token), now);
}

export function updateKeptSteps(
  eventId: string,
  userId: string,
  update: (steps: readonly KeptStep[]) => KeptStep[],
  now = Date.now(),
): void {
  const kept = read(eventId, userId, now);

  if (kept == null) return;
  write(eventId, userId, { ...kept, steps: update(kept.steps) });
}

export function forgetKept(eventId: string, userId: string): void {
  try {
    storage()?.removeItem(keyOf(eventId, userId));
  } catch {
    // Nothing was kept that could be read either.
  }
}
