import {
  type FloorRead,
  type FloorTable,
  type RequestForm,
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
