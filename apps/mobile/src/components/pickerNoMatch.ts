import type { TFunction } from 'i18next';

import type { Picked } from './OrganisationPicker.tsx';

const NO_MATCH = {
  countryCode: 'orgGeneral.noCountryMatch',
  currency: 'eventEdit.noCurrency',
  timezone: 'timeZone.noneMatch',
  locale: 'orgGeneral.noLanguageMatch',
} as const;

export function pickerNoMatch(
  field: Picked,
  query: string,
  found: number,
  t: TFunction,
): string | null {
  const typed = query.trim();

  return typed === '' || found > 0 ? null : t(NO_MATCH[field], { typed });
}
