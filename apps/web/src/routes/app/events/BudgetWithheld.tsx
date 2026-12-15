import type { OrganisationEvent } from '@soirely/api-client';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Glyph } from '../../../components/Glyph.tsx';
import { EventCrumb } from './EventOverview.tsx';
import { MovedHere } from './MovedHere.tsx';
import './budget.css';

/** Without budget.read, as the Budget's demo draws it (sc-85, sc-101): the event's name, then Not available, and no word of what is withheld. */
export function BudgetWithheld({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();

  return (
    <div className="event-page">
      <EventCrumb
        name={event.name}
        area={{
          label: t('eventPage.notAvailable'),
          event: `/app/events/${encodeURIComponent(event.id)}`,
        }}
      />
      <MovedHere />
      <div className="bt-gone ev">
        <h1 className="bt-title" tabIndex={-1}>
          {t('eventPage.notFound')}
        </h1>
        <Link className="desk-text" to="/app/events">
          <Glyph name="back" size={17} weight={2.4} />
          {t('eventPage.backToEvents')}
        </Link>
      </div>
    </div>
  );
}
