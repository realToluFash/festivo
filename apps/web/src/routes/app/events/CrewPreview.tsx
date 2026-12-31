import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { api } from '../../../api.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { CrewOrder } from '../../crew/CrewPage.tsx';
import { LinkGone } from '../../cue/CuePage.tsx';
import { SchedulePreview } from './SchedulePreview.tsx';

/** /app/events/:eventId/schedule/crew (sc-212706): Preview, exactly what the crew link shows. */
export function CrewPreview() {
  const { t } = useTranslation();
  const { eventId = '' } = useParams();
  const read = useCallback(() => api.previewCrewLink(eventId), [eventId]);

  return (
    <SchedulePreview eventId={eventId} read={read} line={() => t('crewLink.previewLine')}>
      {(page) =>
        page.kind === 'gone' ? <LinkGone /> : <CrewOrder page={page} t={t} locale={dateLocale()} />
      }
    </SchedulePreview>
  );
}
