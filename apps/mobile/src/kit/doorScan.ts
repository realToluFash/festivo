import {
  ApiError,
  type Arrival,
  type CheckIn,
  type CheckInCompanion,
  type CheckInGuest,
} from '@soirely/api-client';
import { zoneOffsets } from '@soirely/domain';

/** An arrival recorded on this device while it had no connection, sent with its time once it has one (sc-1301). */
export interface WaitingArrival {
  guestId: string;
  at: string;
  by: string | null;
}

/** What a scan brings up: the guest with their companions, or one answer for any code the list does not hold, whichever of the three it was. */
export type ScanRead =
  | {
      kind: 'guest';
      guest: CheckInGuest;
      companions: CheckInCompanion[];
      arrived: Arrival | null;
      notComingSince: string | null;
    }
  | { kind: 'notOnList' };

/** A check-in code is 43 base64url characters; anything else a camera reads (a link, a door code) is not one. */
export function isCheckInCode(read: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/u.test(read);
}

/** The list holds each code's SHA-256 in hex, never the code, so the scanned code's digest finds the guest. */
export function scanned(checkIn: CheckIn, digest: string): ScanRead {
  const guest = checkIn.guests.find(
    (one) => one.erased !== true && one.code != null && one.code === digest,
  );

  return guest == null ? { kind: 'notOnList' } : readOf(guest);
}

function readOf(guest: CheckInGuest): ScanRead {
  return {
    kind: 'guest',
    guest,
    companions: guest.companions,
    arrived: guest.arrival,
    notComingSince: guest.reply === 'notComing' ? guest.repliedAt : null,
  };
}

/** The list as this device shows it: each waiting arrival marked arrived, counted once, so an offline door reads as an online one would. An erased guest shows only the arrival the server has (sc-213108). */
export function withWaiting(checkIn: CheckIn, waiting: readonly WaitingArrival[]): CheckIn {
  if (waiting.length === 0) return checkIn;
  const of = new Map(waiting.map((one) => [one.guestId, one]));
  let added = 0;
  const marked = <T extends { id: string; erased?: boolean; arrival: Arrival | null }>(
    person: T,
  ): T => {
    const mine = of.get(person.id);
    if (mine == null || person.arrival != null || person.erased === true) return person;
    added += 1;

    return { ...person, arrival: { at: mine.at, by: mine.by } };
  };
  const guests = checkIn.guests.map((guest) => ({
    ...marked(guest),
    companions: guest.companions.map(marked),
  }));

  return {
    ...checkIn,
    guests,
    count: { ...checkIn.count, attended: checkIn.count.attended + added },
  };
}

export function waitFor(
  waiting: readonly WaitingArrival[],
  arrival: WaitingArrival,
): WaitingArrival[] {
  return waiting.some((one) => one.guestId === arrival.guestId)
    ? [...waiting]
    : [...waiting, arrival];
}

export function unwait(waiting: readonly WaitingArrival[], guestId: string): WaitingArrival[] {
  return waiting.filter((one) => one.guestId !== guestId);
}

const FOR_GOOD = new Set(['not_found', 'check_in_closed', 'guest_erased']);

export function refusedForGood(error: unknown): boolean {
  return error instanceof ApiError && FOR_GOOD.has(error.code);
}

export function refusedAsErased(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'guest_erased';
}

const PASSES_LATER = new Set([408, 429]);

/** An online Arrived that fails is kept to send later only when it can pass then: a failed connection, a 5xx, 408 or 429. Any other refusal, a 403 included, is not recorded. */
export function passesLater(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  const { status } = error.problem;

  return status >= 500 || PASSES_LATER.has(status);
}

/** Sends each waiting arrival in the order recorded. One the API can never record (the guest gone or erased, the door shut at that time) is dropped; anything else, a 5xx or 429 included, stops, keeping it and the rest. */
export async function sendWaiting(
  waiting: readonly WaitingArrival[],
  send: (arrival: WaitingArrival) => Promise<CheckIn>,
  answered: (arrival: WaitingArrival, erased: boolean) => void | Promise<void> = () => {},
): Promise<{ left: WaitingArrival[]; checkIn: CheckIn | null }> {
  let checkIn: CheckIn | null = null;
  for (const [at, arrival] of waiting.entries()) {
    let erased = false;
    try {
      checkIn = await send(arrival);
    } catch (error) {
      if (!refusedForGood(error)) return { left: waiting.slice(at), checkIn };
      erased = refusedAsErased(error);
    }
    await answered(arrival, erased);
  }

  return { left: [], checkIn };
}

/** Now as the API writes an arrival: RFC 3339 in the event zone's own offset, so a waiting arrival reads at the door's wall clock. */
export function zonedStamp(at: Date, timeZone: string): string {
  const offset = zoneOffsets(timeZone)?.(at.getTime()) ?? 0;
  const wall = new Date(at.getTime() + offset).toISOString().slice(0, 19);
  const minutes = Math.round(Math.abs(offset) / 60_000);
  const hours = String(Math.floor(minutes / 60)).padStart(2, '0');

  return `${wall}${offset < 0 ? '-' : '+'}${hours}:${String(minutes % 60).padStart(2, '0')}`;
}

/** An open result stays on its guest once they are erased, though their code is gone (sc-213108). */
export function rescanned(checkIn: CheckIn, guestId: string): ScanRead {
  const guest = checkIn.guests.find((one) => one.id === guestId);

  return guest == null || (guest.code == null && guest.erased !== true)
    ? { kind: 'notOnList' }
    : readOf(guest);
}
