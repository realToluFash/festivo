import type { OrganisationEvent } from '@soirely/api-client';
import { type ServiceEndedLine, serviceEndedLine } from '@soirely/domain';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import {
  mayHaveEnded,
  pollServiceEnded,
  seesHowServiceWent,
  wentWords,
} from '../kit/howServiceWent.ts';
import { useServerNow } from '../kit/serverNow.ts';
import { LineIcon } from './AccountCard.tsx';
import { usePhaseOf } from './Events.tsx';
import { FadeIn } from './StationWayIn.tsx';
import { Row } from './Summary.tsx';

const EVERY_MS = 30_000;

/** How service went (sc-4029): the last of the service's rows on either Overview, from when service ends, the event finished included. */
export function useHowServiceWentItem(event: OrganisationEvent) {
  const { t } = useTranslation();
  const now = useServerNow();
  const phase = usePhaseOf(event, now);
  const sees = seesHowServiceWent(event);
  const asks = sees && phase != null && mayHaveEnded(event, phase, now);
  const [seen, setSeen] = useState<{ id: string; ended: ServiceEndedLine } | null>(null);
  const ended = seen?.id === event.id ? seen.ended : null;
  const known = ended != null;

  useFocusEffect(
    useCallback(() => {
      if (!asks || known) return undefined;

      return pollServiceEnded(
        () => api.serviceEnded(event.id),
        phase,
        EVERY_MS,
        (line) => setSeen({ id: event.id, ended: line }),
      );
    }, [event.id, asks, known, phase]),
  );

  if (!sees || ended == null) return null;

  const title = t('howServiceWent.title');
  const line = serviceEndedLine(ended, now, wentWords(t, event.timeZone, dateLocale()));

  return {
    key: 'went',
    inset: 40,
    row: (
      <FadeIn>
        <Row
          title={title}
          line={line}
          lead={<LineIcon name="clipboard" />}
          opens
          accessibilityLabel={t('howServiceWent.said', { title, line })}
          onPress={() =>
            router.push({ pathname: '/events/[id]/how-service-went', params: { id: event.id } })
          }
          testID="events.went"
        />
      </FadeIn>
    ),
  };
}
