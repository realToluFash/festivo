import type { OrganisationEvent } from '@soirely/api-client';
import { type ServiceEndedLine, serviceEndedLine } from '@soirely/domain';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Chevron, RowWords } from '../../../components/SettingsParts.tsx';
import { useServerNow } from '../../../serverNow.ts';
import { seesHowServiceWent } from './handoff.ts';
import { wentWords } from './howServiceWentWords.ts';
import './guests.css';

/** Overview's way in to How service went (sc-4029): nothing until service has ended, and nothing while the read is out or has failed. */
export function HowServiceWentRow({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const now = useServerNow();
  const ended = useServiceEnded(event.id, seesHowServiceWent(event), event.phase);

  if (ended == null) return null;

  return (
    <section className="desk-block" aria-label={t('howServiceWent.title')}>
      <ul className="desk-rows">
        <li>
          <Link
            className="desk-row"
            to={`/app/events/${encodeURIComponent(event.id)}/how-service-went`}
          >
            <span className="gs-lead is-icon" aria-hidden="true">
              <Glyph name="reports" size={20} weight={2} />
            </span>
            <RowWords
              title={t('howServiceWent.title')}
              lines={[serviceEndedLine(ended, now, wentWords(t, event.timeZone))]}
            />
            <Chevron />
          </Link>
        </li>
      </ul>
    </section>
  );
}

function useServiceEnded(eventId: string, sees: boolean, phase: string): ServiceEndedLine | null {
  const [ended, setEnded] = useState<ServiceEndedLine | null>(null);

  useEffect(() => {
    if (!sees) return undefined;
    let current = true;

    api.serviceEnded(eventId).then(
      (line) => current && setEnded(line),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId, sees, phase]);

  return sees ? ended : null;
}
