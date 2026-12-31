import { type Lang, eventDay, readerTag, shortDay } from './guest.ts';
import { type EventDates, daysOf } from './guestDates.ts';
import './guestDates.css';

/** The event's first and last day, each kept whole on its line; one day reads as a single date. */
export function EventDays({
  dates,
  lang,
  place,
}: {
  dates: EventDates;
  lang: Lang;
  place: 'cover' | 'details';
}) {
  const details = place === 'details';
  const { first, dash, last, firstDay, lastDay } = daysOf(dates, readerTag(lang), details);

  if (last == null)
    return (
      <time className="gp-date" dateTime={firstDay}>
        {details ? eventDay(lang, dates) : shortDay(dates.startsAt, lang, dates.timeZone)}
      </time>
    );

  return (
    <>
      <span className="gp-date">
        <time dateTime={firstDay}>{first}</time>
        {`\u00a0${dash}`}
      </span>{' '}
      <time className="gp-date" dateTime={lastDay}>
        {last}
      </time>
    </>
  );
}
