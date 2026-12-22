import type { TFunction } from 'i18next';

import type { Picked } from '../../components/OrganisationPicker.tsx';

/** What a picker says when its search finds nothing (sc-200765): Account's words for a zone, New organisation's for a country, an event's for a currency. Null for a blank search or one that finds some. */
export function pickerNoMatch(
  field: Picked,
  query: string,
  found: number,
  t: TFunction,
): string | null {
  const typed = query.trim();
  if (typed === '' || found > 0) return null;

  switch (field) {
    case 'timezone':
      return t('timeZone.noneMatch', { typed });
    case 'countryCode':
      return t('createOrganisation.noMatch', { text: typed });
    case 'currency':
      return t('eventEdit.noCurrency', { typed });
    case 'locale':
      return `No language matches “${typed}”.`;
  }
}
