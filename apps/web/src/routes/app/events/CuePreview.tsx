import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { api } from '../../../api.ts';
import { CueView } from '../../cue/CuePage.tsx';
import { SchedulePreview } from './SchedulePreview.tsx';

/** /app/events/:eventId/schedule/cues/:owner (sc-3896): Preview as {owner}, exactly what their link shows. */
export function CuePreview() {
  const { t } = useTranslation();
  const { eventId = '', owner = '' } = useParams();
  const read = useCallback(() => api.previewCueLink(eventId, owner), [eventId, owner]);

  return (
    <SchedulePreview
      eventId={eventId}
      read={read}
      line={(page) =>
        t('cueLinks.previewLine', {
          name: page != null && 'name' in page ? page.name : owner,
        })
      }
    >
      {(page) => <CueView page={page} asOf={null} wake="held" />}
    </SchedulePreview>
  );
}
