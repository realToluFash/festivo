import { serverClock } from './serverClock.ts';

export const COUNTDOWN_SECONDS = 10;

/** A message in its ten seconds, as both clients hold it: Soirely's time for it, and when Soirely first heard a page show its countdown, after which that time runs from then (sc-134137). */
export type Counting = { id: string; sendsAt: string | null; countdownShownAt?: string | null };

type Shown = { until: number; from: number; offset: number; reported: string | null };

/** Each countdown this page has shown: when its ten seconds end, Soirely's time for it when it showed, the clock's offset then, which it keeps so a later measure of the clock never moves it, and when Soirely first heard of it, once this page knows. */
const shownHere = new Map<string, Shown>();

/** The second a Cancel on its way holds a countdown at, the countdown it holds, Soirely's time for it then, and the device time the hold gives up at, by message. */
const heldHere = new Map<
  string,
  { at: number; shown: Shown | null; upTo: number; until: number }
>();

/** The same countdown, or another Send now on the same message, answered alike whatever the caller holds: one heard of after this one would have gone, or, unreported, with a time of its own, is another. */
function shownOf(message: Counting) {
  const shown = shownHere.get(message.id);
  const reported = message.countdownShownAt ?? null;
  if (shown == null || message.sendsAt == null) return null;
  if (reported == null) return Date.parse(message.sendsAt) === shown.from ? shown : null;
  const same =
    shown.reported == null ? Date.parse(reported) <= shown.from : reported === shown.reported;

  return same ? shown : null;
}

/** The countdown is on the screen: its ten seconds start now, unless it showed here already, or Soirely's time for it has passed, when it has gone. One that another page already showed ends no later than Soirely's time for it. */
export function countdownShows(message: Counting): void {
  if (message.sendsAt == null || shownOf(message) != null) return;
  const from = Date.parse(message.sendsAt);
  const now = serverClock.now().getTime();
  if (from <= now) return;
  const reported = message.countdownShownAt ?? null;
  const tenFromNow = now + COUNTDOWN_SECONDS * 1000;

  shownHere.set(message.id, {
    until: reported == null ? tenFromNow : Math.min(from, tenFromNow),
    from,
    offset: serverClock.offset(),
    reported,
  });
}

/** Soirely refused its report because it has gone: its countdown ends now, and reads Sending… with no Cancel (Decided, 12 Dec, on qa6's #158345). */
export function countdownGone(message: Counting): void {
  const shown = shownOf(message);
  if (shown != null) shown.until = Math.min(shown.until, serverClock.device() + shown.offset);
}

/** When a message in its ten seconds goes, as the host sees it: ten seconds from when its countdown first showed here, never later than Soirely's time for one another page showed first. */
export function countdownDeadline(message: Counting): string | null {
  const shown = shownOf(message);

  return shown == null ? message.sendsAt : new Date(shown.until).toISOString();
}

/** The second its countdown holds at while a Cancel is on its way, if one is; a later Send now on the same message is not held. */
export function countdownHeld(message: Counting): number | undefined {
  const held = heldHere.get(message.id);
  if (held == null || message.sendsAt == null || serverClock.device() >= held.until)
    return undefined;
  const same =
    held.shown == null ? Date.parse(message.sendsAt) <= held.upTo : shownOf(message) === held.shown;

  return same ? held.at : undefined;
}

/** A Cancel is on its way: the countdown holds at `at` until Soirely answers, or for `ms` at most, so a hold never outlasts the Cancel's own wait (sc-138230); null lets it carry on. */
export function holdCountdown(message: Counting, at: number | null, ms = Infinity): void {
  if (at == null || message.sendsAt == null) heldHere.delete(message.id);
  else
    heldHere.set(message.id, {
      at,
      shown: shownOf(message),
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

/** The box after a Cancel in the ten seconds: the cancelled words, then a blank line and what the box already held, which blank counts as nothing (Decided, 14 Dec, on lead's #172096). */
export function backInTheBox(cancelled: string, held: string): string {
  return held.trim() === '' ? cancelled : `${cancelled}\n\n${held}`;
}
