import { localDay } from './events.ts';

/** An event's first and last calendar day in its own time zone; the same day twice for an event of one day. */
export interface DaySpan {
  first: string;
  last: string;
}

/** sc-4330's rule: an end at midnight belongs to the day before. */
export function spanOf(event: { startsAt: string; endsAt: string; timeZone: string }): DaySpan {
  return {
    first: localDay(event.startsAt, event.timeZone),
    last: localDay(new Date(Date.parse(event.endsAt) - 1), event.timeZone),
  };
}

export function oneDay(span: DaySpan): boolean {
  return span.first === span.last;
}

export function sameSpan(one: DaySpan, two: DaySpan): boolean {
  return one.first === two.first && one.last === two.last;
}

/** The day, or the first and last joined as the reader's language joins them. */
export function spanWords(span: DaySpan, tag: string): string {
  const format = new Intl.DateTimeFormat(tag, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const at = (day: string) => new Date(`${day}T12:00:00Z`);

  return oneDay(span)
    ? format.format(at(span.first))
    : format.formatRange(at(span.first), at(span.last));
}
