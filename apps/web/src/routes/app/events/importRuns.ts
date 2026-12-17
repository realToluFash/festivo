import type { ImportReversal, ImportRun } from '@soirely/api-client';
import { formatEventClock } from '@soirely/domain';

export type RunState =
  | { kind: 'reversible'; until: Date; start: boolean }
  | { kind: 'late'; start: boolean }
  | { kind: 'nothing' }
  | { kind: 'reversed'; reversal: ImportReversal };

/** A passed deadline is said before an empty run: past it, whatever else has happened no longer matters to the host (sc-3783, 10 Dec). */
export function runState(run: ImportRun, now: Date): RunState {
  if (run.reversal != null) return { kind: 'reversed', reversal: run.reversal };
  const until = new Date(run.reversibleUntil);
  if (now.getTime() >= until.getTime()) return { kind: 'late', start: run.untilStart };
  if (run.left === 0) return { kind: 'nothing' };

  return { kind: 'reversible', until, start: run.untilStart };
}

/** "2 Nov" and "20:15" in the event's zone, on the 24-hour clock; the year only when it is not this year. */
export function runWhen(
  at: string,
  timeZone: string,
  now: Date,
  locale: string,
): { day: string; time: string } {
  const year = (date: Date) =>
    new Intl.DateTimeFormat(locale, { year: 'numeric', timeZone }).format(date);
  const date = new Date(at);
  const day = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(year(date) === year(now) ? {} : { year: 'numeric' }),
    timeZone,
  }).format(date);

  return { day, time: formatEventClock(date.toISOString(), timeZone, locale) };
}
