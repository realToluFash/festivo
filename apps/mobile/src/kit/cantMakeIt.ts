import { ApiError, type OwnShift } from '@soirely/api-client';
import { formatWallClock, slotWords, wallOfZoned } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** The category S3 carries while a shift that day is still to mark, and its one button (sc-112423); the API names the category. */
export const SHIFT_REMINDER_ACTIONS = 'shift_reminder';
export const CANT_MAKE_IT_ACTION = 'cant_make_it';

/** The route params Your night reads: the day S3 was for, and whether its Can't make it was pressed. */
export const REMINDER_DAY = 'day';
export const ASK_ON_ARRIVAL = 'ask';

const wallInstant = (at: string) => `${wallOfZoned(at)}:00Z`;

/** sc-4333's shift line on the event's wall clock: the start's weekday, the end's only on another day, the date too on a long event. */
export function ownShiftLine(
  t: TFunction,
  shift: { startsAt: string; endsAt: string },
  longEvent: boolean,
  locale: string,
): string {
  const clock = { timeZone: 'UTC', locale, long: longEvent };

  return t('myNight.cantMakeIt.line', {
    start: slotWords(wallInstant(shift.startsAt), null, clock),
    end: slotWords(wallInstant(shift.endsAt), wallInstant(shift.startsAt), clock),
  });
}

/** "This link works from {time} on {day}.", on the event's wall clock, as the closed link page has it (sc-112434). */
export function opensLine(t: TFunction, from: string, locale: string): string {
  const wall = wallOfZoned(from);
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${wall.slice(0, 10)}T00:00Z`));

  return t('myNight.cantMakeIt.notYetTitle', { time: formatWallClock(wall, locale), day });
}

export type Refusal = 'over' | 'started';

/** What a refused press says: the event over, or else the shift started. */
export function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;

  return error.is('event_concluded') ? 'over' : 'started';
}

/** Where the reminder's action lands: with exactly one shift that day still to mark its question is open; with several, none is. */
export function askOnArrival(shifts: readonly OwnShift[], day: string | undefined): string | null {
  if (day == null) return null;
  const open = shifts.filter(
    (one) => one.startsAt.slice(0, 10) === day && one.changeable && !one.cantMakeIt,
  );

  return open.length === 1 ? (open[0]?.id ?? null) : null;
}

/** The roster row's line for each of a person's marked shifts, soonest first, in sc-112434's words. */
export function rosterLines(
  t: TFunction,
  job: string | null,
  shifts: readonly { startsAt: string; endsAt: string; cantMakeIt: boolean }[],
  locale: string,
): string[] {
  const clock = { timeZone: 'UTC', locale, long: false };

  return shifts
    .filter((one) => one.cantMakeIt)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .map((one) =>
      t('staffRoster.cantMakeItLine', {
        job: job ?? '',
        start: slotWords(wallInstant(one.startsAt), null, clock),
        end: slotWords(wallInstant(one.endsAt), wallInstant(one.startsAt), clock),
      }),
    );
}
