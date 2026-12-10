import {
  type Seating,
  type SeatingNumbers,
  asSeating,
  asSeatingNumbers,
} from '@soirely/api-client';

/** What one message on the plan's seating topic asks of a plan that is open (sc-5034): a colleague's plan to show, the room's numbers, or, for anything else, a reading of the plan again, as the web's does. */
export type PlanHeard =
  | { kind: 'seating'; seating: Seating }
  | { kind: 'numbers'; numbers: SeatingNumbers }
  | { kind: 'reread' };

export function planHeard(data: string | null): PlanHeard {
  let raw: unknown = null;
  try {
    raw = data == null ? null : JSON.parse(data);
  } catch {
    raw = null;
  }
  const numbers = asSeatingNumbers(raw);
  if (numbers != null) return { kind: 'numbers', numbers };
  const seating = asSeating(raw);

  return seating == null ? { kind: 'reread' } : { kind: 'seating', seating };
}
