import type { SeatingArrangement } from '@soirely/api-client';

const PREFIX = 'soirely:floorKept:';
export const KEPT_DAYS = 7;
const DAY_MS = 86_400_000;

export type KeptItem = SeatingArrangement & { version: number };

export interface KeptRef {
  kind: 'table' | 'row' | 'seat';
  id: string;
  version: number;
}

/** A step not yet saved, with the versions it was made against (sc-5029): a move, turn or resize, or a deletion. */
export interface KeptStep {
  token: string;
  items: readonly KeptItem[];
  deletes?: readonly KeptRef[];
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

    if (now - kept.at < KEPT_DAYS * DAY_MS && kept.steps.length > 0) return kept;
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
  const kept = read(eventId, userId, now);

  if (kept == null) return;
  write(eventId, userId, { ...kept, steps: kept.steps.filter((one) => one.token !== token) });
}

/** A deletion that saved is no longer waiting in any kept step, whichever items that step was made of (sc-5029). */
export function forgetDeleted(
  eventId: string,
  userId: string,
  ids: readonly string[],
  now = Date.now(),
): void {
  const kept = read(eventId, userId, now);

  if (kept == null) return;
  const steps = kept.steps
    .map((one) =>
      one.deletes == null
        ? one
        : { ...one, deletes: one.deletes.filter((ref) => !ids.includes(ref.id)) },
    )
    .filter((one) => one.items.length > 0 || (one.deletes?.length ?? 0) > 0);

  write(eventId, userId, { ...kept, steps });
}

export function forgetKept(eventId: string, userId: string): void {
  try {
    storage()?.removeItem(keyOf(eventId, userId));
  } catch {
    // Nothing was kept that could be read either.
  }
}
