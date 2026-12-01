import { ApiError, ApiUnreachableError } from '@soirely/api-client';
import {
  type Freshness,
  NO_ANSWER_MS,
  type SeatPlateOptions,
  answeredWithin,
} from '@soirely/domain';

/** Change a plate's dishes for a table: read, unread when the read failed, or not tried for want of a connection. */
export type PlatesRead = SeatPlateOptions[] | 'unread' | 'offline';

export type PlateDishesState = PlatesRead | 'notAsked' | 'reading';

/** A form that opens on Change a plate, kept through a turn that remounted it, reads the dishes again from the start. */
export const dishesOnOpen = (kind: string | null): PlateDishesState =>
  kind === 'plate' ? 'reading' : 'notAsked';

/** The New dish's place holds the unread line and Try again, and the seats show no reasons, since both come from the read. */
export const dishesUnread = (dishes: PlateDishesState): boolean =>
  dishes === 'unread' || dishes === 'offline';

/** What a Try again answer leaves: offline it reads nothing and the form's connection line shows; a good read is said aloud, as the button it was on goes away. */
export function afterReadAgain(
  was: PlateDishesState,
  answer: PlatesRead,
): { dishes: PlateDishesState; offline: boolean; say: 'read' | 'offline' | null } {
  if (answer === 'offline') return { dishes: was, offline: true, say: 'offline' };
  if (answer === 'unread') return { dishes: answer, offline: false, say: null };

  return { dishes: answer, offline: false, say: 'read' };
}

class PlatesUnanswered extends Error {
  constructor(readonly ms: number) {
    super(`timed out after ${ms / 1000} s`);
  }
}

/** Why a dish read failed, in the log's words: the problem's status, type and title; the wait given up; or the network's own message. */
export function platesReadCause(error: unknown): { status: number | null; cause: string } {
  if (error instanceof ApiError) {
    return { status: error.status, cause: `${error.problem.type} "${error.problem.title}"` };
  }
  if (error instanceof PlatesUnanswered) return { status: null, cause: error.message };
  const reason = error instanceof ApiUnreachableError ? error.cause : error;

  return { status: null, cause: reason instanceof Error ? reason.message : String(reason) };
}

/** Change a plate's dish read (sc-114593): none with No connection; given up after NO_ANSWER_MS, as Floor's strip is; a failure logs its cause, with no guest in the line. */
export async function readPlates(
  where: { eventId: string; table: string },
  load: () => Promise<SeatPlateOptions[]>,
  freshness: () => Freshness,
  log: (line: string) => void = (line) => console.warn(line),
  ms: number = NO_ANSWER_MS,
): Promise<PlatesRead> {
  if (freshness().state === 'noConnection') return 'offline';
  try {
    return await answeredWithin(load(), () => new PlatesUnanswered(ms), ms);
  } catch (error) {
    const { status, cause } = platesReadCause(error);
    const floor = freshness().state === 'noConnection' ? 'No connection' : 'reading';
    log(
      `Change a plate's dish read failed: event ${where.eventId}, table ${where.table}, status ${status ?? 'none'}, ${cause}; Floor ${floor}`,
    );

    return 'unread';
  }
}
