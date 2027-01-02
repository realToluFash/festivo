import { type Lang, eventDay, readerTag, shortDay } from './guest.ts';
import { type EventDates, daysOf } from './guestDates.ts';
import './guestDates.css';

/** The event's first and last day, each kept whole on its line with the dash or dot after it. */
export function EventDays({
  dates,
  lang,
  place,
  dot = false,
}: {
  dates: EventDates;
  lang: Lang;
  place: 'cover' | 'details';
  dot?: boolean;
}) {
  const details = place === 'details';
  const { first, dash, last, firstDay, lastDay } = daysOf(dates, readerTag(lang), details);

  const after = dot ? '\u00a0·' : null;

  if (last == null)
    return (
      <span className="gp-date">
        <time dateTime={firstDay}>
          {details ? eventDay(lang, dates) : shortDay(dates.startsAt, lang, dates.timeZone)}
        </time>
        {after}
      </span>
    );

  return (
    <>
      <span className="gp-date">
        <time dateTime={firstDay}>{first}</time>
        {`\u00a0${dash}`}
      </span>{' '}
      <span className="gp-date">
        <time dateTime={lastDay}>{last}</time>
        {after}
      </span>
    </>
  );
}
