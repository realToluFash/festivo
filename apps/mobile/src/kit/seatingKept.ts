import type { Seating, SeatingNumbers } from '@soirely/api-client';
import { neverReached } from '@soirely/domain';

export interface KeptPlan {
  seating: Seating;
  numbers: SeatingNumbers | null;
  at: Date;
}

/** The plan each event's Seating last read, held in memory while the app runs, so coming back to Seating offline shows it under the band (sc-5034); nothing is written to the device. */
let kept = new Map<string, KeptPlan>();

export function keepPlan(
  eventId: string,
  plan: { seating: Seating; numbers: SeatingNumbers | null },
  at: Date = new Date(),
): void {
  kept.set(eventId, { ...plan, at });
}

/** A colleague's change or the host's own write: what Seating shows now, still dated by the read it came from. */
export function rekeepPlan(
  eventId: string,
  plan: { seating: Seating; numbers: SeatingNumbers | null },
): void {
  const was = kept.get(eventId);

  if (was != null) kept.set(eventId, { ...plan, at: was.at });
}

export function keptPlan(eventId: string): KeptPlan | null {
  return kept.get(eventId) ?? null;
}

/** A read that never reached Soirely shows the plan last read, dated by that read; any other failure, or no plan read yet, shows that it could not load. */
export function afterFailedRead(error: unknown, eventId: string): KeptPlan | null {
  return neverReached(error) ? keptPlan(eventId) : null;
}

/** Signing out or moving to another organisation: no plan one of them read is shown under the next. */
export function forgetKeptPlans(): void {
  kept = new Map();
}
