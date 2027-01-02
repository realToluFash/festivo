import { type OrganisationEvent, type OutsideEvent, isServiceLevel } from '@soirely/api-client';
import {
  formatEventClock,
  formatEventDate,
  formatEventMoment,
  placeWords,
  venueCity,
} from '@soirely/domain';
import { type RefObject, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { OutsideCard } from '../../../components/OutsideCard.tsx';
import { Chevron, RowWords } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { meshFor } from '../../../mesh.ts';
import { eventAreaPath } from './EventNav.tsx';
import { HowServiceWentRow } from './HowServiceWentRow.tsx';
import '../../../components/SettingsParts.css';
import '../../app/outside.css';

/** Overview for a level below Can edit held from outside an organisation: the event's card with the level line, then Guests and People at the levels that open them (sc-71, sc-225256). */
export function OutsideOverview({
  event,
  held,
  heading,
}: {
  event: OrganisationEvent;
  held: OutsideEvent;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useTranslation();
  const place = event.venue?.name ?? event.venue?.address?.formatted ?? null;
  const placeLine = placeWords(place, venueCity(event.venue), (key, values) =>
    t(key, values ?? {}),
  );
  const locale = dateLocale();
  const day = formatEventDate(event.startsAt, event.timeZone, locale, false);
  const when = t('outsideEvent.when', {
    day,
    start: formatEventClock(event.startsAt, event.timeZone, locale),
    end:
      formatEventDate(event.endsAt, event.timeZone, locale, false) === day
        ? formatEventClock(event.endsAt, event.timeZone, locale)
        : formatEventMoment(event.endsAt, event.timeZone, locale),
  });
  const until = formatEventMoment(event.endsAt, event.timeZone, locale);
  const level = [
    t(`eventPeople.role.${held.role}`),
    held.jobLabel,
    t('outsideEvent.until', { when: until }),
  ].filter((part) => part != null && part !== '');

  return (
    <div className="desk-column">
      <OutsideCard
        name={event.name}
        cover={meshFor(event.id)}
        when={when}
        venue={placeLine}
        level={level.join(' · ')}
        heading={heading}
      />
      <HowServiceWentRow event={event} />
      {!isServiceLevel(held.role) && <ReadingRows eventId={event.id} />}
    </div>
  );
}

/** Kept apart so a service level never asks for the people, whom it may not read (sc-4002). */
function ReadingRows({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const onEvent = usePeopleCount(eventId);

  return (
    <ul className="desk-rows has-lead">
      <li>
        <Link className="desk-row" to={eventAreaPath(eventId, 'guests')}>
          <span className="outside-lead" aria-hidden="true">
            <Glyph name="users" size={20} />
          </span>
          <RowWords title={t('eventNav.guests')} lines={[t('outsideEvent.guestsLine')]} />
          <Chevron />
        </Link>
      </li>
      <li>
        <Link className="desk-row" to={eventAreaPath(eventId, 'people')}>
          <span className="outside-lead" aria-hidden="true">
            <Glyph name="people" size={20} />
          </span>
          <RowWords
            title={t('eventNav.people')}
            lines={onEvent == null ? [] : [t('outsideEvent.onEvent', { count: onEvent })]}
          />
          <Chevron />
        </Link>
      </li>
    </ul>
  );
}

function usePeopleCount(eventId: string): number | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let current = true;

    api.eventPeople(eventId).then(
      ({ people }) => current && setCount(people.length),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId]);

  return count;
}
