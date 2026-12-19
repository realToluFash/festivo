import { ApiError, type OrganisationEvent } from '@soirely/api-client';
import type { TFunction } from 'i18next';

import { dateLocale } from '../../../i18n/index.ts';
import { closeDay } from './menuArea.ts';

type Dated = Pick<OrganisationEvent, 'name' | 'startsAt' | 'timeZone'>;

/** sc-3913: once the event's date has passed, every menu edit is refused with this line. */
export function pastDateLine(t: TFunction, event: Dated, error: unknown): string | null {
  return error instanceof ApiError && error.is('menu_event_over')
    ? t('menuChange.pastDate', {
        event: event.name,
        day: closeDay(event.startsAt, event.timeZone, dateLocale()),
      })
    : null;
}

/** A menu edit Soirely answered and will refuse again however often it is sent: the event is over, or the member may no longer edit. */
export function menuRefusedLine(t: TFunction, event: Dated, error: unknown): string | null {
  return (
    pastDateLine(t, event, error) ??
    (error instanceof ApiError && error.status === 403 ? t('eventMenu.forbidden') : null)
  );
}
