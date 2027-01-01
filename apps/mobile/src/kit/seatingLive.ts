import {
  type Seating,
  type SeatingNumbers,
  asSeating,
  asSeatingNumbers,
} from '@soirely/api-client';
import { keepAccessRequests } from '@soirely/domain';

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

/** A plan on screen with a colleague's change on it: the plan or the room's numbers replaced, and everything else the screen holds kept, so the pick, the open row and the scroll stay as they were (sc-5034). A plan not yet read stays unread. */
export function withHeard<L extends { kind: string; seating?: Seating }>(
  was: L,
  heard: Exclude<PlanHeard, { kind: 'reread' }>,
): L {
  if (was.kind !== 'loaded') return was;

  return heard.kind === 'seating'
    ? { ...was, seating: keepAccessRequests(heard.seating, was.seating ?? null) }
    : { ...was, numbers: heard.numbers };
}
