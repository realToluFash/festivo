import {
  type FloorRead,
  type FloorTable,
  type GuestRequestRead,
  type RequestForm,
  formatTimeOfDay,
  listFormat,
  routeLine,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

/** Add request's line saying where it goes: the section's people as a list in the shown language, you by the word for you. */
export function routeWords(
  t: TFunction,
  read: FloorRead,
  table: FloorTable,
  form: RequestForm,
  locale: string,
): string {
  const route = routeLine(read, table, form.kind);
  if (route.kind === 'section')
    return t('service.floor.requests.toSection', {
      section: route.section,
      people: listFormat(locale, { type: 'conjunction' }).format(
        route.people.map((one) => (one.you ? t('service.floor.requests.youInRoute') : one.name)),
      ),
    });
  if (route.kind === 'moment')
    return t('service.floor.requests.toLeadOnly', { lead: route.lead ?? '' });

  return t('service.floor.requests.toLead', {
    lead: route.lead ?? '',
    section: route.section ?? '',
  });
}

/** Why a card's take, Done or decline did not go through. */
export type RequestLine = 'offline' | 'notTaken' | 'failed' | 'notClosed' | 'closeFailed';

/** The card's refusal line, or none while a refused take or close still waits for the re-read that names who has it or who closed it. */
export function refusalWords(
  t: TFunction,
  request: GuestRequestRead,
  line: RequestLine | undefined,
  locale: string,
): string | null {
  if (line === 'offline') return t('service.floor.requests.offlineTake');
  if (line === 'failed') return t('service.floor.requests.takeFailed');
  if (line === 'closeFailed') return t('service.floor.requests.closeFailed');
  if (line === 'notClosed')
    return request.closed == null
      ? null
      : t('service.floor.requests.notClosed', {
          name: request.closed.by?.name ?? '',
          time: formatTimeOfDay(request.closed.at, locale),
        });
  if (line !== 'notTaken' || request.takenBy == null || request.takenAt == null) return null;

  return t('service.floor.requests.notTaken', {
    name: request.takenBy.name,
    time: formatTimeOfDay(request.takenAt, locale),
  });
}

/** A line under Closed at this table: Done or Declined, who closed it and when. */
export function closedWords(t: TFunction, request: GuestRequestRead, locale: string): string {
  if (request.closed == null) return '';

  return t('service.floor.requests.closedLine', {
    outcome: t(`service.floor.requests.outcomes.${request.closed.outcome}`),
    name: request.closed.by?.name ?? '',
    time: formatTimeOfDay(request.closed.at, locale),
  });
}
