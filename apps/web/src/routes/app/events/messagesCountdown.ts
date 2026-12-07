import { type Counting, countdownDeadline, countdownHeld } from '@soirely/domain';

export const SECONDS = 10;

function secondsLeft(sendsAt: string, now: Date): number {
  return Math.min(SECONDS, Math.max(0, Math.ceil((Date.parse(sendsAt) - now.getTime()) / 1000)));
}

/** What its countdown reads (sc-134137): held while a Cancel is on its way, otherwise the seconds left from when it showed. */
export function countdownReads(message: Counting, now: Date): number {
  const until = countdownDeadline(message);

  return countdownHeld(message) ?? (until == null ? 0 : secondsLeft(until, now));
}
