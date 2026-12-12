import { serverClock } from './serverClock.ts';

export const COUNTDOWN_SECONDS = 10;

/** A message in its ten seconds, as both clients hold it: Soirely's time for it, which moves sooner once its countdown shows (sc-134137). */
export type Counting = { id: string; sendsAt: string | null };

/** Each countdown this page has shown: when its ten seconds end, Soirely's time for it when it showed, and the clock's offset then, which it keeps so a later measure of the clock never moves it. */
const shownHere = new Map<string, { until: number; from: number; offset: number }>();

/** The second a Cancel on its way holds a countdown at, Soirely's time for it then, and the device time the hold gives up at, by message. */
const heldHere = new Map<string, { at: number; upTo: number; until: number }>();

/** Soirely's time for it lies between the two noted, or it belongs to another Send now on the same message. */
function shownOf(message: Counting) {
  const shown = shownHere.get(message.id);
  const sendsAt = message.sendsAt == null ? null : Date.parse(message.sendsAt);

  return shown == null || sendsAt == null || sendsAt > shown.from || sendsAt < shown.until
    ? null
    : shown;
}

/** The countdown is on the screen: its ten seconds start now, unless it showed here already. */
export function countdownShows(message: Counting): void {
  if (message.sendsAt == null || shownOf(message) != null) return;
  const from = Date.parse(message.sendsAt);

  shownHere.set(message.id, {
    until: Math.min(from, serverClock.now().getTime() + COUNTDOWN_SECONDS * 1000),
    from,
    offset: serverClock.offset(),
  });
}

/** When a message in its ten seconds goes, as the host sees it: ten seconds from when its countdown first showed here, never later than Soirely's time. */
export function countdownDeadline(message: Counting): string | null {
  const shown = shownOf(message);

  return shown == null ? message.sendsAt : new Date(shown.until).toISOString();
}

/** The second its countdown holds at while a Cancel is on its way, if one is; a later Send now on the same message is not held. */
export function countdownHeld(message: Counting): number | undefined {
  const held = heldHere.get(message.id);

  return held == null ||
    message.sendsAt == null ||
    Date.parse(message.sendsAt) > held.upTo ||
    serverClock.device() >= held.until
    ? undefined
    : held.at;
}

/** A Cancel is on its way: the countdown holds at `at` until Soirely answers, or for `ms` at most, so a hold never outlasts the Cancel's own wait (sc-138230); null lets it carry on. */
export function holdCountdown(message: Counting, at: number | null, ms = Infinity): void {
  if (at == null || message.sendsAt == null) heldHere.delete(message.id);
  else
    heldHere.set(message.id, {
      at,
      upTo: Date.parse(message.sendsAt),
      until: serverClock.device() + ms,
    });
}

export function countdownLeft(until: string, now: number, lowest = 0): number {
  const left = Math.ceil((Date.parse(until) - now) / 1000);

  return Math.min(COUNTDOWN_SECONDS, Math.max(lowest, left));
}

/** Read from the clock itself, so a caller's earlier `now` never meets a newer offset: a countdown already showing runs on the device's seconds from the offset it showed with (sc-134137). */
export function countdownReads(message: Counting, { lowest = 0 } = {}): number {
  return countdownHeld(message) ?? countdownUnheld(message, lowest);
}

/** Its ten seconds have run out, whether or not a Cancel on its way still holds the second it shows (sc-151896). */
export function countdownRunOut(message: Counting): boolean {
  return countdownUnheld(message, 0) <= 0;
}

function countdownUnheld(message: Counting, lowest: number): number {
  const shown = shownOf(message);
  if (shown != null)
    return countdownLeft(
      new Date(shown.until).toISOString(),
      serverClock.device() + shown.offset,
      lowest,
    );

  return message.sendsAt == null
    ? lowest
    : countdownLeft(message.sendsAt, serverClock.now().getTime(), lowest);
}

/** What a countdown says now: its second, with Cancel beside it, or Sending… with no Cancel once its ten seconds are over. A Cancel on its way holds it at its second, so a held countdown never reads Sending… (sc-134137). */
export type CountdownNow = { sending: false; count: number } | { sending: true };

export function countdownNow(message: Counting): CountdownNow {
  return countdownReads(message) <= 0
    ? { sending: true }
    : { sending: false, count: countdownReads(message, { lowest: 1 }) };
}

/** The moments each countdown's second changes, its end included, on Soirely's clock as it now reads, so a list row times them with `serverClock.now()` and counts down with its message. */
export function countdownEdges(messages: readonly Counting[]): number[] {
  return messages.flatMap((message) => {
    const shown = shownOf(message);
    const end =
      shown != null
        ? shown.until - shown.offset + serverClock.offset()
        : message.sendsAt == null
          ? null
          : Date.parse(message.sendsAt);

    return end == null
      ? []
      : Array.from({ length: COUNTDOWN_SECONDS }, (_, back) => end - back * 1000);
  });
}

export function forgetCountdowns(): void {
  shownHere.clear();
  heldHere.clear();
}
