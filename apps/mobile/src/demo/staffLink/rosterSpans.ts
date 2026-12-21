import { type Shifts, type Span, datedShifts } from './rosterTimes.ts';

/** The shift notices' Saturday, as moments on the event's clock (sc-197123). */
const ZONE = 'Europe/London';
const SAT = '2026-10-17';
const SUN = '2026-10-18';

const span = (from: string, start: string, to: string, end: string): Span => ({
  startsAt: `${from}T${start}:00+01:00`,
  endsAt: `${to}T${end}:00+01:00`,
});

const EVENT = span(SAT, '14:00', SUN, '01:00');

const SATURDAY: Record<string, readonly Span[]> = {
  dayo: [span(SAT, '15:00', SAT, '18:00'), span(SAT, '19:00', SAT, '23:00')],
  grace: [span(SAT, '16:00', SAT, '23:00')],
  kelechi: [span(SAT, '22:00', SUN, '02:00')],
  tope: [span(SAT, '17:00', SAT, '23:00')],
  chidi: [span(SAT, '17:00', SAT, '23:00')],
  yusuf: [span(SAT, '18:00', SUN, '00:00')],
  amina: [span(SAT, '18:00', SAT, '23:00')],
};

/** Shifts on both days: a same-date shift, one across local midnight, several, and Yusuf on none. */
const WEEKEND: Record<string, readonly Span[]> = {
  dayo: [span(SAT, '15:00', SAT, '23:00'), span(SUN, '12:00', SUN, '18:00')],
  grace: [span(SAT, '16:00', SAT, '23:00'), span(SUN, '12:00', SUN, '18:00')],
  kelechi: [span(SAT, '18:00', SUN, '01:00')],
  tope: [span(SAT, '17:00', SAT, '23:00')],
  chidi: [span(SAT, '17:00', SAT, '23:00')],
  yusuf: [],
  amina: [span(SAT, '18:00', SAT, '23:00')],
};

/** An unassigned shift on Sunday: to 13:59 the span is 23 hours 59 minutes, to 14:00 exactly 24. */
const UNASSIGNED_SHORT = span(SUN, '12:00', SUN, '13:59');
const UNASSIGNED_DAY = span(SUN, '12:00', SUN, '14:00');

export type Dated = Record<string, Shifts>;

/** A moment as the shift notices count it, in minutes from Saturday's midnight on the event's clock. */
export const fromSaturday = (at: string): number =>
  (Date.parse(at) - Date.parse(`${SAT}T00:00:00+01:00`)) / 60_000;

/** Under 24 hours: Kelechi's overnight 22:00 to 02:00 with times alone. */
export const shortSpan = (): Dated => datedShifts(EVENT, SATURDAY, [], ZONE);

/** Over 24 hours: every row with its day. */
export const longSpan = (): Dated => datedShifts(EVENT, WEEKEND, [], ZONE);

export const justUnder = (): Dated => datedShifts(EVENT, SATURDAY, [UNASSIGNED_SHORT], ZONE);

export const exactlyADay = (): Dated => datedShifts(EVENT, SATURDAY, [UNASSIGNED_DAY], ZONE);
