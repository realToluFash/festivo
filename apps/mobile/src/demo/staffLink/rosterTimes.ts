import { type StaffTimes, rangeWords, staffTimes } from '@soirely/domain';

export interface Span {
  startsAt: string;
  endsAt: string;
}

/** A row's words, and the moments they were written from, first shift first, so nothing reads the words back. */
export interface Shifts {
  shift: string | null;
  more: string[];
  spans: Span[];
}

/** A person's earliest shift, and their others for "+{n} more"; no shift is null. */
function personShifts(own: readonly Span[], times: StaffTimes): Shifts {
  const spans = [...own].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const [first, ...rest] = spans;
  const words = (shift: Span) =>
    rangeWords(shift.startsAt, shift.endsAt, times, (key, values) =>
      key === 'jobs.range' ? `${values.start} to ${values.end}` : `${values.day}, ${values.time}`,
    );

  return first == null
    ? { shift: null, more: [], spans }
    : { shift: words(first), more: rest.map(words), spans };
}

/** Each person's shifts as their row writes them, over the span every shift on the event makes. */
export function datedShifts(
  event: Span,
  assigned: Readonly<Record<string, readonly Span[]>>,
  unassigned: readonly Span[],
  timeZone: string,
): Record<string, Shifts> {
  const times = staffTimes(
    { ...event, timeZone },
    [...Object.values(assigned).flat(), ...unassigned],
    'en-GB',
  );

  return Object.fromEntries(
    Object.entries(assigned).map(([id, own]) => [id, personShifts(own, times)]),
  );
}
