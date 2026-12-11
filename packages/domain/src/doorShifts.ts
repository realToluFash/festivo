import { DOOR_CODE_ROLES, type DoorCodeRole } from '@soirely/api-client';

import { formatEventClock } from './datetime.ts';

/** The shape `@soirely/api-client` reads as `DoorShift`; only what the rules need. */
export interface ShiftOnCode {
  level: string;
  places: number;
  taken: number;
  status: 'open' | 'full' | 'ended';
}

export interface ShiftPick<S> {
  role: DoorCodeRole;
  shift: S | null;
  before: DoorCodeRole;
}

export const codeMayGive = (level: string): level is DoorCodeRole =>
  (DOOR_CODE_ROLES as readonly string[]).includes(level);

export const nameableShift = (shift: ShiftOnCode) =>
  shift.status === 'open' && codeMayGive(shift.level);

/** Picking a shift sets the level to its job's; No shift gives back the level chosen before it. */
export function withShift<S extends ShiftOnCode, F extends ShiftPick<S>>(
  form: F,
  shift: S | null,
): F {
  if (shift == null) return form.shift == null ? form : { ...form, shift: null, role: form.before };
  if (!codeMayGive(shift.level)) return form;

  return {
    ...form,
    shift,
    role: shift.level,
    before: form.shift == null ? form.role : form.before,
  };
}

/** A shift kept on Make a new code comes back at its job's level now, and only while a code can still name it (sc-234). */
export function keptShift<S extends ShiftOnCode, F extends ShiftPick<S>>(
  form: F,
  shift: S | null,
): F {
  return shift != null && nameableShift(shift) ? withShift(form, shift) : form;
}

/** On a Working or Full card, the Ask's Make a new code opens the form when the code names a shift, and makes the code at once when it does not (sc-234). */
export const newOpensForm = (code: { shift: ShiftOnCode | null }) => code.shift != null;

/** The card's tag while the code is live: a full or ended shift puts nobody new on it. */
export function shiftTag(code: {
  status: string;
  shift: ShiftOnCode | null;
}): 'full' | 'ended' | null {
  if (code.shift == null || (code.status !== 'working' && code.status !== 'full')) return null;

  return code.shift.status === 'open' ? null : code.shift.status;
}

export const freePlaces = (shift: ShiftOnCode) => Math.max(0, shift.places - shift.taken);

/** What fills "Waiter · Saturday 18:00 to 01:00": the start's weekday, never a date, and the times on the event's clock. */
export function shiftWords(
  shift: ShiftOnCode & { job: string; startsAt: string; endsAt: string },
  timeZone: string,
  locale: string,
): { job: string; day: string; start: string; end: string } {
  return {
    job: shift.job,
    day: new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone }).format(
      new Date(shift.startsAt),
    ),
    start: formatEventClock(shift.startsAt, timeZone, locale),
    end: formatEventClock(shift.endsAt, timeZone, locale),
  };
}

export const placesWords = (shift: ShiftOnCode) => ({
  count: shift.places,
  free: freePlaces(shift),
});
